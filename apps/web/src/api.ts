import type {
  AppState, ArtId, BookInfo, BookSummary, BuildDesign, ChapterContent, ChapterInfo, CharacterDesign, Cover, CustomProvider, Director, LocationDesign, NarratorVoice, ProviderId, PublicBook, Scene, SessionInfo, Settings, Version,
} from '@nv/core';

/** The session ended. The page asks who is there instead of showing an error. */
export class SignedOut extends Error {}
/** It is not there, or not for whoever is looking. */
export class NotThere extends Error {}
/** The server does not answer: it is worth trying again. */
export class Unreachable extends Error {}
/** The chapter cannot be changed right now: an AI is directing it, or somebody has changed it in another window. */
export class Refused extends Error {
  readonly why: 'busy' | 'changed';
  constructor(message: string, why: 'busy' | 'changed') {
    super(message);
    this.why = why;
  }
}

let signedOut = (): void => undefined;
export const onSignedOut = (listener: () => void): void => void (signedOut = listener);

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
    throw new Unreachable('El servidor no responde. Comprueba que sigue abierto en la terminal.');
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (response.status === 401 && url !== '/session') {
    signedOut();
    throw new SignedOut('Entra con tu usuario.');
  }
  if (!response.ok) {
    const { error, refused } = (data ?? {}) as { error?: string; refused?: 'busy' | 'changed' }, message = error ?? `El servidor respondió con un error (${response.status}).`;
    throw refused ? new Refused(message, refused) : new (response.status === 404 ? NotThere : Error)(message);
  }
  return data as T;
}

/** What was just chosen for a book arrives before the order that depends on it. */
let choices: Promise<unknown> = Promise.resolve();
const after = <T>(send: () => Promise<T>): Promise<T> => choices.then(send);

const at = (book: string, chapter?: number): string => `/books/${book}${chapter === undefined ? '' : `/chapters/${chapter}`}`;
const of = (take?: number): string => (take ? `?take=${take}` : '');

/** What a book is made of. */
export interface Designs { characters: CharacterDesign; places: LocationDesign; builds: BuildDesign }

