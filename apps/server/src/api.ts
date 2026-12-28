/** The HTTP interface: everything the web app can ask for. */
import { statfs } from 'node:fs/promises';
import {
  ArtPlan, BuildDesign, CharacterDesign, ids, isPending, LocationDesign, parseParts, PROPS, PROVIDERS, slugify, STRUCTURES, summarize, tidy,
  type AppState, type Bible, type BookInfo, type ChapterContent, type ChapterInfo, type CustomId, type Director, type LibraryEvent, type ProviderId, type PublicBook, type Scene, type SessionInfo, type Settings, type Version,
} from '@nv/core';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { DAYS, Refused, type Accounts } from './accounts.ts';
import { acceptsKey, bestProvider, ModelError, surveyProviders, withoutPrograms } from './ai/index.ts';
import { addCustom, changeSettings, FOR_MEMBERS, forMembers, HOST, keyName, keyOf, PUBLIC_HOST } from './config.ts';
import { openDemo } from './demo/index.ts';
import { unique } from './direct/bible.ts';
import { sendFile } from './files.ts';
import { cleanKey, type Keys } from './keys.ts';
import type { Library } from './library.ts';
import { manual } from './manual.ts';
import type { Producer, Refusal, Written } from './producer.ts';
import { readBook, UnreadableBook } from './readers/index.ts';
import type { Recorder } from './voices/index.ts';

export interface ApiOptions {
  library: Library;
  producer: Producer;
  recorder: Recorder;
  /** Of a user or, with null, of whoever runs the application. */
  settings: { get(person: string | null): Settings; set(change: unknown, person: string | null): Promise<Settings>; people?(): string[] };
  accounts: Accounts;
  keys: Keys;
}

/** Outside it only travels encrypted, and the browser refuses a cookie with this name that was not set that way. */
const cookieOf = (c: Context): { name: string; secure: boolean } => {
  const secure = PUBLIC_HOST !== '' && c.req.header('host')?.toLowerCase() === PUBLIC_HOST;
  return { name: secure ? '__Host-nv-session' : 'nv-session', secure };
};
const tokenOf = (c: Context): string | undefined => getCookie(c, cookieOf(c).name);

/** Where a visit comes from. Behind the proxy, it is the proxy who knows. */
function visitor(c: Context): string {
  let address = '';
  try {
    address = getConnInfo(c).remote.address ?? '';
  } catch { /* The tests come from nowhere. */ }
  const near = !address || /^(?:::ffff:)?127\.|^::1$/.test(address);
  const from = (PUBLIC_HOST && near && c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()) || address;
  // A house has a whole range of addresses of the new kind.
  return from.includes(':') && !from.includes('.') ? from.split(':').slice(0, 4).join(':') : from;
}

/** Who is asking. At home, without users, it is whoever is there. */
interface Person {
  name: string | null;
  admin: boolean;
}

class Missing extends Error {}

const LARGEST_BOOK = 120 * 1024 * 1024;
const LARGEST_COVER = 6 * 1024 * 1024;
const LARGEST_ANSWER = 2 * 1024 * 1024;
/** Of what is sent as text: a chapter directed by hand is the longest of it. */
const LARGEST_TEXT = 16 * 1024 * 1024;
/** For those who do not run the application: this computer is not theirs. */
const MEMBER = { books: 20, size: 40 * 1024 * 1024, chapters: 20, versions: 100 };
/** Ways of directing the same chapter that are kept. */
const MOST_TAKES = 20;
/** Below this nobody else fills the disk. */
const FREE = 3 * 1024 ** 3;
const BUSY = 'Hay trabajo en marcha en este libro. Espera a que termine o páralo antes de cambiar el índice.';
const ORIGINAL = 'El índice es el del libro original.';
const OTHERS = 'Este libro es de otra persona. Puedes dirigir tu propia versión de cada capítulo.';
const FULL = `Este capítulo ya tiene ${MOST_TAKES} versiones. Borra alguna antes de hacer otra.`;
const REFUSALS: Record<Refusal, string> = {
  busy: 'Este capítulo se está dirigiendo. Espera a que termine, o páralo, para cambiarlo a mano.',
  changed: 'Este capítulo ha cambiado en otra ventana desde que lo abriste.',
};

