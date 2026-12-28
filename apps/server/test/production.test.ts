import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { BookInfo, Line, Scene, Settings } from '@nv/core';
import { ModelError, type Model } from '../src/ai/index.ts';
import { Accounts } from '../src/accounts.ts';
import { createApi } from '../src/api.ts';
import { changeSettings } from '../src/config.ts';
import { Keys } from '../src/keys.ts';
import { Library } from '../src/library.ts';
import { Producer } from '../src/producer.ts';
import type { Recorder } from '../src/voices/index.ts';
import { epub, prose } from './fixtures.ts';
import { scripted } from './scripted.ts';

const folders: string[] = [], libraries: Library[] = [];
after(async () => {
  await Promise.all(libraries.map(library => library.settle()));
  await Promise.all(folders.map(folder => rm(folder, { recursive: true, force: true })));
});

const answer = (question: { prompt: string; name: string }): string =>
  question.name === 'book_survey'
    ? JSON.stringify({ logline: 'Un faro.', arts: { now: 'ink' }, characters: [{ name: 'Marta' }], places: [{ id: 'faro', name: 'El faro' }] })
    : JSON.stringify({ scenes: [0, 8].map(n => ({ from: n, title: `Escena ${n}`, place: 'faro', time: n ? 'night' : 'dusk', register: 'now', cast: [{ who: 'marta' }] })) });

async function studio(model: Model | (() => Promise<Model>) = scripted(answer), folder?: string) {
  if (!folder) folders.push((folder = await mkdtemp(path.join(tmpdir(), 'nv-test-'))));
  const library = await Library.open(folder);
  libraries.push(library);
  const recorded: string[] = [];
  const recorder: Recorder = {
    voices: [{ language: 'es', name: 'prueba', speakers: 1 }],
    speaks: language => language.startsWith('es'),
    async record({ scene, target }) {
      recorded.push(scene.id);
      await writeFile(`${target}.wav`, Buffer.from('RIFF0123456789'));
      return { file: `${path.basename(target)}.wav`, duration: 9, cues: scene.beats.map((_, i) => ({ start: i, end: i + 1 })) };
    },
  };
  let settings: Settings = { provider: 'none', model: '', effort: 'low', voices: true, ahead: true, context: null, custom: [] };
  const producer = new Producer({ library, recorder, settings: () => settings, open: typeof model === 'function' ? model : async () => model });
  const accounts = await Accounts.open(folder), keys = await Keys.open(folder);
  const api = createApi({ library, producer, recorder, accounts, keys, settings: { get: () => settings, set: async change => (settings = { ...settings, ...(change as Partial<Settings>) }) } });
  const idle = async (): Promise<void> => {
    while (producer.busy) await new Promise(resolve => setTimeout(resolve, 5));
    await library.settle();
  };
  const json = async <T>(url: string, init?: RequestInit): Promise<T> => (await api.request(url, init)).json() as Promise<T>;
  return { folder, library, producer, accounts, keys, api, recorded, idle, json, settings: (change: Partial<Settings>) => (settings = { ...settings, ...change }) };
}

/** Waits for something that is about to happen, however busy the computer is. */
async function until(happens: () => boolean, what = 'it never happened'): Promise<void> {
  for (const limit = Date.now() + 5000; !happens(); await new Promise(resolve => setTimeout(resolve, 5))) assert.ok(Date.now() < limit, what);
}

const upload = (chapters = 3, paragraphs = 16): RequestInit => {
  const form = new FormData();
  const pages = Array.from({ length: chapters }, (_, i) => ({ name: `c${i}.xhtml`, body: `<h1>Capítulo ${i + 1}</h1>${Array.from({ length: paragraphs }, (_, k) => `<p>${prose(3, k)}</p>`).join('')}` }));
  form.set('file', new File([epub(pages, { title: 'El faro', cover: Uint8Array.from([137, 80, 78, 71]) }) as Uint8Array<ArrayBuffer>], 'faro.epub'));
  return { method: 'POST', body: form };
};
const post = (body: unknown = {}): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