export const api = {
  session: () => call<SessionInfo>('GET', '/session'),
  enter: (name: string, password: string) => call<SessionInfo>('POST', '/session', { name, password }),
  leave: () => call<SessionInfo>('DELETE', '/session'),
  /** Someone makes their own account, where that is allowed. */
  join: (name: string, password: string) => call<SessionInfo>('POST', '/accounts', { name, password }),
  setSignUp: (open: boolean) => call<SessionInfo>('PUT', '/accounts', { open }),
  /** Closes the session everywhere else. */
  changePassword: (password: string, next: string) => call<SessionInfo>('PUT', '/session/password', { password, next }),
  /** It only goes in one direction: what comes back is whether there is one. Null forgets it. */
  setKey: (provider: ProviderId, key: string | null) => call<void>(key === null ? 'DELETE' : 'PUT', `/keys/${provider}`, key === null ? undefined : { key }),
  /** What the agent of whoever is in needs to work here. */
  token: () => call<{ token: string | null }>('GET', '/token'),
  /** The one before is worth nothing from then on. */
  makeToken: () => call<{ token: string | null }>('POST', '/token'),
  dropToken: () => call<{ token: string | null }>('DELETE', '/token'),
  state: () => call<AppState>('GET', '/state'),
  settings: (change: Partial<Settings>) => call<Settings>('PUT', '/settings', change),
  /** Adds a service, or changes the one with that id. */
  setProvider: (provider: Omit<CustomProvider, 'id'> & Partial<Pick<CustomProvider, 'id'>>) => call<Settings>('POST', '/providers', provider),
  removeProvider: (id: string) => call<Settings>('DELETE', `/providers/${id}`),
  books: () => call<BookSummary[]>('GET', '/books'),
  book: (id: string) => call<BookInfo>('GET', at(id)),
  publicBooks: () => call<PublicBook[]>('GET', '/public'),
  /** What each one has directed of a book. */
  versions: (id: string) => call<Version[]>('GET', `${at(id)}/versions`),
  /** The version of whoever asks, which is made the first time. */
  ownVersion: (id: string) => call<BookInfo>('POST', `${at(id)}/version`),
  /** Lets others see a book, or a version. */
  publish: (id: string, on: boolean) => call<BookInfo>('PUT', `${at(id)}/public`, { on }),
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
  /** A picture of the stage, for a book without a cover. */
  setCover: (id: string, picture: Blob) => call<Cover>('PUT', `${at(id)}/cover`, picture),
  /** The one that its owner has chosen, instead of the one it had. */
  chooseCover: (id: string, picture: Blob) => call<Cover>('PUT', `${at(id)}/cover?own`, picture),
  dropCover: (id: string) => call<Cover | null>('DELETE', `${at(id)}/cover`),
  /** `take`: one of the ways in which it has been directed, instead of the one that is watched by default. */
  chapter: (id: string, n: number, take?: number) => call<ChapterContent>('GET', `${at(id, n)}${of(take)}`),
  /** `director` counts only this time. */
  direct: (id: string, n: number, again = false, director?: Partial<Director>) => after(() => call<ChapterInfo>('POST', `${at(id, n)}/direct`, { again, director })),
  /** Which of its takes is watched. */
  chooseTake: (id: string, n: number, take: number) => call<ChapterInfo>('PUT', at(id, n), { take }),
  dropTake: (id: string, n: number, take?: number) => call<ChapterInfo>('DELETE', `${at(id, n)}${of(take)}`),
  /** The next chapters nobody has directed, in order. */
  directNext: (id: string, count: number) => after(() => call<BookInfo>('POST', `${at(id)}/direct`, { count })),
  /** Everything that is going on in the book. */
  stopAll: (id: string) => call<BookInfo>('POST', `${at(id)}/stop`),
  /** Looks for the chapters with the AI of the book. */
  index: (id: string) => after(() => call<BookInfo>('POST', `${at(id)}/index`)),
  undoIndex: (id: string) => call<BookInfo>('POST', `${at(id)}/index/undo`),
  /** Records the scenes that have no voice yet, of the take that is watched unless another one is said. */
  voice: (id: string, n: number, take?: number) => call<ChapterInfo>('POST', `${at(id, n)}/voice${of(take)}`, {}),
  stop: (id: string, n: number) => call<ChapterInfo>('POST', `${at(id, n)}/stop`),
  /** What someone has directed by hand in one of its takes. `base`: the fingerprint of what they started from; null replaces whatever there is. */
  keepScenes: (id: string, n: number, scenes: readonly Scene[], base: string | null, take: number) => call<ChapterContent>('PUT', `${at(id, n)}/scenes`, { scenes, base, take }),
  /** Something to start from without any AI, in a take of its own. */
  draft: (id: string, n: number, how: 'auto' | 'blank', again = false) => call<ChapterContent>('POST', `${at(id, n)}/draft`, { how, again }),
  make: <K extends keyof Designs>(id: string, kind: K, design: Partial<Designs[K]>) => call<Designs[K]>('POST', `${at(id)}/${kind}`, design),
  change: <K extends keyof Designs>(id: string, kind: K, what: string, change: Partial<Designs[K]>) => call<Designs[K]>('PATCH', `${at(id)}/${kind}/${what}`, change),
  discard: (id: string, kind: keyof Designs, what: string) => call<void>('DELETE', `${at(id)}/${kind}/${what}`),
};

export const coverUrl = (book: Pick<BookSummary, 'id' | 'cover'>): string | null => (book.cover ? `/api/books/${book.id}/cover?v=${book.cover.version}` : null);
export const audioUrl = (book: string, file: string): string => `/api/books/${book}/audio/${file}`;
