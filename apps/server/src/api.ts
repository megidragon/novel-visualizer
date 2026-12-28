/** The HTTP interface: everything the web app can ask for. */
import {
  ArtPlan, BuildDesign, CharacterDesign, ids, isPending, LocationDesign, parseParts, PROPS, PROVIDERS, slugify, STRUCTURES, tidy, type AppState, type Bible, type BookInfo, type ChapterContent, type CustomId, type LibraryEvent, type ProviderId,
  type Scene, type SessionInfo, type Settings,
} from '@nv/core';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { DAYS, Refused, type Accounts } from './accounts.ts';
import { acceptsKey, bestProvider, ModelError, surveyProviders, withoutPrograms } from './ai/index.ts';
import { addCustom, changeSettings, HOST, keyName, keyOf, PUBLIC_HOST } from './config.ts';
import { openDemo } from './demo/index.ts';
import { unique } from './direct/bible.ts';
import { sendFile } from './files.ts';
import { cleanKey, type Keys } from './keys.ts';
import type { Library } from './library.ts';
import { manual } from './manual.ts';
import type { Producer, Refusal } from './producer.ts';
import { readBook, UnreadableBook } from './readers/index.ts';
import type { Recorder } from './voices/index.ts';

export interface ApiOptions {
  library: Library;
  producer: Producer;
  recorder: Recorder;
  settings: { get(): Settings; set(change: unknown): Promise<Settings> };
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

const LARGEST_BOOK = 120 * 1024 * 1024;
const LARGEST_COVER = 6 * 1024 * 1024;
const LARGEST_ANSWER = 2 * 1024 * 1024;
const BUSY = 'Hay trabajo en marcha en este libro. Espera a que termine o páralo antes de cambiar el índice.';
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

export function createApi({ library, producer, recorder, settings, accounts, keys }: ApiOptions): Hono {
  const api = new Hono().basePath('/api');

  api.onError((error, c) => {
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

  // Everything the reader has is behind this. Only the way in is outside. Agents have a door of their own, and a token only opens that one.
  api.use(async (c, next) => {
    if (/^\/api\/agent(?:\/|$)/.test(c.req.path)) {
      if (!(await accounts.admits(/^Bearer +(\S+) *$/i.exec(c.req.header('authorization') ?? '')?.[1]))) return c.text('UNAUTHORIZED\nThis token is not valid. Stop here and ask the reader for theirs: it is in the settings of the application.\n', 401);
    } else if (c.req.path !== '/api/session' && !accounts.allows(tokenOf(c))) return c.json({ error: 'Entra con tu usuario.' }, 401);
    return next();
  });

  const bookOf = (c: Context): BookInfo | undefined => library.get(c.req.param('id') ?? '');
  const chapterOf = (c: Context, book: BookInfo): number | null => {
    const n = Number(c.req.param('n'));
    return Number.isInteger(n) && book.chapters[n] ? n : null;
  };
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const value: unknown = await c.req.json().catch(() => null);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  };

  const session = (c: Context, user = accounts.who(tokenOf(c))): Response => c.json({ required: accounts.required(), user, users: accounts.names().length > 0 } satisfies SessionInfo);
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

  /* The token of whoever is looking. It can be seen as many times as they want. */
  const owner = (c: Context): string => accounts.who(tokenOf(c)) ?? '';
  const secret = (c: Context, token: string | null): Response => {
    c.header('cache-control', 'no-store');
    return c.json({ token });
  };
  api.get('/token', async c => secret(c, await accounts.token(owner(c))));
  api.post('/token', async c => secret(c, await accounts.setToken(owner(c))));
  api.delete('/token', async c => secret(c, await accounts.setToken(owner(c), false)));
  api.get('/manual', c => {
    const book = library.get(c.req.query('book') ?? ''), address = cookieOf(c).secure ? `https://${PUBLIC_HOST}` : `http://${c.req.header('host') ?? 'localhost'}`;
    c.header('content-disposition', `attachment; filename="novel-visualizer-api${book ? `-${book.id}` : ''}.md"`);
    c.header('content-type', 'text/markdown; charset=utf-8');
    return c.body(manual(address, book));
  });

  /*
   * What an agent sees. Its work is plain text, that it keeps in files with whatever it has at hand, and the first
   * line always says what to do.
   */
  const isAgent = (book: BookInfo): boolean => producer.directorOf(book).provider === 'agent';
  const noBook = (c: Context): Response => c.json({ error: 'No existe ese libro. La lista está en GET /books.' }, 404);
  const sheet = (book: BookInfo): Record<string, unknown> => ({
    id: book.id, title: book.title, author: book.author, language: book.language, agent: isAgent(book), waiting: isAgent(book) && producer.asks(book), pending: book.chapters.filter(isPending).length,
  });
  /** Whoever comes with a token spends their own plan, and never what this server pays. */
  const elsewhere = (c: Context): Response => c.json({ error: `Este libro lo dirige otra IA. En su página hay que elegir «${PROVIDERS.agent.label}».` }, 409);
  api.get('/agent/books', c => c.json(library.list().flatMap(({ id }) => library.get(id) ?? []).filter(book => book.format !== 'demo').map(sheet)));
  api.get('/agent/books/:id', c => {
    const book = bookOf(c);
    return book ? c.json({ ...sheet(book), chapters: book.chapters.map(({ title, status, words, scenes, hand = false }, i) => ({ number: i + 1, title, status, words, scenes: scenes.length, hand })) }) : noBook(c);
  });
  api.post('/agent/books/:id/direct', async c => {
    const book = bookOf(c);
    if (!book) return noBook(c);
    if (!isAgent(book)) return elsewhere(c);
    const { count, chapters, again, hand } = await body(c);
    if (Array.isArray(chapters) && chapters.length && chapters.every(n => Number.isInteger(n) && book.chapters[n - 1])) {
      // Someone's own work is not for an agent to throw away without asking.
      const own = again === true && hand !== true ? (chapters as number[]).filter(n => book.chapters[n - 1].hand) : [];
      if (own.length) return c.json({ error: `Alguien ha dirigido a mano estos capítulos: ${own.join(', ')}. Dirigirlos de nuevo borra ese trabajo. Pregunta a la persona y, si está de acuerdo, repite la petición con "hand": true.` }, 409);
      for (const n of chapters as number[]) producer.direct(book, n - 1, again === true);
    } else if (chapters === undefined && Number.isInteger(count) && (count as number) > 0) producer.directNext(book, count as number);
    else return c.json({ error: 'Hace falta {"count": 3} o {"chapters": [1, 2]}, con números de capítulos que existan.' }, 400);
    return c.json(sheet(book), 202);
  });
  api.post('/agent/books/:id/index', c => {
    const book = bookOf(c);
    if (!book) return noBook(c);
    if (!isAgent(book)) return elsewhere(c);
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    void producer.index(book);
    return c.json(sheet(book), 202);
  });
  api.get('/agent/books/:id/task', async c => {
    const book = bookOf(c);
    if (!book) return noBook(c);
    producer.seen(book);
    const task = await producer.agents.next(book.id, () => isAgent(book) && producer.asks(book) && !c.req.raw.signal.aborted);
    if (task) return c.text(`TASK ${task.id} ${task.guide}\n\n${task.prompt}\n`);
    return isAgent(book) && producer.asks(book) ? c.text('WAIT\nThe next task is not ready yet. Ask again in a few seconds.\n') : c.text('DONE\nThere is nothing left to do.\n');
  });
  api.post('/agent/books/:id/tasks/:task', async c => {
    const book = bookOf(c);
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

  api.get('/state', async c => {
    const providers = await surveyProviders(settings.get().custom);
    const used = new Set([settings.get().provider, ...library.list().flatMap(({ id }) => library.get(id)?.director?.provider ?? [])]);
    return c.json({ settings: settings.get(), providers: PUBLIC_HOST ? withoutPrograms(providers, used) : providers, voices: recorder.voices } satisfies AppState);
  });
  const change = async (c: Context, value: unknown): Promise<Response> => {
    const now = await settings.set(value);
    library.emit({ type: 'settings', settings: now });
    return c.json(now);
  };
  api.put('/settings', async c => {
    const { custom: _, ...value } = await body(c);
    return change(c, value);
  });

  /** Adds a service, or changes it when it comes with the id of one. */
  api.post('/providers', async c => {
    const custom = addCustom(await body(c), settings.get().custom);
    return typeof custom === 'string' ? c.json({ error: custom }, 400) : change(c, { custom });
  });
  api.delete('/providers/:id', async c => {
    const id = c.req.param('id'), { custom, provider } = settings.get();
    if (!custom.some(p => p.id === id)) return c.notFound();
    // Whoever was using it goes back to what everyone uses.
    for (const { id: name } of library.list()) {
      const book = library.get(name);
      if (book?.director?.provider !== id) continue;
      book.director = null;
      library.touch(book);
    }
    await keys.set(keyOf(id as CustomId), null);
    return change(c, { custom: custom.filter(p => p.id !== id), ...(provider === id ? { provider: await bestProvider() } : {}) });
  });

  /** The page sends a key and never gets it back: `/state` only tells whether there is one. */
  const keyed = (c: Context): { id: ProviderId; label: string; name: string } | null => {
    const id = c.req.param('provider') as ProviderId, own = settings.get().custom.find(p => p.id === id), name = keyName(id);
    return name && (own || !id.startsWith('custom-')) ? { id, name, label: own?.name ?? PROVIDERS[id as keyof typeof PROVIDERS].label } : null;
  };
  api.put('/keys/:provider', async c => {
    const service = keyed(c);
    if (!service) return c.notFound();
    const key = cleanKey((await body(c)).key, service.name);
    if (!(await acceptsKey(service.id, key, settings.get().custom))) return c.json({ error: `${service.label} no acepta esa clave. Comprueba que la has copiado entera y que sigue activa.` }, 400);
    await keys.set(service.name, key);
    return c.body(null, 204);
  });
  api.delete('/keys/:provider', async c => {
    const service = keyed(c);
    if (!service) return c.notFound();
    await keys.set(service.name, null);
    return c.body(null, 204);
  });

  api.get('/events', c => {
    const token = tokenOf(c);
    return streamSSE(c, async stream => {
      const queue: LibraryEvent[] = [];
      let wake = (): void => undefined;
      const stop = library.listen(event => {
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

  api.get('/books', c => c.json(library.list()));

  api.post('/books', async c => {
    if (Number(c.req.header('content-length') ?? 0) > LARGEST_BOOK) return c.json({ error: 'El archivo es demasiado grande (el máximo son 120 MB).' }, 413);
    const file = (await c.req.parseBody()).file;
    if (!(file instanceof File)) return c.json({ error: 'No llegó ningún archivo.' }, 400);
    const raw = await readBook(new Uint8Array(await file.arrayBuffer()), file.name);
    const name = file.name.toLowerCase();
    return c.json(await library.add(raw, name.endsWith('.pdf') ? 'pdf' : name.endsWith('.epub') ? 'epub' : 'text'), 201);
  });

  api.post('/demo', async c => c.json(await openDemo(library, producer)));

  api.get('/books/:id', c => {
    const book = bookOf(c);
    return book ? c.json(book) : c.notFound();
  });

  api.patch('/books/:id', async c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    const change = await body(c);
    if (typeof change.title === 'string' && change.title.trim()) book.title = change.title.trim().slice(0, 200);
    if (change.director === null) book.director = null;
    else if (change.director) {
      const { provider, model, effort } = changeSettings(change.director, { ...settings.get(), ...book.director });
      book.director = { provider, model, effort };
    }
    if (typeof change.author === 'string') book.author = change.author.trim().slice(0, 200);
    if (change.arts && book.bible) book.bible.arts = ArtPlan.parse({ ...book.bible.arts, ...change.arts });
    if (change.narrator === 'low' || change.narrator === 'high') {
      const changed = change.narrator !== book.narrator;
      book.narrator = change.narrator;
      if (changed) for (const [n, chapter] of book.chapters.entries()) if (chapter.voiced) void producer.voice(book, n, true);
    }
    library.touch(book);
    return c.json(book);
  });

  api.delete('/books/:id', async c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    producer.cancel(book);
    await library.remove(book);
    return c.body(null, 204);
  });

  /** The next chapters, as many as asked for. */
  api.post('/books/:id/direct', async c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    const { count } = await body(c);
    if (!Number.isInteger(count) || (count as number) < 1) return c.json({ error: 'Escribe cuántos capítulos quieres dirigir.' }, 400);
    producer.directNext(book, count as number);
    return c.json(book, 202);
  });

  api.post('/books/:id/stop', c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    producer.cancel(book);
    return c.json(book);
  });

  /** Another list of chapters, made by the AI of this book. */
  api.post('/books/:id/index', c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    void producer.index(book);
    return c.json(book, 202);
  });

  api.post('/books/:id/index/undo', async c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    if (producer.works(book)) return c.json({ error: BUSY }, 409);
    return (await library.undoIndex(book)) ? c.json(book) : c.json({ error: 'No hay un índice anterior.' }, 409);
  });

  api.get('/books/:id/cover', async c => {
    const book = bookOf(c);
    const file = book && library.cover(book);
    return (file && (await sendFile(file, c.req.raw, FOREVER))) || c.notFound();
  });

  /** A picture of the stage, for books that came without a cover. */
  api.put('/books/:id/cover', async c => {
    const book = bookOf(c);
    if (!book) return c.notFound();
    if (book.cover?.from === 'book') return c.json({ error: 'Este libro ya tiene su propia portada.' }, 409);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (!bytes.length || bytes.length > LARGEST_COVER) return c.json({ error: 'La imagen no es válida.' }, 400);
    const saved = await library.setCover(book, 'stage', c.req.header('content-type')?.split(';')[0] ?? '', bytes);
    return saved ? c.json(book.cover) : c.json({ error: 'Ese tipo de imagen no sirve de portada.' }, 415);
  });

  api.get('/books/:id/audio/:file', async c => {
    const book = bookOf(c);
    const file = book && library.audio(book, c.req.param('file'));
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
    const book = bookOf(c), kind = shelfOf(c);
    if (!book) return c.notFound();
    const design = designOf(kind, await body(c));
    if (typeof design === 'string') return c.json({ error: design }, 400);
    const bible = await producer.bible(book), shelf: { id: string }[] = bible[kind], made = { ...design, id: unique(slugify(design.name), kind === 'places' ? shelf : [...bible.characters, ...bible.builds, ...THINGS]) };
    shelf.push(made);
    library.touch(book);
    return c.json(made, 201);
  });

  api.patch('/books/:id/:kind{characters|places|builds}/:what', async c => {
    const book = bookOf(c), kind = shelfOf(c), shelf: { id: string; name: string }[] = book?.bible?.[kind] ?? [], at = shelf.findIndex(x => x.id === c.req.param('what'));
    if (!book || at === -1) return c.notFound();
    const old = shelf[at], design = designOf(kind, { ...old, ...(await body(c)) });
    if (typeof design === 'string') return c.json({ error: design }, 400);
    shelf[at] = { ...design, id: old.id };
    library.touch(book);
    return c.json(shelf[at]);
  });

  /** Only what nobody needs: a scene with someone who does not exist would have a hole in it. */
  api.delete('/books/:id/:kind{characters|places|builds}/:what', async c => {
    const book = bookOf(c), kind = shelfOf(c), id = c.req.param('what'), found = (book?.bible?.[kind] ?? []).find(x => x.id === id);
    if (!book?.bible || !found) return c.notFound();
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

  api.get('/books/:id/chapters/:n', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    const [lines, scenes] = await Promise.all([library.lines(book, n), library.scenes(book, n)]);
    return c.json({ lines, scenes, edition: book.chapters[n].edition } satisfies ChapterContent);
  });

  /** What someone has directed by hand. `base` tells what they started from: without it, whatever there is gets replaced. */
  api.put('/books/:id/chapters/:n/scenes', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    const { scenes: sent, base } = await body(c), lines = await library.lines(book, n), scenes = book.bible && tidy(sent, { chapter: n, lines, bible: book.bible });
    if (!scenes) return c.json({ error: 'Esas escenas no son las del texto de este capítulo.' }, 400);
    const saved = await producer.write(book, n, scenes, typeof base === 'string' ? base : null);
    return typeof saved === 'string' ? c.json({ error: REFUSALS[saved], refused: saved }, 409) : c.json({ lines, scenes: saved, edition: book.chapters[n].edition } satisfies ChapterContent);
  });

  /** Something to start from when nobody wants an AI: a draft of the whole chapter, or a single scene with all its text. */
  api.post('/books/:id/chapters/:n/draft', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    const { how, again } = await body(c);
    if (book.chapters[n].scenes.length && again !== true) return c.json({ error: 'Este capítulo ya tiene escenas.' }, 409);
    const scenes = await producer.draft(book, n, how === 'blank' ? 'blank' : 'auto');
    return typeof scenes === 'string' ? c.json({ error: REFUSALS[scenes], refused: scenes }, 409) : c.json({ lines: await library.lines(book, n), scenes, edition: book.chapters[n].edition } satisfies ChapterContent, 201);
  });

  api.post('/books/:id/chapters/:n/direct', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    producer.direct(book, n, (await body(c)).again === true);
    return c.json(book.chapters[n], 202);
  });

  api.post('/books/:id/chapters/:n/voice', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    await producer.voice(book, n, (await body(c)).again === true);
    return c.json(book.chapters[n], 202);
  });

  api.post('/books/:id/chapters/:n/stop', c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    producer.cancel(book, n);
    return c.json(book.chapters[n]);
  });

  return api;
}
