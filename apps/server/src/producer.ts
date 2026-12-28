/**
 * Takes chapters from text to something that can be watched.
 *
 * Two kinds of work run at the same time. One directs chapters in order, since
 * each one may introduce people the next one needs: everybody has their own
 * line, with their own AI, and so has a book directed by the agent of its
 * reader, because it may take hours to come. The other records the voices of
 * scenes as soon as their direction is final, one at a time because it needs
 * the whole computer.
 */
import { blank, fingerprint, isPending, loosen, spoken, type Bible, type BookInfo, type ChapterInfo, type Director, type Scene, type Settings, type Usage } from '@nv/core';
import { Agents, ModelError, openModel, type Model } from './ai/index.ts';
import { findContents } from './direct/contents.ts';
import { enrich } from './direct/bible.ts';
import { directChapter, surveyBook } from './direct/director.ts';
import type { Library } from './library.ts';
import type { Recorder } from './voices/index.ts';

interface Job {
  book: BookInfo;
  chapter: number;
  info: ChapterInfo;
  abort: AbortController;
  /** Whose AI and whose turn it is. Null is whoever runs the application. */
  seat: string | null;
  /** The one that is being made, or recorded. Those that the chapter already had are not touched. */
  take: number;
  /** Who directs it, when it is not who usually directs this book. */
  director?: Partial<Director>;
  /** Whether the agent of the reader has to bring the answers. Not known until it starts. */
  agent?: boolean;
  /** Recordings that have been ordered and not delivered. */
  pending: number;
  /** New scenes have already taken the place of the half chapter that there was. */
  replaced: boolean;
  /** How the chapter was before, for when nothing comes of this. */
  before: Pick<ChapterInfo, 'status' | 'error' | 'notice'>;
}

/** A scene to be recorded. */
interface Order {
  job: Job;
  scenes: Scene[];
  scene: Scene;
}

/** What a chapter says when some of its scenes could not be recorded. */
const SILENT = 'Faltan voces por grabar en este capítulo; el navegador leerá esas escenas.';

export interface ProducerOptions {
  library: Library;
  recorder: Recorder;
  /** Of a user or, with null, of whoever runs the application. */
  settings: (seat: string | null) => Settings;
  /** Tests bring their own model. */
  open?: (settings: Settings, seat: string | null) => Promise<Model | null>;
  /** Who directs the books of each owner. */
  seat?: (owner: string | null) => string | null;
  agents?: Agents;
  /** How long nobody has to touch a chapter directed by hand before its voices are recorded, in milliseconds. */
  patience?: number;
}

/** Why something directed by hand cannot be kept: someone is working on the chapter, or it is no longer what it was when they started. */
export type Refusal = 'busy' | 'changed';

/** What has been directed by hand, and which of the takes of its chapter it is. */
export interface Written {
  scenes: Scene[];
  take: number;
}

const cardOf = ({ title, author, language }: BookInfo): Pick<BookInfo, 'title' | 'author' | 'language'> => ({ title, author, language });

export class Producer {
  readonly agents: Agents;
  private readonly library: Library;
  private readonly recorder: Recorder;
  private readonly settings: ProducerOptions['settings'];
  private readonly open: NonNullable<ProducerOptions['open']>;
  private readonly seat: NonNullable<ProducerOptions['seat']>;
  /** Everything from the moment it is asked for until it is finished. */
  private readonly active = new Set<Job>();
  private queue: Job[] = [];
  private orders: Order[] = [];
  /** Books whose chapters are being looked for. Nothing else can be done with them meanwhile. */
  private readonly indexing = new Map<BookInfo, AbortController>();
  /** The lines of work that are taken, and the books in them. */
  private readonly lines = new Map<string, BookInfo>();
  /** Chapters whose voices will be recorded when nobody touches them for a while. */
  private readonly later = new Map<ChapterInfo, { timer: NodeJS.Timeout; take: number }>();
  private readonly patience: number;
  private recording = false;
  private lastHeard: string | null = null;

