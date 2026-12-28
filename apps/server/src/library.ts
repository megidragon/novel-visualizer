/**
 * The books on disk.
 *
 *   library/<id>/book.json        title, chapters, bible, progress
 *   library/<id>/source.json      every line of the file, to make another index
 *   library/<id>/text/001.json    the lines of a chapter
 *   library/<id>/scenes/001.json  its direction, and in 001.2.json, 001.3.json… the other ways in which it was directed
 *   library/<id>/text-2/…         the same for another index: the one before is kept, to go back to it
 *   library/<id>/audio/…          one recording per scene
 *   library/<id>/cover.*          from the book, or taken from the stage
 *   library/<id>/own-cover.*      the one its owner chose
 *   library/<id>/versions/<who>/  what another user has directed of it: version.json, scenes/ and audio/
 *
 * A version is a book like any other, with its own people, scenes and voices, but its text is the one of the
 * original. Its scenes are saved by what the chapter says and not by its number, so that they find their chapter
 * again when the original gets another index.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { countWords, rightHeights, slugify, summarize, toLines, type BookFormat, type BookIndex, type BookInfo, type BookSummary, type ChapterInfo, type Cover, type LibraryEvent, type Line, type Scene, type Take } from '@nv/core';
import { sourceFromParts, sourceOf, type Part, type SourceLine } from './direct/contents.ts';
import { read, save } from './disk.ts';
import type { RawBook } from './readers/index.ts';

const page = (chapter: number): string => String(chapter + 1).padStart(3, '0');
/** The first take is saved where the only one was before there could be more. */
const sheet = (name: string, take = 1): string => `${name}${take > 1 ? `.${take}` : ''}.json`;

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

const PRINTED = 'cover', OWN = 'own-cover';

/** An index with everything that hangs from it. */
type Past = Pick<BookInfo, 'chapters' | 'index'>;

/** What is saved of a version. The rest comes from its original. */
type SavedVersion = Pick<BookInfo, 'id' | 'createdAt' | 'published' | 'bible' | 'narrator' | 'director' | 'usage'> & {
  owner: string;
  /** Of the index of the original when it was saved. */
  edition: number;
  kept: Kept[];
  /** Chapters that the index of now does not have. */
  spare: Kept[];
}
interface Kept {
  /** What the chapter says, in short, and something to tell apart those that say the same. */
  key: string;
  n: number;
  info: ChapterInfo;
}

const digest = (lines: readonly Line[]): string => createHash('sha256').update(JSON.stringify(lines)).digest('hex').slice(0, 24);
const blank = ({ title, lines, words }: Pick<ChapterInfo, 'title' | 'lines' | 'words'>): ChapterInfo => ({ title, lines, words, status: 'idle', takes: [], take: 0, scenes: [], edition: 0, voiced: 0 });
/** Scenes are called by their place. */
const names = (chapter: number, scenes: number): string[] => Array.from({ length: scenes }, (_, i) => `c${chapter + 1}s${i + 1}`);
/** What a version takes from its original. */
const facts = ({ title, author, language, format, words, cover, index }: BookInfo): Partial<BookInfo> => ({ title, author, language, format, words, cover, index: { from: index.from, edition: index.edition } });

/** Whatever was half done when the program closed starts over. */
function rest(chapter: ChapterInfo): void {
  delete chapter.progress;
  chapter.edition ??= 0;
  // Books from before a chapter could be directed in more than one way.
  chapter.takes ??= chapter.scenes.length && chapter.status !== 'directing' && chapter.status !== 'error' ? [{ id: 1, at: null, by: null, scenes: chapter.scenes.length, voiced: chapter.voiced, ...(chapter.hand && { hand: true }) }] : [];
  chapter.take ??= chapter.takes.length;
  if (chapter.status === 'voicing') chapter.status = 'ready';
  else if (chapter.status === 'queued') chapter.status = chapter.scenes.length ? 'ready' : 'idle';
  else if (chapter.status === 'directing') Object.assign(chapter, chapter.takes.length ? { status: 'ready' } : { status: 'idle', scenes: [], voiced: 0 });
}

