/**
 * Takes chapters from text to something that can be watched.
 *
 * Two lines of work run at the same time: one directs chapters in order, since
 * each one may introduce people the next one needs, and the other records the
 * voices of scenes as soon as their direction is final. A book directed by the
 * agent of a reader has a line of its own, because it may take hours to come.
 */
import { isPending, type BookInfo, type ChapterInfo, type Scene, type Settings, type Usage } from '@nv/core';
import { Agents, ModelError, openModel, type Model } from './ai/index.ts';
import { findContents } from './direct/contents.ts';
import { directChapter, surveyBook } from './direct/director.ts';
import type { Library } from './library.ts';
import type { Recorder } from './voices/index.ts';

interface Job {
  book: BookInfo;
  chapter: number;
  info: ChapterInfo;
  abort: AbortController;
  /** Recordings that have been ordered and not delivered. */
  pending: number;
  /** New scenes have already replaced the old ones. */
  replaced: boolean;
  /** How the chapter was before, for when nothing comes of this. */
  before: Pick<ChapterInfo, 'status' | 'error' | 'notice'>;
}

interface Take {
  job: Job;
  scenes: Scene[];
  scene: Scene;
}

export interface ProducerOptions {
  library: Library;
  recorder: Recorder;
  settings: () => Settings;
  /** Tests bring their own model. */
  open?: (settings: Settings) => Promise<Model | null>;
  agents?: Agents;
}

export class Producer {
  readonly agents: Agents;
  private readonly library: Library;
  private readonly recorder: Recorder;
  private readonly settings: () => Settings;
  private readonly open: (settings: Settings) => Promise<Model | null>;
  /** Everything from the moment it is asked for until it is finished. */
  private readonly active = new Set<Job>();
  private queue: Job[] = [];
  private takes: Take[] = [];
  /** Books whose chapters are being looked for. Nothing else can be done with them meanwhile. */
  private readonly indexing = new Map<BookInfo, AbortController>();
  /** The lines of work that are taken, and the books in them. */
  private readonly lines = new Map<string, BookInfo>();
  private recording = false;

  constructor({ library, recorder, settings, open = openModel, agents = new Agents() }: ProducerOptions) {
    this.agents = agents;
    this.library = library;
    this.recorder = recorder;
    this.settings = settings;
    this.open = open;
  }

  get busy(): boolean {
    return this.active.size + this.indexing.size > 0;
  }

  works(book: BookInfo): boolean {
    return this.indexing.has(book) || [...this.active].some(job => job.book === book);
  }

  /** Every book can have its own director. */
  directorOf(book: BookInfo): Settings {
    return { ...this.settings(), ...book.director };
  }

  private modelOf(book: BookInfo): Promise<Model | null> {
    const director = this.directorOf(book);
    if (director.provider !== 'agent') return this.open(director);
    book.agent ??= { seen: null };
    this.library.touch(book);
    return Promise.resolve(this.agents.model(book.id));
  }

  /** Whether there is, or there will be, something to ask about this book. */
  asks(book: BookInfo): boolean {
    return this.indexing.has(book) || [...this.active].some(job => job.book === book && job.info.status !== 'voicing');
  }

  /** The agent of the reader came by. */
  seen(book: BookInfo): void {
    if (!book.agent) return;
    book.agent = { seen: new Date().toISOString() };
    this.library.touch(book);
  }

  private dismiss(book: BookInfo): void {
    if (!book.agent || this.asks(book)) return;
    delete book.agent;
    this.library.touch(book);
  }

  /** Looks for the chapters again, with a model. If it does not work, the book stays as it was. */
  async index(book: BookInfo): Promise<void> {
    if (this.works(book)) return;
    const { library } = this, abort = new AbortController(), { signal } = abort;
    this.indexing.set(book, abort);
    delete book.index.error;
    const onProgress = (progress: number): void => {
      if (signal.aborted) return;
      book.index.progress = progress;
      library.touch(book);
    };
    onProgress(0);
    try {
      const model = await this.modelOf(book);
      if (!model) throw new ModelError('setup', 'Hace falta una IA para buscar los capítulos.');
      const card = { title: book.title, author: book.author, language: book.language };
      const { parts, left } = await findContents(card, await library.source(book), book.chapters.map(c => c.title), model, { signal, onProgress, onUsage: usage => this.spend(book, usage) });
      signal.throwIfAborted();
      await library.reindex(book, parts, { from: 'ai', by: model.label, left });
    } catch (error) {
      if (!signal.aborted) {
        if (!(error instanceof ModelError)) console.error(error);
        book.index.error = error instanceof Error ? error.message : String(error);
      }
    } finally {
      this.indexing.delete(book);
      delete book.index.progress;
      library.touch(book);
      this.dismiss(book);
    }
  }

