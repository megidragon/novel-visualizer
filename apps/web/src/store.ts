/** What the server knows, kept up to date by its events. */
import { summarize, type AppState, type BookInfo, type BookSummary, type ChapterInfo, type LibraryEvent, type Scene, type Settings } from '@nv/core';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { api } from './api.ts';

export interface Notice {
  id: number;
  text: string;
  tone: 'error' | 'info';
}

interface Store {
  app: AppState | null;
  books: BookSummary[] | null;
  open: Record<string, BookInfo | undefined>;
  online: boolean;
  notices: Notice[];
}

export const useStore = create<Store>(() => ({ app: null, books: null, open: {}, online: true, notices: [] }));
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
    say(error instanceof Error ? error.message : String(error), 'error');
    return undefined;
  }
}

/** Takes in a book as the server sees it now. */
export function receive(book: BookInfo): void {
  setState(s => {
    const summary = summarize(book), books = s.books ?? [], known = books.some(b => b.id === book.id);
    return { open: { ...s.open, [book.id]: book }, books: s.books && (known ? books.map(b => (b.id === book.id ? summary : b)) : [summary, ...books]) };
  });
}

function forget(id: string): void {
  setState(s => ({ books: s.books?.filter(b => b.id !== id) ?? null, open: { ...s.open, [id]: undefined } }));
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
export function connect(): void {
  const follow = (): void => (document.hidden ? rest() : listen());
  document.addEventListener('visibilitychange', follow);
  // The browser keeps the pages that were left for a while, with everything they had open.
  window.addEventListener('pagehide', rest);
  window.addEventListener('pageshow', follow);
  if (document.hidden) void attempt(refresh());
  else listen();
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
    setTimeout(() => { if (!document.hidden) listen(); }, 1500);
  };
}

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
  const book = useStore(s => (id ? s.open[id] : undefined));
  const missing = useStore(s => Boolean(id && s.books && !s.books.some(b => b.id === id)));
  useEffect(() => {
    if (id && !useStore.getState().open[id]) void api.book(id).then(receive, () => undefined);
  }, [id]);
  return book ?? (missing ? null : undefined);
}

/** The scenes of a chapter, asked for again whenever there is something new in it. */
export function useScenes(book: string, chapter: number, info: ChapterInfo | undefined, wanted = true): Scene[] | null {
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const news = info?.scenes.length ? info.edition : null;
  useEffect(() => {
    if (!wanted || news === null) return;
    let here = true;
    void attempt(api.chapter(book, chapter)).then(content => here && content && setScenes(content.scenes));
    return () => { here = false; };
  }, [book, chapter, news, wanted]);
  return scenes;
}

/* What the reader did last, kept in the browser. */

export interface Bookmark {
  chapter: number;
  scene: number;
  beat: number;
  at: number;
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