test('from upload to a chapter with voices, and still there after a restart', async () => {
  const s = await studio();
  const response = await s.api.request('/api/books', upload());
  assert.equal(response.status, 201);
  const book = (await response.json()) as BookInfo;
  assert.deepEqual([book.title, book.chapters.length, book.language, book.cover?.from, book.bible], ['El faro', 3, 'es', 'book', null]);

  const states = new Set<string>();
  s.library.listen(event => event.type === 'book' && states.add(event.book.chapters[0].status));
  await s.api.request(`/api/books/${book.id}/chapters/0/direct`, post());
  await s.idle();
  const ready = await s.json<BookInfo>(`/api/books/${book.id}`);
  assert.equal(ready.chapters[0].status, 'ready');
  assert.equal(ready.chapters[0].voiced, ready.chapters[0].scenes.length);
  assert.equal(ready.bible?.logline, 'Un faro.');
  assert.equal(ready.usage.calls, 2);
  assert.ok(!('progress' in ready.chapters[0]));

  const { scenes, lines } = await s.json<{ scenes: Scene[]; lines: Line[] }>(`/api/books/${book.id}/chapters/0`);
  // Long lines are told in pieces, but not a word is lost.
  assert.equal(scenes.flatMap(scene => scene.beats.map(beat => beat.text)).join(' '), lines.map(line => line.text).join(' '));
  assert.deepEqual([...new Set(scenes.flatMap(scene => scene.beats.map(beat => Math.floor(beat.line))))], lines.map((_, i) => i));
  const audio = await s.api.request(`/api/books/${book.id}/audio/${scenes[0].audio?.file}`, { headers: { range: 'bytes=4-7' } });
  assert.deepEqual([audio.status, audio.headers.get('content-range'), await audio.text()], [206, 'bytes 4-7/14', '0123']);

  const again = await studio(undefined, s.folder);
  const reopened = await again.json<BookInfo>(`/api/books/${book.id}`);
  assert.deepEqual(reopened, ready);
  await again.api.request(`/api/books/${book.id}`, { method: 'DELETE' });
  assert.deepEqual((await readdir(s.folder)).filter(name => name.startsWith('el-faro')), []);
});

test('a new book is told how the others of the same reader are drawn', async () => {
  const model = scripted(answer), s = await studio(model), surveys = (): string[] => model.prompts.filter(p => p.includes('Now decide how this book looks')), shelf = /ON THE SAME SHELF there are already books drawn in: ([a-z, ]+)\./;
  for (let n = 0; n < 3; n++) {
    const { id } = await s.json<BookInfo>('/api/books', upload());
    // Somebody else's books are on another shelf.
    if (n === 2) s.library.get(id)!.owner = 'otra';
    await s.api.request(`/api/books/${id}/chapters/0/direct`, post());
    await s.idle();
  }
  assert.deepEqual(surveys().map(p => shelf.exec(p)?.[1]), [undefined, 'ink', undefined]);
});

test('directing again is one more take, and a new narrator records everything again', async () => {
  const s = await studio();
  const book = s.library.get(((await (await s.api.request('/api/books', upload(1))).json()) as BookInfo).id) as BookInfo;
  s.producer.direct(book, 0);
  await s.idle();
  const first = await readdir(path.join(s.folder, book.id, 'audio'));
  s.producer.direct(book, 0);
  await s.idle();
  assert.deepEqual(await readdir(path.join(s.folder, book.id, 'audio')), first, 'nothing happens without asking for it');
  s.producer.direct(book, 0, true);
  await s.idle();
  const second = await readdir(path.join(s.folder, book.id, 'audio'));
  assert.equal(second.length, first.length * 2);
  assert.ok(first.every(name => second.includes(name)));

  await s.api.request(`/api/books/${book.id}`, { method: 'PATCH', body: JSON.stringify({ narrator: 'high', arts: { now: 'noir' } }) });
  await s.idle();
  assert.ok((await readdir(path.join(s.folder, book.id, 'audio'))).every(name => !second.includes(name)), 'a new narrator records everything again');
  assert.equal(book.bible?.arts.now, 'noir');
  assert.equal(book.chapters[0].status, 'ready');
});

