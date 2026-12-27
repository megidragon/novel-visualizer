import type { AppState, ArtId, BookInfo, BookSummary, ChapterContent, ChapterInfo, CharacterDesign, Cover, CustomProvider, Director, LocationDesign, NarratorVoice, Settings } from '@nv/core';

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const raw = body instanceof FormData || body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${url}`, {
      method,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      headers: body === undefined || body instanceof FormData ? undefined : { 'content-type': body instanceof Blob ? body.type : 'application/json' },
    });
  } catch {
    throw new Error('El servidor no responde. Comprueba que sigue abierto en la terminal.');
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error((data as { error?: string } | null)?.error ?? `El servidor respondió con un error (${response.status}).`);
  return data as T;
}

/** What was just chosen for a book arrives before the order that depends on it. */
let choices: Promise<unknown> = Promise.resolve();
const after = <T>(send: () => Promise<T>): Promise<T> => choices.then(send);

const at = (book: string, chapter?: number): string => `/books/${book}${chapter === undefined ? '' : `/chapters/${chapter}`}`;

export const api = {
  state: () => call<AppState>('GET', '/state'),
  settings: (change: Partial<Settings>) => call<Settings>('PUT', '/settings', change),
  /** Adds a service, or changes the one with that id. */
  setProvider: (provider: Omit<CustomProvider, 'id'> & Partial<Pick<CustomProvider, 'id'>>) => call<Settings>('POST', '/providers', provider),
  removeProvider: (id: string) => call<Settings>('DELETE', `/providers/${id}`),
  books: () => call<BookSummary[]>('GET', '/books'),
  book: (id: string) => call<BookInfo>('GET', at(id)),
  demo: () => call<BookInfo>('POST', '/demo'),
  upload(file: File) {
    const form = new FormData();
    form.set('file', file);
    return call<BookInfo>('POST', '/books', form);
  },
  edit(id: string, change: { title?: string; author?: string; arts?: Partial<Record<string, ArtId>>; narrator?: NarratorVoice; director?: Partial<Director> | null }) {
    const sent = after(() => call<BookInfo>('PATCH', at(id), change));
    choices = sent.catch(() => undefined);
    return sent;
  },
  remove: (id: string) => call<void>('DELETE', at(id)),
  setCover: (id: string, picture: Blob) => call<Cover>('PUT', `${at(id)}/cover`, picture),
  chapter: (id: string, n: number) => call<ChapterContent>('GET', at(id, n)),
  direct: (id: string, n: number, again = false) => after(() => call<ChapterInfo>('POST', `${at(id, n)}/direct`, { again })),
  /** The next chapters nobody has directed, in order. */
  directNext: (id: string, count: number) => after(() => call<BookInfo>('POST', `${at(id)}/direct`, { count })),
  /** Everything that is going on in the book. */
  stopAll: (id: string) => call<BookInfo>('POST', `${at(id)}/stop`),
  /** Looks for the chapters with the AI of the book. */
  index: (id: string) => after(() => call<BookInfo>('POST', `${at(id)}/index`)),
  undoIndex: (id: string) => call<BookInfo>('POST', `${at(id)}/index/undo`),
  /** Records the scenes that have no voice yet. */
  voice: (id: string, n: number) => call<ChapterInfo>('POST', `${at(id, n)}/voice`, {}),
  stop: (id: string, n: number) => call<ChapterInfo>('POST', `${at(id, n)}/stop`),
  character: (id: string, who: string, change: Partial<CharacterDesign>) => call<CharacterDesign>('PATCH', `${at(id)}/characters/${who}`, change),
  place: (id: string, where: string, change: Partial<LocationDesign>) => call<LocationDesign>('PATCH', `${at(id)}/places/${where}`, change),
};

export const coverUrl = (book: Pick<BookSummary, 'id' | 'cover'>): string | null => (book.cover ? `/api/books/${book.id}/cover?v=${book.cover.version}` : null);
export const audioUrl = (book: string, file: string): string => `/api/books/${book}/audio/${file}`;