/** What a book is made of: each kind has its shelf in the bible. */
const SHELVES = { characters: CharacterDesign, places: LocationDesign, builds: BuildDesign };
type Shelf = keyof typeof SHELVES;
/** The camera calls people and things by the same names, so they cannot be shared. */
const THINGS = [...ids(PROPS), ...ids(STRUCTURES)].map(id => ({ id }));
const several = (items: readonly (string | number)[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items.at(-1)}` : `${items[0]}`);
/** Kept by the browser of the reader, and by nobody on the way. */
const FOREVER = 'private, max-age=31536000, immutable';
/** The names this computer has for itself, as a browser writes them. */
const HOME = /^(?:localhost|127\.0\.0\.1|\[?::1\]?)(?::\d+)?$/i;
/** What can be asked for without a user. Everything else is closed. */
const OPEN = /^\/api\/(?:public|books\/[^/]+(?:\/(?:cover|versions|audio\/[^/]+|chapters\/\d+))?)$/;

/** What a picture is by its first bytes, whatever it says it is. */
function pictureType(bytes: Uint8Array): string {
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  return head.startsWith('\xff\xd8\xff') ? 'image/jpeg' : head.startsWith('\x89PNG') ? 'image/png' : head.startsWith('GIF8') ? 'image/gif' : head.startsWith('RIFF') && head.endsWith('WEBP') ? 'image/webp' : '';
}

/** A chapter as others see it: what went wrong is between its owner and their AI. */
function outside({ error, notice: _, takes, ...rest }: ChapterInfo): ChapterInfo {
  const chapter = { ...rest, takes: takes.map(({ id, at, by, effort, hand, scenes, voiced }) => ({ id, at, by, ...(effort && { effort }), ...(hand && { hand }), scenes, voiced })) };
  if (chapter.status !== 'error') return chapter;
  return chapter.scenes.length ? { ...chapter, error: 'No se terminó de dirigir.' } : { ...chapter, status: 'idle' };
}

export function createApi({ library, producer, recorder, settings, accounts, keys }: ApiOptions): Hono {
  const api = new Hono().basePath('/api');

  api.onError((error, c) => {
    if (error instanceof Missing) return c.notFound();
    if (error instanceof UnreadableBook) return c.json({ error: error.message }, 422);
    if (error instanceof Refused) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: 'Algo falló en el servidor. El detalle está en la terminal.' }, 500);
  });
  api.notFound(c => c.json({ error: 'Eso ya no existe.' }, 404));

  // The server trusts whoever talks to it, so it only listens to its own pages, and any name can be made to lead here.
  api.use(async (c, next) => {
    const host = c.req.header('host'), origin = c.req.header('origin');
    if ((host && HOME.test(HOST) && !HOME.test(host) && host.toLowerCase() !== PUBLIC_HOST) || (origin && URL.parse(origin)?.host !== host)) return c.json({ error: 'Petición de otra página.' }, 403);
    return next();
  });

  const personOf = (token: string | undefined): Person | null => {
    if (!accounts.required()) return { name: null, admin: true };
    const name = accounts.who(token);
    return name === null ? null : { name, admin: accounts.isAdmin(name) };
  };
  /** In the door of the agents, whoever the token belongs to. In all the others, whoever has the session. */
  const agents = new WeakMap<Request, Person>(), me = (c: Context): Person | null => agents.get(c.req.raw) ?? personOf(tokenOf(c));

  // Everything is behind this, except the way in and what is public. Agents have a door of their own, and a token only opens that one.
  api.use(async (c, next) => {
    const { method, path } = c.req, free = path === '/api/session' || (path === '/api/accounts' && method === 'POST') || (method === 'GET' && OPEN.test(path));
    if (/^\/api\/agent(?:\/|$)/.test(path)) {
      const name = await accounts.bearer(/^Bearer +(\S+) *$/i.exec(c.req.header('authorization') ?? '')?.[1]);
      if (name === null) return c.text('UNAUTHORIZED\nThis token is not valid. Stop here and ask the reader for theirs: it is in the settings of the application.\n', 401);
      agents.set(c.req.raw, { name: name || null, admin: !name || accounts.isAdmin(name) });
    } else if (!free && !me(c)) return c.json({ error: 'Entra con tu usuario.' }, 401);
    return next();
  });

  /** What belongs to nobody who is still here belongs to whoever runs the application. */
  const owns = (person: Person | null, owner: string | null): boolean => person !== null && (owner === null || !accounts.exists(owner) ? person.admin : owner === person.name);
  const isPublic = (book: BookInfo): boolean => book.published !== null && library.original(book).published !== null;
  /**
   * Nobody reads the text of a book that is not public any more, not even whoever directed a version of it. And the
   * owner of a book does not see the versions that their authors have taken back.
   */
  const sees = (person: Person | null, book: BookInfo): boolean => {
    const source = library.original(book), mine = owns(person, book.owner);
    return isPublic(book) || (mine && source.published !== null) || (owns(person, source.owner) && (mine || book.published !== null));
  };
  const seatOf = (c: Context): string | null => accounts.seat(me(c)?.name ?? null);
  const adminOnly = (c: Context): void => {
    if (!me(c)?.admin) throw new Refused(403, 'Eso solo lo puede cambiar quien administra la aplicación.');
  };

  /** A book that whoever asks can watch. */
  const seen = (c: Context): BookInfo => {
    const book = library.get(c.req.param('id') ?? '');
    if (!book || !sees(me(c), book)) throw new Missing();
    return book;
  };
  /** And one that they can change. */
  const own = (c: Context): BookInfo => {
    const book = seen(c);
    if (!owns(me(c), book.owner)) throw new Refused(403, OTHERS);
    return book;
  };
  const chapterIn = (c: Context, book: BookInfo): number => {
    const n = Number(c.req.param('n'));
    if (!Number.isInteger(n) || !book.chapters[n]) throw new Missing();
    return n;
  };
  const shown = (person: Person | null, book: BookInfo): BookInfo => (owns(person, book.owner) ? book : {
    ...book, guest: true, agent: undefined, director: null, usage: { calls: 0, input: 0, output: 0 }, index: { from: null, edition: book.index.edition }, chapters: book.chapters.map(outside),
  });
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    if (Number(c.req.header('content-length') ?? 0) > LARGEST_TEXT) throw new Refused(413, 'Eso es demasiado largo.');
    const value: unknown = await c.req.json().catch(() => null);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  };
  /** Someone else's work is not going to leave this computer without room. */
  const roomFor = async (seat: string | null): Promise<void> => {
    if (seat === null) return;
    const disk = await statfs(library.folder).catch(() => null);
    if (disk && disk.bavail * disk.bsize < FREE) throw new Refused(507, 'Al servidor le queda poco sitio y ahora no puede guardar nada más.');
  };

  /* ---- Who is there ------------------------------------------------ */

  const session = (c: Context, name = me(c)?.name ?? null): Response => {
    const required = accounts.required();
    return c.json({ required, user: name, users: accounts.names().length > 0, admin: !required || (name !== null && accounts.isAdmin(name)), signUp: required && accounts.signUp } satisfies SessionInfo);
  };
  const remember = (c: Context, { name, token }: { name: string; token: string }): Response => {
    const cookie = cookieOf(c);
    setCookie(c, cookie.name, token, { path: '/', httpOnly: true, sameSite: 'Strict', secure: cookie.secure, maxAge: DAYS * 86_400 });
    return session(c, name);
  };
  /** Anyone can write here, so not much. */
  const words = async (c: Context): Promise<(key: string) => string> => {
    const size = Number(c.req.header('content-length') ?? NaN);
    if (!(size <= 4096)) throw new Refused(400, 'No se entiende la petición.');
    const sent = await body(c);
    return key => (typeof sent[key] === 'string' ? sent[key] : '');
  };
  api.get('/session', c => session(c));
  api.post('/session', async c => {
    const said = await words(c);
    if (!said('name').trim() || !said('password')) throw new Refused(400, 'Escribe tu usuario y tu contraseña.');
    return remember(c, await accounts.enter(said('name'), said('password'), visitor(c)));
  });
  api.delete('/session', async c => {
    await accounts.leave(tokenOf(c));
    const { name, secure } = cookieOf(c);
    deleteCookie(c, name, { path: '/', secure });
    return session(c, null);
  });
  api.put('/session/password', async c => {
    const said = await words(c);
    return remember(c, await accounts.change(tokenOf(c), said('password'), said('next'), visitor(c)));
  });

  /** Creating an account. A name that left something here is not given to anybody else: they would find it theirs. */
  api.post('/accounts', async c => {
    const said = await words(c), left = new Set([...library.all().map(b => b.owner), ...keys.people(), ...(settings.people?.() ?? [])].map(name => name?.toLowerCase()));
    return remember(c, await accounts.join(said('name'), said('password'), visitor(c), name => left.has(name.toLowerCase())));
  });
  api.put('/accounts', async c => {
    adminOnly(c);
    await accounts.setSignUp((await body(c)).open === true);
    return session(c);
  });

  /* ---- Agents ------------------------------------------------------ */

  /* The token of whoever is looking. It can be seen as many times as they want. */
  const secret = (c: Context, token: string | null): Response => {
    c.header('cache-control', 'no-store');
    return c.json({ token });
  };
  api.get('/token', async c => secret(c, await accounts.token(me(c)?.name ?? '')));
  api.post('/token', async c => secret(c, await accounts.setToken(me(c)?.name ?? '')));
  api.delete('/token', async c => secret(c, await accounts.setToken(me(c)?.name ?? '', false)));

  /** What someone can direct: their books, and their versions of those of others. */
  const theirs = (c: Context, book: BookInfo | undefined): book is BookInfo => book !== undefined && owns(me(c), book.owner) && sees(me(c), book);
  api.get('/manual', c => {
    const asked = library.get(c.req.query('book') ?? ''), book = theirs(c, asked) ? asked : undefined, address = cookieOf(c).secure ? `https://${PUBLIC_HOST}` : `http://${c.req.header('host') ?? 'localhost'}`;
    c.header('content-disposition', `attachment; filename="novel-visualizer-api${book ? `-${book.id.replace(/[^\w-]+/g, '-')}` : ''}.md"`);
    c.header('content-type', 'text/markdown; charset=utf-8');
    return c.body(manual(address, book));
  });

  /*
   * What an agent sees. Its work is plain text, that it keeps in files with whatever it has at hand, and the first
   * line always says what to do.
   */
  const isAgent = (book: BookInfo): boolean => producer.directorOf(book).provider === 'agent';
  const taskOf = (c: Context): BookInfo | null => {
    const book = library.get(c.req.param('id') ?? '');
    return theirs(c, book) ? book : null;
  };
  const noBook = (c: Context): Response => c.json({ error: 'No existe ese libro. La lista está en GET /books.' }, 404);
  const sheet = (book: BookInfo): Record<string, unknown> => ({
    id: book.id, title: book.title, author: book.author, language: book.language, ...(book.of && { version: true }), agent: isAgent(book), waiting: producer.asks(book), pending: book.chapters.filter(isPending).length,
  });
  /** Whoever comes with a token spends their own plan, and never what this server pays. */
  const elsewhere = (c: Context): Response => c.json({ error: `Este libro lo dirige otra IA. En su página hay que elegir «${PROVIDERS.agent.label}».` }, 409);
  api.get('/agent/books', c => c.json(library.all().filter(book => book.format !== 'demo' && theirs(c, book)).map(sheet)));
  api.get('/agent/books/:id', c => {
    const book = taskOf(c);
    return book ? c.json({ ...sheet(book), chapters: book.chapters.map(({ title, status, words, scenes, takes, hand = false }, i) => ({ number: i + 1, title, status, words, scenes: scenes.length, versions: takes.length, hand })) }) : noBook(c);
  });
  api.post('/agent/books/:id/direct', async c => {
    const book = taskOf(c), seat = seatOf(c);
    if (!book) return noBook(c);
    if (!isAgent(book)) return elsewhere(c);
    const { count, chapters, again, hand } = await body(c);
    if (Array.isArray(chapters) && chapters.length && chapters.every(n => Number.isInteger(n) && book.chapters[n - 1])) {
      const asked = chapters as number[], those = (is: (chapter: ChapterInfo) => boolean): string => (again === true ? asked.filter(n => is(book.chapters[n - 1])).join(', ') : '');
      // It would not be lost, but whoever did it wants to see it when they open the chapter.
      const own = hand === true ? '' : those(chapter => chapter.hand === true), full = those(({ takes }) => takes.length >= MOST_TAKES);
      if (own) return c.json({ error: `Alguien ha dirigido a mano estos capítulos: ${own}. Si los diriges de nuevo, su versión se guarda, pero deja de ser la que se ve. Pregunta a la persona y, si está de acuerdo, repite la petición con "hand": true.` }, 409);
      if (full) return c.json({ error: `Estos capítulos ya tienen ${MOST_TAKES} versiones: ${full}. La persona tiene que borrar alguna en la página del libro.` }, 409);
      for (const n of asked.slice(0, await turn(seat, asked.length))) producer.direct(book, n - 1, again === true);
    } else if (chapters === undefined && Number.isInteger(count) && (count as number) > 0) producer.directNext(book, await turn(seat, count as number));
    else return c.json({ error: 'Hace falta {"count": 3} o {"chapters": [1, 2]}, con números de capítulos que existan.' }, 400);
    return c.json(sheet(book), 202);
  });
  api.post('/agent/books/:id/index', c => {
    const book = taskOf(c);
    if (!book) return noBook(c);
    if (!isAgent(book)) return elsewhere(c);
    if (book.of) return c.json({ error: ORIGINAL }, 409);
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    void producer.index(book);
    return c.json(sheet(book), 202);
  });
  api.get('/agent/books/:id/task', async c => {
    const book = taskOf(c);
    if (!book) return noBook(c);
    producer.seen(book);
    const task = await producer.agents.next(book.id, () => producer.asks(book) && !c.req.raw.signal.aborted);
    if (task) return c.text(`TASK ${task.id} ${task.guide}\n\n${task.prompt}\n`);
    return producer.asks(book) ? c.text('WAIT\nThe next task is not ready yet. Ask again in a few seconds.\n') : c.text('DONE\nThere is nothing left to do.\n');
  });
  api.post('/agent/books/:id/tasks/:task', async c => {
    const book = taskOf(c);
    if (!book) return noBook(c);
    if (!(Number(c.req.header('content-length') ?? NaN) <= LARGEST_ANSWER)) return c.text('REJECTED\nThe answer is too large, or its size is not declared.\n', 413);
    producer.seen(book);
    try {
      if (producer.agents.answer(book.id, c.req.param('task'), await c.req.text())) return c.text('ACCEPTED\nAsk for the next task.\n');
    } catch (error) {
      if (error instanceof ModelError) return c.text(`REJECTED\n${error.message} Correct the file and send it again.\n`, 422);
      throw error;
    }
    return c.text('GONE\nThat task is not waiting for an answer any more. Ask for the next one.\n', 409);
  });
  api.get('/agent/guides/:name', c => {
    const guide = producer.agents.guide(c.req.param('name'));
    return guide ? c.text(guide) : c.text('UNKNOWN\nThere is no such guide, or no task has needed it yet.\n', 404);
  });

  /* ---- Settings and keys ------------------------------------------- */

  api.get('/state', async c => {
    const seat = seatOf(c), now = settings.get(seat), providers = await surveyProviders(now.custom, keys.ring(seat));
    const used = new Set([now.provider, ...library.all().flatMap(book => (accounts.seat(book.owner) === seat && book.director?.provider) || [])]);
    return c.json({ settings: now, providers: PUBLIC_HOST ? withoutPrograms(providers, used) : providers, voices: recorder.voices } satisfies AppState);
  });
  const change = async (c: Context, value: unknown): Promise<Response> => {
    const seat = seatOf(c), now = await settings.set(value, seat);
    library.emit({ type: 'settings', settings: now }, seat);
    return c.json(now);
  };
  api.put('/settings', async c => {
    const { custom: _, ...value } = await body(c);
    return change(c, value);
  });

  /** Adds a service, or changes it when it comes with the id of one. */
  api.post('/providers', async c => {
    adminOnly(c);
    const custom = addCustom(await body(c), settings.get(null).custom);
    return typeof custom === 'string' ? c.json({ error: custom }, 400) : change(c, { custom });
  });
  api.delete('/providers/:id', async c => {
    adminOnly(c);
    const id = c.req.param('id'), { custom, provider } = settings.get(null);
    if (!custom.some(p => p.id === id)) return c.notFound();
    // Whoever was using it goes back to what everyone uses.
    for (const book of library.all()) {
      if (book.director?.provider !== id) continue;
      book.director = null;
      library.touch(book);
    }
    await keys.set(keyOf(id as CustomId), null);
    return change(c, { custom: custom.filter(p => p.id !== id), ...(provider === id ? { provider: await bestProvider() } : {}) });
  });

  /** The page sends a key and never gets it back: `/state` only tells whether there is one. */
  const keyed = (c: Context): { id: ProviderId; label: string; name: string } | null => {
    const id = c.req.param('provider') as ProviderId, seat = seatOf(c), own = settings.get(seat).custom.find(p => p.id === id), name = keyName(id);
    return name && (own || !id.startsWith('custom-')) && (seat === null || FOR_MEMBERS.includes(id)) ? { id, name, label: own?.name ?? PROVIDERS[id as keyof typeof PROVIDERS].label } : null;
  };
  api.put('/keys/:provider', async c => {
    const service = keyed(c), seat = seatOf(c);
    if (!service) return c.notFound();
    const key = cleanKey((await body(c)).key, service.name);
    if (!(await acceptsKey(service.id, key, settings.get(seat).custom))) return c.json({ error: `${service.label} no acepta esa clave. Comprueba que la has copiado entera y que sigue activa.` }, 400);
    await keys.set(service.name, key, seat);
    return c.body(null, 204);
  });
  api.delete('/keys/:provider', async c => {
    const service = keyed(c);
    if (!service) return c.notFound();
    await keys.set(service.name, null, seatOf(c));
    return c.body(null, 204);
  });

  /* ---- News -------------------------------------------------------- */

  /** Each one hears of what is theirs. What others publish is asked for by whoever is looking at it. */
  api.get('/events', c => {
    const token = tokenOf(c);
    return streamSSE(c, async stream => {
      const queue: LibraryEvent[] = [];
      let wake = (): void => undefined;
      const stop = library.listen((event, owner) => {
        if (event.type === 'book' && event.book.of && !sees(personOf(token), event.book)) return;
        if (!owns(personOf(token), owner)) return;
        // Only the latest news of each thing matter.
        const same = queue.findIndex(q => (q.type === 'book' && event.type === 'book' ? q.book.id === event.book.id : q.type === 'settings' && event.type === 'settings'));
        if (same !== -1) queue.splice(same, 1);
        queue.push(event);
        wake();
      });
      stream.onAbort(() => {
        stop();
        wake();
      });
      await stream.writeSSE({ event: 'hello', data: '{}' });
      // Whoever leaves, or loses the session, stops hearing.
      while (!stream.aborted && accounts.allows(token)) {
        const event = queue.shift();
        if (event) await stream.writeSSE({ data: JSON.stringify(event) });
        else {
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, 20_000);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          if (!queue.length && !stream.aborted) await stream.writeSSE({ event: 'ping', data: '{}' });
        }
      }
      stop();
    });
  });

  /* ---- The public library ------------------------------------------ */

  const directed = ({ chapters }: BookInfo): number[] => chapters.flatMap((chapter, n) => (chapter.scenes.length ? [n] : []));

  api.get('/public', c => {
    const books = library.all().filter(book => !book.of && book.published !== null).sort((a, b) => b.published!.localeCompare(a.published!));
    return c.json(books.map((book): PublicBook => {
      const versions = library.versions(book).filter(version => version.published !== null && directed(version).length);
      return { ...summarize(book), watchable: new Set([book, ...versions].flatMap(directed)).size, others: versions.length };
    }));
  });

  /** What each one has directed of a book. */
  api.get('/books/:id/versions', c => {
    const person = me(c), book = library.original(seen(c));
    const all = [book, ...library.versions(book)].filter(version => version === book || owns(person, version.owner) || (version.published !== null && directed(version).length));
    return c.json(all.map((version): Version => ({
      id: version.id, by: version.owner, original: version === book, mine: owns(person, version.owner), published: version.published !== null, stamp: library.stamp(version),
      busy: version.chapters.some(({ status }) => status === 'queued' || status === 'directing' || status === 'voicing'),
      chapters: Object.fromEntries(directed(version).map(n => [n, version.chapters[n].edition])),
      takes: Object.fromEntries(version.chapters.flatMap(({ take, takes }, n) => (takes.length > 1 ? [[n, { now: take, all: takes.map(({ id, at, by, effort, hand }) => ({ id, at, by, ...(effort && { effort }), ...(hand && { hand }) })) }]] : []))),
    })));
  });

  /** The version of whoever asks, which is made the first time. */
  api.post('/books/:id/version', async c => {
    const person = me(c)!, book = library.original(seen(c)), { name } = person;
    if (name === null || owns(person, book.owner)) return c.json({ error: 'Este libro es tuyo: dirígelo en su página.' }, 409);
    const known = library.versions(book).find(version => version.owner === name);
    if (known) return c.json(known);
    if (book.published === null) return c.notFound();
    if (accounts.seat(name) !== null && library.all().filter(b => b.of && b.owner === name).length >= MEMBER.versions) throw new Refused(429, `Ya tienes versiones de ${MEMBER.versions} libros. Borra alguna antes de empezar otra.`);
    return c.json(await library.addVersion(book, name), 201);
  });

  /** Lets others see it, or not. Whoever runs the application can take anything down. */
  api.put('/books/:id/public', async c => {
    const person = me(c)!, book = seen(c), on = (await body(c)).on === true;
    if (!owns(person, book.owner) && (on || !person.admin)) throw new Refused(403, OTHERS);
    if (on && person.name === null) return c.json({ error: 'Para publicar un libro hacen falta usuarios. Crea el primero con «npm run user -- nombre».' }, 409);
    // What belonged to nobody is signed by whoever publishes it.
    if (on && (book.owner === null || !accounts.exists(book.owner))) book.owner = person.name;
    library.publish(book, on);
    if (!on && !book.of) producer.stopVersions(book);
    return c.json(shown(person, book));
  });

  /* ---- Books ------------------------------------------------------- */

  api.get('/books', c => {
    const person = me(c);
    return c.json(library.all().filter(book => owns(person, book.owner) && sees(person, book)).map(summarize));
  });

  api.post('/books', async c => {
    const seat = seatOf(c), most = seat === null ? LARGEST_BOOK : MEMBER.size;
    if (Number(c.req.header('content-length') ?? (seat === null ? 0 : Infinity)) > most) return c.json({ error: `El archivo es demasiado grande (el máximo son ${most / 1024 / 1024} MB).` }, 413);
    if (seat !== null && library.all().filter(book => !book.of && book.owner === seat).length >= MEMBER.books) throw new Refused(429, `Puedes tener ${MEMBER.books} libros. Borra alguno antes de añadir otro.`);
    await roomFor(seat);
    const file = (await c.req.parseBody()).file;
    if (!(file instanceof File)) return c.json({ error: 'No llegó ningún archivo.' }, 400);
    const raw = await readBook(new Uint8Array(await file.arrayBuffer()), file.name);
    const name = file.name.toLowerCase();
    return c.json(await library.add(raw, name.endsWith('.pdf') ? 'pdf' : name.endsWith('.epub') ? 'epub' : 'text', me(c)!.name), 201);
  });

  api.post('/demo', async c => {
    const person = me(c)!;
    return c.json(await openDemo(library, producer, person.name, owner => owns(person, owner)));
  });

  /** Who directs a book, or one chapter, starting from who does it now. */
  const directorFrom = (change: unknown, seat: string | null, book: BookInfo): Director => {
    const next = changeSettings(change, { ...settings.get(seat), ...book.director }), { provider, model, effort, context } = seat === null ? next : forMembers(next);
    return { provider, model, effort, context };
  };

  api.get('/books/:id', c => c.json(shown(me(c), seen(c))));

  api.patch('/books/:id', async c => {
    const book = own(c), seat = seatOf(c), change = await body(c);
    // A version is called what its original is.
    if (!book.of) {
      if (typeof change.title === 'string' && change.title.trim()) book.title = change.title.trim().slice(0, 200);
      if (typeof change.author === 'string') book.author = change.author.trim().slice(0, 200);
    }
    if (change.director === null) book.director = null;
    else if (change.director) book.director = directorFrom(change.director, seat, book);
    if (change.arts && book.bible) book.bible.arts = ArtPlan.parse({ ...book.bible.arts, ...change.arts });
    if (change.narrator === 'low' || change.narrator === 'high') {
      const changed = change.narrator !== book.narrator;
      book.narrator = change.narrator;
      if (changed) for (const [n, chapter] of book.chapters.entries()) {
        await library.silence(book, n);
        if (chapter.voiced) void producer.voice(book, n, true);
      }
    }
    library.touch(book);
    return c.json(book);
  });

  /** A version can also be taken out by the owner of the book, or by whoever runs the application. */
  api.delete('/books/:id', async c => {
    const person = me(c)!, book = seen(c);
    if (!owns(person, book.owner) && !(book.of && (person.admin || owns(person, library.original(book).owner)))) throw new Refused(403, OTHERS);
    producer.stopVersions(book);
    producer.cancel(book);
    await library.remove(book);
    return c.body(null, 204);
  });

  /** The next chapters, as many as asked for. */
  api.post('/books/:id/direct', async c => {
    const book = own(c), seat = seatOf(c), { count } = await body(c);
    if (!Number.isInteger(count) || (count as number) < 1) return c.json({ error: 'Escribe cuántos capítulos quieres dirigir.' }, 400);
    producer.directNext(book, await turn(seat, count as number));
    return c.json(book, 202);
  });
  /** How many of those chapters can wait in the line of someone. */
  const turn = async (seat: string | null, count: number): Promise<number> => {
    if (seat === null) return count;
    await roomFor(seat);
    const free = MEMBER.chapters - producer.waiting(seat);
    if (free < 1) throw new Refused(429, `Ya tienes ${MEMBER.chapters} capítulos en marcha. Espera a que termine alguno.`);
    return Math.min(count, free);
  };

  api.post('/books/:id/stop', c => {
    const book = own(c);
    producer.cancel(book);
    return c.json(book);
  });

  /** Another list of chapters, made by the AI of this book. */
  api.post('/books/:id/index', c => {
    const book = own(c);
    if (book.of) return c.json({ error: ORIGINAL }, 409);
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    void producer.index(book);
    return c.json(book, 202);
  });

  api.post('/books/:id/index/undo', async c => {
    const book = own(c);
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    return (await producer.undoIndex(book)) ? c.json(book) : c.json({ error: 'No hay un índice anterior.' }, 409);
  });

  api.get('/books/:id/cover', async c => {
    const file = library.cover(seen(c));
    return (file && (await sendFile(file, c.req.raw, FOREVER))) || c.notFound();
  });

  /** A picture of the stage, for books that came without a cover, or with `?own` the one that its owner has chosen. */
  api.put('/books/:id/cover', async c => {
    const book = own(c), chosen = c.req.query('own') !== undefined;
    if (book.of || (!chosen && book.cover && book.cover.from !== 'stage')) return c.json({ error: 'Este libro ya tiene su propia portada.' }, 409);
    if (Number(c.req.header('content-length') ?? 0) > LARGEST_COVER) return c.json({ error: 'La imagen es demasiado grande (el máximo son 6 MB).' }, 413);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (!bytes.length || bytes.length > LARGEST_COVER) return c.json({ error: 'La imagen no es válida.' }, 400);
    const saved = await library.setCover(book, chosen ? 'own' : 'stage', pictureType(bytes), bytes);
    return saved ? c.json(book.cover) : c.json({ error: 'Esa imagen no sirve de portada. Prueba con un JPG, un PNG o un WebP.' }, 415);
  });
  api.delete('/books/:id/cover', async c => {
    const book = own(c);
    await library.dropCover(book);
    return c.json(book.cover);
  });

  api.get('/books/:id/audio/:file', async c => {
    const file = library.audio(seen(c), c.req.param('file'));
    return (file && (await sendFile(file, c.req.raw, FOREVER))) || c.notFound();
  });

  /** People, places and objects can be retouched by hand; every scene picks up the change because scenes only store who and where. */
  const designOf = (kind: Shelf, value: unknown): { id: string; name: string } | string => {
    const design = SHELVES[kind].parse(value);
    if (!design.name) return 'Ponle un nombre.';
    return kind === 'builds' && !parseParts((design as BuildDesign).parts).length ? 'Ese objeto no tiene ninguna pieza que se pueda dibujar.' : design;
  };
  const shelfOf = (c: Context): Shelf => c.req.param('kind') as Shelf;

  api.post('/books/:id/:kind{characters|places|builds}', async c => {
    const book = own(c), kind = shelfOf(c), design = designOf(kind, await body(c));
    if (typeof design === 'string') return c.json({ error: design }, 400);
    await roomFor(seatOf(c));
    const bible = await producer.bible(book), shelf: { id: string }[] = bible[kind], made = { ...design, id: unique(slugify(design.name), kind === 'places' ? shelf : [...bible.characters, ...bible.builds, ...THINGS]) };
    shelf.push(made);
    library.touch(book);
    return c.json(made, 201);
  });

  api.patch('/books/:id/:kind{characters|places|builds}/:what', async c => {
    const book = own(c), kind = shelfOf(c), shelf: { id: string; name: string }[] = book.bible?.[kind] ?? [], at = shelf.findIndex(x => x.id === c.req.param('what'));
    if (at === -1) return c.notFound();
    const old = shelf[at], design = designOf(kind, { ...old, ...(await body(c)) });
    if (typeof design === 'string') return c.json({ error: design }, 400);
    await roomFor(seatOf(c));
    shelf[at] = { ...design, id: old.id };
    library.touch(book);
    return c.json(shelf[at]);
  });

  /** Only what nobody needs: a scene with someone who does not exist would have a hole in it. */
  api.delete('/books/:id/:kind{characters|places|builds}/:what', async c => {
    const book = own(c), kind = shelfOf(c), id = c.req.param('what'), found = (book.bible?.[kind] ?? []).find(x => x.id === id);
    if (!book.bible || !found) return c.notFound();
    const needs: Record<Shelf, (scene: Scene) => boolean> = {
      characters: ({ cast, beats }) => cast.some(x => x.who === id) || beats.some(b => b.who === id),
      places: ({ place }) => place === id,
      builds: ({ props, beats }) => props.some(p => p.item === id) || beats.some(b => b.on === id || b.fx?.on === id),
    };
    const chapters = await library.chaptersWith(book, needs[kind]), homes = kind === 'builds' ? book.bible.places.filter(p => [...p.props, ...p.structures].includes(id)).map(p => `«${p.name}»`) : [];
    if (chapters.length) return c.json({ error: `«${found.name}» sale en ${chapters.length > 1 ? 'los capítulos' : 'el capítulo'} ${several(chapters.map(n => n + 1))}. Quítalo de sus escenas antes de borrarlo.` }, 409);
    if (homes.length) return c.json({ error: `«${found.name}» forma parte de ${several(homes)}. Quítalo de ahí antes de borrarlo.` }, 409);
    const { bible } = book;
    Object.assign(bible, { [kind]: bible[kind].filter(x => x !== found) } satisfies Partial<Record<Shelf, Bible[Shelf][number][]>>);
    library.touch(book);
    return c.body(null, 204);
  });

  /* ---- Chapters ---------------------------------------------------- */

  /** One of the ways in which a chapter has been directed, when someone asks for it. */
  const takeIn = (c: Context, { takes }: ChapterInfo): number | undefined => takes.find(take => take.id === Number(c.req.query('take')))?.id;

  /** What whoever asks gets to know of a chapter: from outside, only what has been directed of it. */
  const contentOf = async (c: Context, book: BookInfo, n: number, { scenes, take }: Written, edition = book.chapters[n].edition): Promise<ChapterContent> => ({
    // What it sums up is for the AI, and it may tell more than the scenes that are there.
    lines: owns(me(c), book.owner) ? await library.lines(book, n) : [], scenes: scenes.map(({ story: _, ...scene }) => scene), edition, take,
  });

  api.get('/books/:id/chapters/:n', async c => {
    const book = seen(c), n = chapterIn(c, book), info = book.chapters[n], take = takeIn(c, info) ?? info.take, { edition } = info;
    return c.json(await contentOf(c, book, n, { scenes: await library.scenes(book, n, take || undefined), take }, edition));
  });

  /** What someone has directed by hand. `base` tells what they started from: without it, whatever there is gets replaced. */
  api.put('/books/:id/chapters/:n/scenes', async c => {
    const book = own(c), n = chapterIn(c, book), { scenes: sent, base, take } = await body(c), scenes = book.bible && tidy(sent, { chapter: n, lines: await library.lines(book, n), bible: book.bible });
    if (!scenes) return c.json({ error: 'Esas escenas no son las del texto de este capítulo.' }, 400);
    const which = Number.isInteger(take) ? (take as number) : undefined, { takes } = book.chapters[n];
    // What is not there any more is kept as a new one, and there is an end to those.
    if (which !== undefined && takes.length >= MOST_TAKES && !takes.some(({ id }) => id === which)) return c.json({ error: FULL }, 409);
    await roomFor(seatOf(c));
    const saved = await producer.write(book, n, scenes, typeof base === 'string' ? base : null, which);
    return typeof saved === 'string' ? c.json({ error: REFUSALS[saved], refused: saved }, 409) : c.json(await contentOf(c, book, n, saved));
  });

  /** Something to start from when nobody wants an AI: a draft of the whole chapter, or a single scene with all its text. */
  api.post('/books/:id/chapters/:n/draft', async c => {
    const book = own(c), n = chapterIn(c, book), { how, again } = await body(c), { scenes, takes } = book.chapters[n];
    if (scenes.length && again !== true) return c.json({ error: 'Este capítulo ya tiene escenas.' }, 409);
    if (takes.length >= MOST_TAKES) return c.json({ error: FULL }, 409);
    await roomFor(seatOf(c));
    const made = await producer.draft(book, n, how === 'blank' ? 'blank' : 'auto');
    return typeof made === 'string' ? c.json({ error: REFUSALS[made], refused: made }, 409) : c.json(await contentOf(c, book, n, made), 201);
  });

  /** Which of the ways in which it has been directed is watched, by its owner and by everybody. */
  api.put('/books/:id/chapters/:n', async c => {
    const book = own(c), n = chapterIn(c, book), { take } = await body(c);
    if (!library.choose(book, n, Number(take))) return c.json({ error: 'Esa versión del capítulo ya no está.' }, 404);
    // Someone else narrated it when it was recorded.
    if (settings.get(seatOf(c)).voices && book.chapters[n].voiced < book.chapters[n].scenes.length) void producer.voice(book, n);
    return c.json(book.chapters[n]);
  });

  /** Deletes one of them. A version can also be left without the chapter. */
  api.delete('/books/:id/chapters/:n', async c => {
    const book = own(c), n = chapterIn(c, book), info = book.chapters[n], take = c.req.query('take') === undefined ? info.take || 1 : takeIn(c, info);
    if (take === undefined) return c.json({ error: 'Esa versión del capítulo ya no está.' }, 404);
    if (!book.of && info.takes.length < 2) return c.json({ error: 'Es la única versión de este capítulo. Dirígelo de nuevo antes de borrarla.' }, 409);
    // Another one may be on its way, and it has nothing to do with this.
    producer.cancel(book, n, info.takes.length > 1 ? take : undefined);
    await library.dropTake(book, n, take);
    return c.json(book.chapters[n]);
  });

  /** `director` is for this time only. */
  api.post('/books/:id/chapters/:n/direct', async c => {
    const book = own(c), n = chapterIn(c, book), { again, director } = await body(c), seat = seatOf(c);
    if (book.chapters[n].takes.length >= MOST_TAKES) return c.json({ error: FULL }, 409);
    await turn(seat, 1);
    producer.direct(book, n, again === true, director ? directorFrom(director, seat, book) : undefined);
    return c.json(book.chapters[n], 202);
  });

  api.post('/books/:id/chapters/:n/voice', async c => {
    const book = own(c), n = chapterIn(c, book);
    await turn(seatOf(c), 1);
    await producer.voice(book, n, (await body(c)).again === true, takeIn(c, book.chapters[n]));
    return c.json(book.chapters[n], 202);
  });

  api.post('/books/:id/chapters/:n/stop', c => {
    const book = own(c), n = chapterIn(c, book);
    producer.cancel(book, n);
    return c.json(book.chapters[n]);
  });

  return api;
}
