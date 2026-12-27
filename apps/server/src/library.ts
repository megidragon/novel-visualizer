/**
 * The books on disk.
 *
 *   library/<id>/book.json        title, chapters, bible, progress
 *   library/<id>/text/001.json    the lines of a chapter
 *   library/<id>/scenes/001.json  its direction
 *   library/<id>/audio/…          one recording per scene
 *   library/<id>/cover.*          from the book, or taken from the stage
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { countWords, slugify, summarize, toLines, type BookFormat, type BookInfo, type BookSummary, type LibraryEvent, type Line, type Scene } from '@nv/core';
import { read, save } from './disk.ts';
import type { RawBook } from './readers/index.ts';

const page = (chapter: number): string => `${String(chapter + 1).padStart(3, '0')}.json`;

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export class Library {
  readonly folder: string;
  private readonly books = new Map<string, BookInfo>();
  private readonly listeners = new Set<(event: LibraryEvent) => void>();
  private readonly pending = new Map<string, NodeJS.Timeout>();
  /** Writes of the same file wait for each other. */
  private readonly writes = new Map<string, Promise<void>>();
  /** Scenes of the chapters being produced right now, shared by whoever works on them. */
  private readonly live = new Map<string, Scene[]>();

  private constructor(folder: string) {
    this.folder = folder;
  }

  static async open(folder: string): Promise<Library> {
    await mkdir(folder, { recursive: true });
    const library = new Library(folder);
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const book = await read<BookInfo | null>(path.join(folder, entry.name, 'book.json'), null);
      if (book?.id !== entry.name || !Array.isArray(book.chapters)) continue;
      // Whatever was half done when the program closed starts over.
      book.surveying = false;
      for (const chapter of book.chapters) {
        delete chapter.progress;
        chapter.edition ??= 0;
        if (chapter.status === 'voicing') chapter.status = 'ready';
        else if (chapter.status === 'queued') chapter.status = chapter.scenes.length ? 'ready' : 'idle';
        else if (chapter.status === 'directing') Object.assign(chapter, { status: 'idle', scenes: [], voiced: 0 });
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

  add(raw: RawBook, format: BookFormat): Promise<BookInfo> {
    const chapters = raw.chapters.map(chapter => ({ title: chapter.title, lines: toLines(chapter.paragraphs) })).filter(chapter => chapter.lines.some(line => line.kind !== 'b'));
    return this.addLines({ ...raw, chapters }, format);
  }

  async addLines(raw: Omit<RawBook, 'chapters'> & { chapters: { title: string; lines: Line[] }[] }, format: BookFormat): Promise<BookInfo> {
    const { chapters } = raw;
    const name = slugify(raw.title).slice(0, 40).replace(/-+$/, '') || 'libro';
    let id: string;
    do id = `${name}-${randomBytes(2).toString('hex')}`; while (this.books.has(id));
    const book: BookInfo = {
      id, title: raw.title, author: raw.author, language: raw.language, format, createdAt: new Date().toISOString(),
      words: 0, cover: null, bible: null, narrator: 'low', usage: { calls: 0, input: 0, output: 0 },
      chapters: chapters.map(({ title, lines }) => ({ title, lines: lines.length, words: lines.reduce((sum, line) => sum + countWords(line.text), 0), status: 'idle', scenes: [], edition: 0, voiced: 0 })),
    };
    book.words = book.chapters.reduce((sum, chapter) => sum + chapter.words, 0);
    for (const folder of ['text', 'scenes', 'audio']) await mkdir(this.at(book, folder), { recursive: true });
    await Promise.all(chapters.map(({ lines }, i) => save(this.at(book, 'text', page(i)), JSON.stringify(lines))));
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
    return this.write(this.at(book, 'book.json'), JSON.stringify(book, null, 1));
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

  lines(book: BookInfo, chapter: number): Promise<Line[]> {
    return read<Line[]>(this.at(book, 'text', page(chapter)), []);
  }

  async scenes(book: BookInfo, chapter: number): Promise<Scene[]> {
    return this.live.get(`${book.id}/${chapter}`) ?? (await read<Scene[]>(this.at(book, 'scenes', page(chapter)), []));
  }

  saveScenes(book: BookInfo, chapter: number, scenes: Scene[]): Promise<void> {
    if (!this.books.has(book.id)) return Promise.resolve();
    const info = book.chapters[chapter];
    info.scenes = scenes.map(scene => scene.id);
    info.voiced = scenes.filter(scene => scene.audio).length;
    info.edition++;
    this.touch(book);
    return this.write(this.at(book, 'scenes', page(chapter)), JSON.stringify(scenes));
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
