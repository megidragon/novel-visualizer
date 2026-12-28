/**
 * The books on disk.
 *
 *   library/<id>/book.json        title, chapters, bible, progress
 *   library/<id>/source.json      every line of the file, to make another index
 *   library/<id>/text/001.json    the lines of a chapter
 *   library/<id>/scenes/001.json  its direction
 *   library/<id>/text-2/…         the same for another index: the one before is kept, to go back to it
 *   library/<id>/audio/…          one recording per scene
 *   library/<id>/cover.*          from the book, or taken from the stage
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { countWords, slugify, summarize, toLines, type BookFormat, type BookIndex, type BookInfo, type BookSummary, type ChapterInfo, type LibraryEvent, type Line, type Scene } from '@nv/core';
import { sourceFromParts, sourceOf, type Part, type SourceLine } from './direct/contents.ts';
import { read, save } from './disk.ts';
import type { RawBook } from './readers/index.ts';

const page = (chapter: number): string => `${String(chapter + 1).padStart(3, '0')}.json`;

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** An index with everything that hangs from it. */
type Past = Pick<BookInfo, 'chapters' | 'index'>;

const chapterOf = ({ title, lines }: Part): ChapterInfo => ({ title, lines: lines.length, words: lines.reduce((sum, line) => sum + countWords(line.text), 0), status: 'idle', scenes: [], edition: 0, voiced: 0 });
const wordsOf = (chapters: readonly ChapterInfo[]): number => chapters.reduce((sum, chapter) => sum + chapter.words, 0);

export class Library {
  readonly folder: string;
  private readonly books = new Map<string, BookInfo>();
  private readonly listeners = new Set<(event: LibraryEvent) => void>();
  private readonly pending = new Map<string, NodeJS.Timeout>();
  /** Writes of the same file wait for each other. */
  private readonly writes = new Map<string, Promise<void>>();
  /** Scenes of the chapters being produced right now, shared by whoever works on them. */
  private readonly live = new Map<string, Scene[]>();
  /** The index each book had before. */
  private readonly past = new Map<string, Past>();

  private constructor(folder: string) {
    this.folder = folder;
  }