  private spend(book: BookInfo, usage: Usage): void {
    for (const key of ['calls', 'input', 'output'] as const) book.usage[key] += usage[key];
  }

  private start(book: BookInfo, chapter: number): Job | null {
    const info = book.chapters[chapter];
    if (!info || this.indexing.has(book)) return null;
    for (const job of this.active) if (job.book === book && job.chapter === chapter) return null;
    const job: Job = { book, chapter, info, abort: new AbortController(), pending: 0, replaced: false, before: { status: info.status, ...(info.error && { error: info.error }), ...(info.notice && { notice: info.notice }) } };
    this.active.add(job);
    delete info.error;
    delete info.notice;
    delete info.progress;
    return job;
  }

  private end(job: Job, status: ChapterInfo['status']): void {
    this.active.delete(job);
    job.info.status = status;
    delete job.info.progress;
    this.library.hold(job.book, job.chapter, null);
    this.library.touch(job.book);
    this.dismiss(job.book);
  }

  /** Queues a chapter. Directing it again replaces what it had. */
  direct(book: BookInfo, chapter: number, again = false): void {
    if (book.chapters[chapter]?.scenes.length && !again) return;
    const job = this.start(book, chapter);
    if (!job) return;
    job.info.status = 'queued';
    this.queue.push(job);
    this.library.touch(book);
    this.work();
  }

  /** Queues the first chapters that are still to be directed. */
  directNext(book: BookInfo, count: number): void {
    const pending = [...book.chapters.keys()].filter(n => isPending(book.chapters[n]));
    for (const n of pending.slice(0, count)) this.direct(book, n, true);
  }

  /** Records the scenes that have no voice, or all of them. */
  async voice(book: BookInfo, chapter: number, again = false): Promise<void> {
    if (!book.chapters[chapter]?.scenes.length || !this.recorder.speaks(book.language)) return;
    const job = this.start(book, chapter);
    if (!job) return;
    job.info.status = 'voicing';
    const scenes = await this.library.scenes(book, chapter);
    if (again) {
      await this.library.dropAudio(book, scenes.flatMap(scene => scene.audio?.file ?? []));
      for (const scene of scenes) delete scene.audio;
      await this.library.saveScenes(book, chapter, scenes);
    }
    if (job.abort.signal.aborted) return;
    this.library.hold(book, chapter, scenes);
    this.library.touch(book);
    this.record(job, scenes, scenes.filter(scene => !scene.audio));
    this.settle(job);
  }

  cancel(book: BookInfo, chapter?: number): void {
    if (chapter === undefined) this.indexing.get(book)?.abort();
    for (const job of [...this.active]) {
      if (job.book !== book || (chapter !== undefined && job.chapter !== chapter)) continue;
      job.abort.abort();
      this.queue = this.queue.filter(other => other !== job);
      this.takes = this.takes.filter(take => take.job !== job);
      if (job.info.status === 'voicing') this.end(job, 'ready');
      else if (!job.replaced) this.giveBack(job);
      else {
        this.end(job, 'idle');
        // Half a chapter would stop in the middle of the story without a word.
        void this.library.saveScenes(book, job.chapter, []);
      }
    }
  }

  private giveBack(job: Job): void {
    this.end(job, job.before.status);
    Object.assign(job.info, job.before);
  }

  /** Starts whatever can start now. */
  private work(): void {
    for (const job of [...this.queue]) {
      const line = this.directorOf(job.book).provider === 'agent' ? `agent/${job.book.id}` : 'house';
      if (this.lines.has(line) || [...this.lines.values()].includes(job.book)) continue;
      this.queue = this.queue.filter(other => other !== job);
      this.lines.set(line, job.book);
      void this.run(job).finally(() => {
        this.lines.delete(line);
        this.work();
      });
    }
  }

  private async run(job: Job): Promise<void> {
    try {
      await this.produce(job);
    } catch (error) {
      if (!job.abort.signal.aborted) this.fail(job, error);
    } finally {
      if (job.book.surveying) {
        job.book.surveying = false;
        this.library.touch(job.book);
      }
      this.dismiss(job.book);
    }
  }

