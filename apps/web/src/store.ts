/** What the server knows, kept up to date by its events. */
import {
  summarize, type AppState, type BookInfo, type BookSummary, type ChapterInfo, type Director, type LibraryEvent, type ProviderId, type PublicBook, type Scene, type SessionInfo, type Settings, type Version,
} from '@nv/core';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { api, NotThere, onSignedOut, SignedOut, type Designs } from './api.ts';
import { keep } from './keep.ts';
import type { Choice, Option } from './versions.ts';

export interface Notice {
  id: number;
  text: string;
  tone: 'error' | 'info';
}

interface Store {
  /** Nothing until the server says who this is. */
  session: SessionInfo | null;
  app: AppState | null;
  /** Those of whoever is looking, and their versions of the books of others. */
  books: BookSummary[] | null;
  open: Record<string, BookInfo | undefined>;
  /** Those that the server says are not there, or not for whoever is looking. */
  gone: Record<string, boolean | undefined>;
  published: PublicBook[] | null;
  /** What each one has directed of a public book. */
  versions: Record<string, Version[] | undefined>;
  online: boolean;
  notices: Notice[];
}

const NOTHING = { app: null, books: null, open: {}, gone: {}, published: null, versions: {} } satisfies Partial<Store>;
export const useStore = create<Store>(() => ({ session: null, ...NOTHING, online: true, notices: [] }));
const { setState, getState } = useStore;

let notices = 0;
export function say(text: string, tone: Notice['tone'] = 'info'): void {
  const id = ++notices;
  setState(s => ({ notices: [...s.notices.slice(-2), { id, text, tone }] }));
  setTimeout(() => dismiss(id), tone === 'error' ? 9000 : 4500);
}
export const dismiss = (id: number): void => setState(s => ({ notices: s.notices.filter(n => n.id !== id) }));

/** Runs something that may fail and tells the reader if it does. */
export async function attempt<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    return await work;
  } catch (error) {
    if (!(error instanceof SignedOut)) say(error instanceof Error ? error.message : String(error), 'error');
    return undefined;
  }
}

/** Someone came in, or left: nothing of what was on the page is theirs. */
export function come(session: SessionInfo): void {
  const before = getState().session;
  setState({ session, online: true, ...(before && before.user !== session.user ? NOTHING : {}) });
}
onSignedOut(() => void knock());

/** Asks who this is until the server answers. */
export async function knock(): Promise<void> {
  try {
    come(await api.session());
  } catch {
    setState({ online: false });
    setTimeout(() => void knock(), 1500);
  }
}

/** Takes in a book as the server sees it now. */
export function receive(news: BookInfo): void {
  setState(s => {
    const book = keep(s.open[news.id], news);
    const summary = summarize(book), books = s.books ?? [], known = books.some(b => b.id === book.id);
    return {
      open: { ...s.open, [book.id]: book }, gone: { ...s.gone, [book.id]: false },
      books: book.guest ? s.books : s.books && (known ? books.map(b => (b.id === book.id ? summary : b)) : [summary, ...books]),
    };
  });
}

/** What was just made, changed or thrown away, before the server tells everyone. */
export function shelve<K extends keyof Designs>(id: string, kind: K, what: string, design: Designs[K] | null): void {
  const book = getState().open[id];
  if (!book?.bible) return;
  const shelf = book.bible[kind] as Designs[K][], at = shelf.findIndex(d => d.id === what);
  receive({ ...book, bible: { ...book.bible, [kind]: !design ? shelf.filter(d => d.id !== what) : at === -1 ? [...shelf, design] : shelf.with(at, design) } });
}

export function forget(id: string): void {
  setState(s => ({ books: s.books?.filter(b => b.id !== id) ?? null, open: { ...s.open, [id]: undefined }, gone: { ...s.gone, [id]: true } }));
}

const refresh = async (): Promise<void> => {
  const [app, books] = await Promise.all([api.state(), api.books()]);
  setState({ app, books });
  // What was open may have changed while we were not listening.
  for (const id of Object.keys(getState().open)) if (books.some(b => b.id === id)) receive(await api.book(id));
};

let events: EventSource | null = null;
/**
 * A browser opens at most six connections with a server, and listening takes one of them. A page that nobody
 * sees gives its own back, or the seventh one would wait for ever, and it catches up when it is seen again.
 */
export function connect(): () => void {
  const follow = (): void => (document.hidden ? rest() : listen());
  document.addEventListener('visibilitychange', follow);
  // The browser keeps the pages that were left for a while, with everything they had open.
  window.addEventListener('pagehide', rest);
  window.addEventListener('pageshow', follow);
  if (document.hidden) void attempt(refresh());
  else listen();
  return () => {
    document.removeEventListener('visibilitychange', follow);
    window.removeEventListener('pagehide', rest);
    window.removeEventListener('pageshow', follow);
    rest();
  };
}