  static async open(folder: string): Promise<Library> {
    await mkdir(folder, { recursive: true });
    const library = new Library(folder);
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const saved = await read<(BookInfo & { past?: Past }) | null>(path.join(folder, entry.name, 'book.json'), null);
      if (saved?.id !== entry.name || !Array.isArray(saved.chapters)) continue;
      const { past, ...book } = saved;
      if (past) library.past.set(book.id, past);
      book.index ??= { from: null, edition: 0 };
      book.director ??= null;
      delete book.index.progress;
      // Whatever was half done when the program closed starts over.
      book.surveying = false;
      delete book.agent;
      for (const chapter of book.chapters) {
        delete chapter.progress;
        chapter.edition ??= 0;
        if (chapter.status === 'voicing') chapter.status = 'ready';
        else if (chapter.status === 'queued') chapter.status = chapter.scenes.length ? 'ready' : 'idle';
        else if (chapter.status === 'directing') Object.assign(chapter, { status: 'idle', scenes: [], voiced: 0, hand: undefined });
      }
      library.books.set(book.id, book);
    }
    return library;
  }

  listen(listener: (event: LibraryEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tells every open window. */
  emit(event: LibraryEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  list(): BookSummary[] {
    return [...this.books.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(summarize);
  }

  get(id: string): BookInfo | undefined {
    return this.books.get(id);
  }

  private at(book: BookInfo, ...parts: string[]): string {
    return path.join(this.folder, book.id, ...parts);
  }

  async add(raw: RawBook, format: BookFormat): Promise<BookInfo> {
    const chapters = raw.chapters.map(chapter => ({ title: chapter.title, lines: toLines(chapter.paragraphs) })).filter(chapter => chapter.lines.some(line => line.kind !== 'b'));
    return this.addLines({ ...raw, chapters }, format, sourceOf(raw.blocks));
  }

  async addLines(raw: Pick<RawBook, 'title' | 'author' | 'language' | 'cover' | 'index'> & { chapters: Part[] }, format: BookFormat, source?: SourceLine[]): Promise<BookInfo> {
    const { chapters } = raw;
    const name = slugify(raw.title).slice(0, 40).replace(/-+$/, '') || 'libro';
    let id: string;
    do id = `${name}-${randomBytes(2).toString('hex')}`; while (this.books.has(id));
    const book: BookInfo = {
      id, title: raw.title, author: raw.author, language: raw.language, format, createdAt: new Date().toISOString(),
      words: 0, cover: null, bible: null, narrator: 'low', usage: { calls: 0, input: 0, output: 0 },
      chapters: chapters.map(chapterOf), index: { from: raw.index, edition: 0 }, director: null,
    };
    book.words = wordsOf(book.chapters);
    for (const folder of ['text', 'scenes', 'audio']) await mkdir(this.at(book, folder), { recursive: true });
    await Promise.all(chapters.map(({ lines }, i) => save(this.file(book, 'text', i), JSON.stringify(lines))));
    if (source) await save(this.at(book, 'source.json'), JSON.stringify(source));
    this.books.set(id, book);
    if (raw.cover) await this.setCover(book, 'book', raw.cover.type, raw.cover.bytes);
    await this.flush(book);
    this.emit({ type: 'book', book });
    return book;
  }

  async remove(book: BookInfo): Promise<void> {
    clearTimeout(this.pending.get(book.id));
    this.pending.delete(book.id);
    this.books.delete(book.id);
    this.past.delete(book.id);
    for (const key of this.live.keys()) if (key.startsWith(`${book.id}/`)) this.live.delete(key);
    await Promise.all([...this.writes].filter(([file]) => file.startsWith(this.at(book) + path.sep)).map(([, writing]) => writing));
    await rm(this.at(book), { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
    this.emit({ type: 'removed', id: book.id });
  }

  /** Call after changing anything of a book: it is saved and everyone is told, a few times per second at most. */
  touch(book: BookInfo): void {
    if (this.pending.has(book.id) || !this.books.has(book.id)) return;
    this.pending.set(book.id, setTimeout(() => {
      this.pending.delete(book.id);
      if (!this.books.has(book.id)) return;
      this.emit({ type: 'book', book });
      void this.flush(book);
    }, 220));
  }

  private write(file: string, data: string): Promise<void> {
    const previous = this.writes.get(file) ?? Promise.resolve();
    const next = previous.then(() => save(file, data)).catch(error => console.error(`No se pudo guardar ${file}:`, error)).finally(() => {
      if (this.writes.get(file) === next) this.writes.delete(file);
    });
    this.writes.set(file, next);
    return next;
  }

  private flush(book: BookInfo): Promise<void> {
    return this.write(this.at(book, 'book.json'), JSON.stringify({ ...book, past: this.past.get(book.id) }, null, 1));
  }

  /** Waits until everything is on disk. */
  async settle(): Promise<void> {
    for (const [id, timer] of this.pending) {
      clearTimeout(timer);
      const book = this.books.get(id);
      if (book) void this.flush(book);
    }
    this.pending.clear();
    await Promise.all(this.writes.values());
  }

  /** Every index has its own folders. */
  private file({ id, index }: Pick<BookInfo, 'id' | 'index'>, kind: 'text' | 'scenes', chapter?: number): string {
    return path.join(this.folder, id, index.edition ? `${kind}-${index.edition}` : kind, ...(chapter === undefined ? [] : [page(chapter)]));
  }

  lines(book: BookInfo, chapter: number): Promise<Line[]> {
    return read<Line[]>(this.file(book, 'text', chapter), []);
  }

  /** The whole file. Books loaded before it was kept are put together from their chapters, once. */
  async source(book: BookInfo): Promise<SourceLine[]> {
    const file = this.at(book, 'source.json'), saved = await read<SourceLine[] | null>(file, null);
    if (saved) return saved;
    const source = sourceFromParts(await Promise.all(book.chapters.map(async ({ title }, i) => ({ title, lines: await this.lines(book, i) }))));
    await save(file, JSON.stringify(source));
    return source;
  }

  /**
   * Gives the book other chapters. Those that are the same as before keep their scenes and their voices, and the
   * old index stays on disk with everything it had. Nobody can be working on the book meanwhile.
   */
  async reindex(book: BookInfo, parts: readonly Part[], origin: Pick<BookIndex, 'from' | 'by' | 'left'>): Promise<void> {
    const old: Past = { chapters: book.chapters, index: { ...book.index } }, older = this.past.get(book.id);
    delete old.index.progress;
    delete old.index.error;
    const index: BookIndex = { ...origin, edition: Math.max(old.index.edition, older?.index.edition ?? 0) + 1, undo: true };
    const next = { id: book.id, index }, chapters = parts.map(chapterOf);
    for (const kind of ['text', 'scenes'] as const) await mkdir(this.file(next, kind), { recursive: true });
    const known = new Map<string, number>();
    for (const n of book.chapters.keys()) if (book.chapters[n].scenes.length) known.set(JSON.stringify(await this.lines(book, n)), n);
    await Promise.all(parts.map(async ({ lines }, n) => {
      const text = JSON.stringify(lines), same = known.get(text);
      await save(this.file(next, 'text', n), text);
      if (same === undefined) return;
      const scenes = (await this.scenes(book, same)).map((scene, i): Scene => ({ ...scene, chapter: n, id: `c${n + 1}s${i + 1}` }));
      await save(this.file(next, 'scenes', n), JSON.stringify(scenes));
      const { status, voiced, notice, error, hand } = book.chapters[same];
      Object.assign(chapters[n], { status, voiced, scenes: scenes.map(scene => scene.id), ...(notice && { notice }), ...(error && { error }), ...(hand && { hand }) });
    }));
    // Someone deleted it in the meantime.
    if (!this.books.has(book.id)) return rm(this.at(book), { recursive: true, force: true });
    this.turn(book, { chapters, index }, old);
    await this.flush(book);
    if (older) await this.forget(book, older);
  }

  /** Back to the index the book had before, and to this one if it is asked for again. */
  async undoIndex(book: BookInfo): Promise<boolean> {
    const past = this.past.get(book.id);
    if (!past) return false;
    const now: Past = { chapters: book.chapters, index: { ...book.index } };
    delete now.index.progress;
    delete now.index.error;
    this.turn(book, { chapters: past.chapters, index: { ...past.index, undo: true } }, now);
    // Chapters directed again since then took their old recordings with them.
    for (const [n, chapter] of book.chapters.entries()) {
      if (!chapter.voiced) continue;
      const scenes = await this.scenes(book, n), lost = scenes.filter(scene => scene.audio && !this.audio(book, scene.audio.file));
      for (const scene of lost) delete scene.audio;
      if (lost.length) await this.saveScenes(book, n, scenes);
    }
    await this.flush(book);
    return true;
  }

  private turn(book: BookInfo, to: Past, from: Past): void {
    // Whoever has a chapter open knows by this number that it is another one.
    const edition = Math.max(0, ...to.chapters.map(c => c.edition), ...from.chapters.map(c => c.edition)) + 1;
    for (const chapter of to.chapters) chapter.edition = edition;
    Object.assign(book, to, { words: wordsOf(to.chapters) });
    this.past.set(book.id, from);
    this.touch(book);
  }

  /** Deletes an index nobody can go back to, and the recordings only it used. */
  private async forget(book: BookInfo, gone: Past): Promise<void> {
    const used = new Set<string>();
    for (const { chapters, index } of [book, this.past.get(book.id)!]) {
      for (const [n, chapter] of chapters.entries()) {
        if (chapter.scenes.length) for (const { audio } of await read<Scene[]>(this.file({ id: book.id, index }, 'scenes', n), [])) if (audio) used.add(audio.file);
      }
    }
    await this.dropAudio(book, (await readdir(this.at(book, 'audio')).catch(() => [])).filter(name => !used.has(name)));
    for (const kind of ['text', 'scenes'] as const) await rm(this.file({ id: book.id, index: gone.index }, kind), { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }).catch(() => undefined);
  }

  async scenes(book: BookInfo, chapter: number): Promise<Scene[]> {
    const held = this.live.get(`${book.id}/${chapter}`), file = this.file(book, 'scenes', chapter);
    if (held) return held;
    // What has just been saved may still be on its way.
    await this.writes.get(file);
    return read<Scene[]>(file, []);
  }

  /** The chapters with a scene like that. */
  async chaptersWith(book: BookInfo, like: (scene: Scene) => boolean): Promise<number[]> {
    const found: number[] = [];
    for (const n of book.chapters.keys()) if (book.chapters[n].scenes.length && (await this.scenes(book, n)).some(like)) found.push(n);
    return found;
  }

  saveScenes(book: BookInfo, chapter: number, scenes: Scene[]): Promise<void> {
    if (!this.books.has(book.id)) return Promise.resolve();
    const info = book.chapters[chapter];
    info.scenes = scenes.map(scene => scene.id);
    info.voiced = scenes.filter(scene => scene.audio).length;
    info.edition++;
    this.touch(book);
    return this.write(this.file(book, 'scenes', chapter), JSON.stringify(scenes));
  }

  /** While a chapter is being produced its scenes live in memory, so that two tasks can work on them. */
  hold(book: BookInfo, chapter: number, scenes: Scene[] | null): void {
    if (scenes) this.live.set(`${book.id}/${chapter}`, scenes);
    else this.live.delete(`${book.id}/${chapter}`);
  }

  async setCover(book: BookInfo, from: 'book' | 'stage', type: string, bytes: Uint8Array): Promise<boolean> {
    const extension = IMAGE_TYPES[type];
    if (!extension) return false;
    const old = this.cover(book);
    const file = this.at(book, `cover.${extension}`);
    await save(file, bytes);
    if (old && old !== file) await rm(old, { force: true });
    book.cover = { from, version: (book.cover?.version ?? 0) + 1 };
    this.touch(book);
    return true;
  }

  cover(book: BookInfo): string | null {
    return Object.values(IMAGE_TYPES).map(extension => this.at(book, `cover.${extension}`)).find(existsSync) ?? null;
  }

  audio(book: BookInfo, name: string): string | null {
    if (!/^[a-z0-9-]+\.(?:m4a|wav)$/.test(name)) return null;
    const file = this.at(book, 'audio', name);
    return existsSync(file) ? file : null;
  }

  /** A new name for every recording, so browsers never play an old one from their cache. */
  audioTarget(book: BookInfo, scene: Scene): string {
    return this.at(book, 'audio', `${scene.id}-${randomBytes(3).toString('hex')}`);
  }

  async dropAudio(book: BookInfo, names: readonly string[]): Promise<void> {
    for (const name of names) {
      const file = this.audio(book, name);
      // The player may still have it open; a leftover file does no harm.
      if (file) await rm(file, { force: true }).catch(() => undefined);
    }
  }
}