test('a failure in the middle keeps what was done, and one at the start what there was', async () => {
  let closed = 2;
  const s = await studio(scripted((question, call) => (call >= closed ? new ModelError('setup', 'Se cerró.') : answer(question)), true));
  const book = s.library.get(((await (await s.api.request('/api/books', upload(1, 60))).json()) as BookInfo).id) as BookInfo, [chapter] = book.chapters;
  s.producer.direct(book, 0);
  await s.idle();
  assert.deepEqual([chapter.status, chapter.error], ['error', 'Se cerró.']);
  const half = (await s.library.scenes(book, 0)).at(-1)!.beats.at(-1)!.line;
  assert.ok(half > 0 && half < chapter.lines - 1, 'some of it can be watched already');

  closed = Infinity;
  s.producer.direct(book, 0, true);
  await s.idle();
  const scenes = await s.library.scenes(book, 0), files = await readdir(path.join(s.folder, book.id, 'audio'));
  assert.deepEqual([chapter.status, chapter.error, Math.floor(scenes.at(-1)!.beats.at(-1)!.line)], ['ready', undefined, chapter.lines - 1]);

  closed = 0;
  s.producer.direct(book, 0, true);
  await s.idle();
  assert.deepEqual([chapter.status, chapter.error, chapter.notice], ['ready', undefined, 'No se pudo dirigir de nuevo. Se cerró.']);
  assert.deepEqual([await s.library.scenes(book, 0), await readdir(path.join(s.folder, book.id, 'audio'))], [scenes, files]);

  chapter.status = 'queued';
  await s.library.saveScenes(book, 0, scenes);
  await s.library.settle();
  const again = await studio(undefined, s.folder);
  assert.deepEqual([again.library.get(book.id)?.chapters[0].status, again.library.get(book.id)?.chapters[0].scenes.length], ['ready', scenes.length], 'waiting in the queue loses nothing');
});

test('voices that are missing can be recorded later', async () => {
  const s = await studio();
  s.settings({ voices: false });
  const book = s.library.get(((await (await s.api.request('/api/books', upload(1))).json()) as BookInfo).id) as BookInfo, [chapter] = book.chapters;
  s.producer.direct(book, 0);
  await s.idle();
  assert.deepEqual([chapter.status, chapter.voiced], ['ready', 0]);
  await s.api.request(`/api/books/${book.id}/chapters/0/voice`, post());
  await s.idle();
  assert.deepEqual([chapter.status, chapter.voiced], ['ready', chapter.scenes.length]);
  const recorded = s.recorded.length;
  await s.api.request(`/api/books/${book.id}/chapters/0/voice`, post());
  await s.idle();
  assert.equal(s.recorded.length, recorded, 'and only those');
});

test('what is saved while someone reads it is not lost', async () => {
  const s = await studio();
  const book = s.library.get(((await (await s.api.request('/api/books', upload(1))).json()) as BookInfo).id) as BookInfo;
  s.producer.direct(book, 0);
  await s.idle();
  const scenes = await s.library.scenes(book, 0), file = path.join(s.folder, book.id, 'scenes', '001.json');
  let reading = true, broken = 0;
  const readers = Array.from({ length: 4 }, async () => { while (reading) await readFile(file, 'utf8').then(text => JSON.parse(text)).catch(() => broken++); });
  for (const title of ['uno', 'dos', 'tres']) {
    scenes[0].title = title;
    await s.library.saveScenes(book, 0, scenes);
    assert.equal((JSON.parse(await readFile(file, 'utf8')) as Scene[])[0].title, title);
  }
  reading = false;
  await Promise.all(readers);
  assert.ok(broken < 40, `${broken} readings found half a file`);
  assert.deepEqual(await readdir(path.dirname(file)), ['001.json'], 'and no drafts are left behind');
});

test('stopping leaves no half chapters and a missing key explains itself', async () => {
  let release: (() => void) | undefined;
  const slow: Model = {
    label: 'lento', small: true,
    ask: question => new Promise((resolve, reject) => {
      question.signal?.addEventListener('abort', () => reject(question.signal?.reason));
      release = () => resolve(scripted(answer).ask(question));
    }),
  };
  const s = await studio(slow);
  const book = s.library.get(((await (await s.api.request('/api/books', upload())).json()) as BookInfo).id) as BookInfo;
  s.producer.direct(book, 0);
  s.producer.direct(book, 1);
  await until(() => Boolean(release), 'the survey is asked for');
  assert.deepEqual([book.surveying, book.chapters[0].status, book.chapters[1].status], [true, 'directing', 'queued']);
  release!();
  await until(() => !book.surveying, 'the survey ends');
  s.producer.cancel(book, 0);
  assert.deepEqual([book.chapters[0].status, book.chapters[0].scenes.length], ['idle', 0]);
  await until(() => book.chapters[1].status === 'directing', 'the next one goes on');
  await s.api.request(`/api/books/${book.id}/chapters/1/stop`, post());
  await s.idle();

  const broken = await studio(async () => Promise.reject(new ModelError('setup', 'Falta la clave.')));
  const other = broken.library.get(((await (await broken.api.request('/api/books', upload())).json()) as BookInfo).id) as BookInfo;
  broken.producer.direct(other, 0);
  broken.producer.direct(other, 1);
  await broken.idle();
  assert.deepEqual([other.chapters[0].status, other.chapters[0].error, other.chapters[1].status], ['error', 'Falta la clave.', 'idle']);
});