  private fail(job: Job, error: unknown): void {
    if (!(error instanceof ModelError)) console.error(error);
    this.takes = this.takes.filter(take => take.job !== job);
    const { info } = job, reason = error instanceof Error ? error.message : String(error);
    if (info.scenes.length && !job.replaced && job.before.status !== 'error') {
      // Directing it again did not work, but what it had is still whole.
      this.end(job, 'ready');
      info.notice = `No se pudo dirigir de nuevo. ${reason}`;
    } else {
      this.end(job, 'error');
      info.error = reason;
    }
    if (!(error instanceof ModelError)) return;
    // The chapters waiting for the same AI would fail for the same reason.
    const { provider, model } = this.directorOf(job.book);
    this.queue = this.queue.filter(other => {
      const own = this.directorOf(other.book);
      // Every book has its own agent.
      if (own.provider !== provider || own.model !== model || (provider === 'agent' && other.book !== job.book)) return true;
      this.giveBack(other);
      return false;
    });
  }

  private async produce(job: Job): Promise<void> {
    const { library } = this;
    const { book, chapter, info } = job;
    const { signal } = job.abort;
    const settings = this.directorOf(book);
    const card = { title: book.title, author: book.author, language: book.language };
    const watcher = {
      signal,
      onUsage: (usage: Usage): void => this.spend(book, usage),
      onNotice: (message: string): void => {
        info.notice = [info.notice, message].filter(Boolean).join(' ');
        library.touch(book);
      },
      onProgress: (fraction: number): void => {
        if (signal.aborted) return;
        info.progress = fraction;
        library.touch(book);
      },
    };

    info.status = 'directing';
    watcher.onProgress(0);
    const model = await this.modelOf(book);
    if (!book.bible) {
      book.surveying = true;
      library.touch(book);
      const chapters = await Promise.all(book.chapters.map((_, i) => library.lines(book, i)));
      const bible = await surveyBook(card, book.chapters.map(c => c.title), chapters, model, watcher);
      signal.throwIfAborted();
      book.bible = bible;
      book.surveying = false;
      watcher.onProgress(0);
    }

    const old = (await library.scenes(book, chapter)).flatMap(scene => scene.audio?.file ?? []);
    const before = chapter > 0 ? await library.scenes(book, chapter - 1) : [];
    const lines = await library.lines(book, chapter);
    const voices = settings.voices && this.recorder.speaks(book.language);
    /** One array for everyone: the recorder writes into the same scenes that are being saved. */
    const live: Scene[] = [];
    let ordered = 0;
    const order = (until: number): void => {
      if (voices) this.record(job, live, live.slice(ordered, until));
      ordered = Math.max(ordered, until);
    };
    await directChapter({ book: card, chapter, title: info.title, lines, bible: book.bible, previous: before[before.length - 1] ?? null, model }, {
      ...watcher,
      onScenes: scenes => {
        if (signal.aborted) return;
        if (!job.replaced) void library.dropAudio(book, old);
        job.replaced = true;
        live.splice(0, live.length, ...scenes);
        library.hold(book, chapter, live);
        void library.saveScenes(book, chapter, live);
        // The last scene may still grow with the next stretch of text.
        order(live.length - 1);
      },
    });
    signal.throwIfAborted();
    if (!live.length) throw new Error('No encontré nada que dirigir en este capítulo.');
    info.status = 'voicing';
    order(live.length);
    this.settle(job);
  }

  private record(job: Job, scenes: Scene[], wanted: readonly Scene[]): void {
    job.pending += wanted.length;
    this.takes.push(...wanted.map(scene => ({ job, scenes, scene })));
    void this.listen();
  }

  private async listen(): Promise<void> {
    if (this.recording) return;
    this.recording = true;
    try {
      for (let take = this.takes.shift(); take; take = this.takes.shift()) {
        const { job, scenes, scene } = take;
        const { book, chapter, info } = job;
        try {
          const audio = await this.recorder.record({
            scene, characters: book.bible?.characters ?? [], language: book.language, narrator: book.narrator, target: this.library.audioTarget(book, scene),
          });
          if (job.abort.signal.aborted) {
            if (audio) await this.library.dropAudio(book, [audio.file]);
            continue;
          }
          if (audio && audio.cues.length === scene.beats.length) scene.audio = audio;
          await this.library.saveScenes(book, chapter, scenes);
        } catch (error) {
          if (job.abort.signal.aborted) continue;
          console.error(error);
          info.notice = 'Faltan voces por grabar en este capítulo; el navegador leerá esas escenas.';
        }
        job.pending--;
        this.settle(job);
      }
    } finally {
      this.recording = false;
    }
  }

  /** A chapter is ready when it is directed and none of its scenes waits for a voice. */
  private settle(job: Job): void {
    if (!this.active.has(job) || job.info.status !== 'voicing') return;
    if (job.pending > 0) {
      job.info.progress = 1 - job.pending / Math.max(1, job.info.scenes.length);
      this.library.touch(job.book);
    } else this.end(job, 'ready');
  }
}