const chapterOf = ({ title, lines }: Part): ChapterInfo => blank({ title, lines: lines.length, words: lines.reduce((sum, line) => sum + countWords(line.text), 0) });
const wordsOf = (chapters: readonly ChapterInfo[]): number => chapters.reduce((sum, chapter) => sum + chapter.words, 0);

export class Library {
  readonly folder: string;
  private readonly books = new Map<string, BookInfo>();
  private readonly listeners = new Set<(event: LibraryEvent, owner: string | null) => void>();
  private readonly pending = new Map<string, NodeJS.Timeout>();
  /** Writes of the same file wait for each other. */
  private readonly writes = new Map<string, Promise<void>>();
  /** Scenes of the chapters being produced right now, shared by whoever works on them. */
  private readonly live = new Map<string, Scene[]>();
  /** The index each book had before. */
  private readonly past = new Map<string, Past>();
  /** Under which name each chapter of a version is saved. */
  private readonly keys = new WeakMap<ChapterInfo, string>();
  private readonly spare = new Map<string, Kept[]>();
  /** Another number whenever a book changes, and never the ones of the last time this was running. */
  private readonly stamps = new Map<string, number>();
  private last = Date.now();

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
      book.director = book.director ? { ...book.director, context: book.director.context ?? null } : null;
      book.owner ??= null;
      book.published ??= null;
      delete book.index.progress;
      // Books from before anybody noticed that some models answer in metres.
      rightHeights(book.bible?.characters ?? []);
      book.surveying = false;
      delete book.agent;
      book.chapters.forEach(rest);
      library.books.set(book.id, book);
      await library.openVersions(book);
    }
    return library;
  }

  /** The listener is also told whose it is. */
  listen(listener: (event: LibraryEvent, owner: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tells the open windows of its owner. */
  emit(event: LibraryEvent, owner: string | null): void {
    for (const listener of this.listeners) listener(event, owner);
  }

  /** Every book and every version, the newest first. */
  all(): BookInfo[] {
    return [...this.books.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** The books, without the versions. */
  list(): BookSummary[] {
    return this.all().filter(book => !book.of).map(summarize);
  }

  get(id: string): BookInfo | undefined {
    return this.books.get(id);
  }

  private at({ id, of }: Pick<BookInfo, 'id' | 'of'>, ...parts: string[]): string {
    return path.join(this.folder, ...(of ? [of.id, 'versions', id.slice(of.id.length + 1)] : [id]), ...parts);
  }

  stamp(book: BookInfo): number {
    return this.stamps.get(book.id) ?? this.last;
  }

  /* ---- Versions ---------------------------------------------------- */

  /** The book a version comes from, or the book itself. */
  original(book: BookInfo): BookInfo {
    return (book.of && this.books.get(book.of.id)) ?? book;
  }

  versions(book: BookInfo): BookInfo[] {
    return [...this.books.values()].filter(other => other.of?.id === book.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private async openVersions(book: BookInfo): Promise<void> {
    for (const name of await readdir(this.at(book, 'versions')).catch(() => [])) {
      const saved = await read<SavedVersion | null>(this.at(book, 'versions', name, 'version.json'), null);
      if (saved?.id !== `${book.id}~${name}` || !Array.isArray(saved.kept)) continue;
      const { kept, spare = [], edition, ...own } = saved;
      const version = { ...facts(book), ...own, of: { id: book.id, owner: book.owner }, chapters: book.chapters.map(blank) } as BookInfo;
      rightHeights(version.bible?.characters ?? []);
      this.books.set(version.id, version);
      for (const entry of [...kept, ...spare]) rest(entry.info);
      if (edition === book.index.edition) {
        for (const entry of kept) this.place(version, entry.n, entry);
        this.spare.set(version.id, spare);
      } else {
        this.spare.set(version.id, [...kept, ...spare]);
        await this.adapt(book, [version]);
      }
    }
  }

  async addVersion(book: BookInfo, owner: string): Promise<BookInfo> {
    let id: string;
    do id = `${book.id}~${slugify(owner).slice(0, 24).replace(/-+$/, '') || 'version'}-${randomBytes(2).toString('hex')}`; while (this.books.has(id));
    const now = new Date().toISOString();
    const version = {
      ...facts(book), id, owner, createdAt: now, published: now, of: { id: book.id, owner: book.owner }, director: null, narrator: book.narrator,
      bible: structuredClone(book.bible), usage: { calls: 0, input: 0, output: 0 }, chapters: book.chapters.map(blank),
    } as BookInfo;
    for (const folder of ['scenes', 'audio']) await mkdir(this.at(version, folder), { recursive: true });
    this.books.set(id, version);
    await this.flush(version);
    this.emit({ type: 'book', book: version }, owner);
    return version;
  }

  private place(version: BookInfo, n: number, { key, info }: Kept): void {
    const chapter: ChapterInfo = { ...info, ...(({ title, lines, words }) => ({ title, lines, words }))(version.chapters[n]), scenes: names(n, info.scenes.length) };
    version.chapters[n] = chapter;
    this.keys.set(chapter, key);
  }

  private keptIn(version: BookInfo): Kept[] {
    return version.chapters.flatMap((info, n) => {
      const key = this.keys.get(info);
      return key && (info.scenes.length || info.status !== 'idle') ? [{ key, n, info }] : [];
    });
  }

  /** The original has other chapters: what was directed goes with the text it had, wherever it is now. */
  private async adapt(book: BookInfo, versions = this.versions(book)): Promise<void> {
    if (!versions.length) return;
    const said: string[] = [];
    for (const n of book.chapters.keys()) said.push(digest(await this.lines(book, n)));
    for (const version of versions) {
      const kept = [...this.keptIn(version), ...(this.spare.get(version.id) ?? [])], free = new Map<string, number[]>();
      said.forEach((key, n) => free.set(key, [...(free.get(key) ?? []), n]));
      const edition = Math.max(0, ...version.chapters.map(c => c.edition), ...kept.map(k => k.info.edition)) + 1;
      Object.assign(version, facts(book), { chapters: book.chapters.map(blank) });
      this.spare.set(version.id, kept.filter(entry => {
        const n = free.get(entry.key.split('-')[0])?.shift();
        if (n !== undefined) this.place(version, n, entry);
        return n === undefined;
      }));
      for (const chapter of version.chapters) chapter.edition = edition;
      this.touch(version);
    }
  }

  /** Before directing a chapter of a version: where it will be saved, and whoever has turned up in the original since. */
  async prepare(version: BookInfo, chapter: number): Promise<void> {
    const info = version.chapters[chapter], book = this.original(version);
    if (!this.keys.has(info)) this.keys.set(info, `${digest(await this.lines(version, chapter))}-${randomBytes(2).toString('hex')}`);
    if (!version.bible) version.bible = structuredClone(book.bible);
    else if (book.bible) for (const kind of ['characters', 'places', 'builds'] as const) {
      const own: { id: string }[] = version.bible[kind];
      for (const design of book.bible[kind]) if (!own.some(known => known.id === design.id)) own.push(structuredClone(design));
    }
  }

  /* ---- Takes -------------------------------------------------------- */

  /** The number of the next one. */
  nextTake({ takes }: ChapterInfo): number {
    return Math.max(0, ...takes.map(take => take.id)) + 1;
  }

  /** A chapter has been directed to the end: it is one more way of watching it, and the one that is watched from now on. */
  keep(book: BookInfo, chapter: number, take: Take): void {
    const info = book.chapters[chapter];
    info.takes = [...info.takes.filter(({ id }) => id !== take.id), take];
    this.choose(book, chapter, take.id);
  }

  /** Which one is watched. */
  choose(book: BookInfo, chapter: number, id: number): boolean {
    const info = book.chapters[chapter], take = info.takes.find(other => other.id === id);
    if (!take) return false;
    Object.assign(info, { take: id, scenes: names(chapter, take.scenes), voiced: take.voiced });
    if (take.hand) info.hand = true;
    else delete info.hand;
    if (take.notice) info.notice = take.notice;
    else delete info.notice;
    info.edition++;
    this.touch(book);
    return true;
  }

  /** Deletes one, and the chapter is left as if nobody had directed it when it was the only one. */
  async dropTake(book: BookInfo, chapter: number, id: number): Promise<void> {
    const info = book.chapters[chapter], file = this.file(book, 'scenes', chapter, id);
    let audio: string[] = [];
    // The next one may have the same number, and it has to wait until this one is not there.
    const erased = this.inTurn(file, async () => {
      audio = (await read<Scene[]>(file, [])).flatMap(scene => scene.audio?.file ?? []);
      await rm(file, { force: true });
    });
    info.takes = info.takes.filter(take => take.id !== id);
    const last = info.takes.at(-1);
    if (!last) book.chapters[chapter] = { ...blank(info), edition: info.edition + 1 };
    else if (info.take === id) this.choose(book, chapter, last.id);
    this.touch(book);
    await erased;
    await this.dropAudio(book, audio);
  }

  /** Whoever narrates is another: the takes that are not being watched will be recorded again if someone chooses them. */
  async silence(book: BookInfo, chapter: number): Promise<void> {
    const { take, takes } = book.chapters[chapter];
    for (const { id, voiced } of takes) {
      if (id === take || !voiced) continue;
      const scenes = await this.scenes(book, chapter, id), files = scenes.flatMap(scene => scene.audio?.file ?? []);
      await this.saveScenes(book, chapter, scenes.map(({ audio: _, ...scene }) => scene), id);
      await this.dropAudio(book, files);
    }
  }

  /* ------------------------------------------------------------------ */

  async add(raw: RawBook, format: BookFormat, owner: string | null = null): Promise<BookInfo> {
    const chapters = raw.chapters.map(chapter => ({ title: chapter.title, lines: toLines(chapter.paragraphs) })).filter(chapter => chapter.lines.some(line => line.kind !== 'b'));
    return this.addLines({ ...raw, chapters }, format, sourceOf(raw.blocks), owner);
  }

  async addLines(raw: Pick<RawBook, 'title' | 'author' | 'language' | 'cover' | 'index'> & { chapters: Part[] }, format: BookFormat, source?: SourceLine[], owner: string | null = null): Promise<BookInfo> {
    const { chapters } = raw;
    const name = slugify(raw.title).slice(0, 40).replace(/-+$/, '') || 'libro';
    let id: string;
    do id = `${name}-${randomBytes(2).toString('hex')}`; while (this.books.has(id));
    const book: BookInfo = {
      id, title: raw.title, author: raw.author, language: raw.language, format, createdAt: new Date().toISOString(),
      words: 0, cover: null, bible: null, narrator: 'low', usage: { calls: 0, input: 0, output: 0 },
      chapters: chapters.map(chapterOf), index: { from: raw.index, edition: 0 }, director: null, owner, published: null,
    };
    book.words = wordsOf(book.chapters);
    for (const folder of ['text', 'scenes', 'audio']) await mkdir(this.at(book, folder), { recursive: true });
    await Promise.all(chapters.map(({ lines }, i) => save(this.file(book, 'text', i), JSON.stringify(lines))));
    if (source) await save(this.at(book, 'source.json'), JSON.stringify(source));
    this.books.set(id, book);
    if (raw.cover) await this.setCover(book, 'book', raw.cover.type, raw.cover.bytes);
    await this.flush(book);
    this.emit({ type: 'book', book }, owner);
    return book;
  }

  /** With all its versions. */
  async remove(book: BookInfo): Promise<void> {
    const gone = [book, ...this.versions(book)];
    for (const { id } of gone) {
      clearTimeout(this.pending.get(id));
      for (const map of [this.pending, this.books, this.past, this.spare, this.stamps]) map.delete(id);
      for (const key of this.live.keys()) if (key.startsWith(`${id}/`)) this.live.delete(key);
    }
    await Promise.all([...this.writes].filter(([file]) => file.startsWith(this.at(book) + path.sep)).map(([, writing]) => writing));
    await rm(this.at(book), { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
    for (const { id, owner } of gone) this.emit({ type: 'removed', id }, owner);
  }

  /** In a version, whether it can be seen while its original is public. */
  publish(book: BookInfo, on: boolean): void {
    book.published = on ? (book.published ?? new Date().toISOString()) : null;
    this.touch(book);
    // Its versions come and go with it.
    for (const version of this.versions(book)) this.emit(on ? { type: 'book', book: version } : { type: 'removed', id: version.id }, version.owner);
  }

  /** Call after changing anything of a book: it is saved and everyone is told, a few times per second at most. */
  touch(book: BookInfo): void {
    this.stamps.set(book.id, ++this.last);
    if (!book.of) for (const version of this.versions(book)) if (version.title !== book.title || version.author !== book.author || version.cover !== book.cover || version.of?.owner !== book.owner) {
      Object.assign(version, facts(book), { of: { id: book.id, owner: book.owner } });
      this.touch(version);
    }
    if (this.pending.has(book.id) || !this.books.has(book.id)) return;
    this.pending.set(book.id, setTimeout(() => {
      this.pending.delete(book.id);
      if (!this.books.has(book.id)) return;
      this.emit({ type: 'book', book }, book.owner);
      void this.flush(book);
    }, 220));
  }

  private inTurn(file: string, work: () => Promise<void>): Promise<void> {
    const previous = this.writes.get(file) ?? Promise.resolve();
    const next = previous.then(work).catch(error => console.error(`No se pudo guardar ${file}:`, error)).finally(() => {
      if (this.writes.get(file) === next) this.writes.delete(file);
    });
    this.writes.set(file, next);
    return next;
  }

  private write(file: string, data: string): Promise<void> {
    return this.inTurn(file, () => save(file, data));
  }

  private flush(book: BookInfo): Promise<void> {
    if (book.of) {
      const { id, createdAt, published, bible, narrator, director, usage, index } = book;
      const saved: SavedVersion = { id, createdAt, published, bible, narrator, director, usage, owner: book.owner!, edition: index.edition, kept: this.keptIn(book), spare: this.spare.get(id) ?? [] };
      return this.write(this.at(book, 'version.json'), JSON.stringify(saved, null, 1));
    }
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
  private file(book: Pick<BookInfo, 'id' | 'index'> & Partial<Pick<BookInfo, 'of' | 'chapters'>>, kind: 'text' | 'scenes', chapter?: number, take?: number): string {
    if (book.of && chapter !== undefined) return kind === 'text' ? this.file(this.books.get(book.of.id)!, kind, chapter) : this.at(book as BookInfo, 'scenes', sheet(this.keys.get(book.chapters![chapter]) ?? 'none', take));
    const { id, index } = book;
    return path.join(this.folder, id, index.edition ? `${kind}-${index.edition}` : kind, ...(chapter === undefined ? [] : [sheet(page(chapter), take)]));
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
      const { status, voiced, notice, error, take, takes, scenes, hand } = book.chapters[same];
      for (const id of takes.length ? takes.map(other => other.id) : [take]) {
        const found = (await this.scenes(book, same, id)).map((scene, i): Scene => ({ ...scene, chapter: n, id: `c${n + 1}s${i + 1}` }));
        await save(this.file(next, 'scenes', n, id), JSON.stringify(found));
      }
      Object.assign(chapters[n], { status, voiced, take, takes: structuredClone(takes), scenes: names(n, scenes.length), ...(notice && { notice }), ...(error && { error }), ...(hand && { hand }) });
    }));
    // Someone deleted it in the meantime.
    if (!this.books.has(book.id)) return rm(this.at(book), { recursive: true, force: true });
    this.turn(book, { chapters, index }, old);
    await this.flush(book);
    await this.adapt(book);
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
    for (const [n, { voiced, take, takes }] of book.chapters.entries()) {
      for (const other of takes.length ? takes : [{ id: take, voiced }]) {
        if (!other.voiced) continue;
        const scenes = await this.scenes(book, n, other.id), lost = scenes.filter(scene => scene.audio && !this.audio(book, scene.audio.file));
        for (const scene of lost) delete scene.audio;
        if (lost.length) await this.saveScenes(book, n, scenes, other.id);
      }
    }
    await this.flush(book);
    await this.adapt(book);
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
      for (const [n, { scenes, take, takes }] of chapters.entries()) {
        if (scenes.length) for (const id of takes.length ? takes.map(other => other.id) : [take]) for (const { audio } of await read<Scene[]>(this.file({ id: book.id, index }, 'scenes', n, id), [])) if (audio) used.add(audio.file);
      }
    }
    await this.dropAudio(book, (await readdir(this.at(book, 'audio')).catch(() => [])).filter(name => !used.has(name)));
    for (const kind of ['text', 'scenes'] as const) await rm(this.file({ id: book.id, index: gone.index }, kind), { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }).catch(() => undefined);
  }

  /** Of the take that is watched, or of another one. */
  async scenes(book: BookInfo, chapter: number, take = book.chapters[chapter].take || 1): Promise<Scene[]> {
    const live = this.live.get(`${book.id}/${chapter}/${take}`), file = this.file(book, 'scenes', chapter, take);
    if (live) return live;
    // What has just been saved may still be on its way.
    await this.writes.get(file);
    const scenes = await read<Scene[]>(file, []);
    // It may have been directed when it was another number.
    return book.of ? scenes.map((scene, i) => (scene.chapter === chapter ? scene : { ...scene, chapter, id: `c${chapter + 1}s${i + 1}` })) : scenes;
  }

  /** The chapters with a scene like that, in any of the ways in which they have been directed. */
  async chaptersWith(book: BookInfo, like: (scene: Scene) => boolean): Promise<number[]> {
    const found: number[] = [];
    for (const [n, { scenes, takes }] of book.chapters.entries()) {
      if (!scenes.length) continue;
      const all = await Promise.all((takes.length ? takes.map(take => take.id) : [undefined]).map(id => this.scenes(book, n, id)));
      if (all.flat().some(like)) found.push(n);
    }
    return found;
  }

  /** What is known of a chapter by whoever directs another: in a version, its own or else the original. */
  async told(book: BookInfo, chapter: number): Promise<Scene[]> {
    const own = await this.scenes(book, chapter);
    return own.length || !book.of ? own : this.scenes(this.original(book), chapter);
  }

  /** A take that is not finished is only seen when the chapter has no other. */
  saveScenes(book: BookInfo, chapter: number, scenes: Scene[], take = book.chapters[chapter].take || 1): Promise<void> {
    if (!this.books.has(book.id)) return Promise.resolve();
    const info = book.chapters[chapter], known = info.takes.find(({ id }) => id === take), now = { scenes: scenes.map(scene => scene.id), voiced: scenes.filter(scene => scene.audio).length };
    if (known) Object.assign(known, { scenes: scenes.length, voiced: now.voiced });
    if (!info.takes.length || take === info.take) Object.assign(info, now);
    if (known || !info.takes.length) info.edition++;
    this.touch(book);
    return this.write(this.file(book, 'scenes', chapter, take), JSON.stringify(scenes));
  }

  /** While a chapter is being produced its scenes live in memory, so that two tasks can work on them. */
  hold(book: BookInfo, chapter: number, take: number, scenes: Scene[] | null): void {
    const key = `${book.id}/${chapter}/${take}`;
    if (scenes) this.live.set(key, scenes);
    else this.live.delete(key);
  }

  async setCover(book: BookInfo, from: Cover['from'], type: string, bytes: Uint8Array): Promise<boolean> {
    const extension = IMAGE_TYPES[type], { cover } = book, was = cover?.from === 'own' ? cover.was : cover?.from;
    if (!extension) return false;
    const old = this.picture(book, from === 'own'), file = this.at(book, `${from === 'own' ? OWN : PRINTED}.${extension}`);
    await save(file, bytes);
    if (old && old !== file) await rm(old, { force: true });
    book.cover = { from, version: (cover?.version ?? 0) + 1, ...(from === 'own' && was && { was }) };
    this.touch(book);
    return true;
  }

  /** Back to the one it had before its owner chose another. */
  async dropCover(book: BookInfo): Promise<void> {
    const { cover } = book, own = this.picture(book, true);
    if (cover?.from !== 'own') return;
    book.cover = cover.was ? { from: cover.was, version: cover.version + 1 } : null;
    if (own) await rm(own, { force: true }).catch(() => undefined);
    this.touch(book);
  }

  private picture(book: BookInfo, own: boolean): string | null {
    return Object.values(IMAGE_TYPES).map(extension => this.at(book, `${own ? OWN : PRINTED}.${extension}`)).find(existsSync) ?? null;
  }

  cover(book: BookInfo): string | null {
    return this.picture(this.original(book), book.cover?.from === 'own');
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
