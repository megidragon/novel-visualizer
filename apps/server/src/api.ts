/** The HTTP interface: everything the web app can ask for. */
import {
  ArtPlan, CharacterDesign, LocationDesign, type AppState, type BookInfo, type ChapterContent, type LibraryEvent, type Settings,
} from '@nv/core';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { bestProvider, surveyProviders } from './ai/index.ts';
import { addCustom, changeSettings, HOST, PUBLIC_HOST } from './config.ts';
import { openDemo } from './demo/index.ts';
import { sendFile } from './files.ts';
import type { Library } from './library.ts';
import type { Producer } from './producer.ts';
import { readBook, UnreadableBook } from './readers/index.ts';
import type { Recorder } from './voices/index.ts';

export interface ApiOptions {
  library: Library;
  producer: Producer;
  recorder: Recorder;
  settings: { get(): Settings; set(change: unknown): Promise<Settings> };
}

const LARGEST_BOOK = 120 * 1024 * 1024;
const LARGEST_COVER = 6 * 1024 * 1024;
const BUSY = 'Hay trabajo en marcha en este libro. Espera a que termine o páralo antes de cambiar el índice.';
const FOREVER = 'public, max-age=31536000, immutable';
/** The names this computer has for itself, as a browser writes them. */
const HOME = /^(?:localhost|127\.0\.0\.1|\[?::1\]?)(?::\d+)?$/i;

export function createApi({ library, producer, recorder, settings }: ApiOptions): Hono {
  const api = new Hono().basePath('/api');

  api.onError((error, c) => {
    if (error instanceof UnreadableBook) return c.json({ error: error.message }, 422);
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

  const bookOf = (c: Context): BookInfo | undefined => library.get(c.req.param('id') ?? '');
  const chapterOf = (c: Context, book: BookInfo): number | null => {
    const n = Number(c.req.param('n'));
    return Number.isInteger(n) && book.chapters[n] ? n : null;
  };
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const value: unknown = await c.req.json().catch(() => null);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  };

  api.get('/state', async c => c.json({ settings: settings.get(), providers: await surveyProviders(settings.get().custom), voices: recorder.voices } satisfies AppState));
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
    return change(c, { custom: custom.filter(p => p.id !== id), ...(provider === id ? { provider: await bestProvider() } : {}) });
  });

  api.get('/events', c =>
    streamSSE(c, async stream => {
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
      while (!stream.aborted) {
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
    }));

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

  /** Designs can be retouched by hand; every scene picks up the change because scenes only store who and where. */
  api.patch('/books/:id/characters/:who', async c => {
    const book = bookOf(c);
    const at = book?.bible?.characters.findIndex(x => x.id === c.req.param('who')) ?? -1;
    if (!book?.bible || at === -1) return c.notFound();
    const old = book.bible.characters[at];
    book.bible.characters[at] = { ...CharacterDesign.parse({ ...old, ...(await body(c)) }), id: old.id };
    library.touch(book);
    return c.json(book.bible.characters[at]);
  });

  api.patch('/books/:id/places/:where', async c => {
    const book = bookOf(c);
    const at = book?.bible?.places.findIndex(x => x.id === c.req.param('where')) ?? -1;
    if (!book?.bible || at === -1) return c.notFound();
    const old = book.bible.places[at];
    book.bible.places[at] = { ...LocationDesign.parse({ ...old, ...(await body(c)) }), id: old.id };
    library.touch(book);
    return c.json(book.bible.places[at]);
  });

  api.get('/books/:id/chapters/:n', async c => {
    const book = bookOf(c);
    const n = book ? chapterOf(c, book) : null;
    if (!book || n === null) return c.notFound();
    const [lines, scenes] = await Promise.all([library.lines(book, n), library.scenes(book, n)]);
    return c.json({ lines, scenes } satisfies ChapterContent);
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