  constructor({ library, recorder, settings, open = settings => openModel(settings), seat = () => null, agents = new Agents(), patience = 20_000 }: ProducerOptions) {
    this.agents = agents;
    this.library = library;
    this.recorder = recorder;
    this.settings = settings;
    this.open = open;
    this.seat = seat;
    this.patience = patience;
  }

  get busy(): boolean {
    return this.active.size + this.indexing.size > 0;
  }

  works(book: BookInfo): boolean {
    return this.indexing.has(book) || [...this.active].some(job => job.book === book);
  }

  /** Chapters of someone that are not finished. */
  waiting(seat: string | null): number {
    return [...this.active].filter(job => job.seat === seat).length;
  }

  /** Every book can have its own director, and a chapter another one for once. */
  directorOf(book: BookInfo, once?: Partial<Director>): Settings {
    return { ...this.settings(this.seat(book.owner)), ...book.director, ...once };
  }

  private modelOf(book: BookInfo, director: Settings, seat: string | null): Promise<Model | null> {
    if (director.provider !== 'agent') return this.open(director, seat);
    book.agent ??= { seen: null };
    this.library.touch(book);
    return Promise.resolve(this.agents.model(book.id));
  }

  /** Whether there is, or there will be, something to ask the agent of the reader about this book. */
  asks(book: BookInfo): boolean {
    const byAgent = (once?: Partial<Director>): boolean => this.directorOf(book, once).provider === 'agent';
    return (this.indexing.has(book) && byAgent()) || [...this.active].some(job => job.book === book && job.info.status !== 'voicing' && (job.agent ?? byAgent(job.director)));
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
      const model = await this.modelOf(book, this.directorOf(book), this.seat(book.owner));
      if (!model) throw new ModelError('setup', 'Hace falta una IA para buscar los capítulos.');
      const { parts, left } = await findContents(cardOf(book), await library.source(book), book.chapters.map(c => c.title), model, { signal, onProgress, onUsage: usage => this.spend(book, usage) });
      signal.throwIfAborted();
      this.stopVersions(book);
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

  /** Back to the index before. */
  async undoIndex(book: BookInfo): Promise<boolean> {
    if (this.works(book)) return false;
    this.stopVersions(book);
    this.indexing.set(book, new AbortController());
    try {
      return await this.library.undoIndex(book);
    } finally {
      this.indexing.delete(book);
    }
  }

  /** Their chapters are about to be others, or not to be seen any more. */
  stopVersions(book: BookInfo): void {
    for (const version of this.library.versions(book)) this.cancel(version);
  }

  private spend({ usage: total }: { usage: Usage }, usage: Usage): void {
    for (const key of ['calls', 'input', 'output'] as const) total[key] += usage[key];
    if (usage.cost !== undefined) total.cost = (total.cost ?? 0) + usage.cost;
  }

  /** Whoever is directing or recording a chapter. */
  private jobOf(book: BookInfo, chapter: number): Job | undefined {
    return [...this.active].find(job => job.book === book && job.chapter === chapter);
  }

  private start(book: BookInfo, chapter: number, take: (info: ChapterInfo) => number): Job | null {
    const info = book.chapters[chapter];
    if (!info || this.indexing.has(this.library.original(book))) return null;
    if (this.jobOf(book, chapter)) return null;
    const job: Job = { book, chapter, info, abort: new AbortController(), seat: this.seat(book.owner), take: take(info), pending: 0, replaced: false, before: { status: info.status, ...(info.error && { error: info.error }), ...(info.notice && { notice: info.notice }) } };
    this.active.add(job);
    if (this.later.get(info)?.take === job.take) this.forget(info);
    delete info.error;
    delete info.notice;
    delete info.progress;
    return job;
  }

  private end(job: Job, status: ChapterInfo['status']): void {
    const { info } = job, take = info.takes.find(({ id }) => id === job.take);
    this.active.delete(job);
    info.status = status;
    delete info.progress;
    if (take && info.take === take.id) {
      if (info.notice) take.notice = info.notice;
      else delete take.notice;
    }
    this.library.hold(job.book, job.chapter, job.take, null);
    this.library.touch(job.book);
    this.dismiss(job.book);
  }

  /** Queues a chapter. Directing it again is one more way of watching it. */
  direct(book: BookInfo, chapter: number, again = false, director?: Partial<Director>): void {
    if (book.chapters[chapter]?.scenes.length && !again) return;
    const job = this.start(book, chapter, info => this.library.nextTake(info));
    if (!job) return;
    job.info.status = 'queued';
    if (director) job.director = director;
    this.queue.push(job);
    this.library.touch(book);
    this.work();
  }

  /** Queues the first chapters that are still to be directed. */
  directNext(book: BookInfo, count: number): void {
    const pending = [...book.chapters.keys()].filter(n => isPending(book.chapters[n]));
    for (const n of pending.slice(0, count)) this.direct(book, n, true);
  }

  /** The people and places of a book, looked for without any AI when nobody has done it yet. */
  async bible(book: BookInfo): Promise<Bible> {
    if (!book.bible) {
      const chapters = await Promise.all(book.chapters.map((_, i) => this.library.lines(book, i))), found = await surveyBook(cardOf(book), book.chapters.map(c => c.title), chapters, null);
      book.bible ??= found;
      this.library.touch(book);
    }
    return book.bible;
  }

  /**
   * A chapter to be directed by hand: with a first draft that nobody has to like, or from nothing. It is one more way of
   * watching it, so what there was is not lost.
   */
  async draft(book: BookInfo, chapter: number, how: 'auto' | 'blank'): Promise<Written | Refusal> {
    const { library } = this, job = this.start(book, chapter, info => library.nextTake(info));
    if (!job) return 'busy';
    const { info, take } = job;
    try {
      if (book.of) await library.prepare(book, chapter);
      const bible = await this.bible(book), lines = await library.lines(book, chapter), before = chapter > 0 ? await library.told(book, chapter - 1) : [], previous = before.at(-1) ?? null;
      const place = previous?.place || bible.places[0]?.id || '', { title } = info;
      const made = how === 'auto'
        ? await directChapter({ book: cardOf(book), chapter, title, lines, bible, previous, model: null })
        : [blank(lines, { chapter, title: bible.places.find(p => p.id === place)?.name ?? title, place, ...(previous && { time: previous.time, mood: previous.mood }) })];
      const scenes = loosen(made.filter(scene => scene.beats.length), bible);
      if (!scenes.length) throw new Error('No encontré nada que dirigir en este capítulo.');
      // Nobody can go back to half a chapter.
      const half = info.takes.length ? [] : await library.scenes(book, chapter);
      if (job.abort.signal.aborted) return 'busy';
      this.end(job, 'ready');
      await this.keep(book, chapter, take, scenes, half);
      this.voiceLater(book, chapter, take, false);
      return { scenes, take };
    } catch (error) {
      this.giveBack(job);
      throw error;
    }
  }

  /**
   * Keeps what someone has changed by hand in one of the ways in which a chapter has been directed, the one that is
   * watched unless they say another. The voices that are still good stay. `base` is the fingerprint of what they started
   * from; null does not care about what there is.
   */
  async write(book: BookInfo, chapter: number, scenes: Scene[], base: string | null, which?: number): Promise<Written | Refusal> {
    const { library } = this, info = book.chapters[chapter], known = info.takes.find(({ id }) => id === (which || info.take)), take = known?.id ?? library.nextTake(info);
    // Someone has deleted it.
    if (which && !known && base !== null) return 'changed';
    if (book.of) await library.prepare(book, chapter);
    // While voices are being recorded the scenes are in memory.
    const old = await library.scenes(book, chapter, take), was = fingerprint(old);
    if (base !== null && base !== was) return 'changed';
    if (known && was === fingerprint(scenes)) return { scenes: old, take };
    const job = this.jobOf(book, chapter), recording = job?.take === take && info.status === 'voicing';
    // An AI that is directing the chapter in another way does not mind.
    if ((job?.take === take && !recording) || this.indexing.has(library.original(book))) return 'busy';
    if (recording) this.cancel(book, chapter, take);
    if (!this.jobOf(book, chapter)) {
      info.status = 'ready';
      delete info.error;
      delete info.notice;
    }
    await this.keep(book, chapter, take, scenes, old);
    this.voiceLater(book, chapter, take, recording);
    return { scenes, take };
  }

  private async keep(book: BookInfo, chapter: number, take: number, scenes: Scene[], old: readonly Scene[]): Promise<void> {
    const { library } = this, info = book.chapters[chapter], known = info.takes.find(({ id }) => id === take), voices = new Map(old.flatMap(scene => (scene.audio ? [[spoken(scene), scene.audio] as const] : [])));
    for (const scene of scenes) {
      const said = spoken(scene), audio = voices.get(said);
      if (audio) scene.audio = audio;
      else delete scene.audio;
      voices.delete(said);
    }
    // What an AI wrote for whoever directs what follows is not seen by whoever edits, and it is not lost either.
    for (const { story, beats } of old) {
      const home = story && (scenes.findLast(scene => scene.beats[0].line <= beats[0].line) ?? scenes[0]);
      if (home) home.story = [home.story, story].filter(Boolean).join(' ');
    }
    if (!known) library.keep(book, chapter, { id: take, at: new Date().toISOString(), by: null, hand: true, scenes: scenes.length, voiced: 0 });
    else {
      known.hand = true;
      delete known.notice;
      if (info.take === take) info.hand = true;
    }
    await library.saveScenes(book, chapter, scenes, take);
    await library.dropAudio(book, [...voices.values()].map(audio => audio.file));
  }

  /** Every change would throw away what is being recorded, so it waits until they stop. `asked`: they were already being recorded. */
  private voiceLater(book: BookInfo, chapter: number, take: number, asked: boolean): void {
    const info = book.chapters[chapter];
    if (!(asked || this.settings(this.seat(book.owner)).voices) || !this.recorder.speaks(book.language)) return;
    this.forget(info);
    const timer = setTimeout(() => {
      this.later.delete(info);
      if (book.chapters[chapter] !== info) return;
      // The chapter is busy with another take: this one waits for its turn.
      if (this.jobOf(book, chapter)) this.voiceLater(book, chapter, take, true);
      else void this.voice(book, chapter, false, take);
    }, this.patience);
    timer.unref();
    this.later.set(info, { timer, take });
  }

  private forget(info: ChapterInfo): void {
    clearTimeout(this.later.get(info)?.timer);
    this.later.delete(info);
  }

  /** Records the scenes that have no voice, or all of them. */
  async voice(book: BookInfo, chapter: number, again = false, which?: number): Promise<void> {
    if (!book.chapters[chapter]?.scenes.length || !this.recorder.speaks(book.language)) return;
    const job = this.start(book, chapter, info => which ?? (info.take || 1));
    if (!job) return;
    job.info.status = 'voicing';
    const known = job.before.notice?.replace(SILENT, '').trim();
    if (known) job.info.notice = known;
    const scenes = await this.library.scenes(book, chapter, job.take);
    if (again) {
      await this.library.dropAudio(book, scenes.flatMap(scene => scene.audio?.file ?? []));
      for (const scene of scenes) delete scene.audio;
      await this.library.saveScenes(book, chapter, scenes, job.take);
    }
    if (job.abort.signal.aborted) return;
    this.library.hold(book, chapter, job.take, scenes);
    this.library.touch(book);
    this.record(job, scenes, scenes.filter(scene => !scene.audio));
    this.settle(job);
  }

  /** Everything of a book, of a chapter or of one of its takes. */
  cancel(book: BookInfo, chapter?: number, take?: number): void {
    if (chapter === undefined) this.indexing.get(book)?.abort();
    for (const [n, info] of book.chapters.entries()) if ((chapter === undefined || n === chapter) && (take === undefined || this.later.get(info)?.take === take)) this.forget(info);
    for (const job of [...this.active]) {
      if (job.book !== book || (chapter !== undefined && job.chapter !== chapter) || (take !== undefined && job.take !== take)) continue;
      job.abort.abort();
      this.queue = this.queue.filter(other => other !== job);
      this.orders = this.orders.filter(order => order.job !== job);
      if (job.info.status === 'voicing') this.end(job, 'ready');
      else if (!job.replaced) this.giveBack(job);
      else {
        this.end(job, 'idle');
        // Half a chapter would stop in the middle of the story without a word.
        void this.library.saveScenes(book, job.chapter, []);
      }
    }
  }

  /** The chapter stays as it was, and nothing is left of what was being made. */
  private giveBack(job: Job): void {
    const { book, chapter, info, take } = job;
    this.end(job, job.before.status);
    delete info.notice;
    Object.assign(info, job.before);
    if (info.takes.length && !info.takes.some(({ id }) => id === take)) void this.library.dropTake(book, chapter, take);
  }

  /** Starts whatever can start now. */
  private work(): void {
    for (const job of [...this.queue]) {
      const leave = (): void => { this.queue = this.queue.filter(other => other !== job); };
      // Whoever asked for it is not here any more, and nobody else is going to pay for it.
      if (this.seat(job.book.owner) !== job.seat) {
        leave();
        this.giveBack(job);
        continue;
      }
      const line = this.directorOf(job.book, job.director).provider === 'agent' ? `agent/${job.book.id}` : `seat/${job.seat ?? ''}`;
      if (this.lines.has(line) || [...this.lines.values()].includes(job.book)) continue;
      leave();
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
    this.orders = this.orders.filter(order => order.job !== job);
    const { info } = job, reason = error instanceof Error ? error.message : String(error);
    if (info.takes.length) {
      // Directing it again did not work, but what it had is still there.
      this.giveBack(job);
      info.notice = `No se pudo dirigir de nuevo. ${reason}`;
    } else {
      this.end(job, 'error');
      info.error = reason;
    }
    if (!(error instanceof ModelError)) return;
    // The chapters waiting for the same AI would fail for the same reason.
    const { provider, model } = this.directorOf(job.book, job.director);
    this.queue = this.queue.filter(other => {
      const own = this.directorOf(other.book, other.director);
      // Every book has its own agent.
      if (other.seat !== job.seat || own.provider !== provider || own.model !== model || (provider === 'agent' && other.book !== job.book)) return true;
      this.giveBack(other);
      return false;
    });
  }

  private async produce(job: Job): Promise<void> {
    const { library } = this;
    const { book, chapter, info, take } = job;
    const { signal } = job.abort;
    const settings = this.directorOf(book, job.director), { context } = settings, card = cardOf(book);
    const spent: Usage = { calls: 0, input: 0, output: 0 };
    const watcher = {
      signal,
      onUsage: (usage: Usage): void => {
        this.spend(book, usage);
        this.spend({ usage: spent }, usage);
      },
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
    job.agent = settings.provider === 'agent';
    const model = await this.modelOf(book, settings, job.seat);
    if (book.of) await library.prepare(book, chapter);
    if (!book.bible) {
      book.surveying = true;
      library.touch(book);
      const chapters = await Promise.all(book.chapters.map((_, i) => library.lines(book, i)));
      // Books of the same genre need not look the same.
      const shelf = library.all().flatMap(b => (b !== book && b.owner === book.owner && !b.of && b.bible ? b.bible.arts.now : []));
      const found = await surveyBook(card, book.chapters.map(c => c.title), chapters, model, watcher, shelf), begun = (book as BookInfo).bible;
      signal.throwIfAborted();
      // It can take long, and someone may have begun another chapter by hand meanwhile.
      book.bible = begun ? enrich(begun, found) : found;
      book.surveying = false;
      watcher.onProgress(0);
      // That was for the whole book.
      Object.assign(spent, { calls: 0, input: 0, output: 0 });
      delete spent.cost;
    }

    const began = Date.now(), half = info.takes.length ? [] : (await library.scenes(book, chapter)).flatMap(scene => scene.audio?.file ?? []);
    const before = chapter > 0 ? await library.told(book, chapter - 1) : [];
    const shelf = { titles: book.chapters.map(c => c.title), lines: (n: number) => library.lines(book, n), scenes: (n: number) => library.told(book, n) };
    const lines = await library.lines(book, chapter);
    const voices = settings.voices && this.recorder.speaks(book.language);
    /** One array for everyone: the recorder writes into the same scenes that are being saved. */
    const live: Scene[] = [];
    let ordered = 0;
    const order = (until: number): void => {
      if (voices) this.record(job, live, live.slice(ordered, until));
      ordered = Math.max(ordered, until);
    };
    await directChapter({ book: card, chapter, title: info.title, lines, bible: book.bible, previous: before[before.length - 1] ?? null, model, again: info.takes.length > 0, ...(context && { story: { context, shelf } }) }, {
      ...watcher,
      onScenes: scenes => {
        if (signal.aborted) return;
        if (!info.takes.length) {
          if (!job.replaced) void library.dropAudio(book, half);
          job.replaced = true;
        }
        live.splice(0, live.length, ...scenes);
        library.hold(book, chapter, take, live);
        void library.saveScenes(book, chapter, live, take);
        // The last scene may still grow with the next stretch of text.
        order(live.length - 1);
      },
    });
    signal.throwIfAborted();
    if (!live.length) throw new Error('No encontré nada que dirigir en este capítulo.');
    library.keep(book, chapter, {
      id: take, at: new Date().toISOString(), by: model?.label ?? null, ...(model?.effort && { effort: model.effort }), ...(model && { context: context && { before: Math.min(context.before, chapter), after: Math.min(context.after, book.chapters.length - 1 - chapter) }, usage: spent, seconds: Math.round((Date.now() - began) / 1000) }),
      scenes: live.length, voiced: live.filter(scene => scene.audio).length, ...(info.notice && { notice: info.notice }),
    });
    info.status = 'voicing';
    order(live.length);
    this.settle(job);
  }

  private record(job: Job, scenes: Scene[], wanted: readonly Scene[]): void {
    job.pending += wanted.length;
    this.orders.push(...wanted.map(scene => ({ job, scenes, scene })));
    void this.listen();
  }

  /** By turns, so that a long chapter of someone does not leave the others in silence. */
  private nextOrder(): Order | undefined {
    const other = this.orders.findIndex(order => order.job.seat !== this.lastHeard), [order] = this.orders.splice(Math.max(0, other), 1);
    if (order) this.lastHeard = order.job.seat;
    return order;
  }

  private async listen(): Promise<void> {
    if (this.recording) return;
    this.recording = true;
    try {
      for (let order = this.nextOrder(); order; order = this.nextOrder()) {
        const { job, scenes, scene } = order;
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
          await this.library.saveScenes(book, chapter, scenes, job.take);
        } catch (error) {
          if (job.abort.signal.aborted) continue;
          console.error(error);
          info.notice = info.notice?.includes(SILENT) ? info.notice : [info.notice, SILENT].filter(Boolean).join(' ');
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
      const { takes, scenes } = job.info, all = takes.find(({ id }) => id === job.take)?.scenes ?? scenes.length;
      job.info.progress = Math.max(0, 1 - job.pending / Math.max(1, all));
      this.library.touch(job.book);
    } else this.end(job, 'ready');
  }
}