test('the server only listens to its own pages and refuses what it cannot read', async () => {
  const s = await studio();
  const foreign = await s.api.request('http://localhost:4321/api/books', { headers: { origin: 'https://example.com', host: 'localhost:4321' } });
  assert.equal(foreign.status, 403);
  const disguised = await s.api.request('http://example.com:4321/api/books', { headers: { origin: 'http://example.com:4321', host: 'example.com:4321' } });
  assert.equal(disguised.status, 403, 'a name of someone else that leads to this computer');
  for (const host of ['127.0.0.1:4321', '[::1]:4321', 'localhost']) assert.equal((await s.api.request(`http://${host}/api/books`, { headers: { host } })).status, 200, host);
  const own = await s.api.request('http://localhost:4321/api/books', { headers: { origin: 'http://localhost:4321', host: 'localhost:4321' } });
  assert.equal(own.status, 200);
  const form = new FormData();
  form.set('file', new File(['\0\0\0'], 'foto.jpg'));
  const bad = await s.api.request('/api/books', { method: 'POST', body: form });
  assert.equal(bad.status, 422);
  assert.match(((await bad.json()) as { error: string }).error, /PDF o en EPUB/);
  for (const url of ['/api/books/nada', '/api/books/nada/chapters/0', '/api/nada']) assert.equal((await s.api.request(url)).status, 404);
  const book = (await (await s.api.request('/api/books', upload(1))).json()) as BookInfo;
  for (const url of [`/api/books/${book.id}/audio/..%2Fbook.json`, `/api/books/${book.id}/chapters/7`]) assert.equal((await s.api.request(url)).status, 404);
  assert.equal((await s.api.request(`/api/books/${book.id}/cover`, { method: 'PUT', body: 'x', headers: { 'content-type': 'image/png' } })).status, 409);
});

test('services of the reader are added, changed and removed, and nobody is left waiting for one that is gone', async () => {
  const s = await studio(), book = s.library.get(((await (await s.api.request('/api/books', upload(1))).json()) as BookInfo).id) as BookInfo;
  let now: Settings = { provider: 'none', model: '', effort: 'low', voices: false, ahead: false, context: null, custom: [] };
  const recorder = { voices: [], speaks: () => false, record: async () => null };
  const api = createApi({ library: s.library, producer: new Producer({ library: s.library, recorder, settings: () => now, open: async () => null }), recorder, accounts: s.accounts, keys: s.keys, settings: { get: () => now, set: async value => (now = changeSettings(value, now)) } });
  const add = (value: object) => api.request('/api/providers', { method: 'POST', body: JSON.stringify(value) });

  const wrong = await add({ name: 'Mío', url: 'nada de nada', model: 'm' });
  assert.deepEqual([wrong.status, now.custom], [400, []]);
  assert.match(((await wrong.json()) as { error: string }).error, /dirección/);
  await add({ name: 'Mío', url: 'http://127.0.0.1:9', model: 'm' });
  const [{ id }] = now.custom;
  await add({ id, name: 'Mío', url: 'http://127.0.0.1:9', model: 'otro' });
  assert.deepEqual(now.custom, [{ id, name: 'Mío', url: 'http://127.0.0.1:9/v1', model: 'otro' }]);

  await api.request('/api/settings', { method: 'PUT', body: JSON.stringify({ provider: id, context: null, custom: [] }) });
  assert.deepEqual([now.provider, now.custom.length], [id, 1], 'the settings page does not touch the list');
  await api.request(`/api/books/${book.id}`, { method: 'PATCH', body: JSON.stringify({ director: { provider: id } }) });
  assert.equal(book.director?.provider, id);
  assert.equal((await api.request('/api/providers/custom-nadie', { method: 'DELETE' })).status, 404);
  await api.request(`/api/providers/${id}`, { method: 'DELETE' });
  assert.deepEqual([now.custom, book.director], [[], null]);
  assert.notEqual(now.provider, id);
});