function rest(): void {
  events?.close();
  events = null;
}

function listen(): void {
  if (events) return;
  events = new EventSource('/api/events');
  events.addEventListener('hello', () => {
    setState({ online: true });
    void attempt(refresh());
  });
  events.onmessage = message => {
    const event = JSON.parse(message.data as string) as LibraryEvent;
    if (event.type === 'removed') forget(event.id);
    else if (event.type === 'settings') adopt(event.settings);
    else if (getState().open[event.book.id] || getState().books) receive(event.book);
  };
  events.onerror = () => {
    setState({ online: false });
    // Some browsers give up at the first refusal, and the server may only be starting again.
    if (events?.readyState !== EventSource.CLOSED) return;
    rest();
    setTimeout(async () => {
      // The refusal may be for whoever is looking, and then this stops here.
      const session = await api.session().catch(() => null);
      if (session) come(session);
      if (!document.hidden && !isOut(getState().session)) listen();
    }, 1500);
  };
}

/** Whether the way in is what has to be shown. */
export const isOut = (session: SessionInfo | null): boolean => Boolean(session?.required && !session.user);

export const refreshState = async (): Promise<void> => {
  const app = await attempt(api.state());
  if (app) setState({ app });
};

function adopt(settings: Settings): void {
  const own = (s: Settings | undefined): string => JSON.stringify(s?.custom), changed = own(getState().app?.settings) !== own(settings);
  setState(s => ({ app: s.app && { ...s.app, settings } }));
  // Only the server knows whether a new service answers.
  if (changed) void refreshState();
}

export async function saveSettings(change: Partial<Settings>): Promise<void> {
  const settings = await attempt(api.settings(change));
  if (settings) adopt(settings);
}