const load = async (s: Awaited<ReturnType<typeof studio>>, chapters?: number, paragraphs?: number): Promise<BookInfo> =>
  s.library.get(((await (await s.api.request('/api/books', upload(chapters, paragraphs))).json()) as BookInfo).id) as BookInfo;

test('as many chapters as asked for, in order, and each book with its own AI', async () => {
  const asked: string[] = [];
  const s = await studio();
  const producer = new Producer({ library: s.library, recorder: { voices: [], speaks: () => false, record: async () => null }, settings: () => ({ provider: 'none', model: '', effort: 'low', voices: false, ahead: false, context: null, custom: [] }), open: async ({ provider, model, effort }) => { asked.push(`${provider}/${model}/${effort}`); return scripted(answer); } });
  const api = createApi({ library: s.library, producer, accounts: s.accounts, keys: s.keys, recorder: { voices: [], speaks: () => false, record: async () => null }, settings: { get: () => ({ provider: 'none', model: '', effort: 'low', voices: false, ahead: false, context: null, custom: [] }), set: async () => { throw new Error('no'); } } });
  const idle = async (): Promise<void> => { while (producer.busy) await new Promise(resolve => setTimeout(resolve, 5)); };
  const book = await load(s, 5), other = await load(s, 1), status = (): string[] => book.chapters.map(c => c.status);
  const patch = (director: unknown) => api.request(`/api/books/${book.id}`, { method: 'PATCH', body: JSON.stringify({ director }) });

  await patch({ provider: 'claude-cli', model: 'opus', effort: 'high' });
  assert.deepEqual(book.director, { provider: 'claude-cli', model: 'opus', effort: 'high', context: null });
  producer.direct(book, 1);
  await idle();
  await api.request(`/api/books/${book.id}/direct`, post({ count: 2 }));
  await idle();
  assert.deepEqual(status(), ['ready', 'ready', 'ready', 'idle', 'idle'], 'the ones that are done do not count');
  producer.direct(other, 0);
  await idle();
  assert.deepEqual(asked, ['claude-cli/opus/high', 'claude-cli/opus/high', 'claude-cli/opus/high', 'none//low']);

  await patch({ provider: 'claude-api' });
  assert.deepEqual(book.director, { provider: 'claude-api', model: '', effort: 'high', context: null }, 'the model of one provider means nothing to another');
  await patch({ provider: 'nadie', effort: 7 });
  assert.deepEqual(book.director, { provider: 'claude-api', model: '', effort: 'high', context: null });
  await patch(null);
  assert.equal(book.director, null);

  await api.request(`/api/books/${book.id}/direct`, post({ count: 50 }));
  assert.deepEqual(status().slice(3), ['directing', 'queued']);
  await api.request(`/api/books/${book.id}/stop`, post());
  await idle();
  assert.deepEqual(status(), ['ready', 'ready', 'ready', 'idle', 'idle']);
  for (const count of [0, -1, 1.5, 'x', undefined]) assert.equal((await api.request(`/api/books/${book.id}/direct`, post({ count }))).status, 400);
});

test('when an AI fails, only what was waiting for it stops', async () => {
  const s = await studio(async () => scripted(answer));
  const producer = new Producer({ library: s.library, recorder: { voices: [], speaks: () => false, record: async () => null }, settings: () => ({ provider: 'lmstudio', model: '', effort: 'low', voices: false, ahead: false, context: null, custom: [] }), open: async ({ provider }) => { if (provider === 'lmstudio') throw new ModelError('setup', 'Cerrado.'); return scripted(answer); } });
  const [a, b] = [await load(s, 3), await load(s, 2)];
  b.director = { provider: 'claude-cli', model: '', effort: 'low', context: null };
  a.chapters[1].status = 'error';
  a.chapters[1].error = 'Se quedó a medias.';
  producer.directNext(a, 3);
  producer.directNext(b, 2);
  while (producer.busy) await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(a.chapters.map(c => [c.status, c.error]), [['error', 'Cerrado.'], ['error', 'Se quedó a medias.'], ['idle', undefined]]);
  assert.deepEqual(b.chapters.map(c => c.status), ['ready', 'ready']);
});

test('another index: equal chapters keep what they had, and there is a way back', async () => {
  let plan = (prompt: string): string => { void prompt; return ''; };
  const s = await studio(scripted(question => (question.name === 'book_contents' ? plan(question.prompt) : answer(question))));
  const book = await load(s, 3), dir = path.join(s.folder, book.id), entries = (prompt: string): { line: number; title: string; story: boolean }[] => [...prompt.matchAll(/^(\d+) #1 (Capítulo \d)/gm)].map(([, line, title]) => ({ line: Number(line), title, story: true }));
  assert.equal(book.index.from, 'headings');
  s.producer.directNext(book, 3);
  await s.idle();
  const before = structuredClone(book), audio = (await readdir(path.join(dir, 'audio'))).sort();

  // The second chapter goes on inside the first one.
  plan = prompt => JSON.stringify({ chapters: entries(prompt).filter((_, i) => i !== 1) });
  assert.equal((await s.api.request(`/api/books/${book.id}/index`, post())).status, 202);
  assert.equal((await s.api.request(`/api/books/${book.id}/index`, post())).status, 409, 'one at a time');
  s.producer.direct(book, 0, true);
  assert.equal(book.chapters[0].status, 'ready', 'nobody touches a book whose chapters are about to change');
  await s.idle();
  assert.deepEqual([book.index.from, book.index.by, book.index.left, book.index.undo, book.index.progress, book.index.error], ['ai', 'de mentira', 0, true, undefined, undefined]);
  assert.deepEqual(book.chapters.map(c => [c.title, c.status, c.scenes[0]]), [['Capítulo 1', 'idle', undefined], ['Capítulo 3', 'ready', 'c2s1']]);
  assert.deepEqual((await s.library.scenes(book, 1)).map(scene => [scene.chapter, scene.audio !== undefined]), [[1, true], [1, true]]);
  assert.equal(book.words, before.words + 2, 'the title of the second chapter is now part of the first');
  assert.ok(book.chapters.every(c => c.edition > Math.max(...before.chapters.map(old => old.edition))));
  assert.deepEqual((await readdir(path.join(dir, 'audio'))).sort(), audio);

  // It survives a restart, and so does the way back.
  const again = await studio(scripted(answer), s.folder), copy = again.library.get(book.id)!;
  assert.deepEqual(copy, JSON.parse(JSON.stringify(book)));
  assert.equal((await again.api.request(`/api/books/${book.id}/index/undo`, post())).status, 200);
  assert.deepEqual([copy.index.from, copy.chapters.map(c => [c.title, c.status, c.voiced])], ['headings', before.chapters.map(c => [c.title, c.status, c.voiced])]);
  assert.equal((await again.library.scenes(copy, 1)).length, before.chapters[1].scenes.length);
  await again.library.undoIndex(copy);
  assert.deepEqual([copy.index.from, copy.chapters.length], ['ai', 2]);
  await again.library.settle();

  // A failure leaves everything as it was. A third index forgets the first one.
  plan = () => '{"chapters":[]}';
  await s.producer.index(book);
  assert.match(book.index.error ?? '', /sin contenido/);
  assert.equal(book.chapters.length, 2);
  plan = prompt => JSON.stringify({ chapters: entries(prompt).slice(0, 1) });
  await s.producer.index(book);
  await s.idle();
  assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1']);
  assert.deepEqual((await readdir(dir)).filter(name => /^(?:text|scenes)/.test(name)).sort(), ['scenes-1', 'scenes-2', 'text-1', 'text-2']);
  assert.ok((await readdir(path.join(dir, 'audio'))).length < audio.length, 'and the recordings nobody uses any more');
});

test('looking for chapters can be stopped, and needs an AI', async () => {
  const s = await studio({ label: 'lento', small: false, ask: question => new Promise((_, reject) => question.signal?.addEventListener('abort', () => reject(question.signal?.reason))) });
  const book = await load(s);
  void s.producer.index(book);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(book.index.progress, 0);
  await s.api.request(`/api/books/${book.id}/stop`, post());
  await s.idle();
  assert.deepEqual(book.index, { from: 'headings', edition: 0 });
  const none = new Producer({ library: s.library, recorder: { voices: [], speaks: () => false, record: async () => null }, settings: () => ({ provider: 'none', model: '', effort: 'low', voices: false, ahead: false, context: null, custom: [] }), open: async () => null });
  await none.index(book);
  assert.match(book.index.error ?? '', /Hace falta una IA/);

  // Books from before the whole file was kept.
  await rm(path.join(s.folder, book.id, 'source.json'));
  const source = await s.library.source(book);
  assert.deepEqual(source.filter(line => line.added).map(line => line.text), book.chapters.map(c => c.title));
});