/** Resolves to what is wrong with it, or to nothing. */
export async function saveKey(provider: ProviderId, key: string | null): Promise<string> {
  try {
    await api.setKey(provider, key);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  await refreshState();
  return '';
}

/** Resolves to the settings with it, or to nothing if something has to be corrected. */
export async function saveProvider(provider: Parameters<typeof api.setProvider>[0]): Promise<Settings | undefined> {
  const settings = await attempt(api.setProvider(provider));
  if (settings) adopt(settings);
  return settings;
}

export async function removeProvider(id: string): Promise<void> {
  const settings = await attempt(api.removeProvider(id));
  if (settings) adopt(settings);
}

/** A book with everything it has; `null` when it does not exist. */
export function useBook(id: string | undefined): BookInfo | null | undefined {
  const book = useStore(s => (id ? s.open[id] : undefined)), gone = useStore(s => Boolean(id && s.gone[id])), here = Boolean(book);
  useEffect(() => {
    if (!id || here || gone) return;
    let timer = 0, wanted = true;
    const ask = (): void => void api.book(id).then(receive, error => {
      if (error instanceof NotThere) forget(id);
      else if (wanted) timer = window.setTimeout(ask, 3000);
    });
    ask();
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [id, here, gone]);
  return book ?? (gone ? null : undefined);
}

/** What everyone has published. */
export function usePublished(): PublicBook[] | null {
  const books = useStore(s => s.published), user = useStore(s => s.session?.user);
  useEffect(() => {
    const ask = (): void => { if (!document.hidden) void api.publicBooks().then(published => setState({ published }), () => undefined); };
    ask();
    const timer = setInterval(ask, 60_000);
    document.addEventListener('visibilitychange', ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [user]);
  return books;
}

/**
 * What each one has directed of a public book. The events only tell about the books of whoever is looking, so
 * this asks from time to time, and asks again for the books that have changed.
 */
export function useVersions(id: string | undefined): Version[] | undefined {
  const versions = useStore(s => (id ? s.versions[id] : undefined)), user = useStore(s => s.session?.user);
  useEffect(() => {
    if (!id) return;
    let timer = 0, here = true;
    const ask = async (): Promise<void> => {
      clearTimeout(timer);
      if (!document.hidden) {
        const found = await api.versions(id).catch((error: unknown) => (error instanceof NotThere ? null : undefined));
        if (!here) return;
        if (found !== undefined) catchUp(id, found ?? []);
      }
      timer = window.setTimeout(() => void ask(), getState().versions[id]?.some(v => v.busy) ? 8000 : 25_000);
    };
    const back = (): void => { if (!document.hidden) void ask(); };
    void ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      here = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [id, user]);
  return versions;
}

function catchUp(id: string, now: Version[]): void {
  const before = getState().versions[id] ?? [], { open } = getState();
  setState(s => ({ versions: { ...s.versions, [id]: now } }));
  // The book itself is not public any more.
  if (!now.length && open[id]?.guest) forget(id);
  for (const { id: old } of before) if (!now.some(v => v.id === old) && open[old]?.guest) forget(old);
  for (const { id: one, stamp } of now) if (open[one]?.guest && before.some(v => v.id === one && v.stamp !== stamp)) void api.book(one).then(receive, () => undefined);
}

/** The last chapters that were read: several pieces of a page want the same one, and so does the next page. */
const desk = new Map<string, Promise<Scene[]>>();
const ROOM = 30;

/** The scenes of a chapter as it is now: those of one of its takes or, without it, those that are watched by default. */
export function readChapter(book: string, chapter: number, info: Pick<ChapterInfo, 'edition' | 'take'>, take = info.take): Promise<Scene[]> {
  const key = [getState().session?.user, book, chapter, take, info.edition].join('/'), known = desk.get(key);
  if (known) return known;
  const asked = api.chapter(book, chapter, take === info.take ? undefined : take).then(content => content.scenes);
  desk.set(key, asked);
  asked.catch(() => desk.delete(key));
  if (desk.size > ROOM) desk.delete(desk.keys().next().value!);
  return asked;
}

/** The scenes of a chapter, asked for again whenever there is something new in it. */
export function useScenes(book: string, chapter: number, info: ChapterInfo | undefined, wanted = true, take = info?.take): Scene[] | null {
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const news = info?.scenes.length ? info.edition : null, usual = info?.take;
  useEffect(() => {
    if (!wanted || news === null) return;
    let here = true;
    void attempt(readChapter(book, chapter, { edition: news, take: usual! }, take)).then(found => here && found && setScenes(found));
    return () => { here = false; };
  }, [book, chapter, news, wanted, take, usual]);
  return scenes;
}

/** Takes in what the server answers about a chapter, before the news arrive. Resolves to whether it did what was asked. */
async function learn(book: string, chapter: number, asked: Promise<ChapterInfo>): Promise<boolean> {
  const info = await attempt(asked), open = getState().open[book];
  if (info && open) receive({ ...open, chapters: open.chapters.with(chapter, info) });
  return Boolean(info);
}

/** Which take of a chapter is watched: by whoever directed it and, if it is public, by everybody. */
export const chooseTake = (book: string, chapter: number, take: number): Promise<boolean> => learn(book, chapter, api.chooseTake(book, chapter, take));

/** Directs a chapter in another take. The ones that it has stay. */
export const directAgain = (book: string, chapter: number, director?: Partial<Director>): Promise<boolean> => learn(book, chapter, api.direct(book, chapter, true, director));

/* What the reader did last, kept in the browser. */

export interface Bookmark {
  chapter: number;
  scene: number;
  beat: number;
  at: number;
  /** Which version it was, unless it is the one of the book itself, and which take of the chapter. */
  version?: string;
  take?: number;
  /** What was being said, which is in every version. */
  line?: number;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};

export const bookmarks = {
  get: (id: string): Bookmark | null => read<Bookmark | null>(`nv:mark:${id}`, null),
  set: (id: string, mark: Omit<Bookmark, 'at'>): void => localStorage.setItem(`nv:mark:${id}`, JSON.stringify({ ...mark, at: Date.now() })),
  last: (): string | null => {
    const marks = Object.keys(localStorage).filter(key => key.startsWith('nv:mark:')).map(key => ({ id: key.slice(8), at: read<Bookmark | null>(key, null)?.at ?? 0 }));
    return marks.sort((a, b) => b.at - a.at)[0]?.id ?? null;
  },
};

/** The versions that the reader prefers, by the book. */
export const useChoices = create<Record<string, Choice | undefined>>(() => read<Record<string, Choice>>('nv:versions', {}));
useChoices.subscribe(choices => localStorage.setItem('nv:versions', JSON.stringify(choices)));

/** For one chapter or, without it, for the whole book, and then what was chosen for each chapter does not count. */
export function prefer(book: string, version: string, chapter?: number): void {
  useChoices.setState(all => ({ [book]: chapter === undefined ? { all: version } : { ...all[book], chapters: { ...all[book]?.chapters, [chapter]: version } } }));
}

/** Another way of watching a chapter from now on. Which of their own takes is watched is not only up to this browser. */
export function watchAs(book: string, { key, version, take }: Option, chapter: number): void {
  prefer(book, version.mine ? version.id : key, chapter);
  if (version.mine && take) void chooseTake(version.id, chapter, take.id);
}

export interface Preferences {
  volume: number;
  ambience: number;
  rate: number;
  size: number;
  /** Read aloud with the voice of the browser when nothing was recorded. */
  speak: boolean;
}

export const usePreferences = create<Preferences>(() => ({ volume: 1, ambience: 0.6, rate: 1, size: 1, speak: true, ...read<Partial<Preferences>>('nv:preferences', {}) }));
usePreferences.subscribe(preferences => localStorage.setItem('nv:preferences', JSON.stringify(preferences)));
