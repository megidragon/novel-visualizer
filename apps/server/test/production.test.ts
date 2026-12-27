import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { BookInfo, Scene, Settings } from '@nv/core';
import { ModelError, type Model } from '../src/ai/index.ts';
import { createApi } from '../src/api.ts';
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
  let settings: Settings = { provider: 'none', model: '', effort: 'low', voices: true, ahead: true };
  const producer = new Producer({ library, recorder, settings: () => settings, open: typeof model === 'function' ? model : async () => model });
  const api = createApi({ library, producer, recorder, settings: { get: () => settings, set: async change => (settings = { ...settings, ...(change as Partial<Settings>) }) } });
  const idle = async (): Promise<void> => {
    while (producer.busy) await new Promise(resolve => setTimeout(resolve, 5));
    await library.settle();
  };
  const json = async <T>(url: string, init?: RequestInit): Promise<T> => (await api.request(url, init)).json() as Promise<T>;
  return { folder, library, producer, api, recorded, idle, json, settings: (change: Partial<Settings>) => (settings = { ...settings, ...change }) };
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

  const { scenes, lines } = await s.json<{ scenes: Scene[]; lines: unknown[] }>(`/api/books/${book.id}/chapters/0`);
  assert.equal(scenes.reduce((sum, scene) => sum + scene.beats.length, 0), lines.length);
  const audio = await s.api.request(`/api/books/${book.id}/audio/${scenes[0].audio?.file}`, { headers: { range: 'bytes=4-7' } });
  assert.deepEqual([audio.status, audio.headers.get('content-range'), await audio.text()], [206, 'bytes 4-7/14', '0123']);

  const again = await studio(undefined, s.folder);
  const reopened = await again.json<BookInfo>(`/api/books/${book.id}`);
  assert.deepEqual(reopened, ready);
  await again.api.request(`/api/books/${book.id}`, { method: 'DELETE' });
  assert.deepEqual((await readdir(s.folder)).filter(name => name.startsWith('el-faro')), []);
});

test('directing again replaces scenes and recordings', async () => {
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
  assert.equal(second.length, first.length);
  assert.ok(second.every(name => !first.includes(name)));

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
  assert.deepEqual([chapter.status, chapter.error, scenes.at(-1)!.beats.at(-1)!.line], ['ready', undefined, chapter.lines - 1]);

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
  let release = (): void => undefined;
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
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual([book.surveying, book.chapters[0].status, book.chapters[1].status], [true, 'directing', 'queued']);
  release();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(book.surveying, false);
  s.producer.cancel(book, 0);
  assert.deepEqual([book.chapters[0].status, book.chapters[0].scenes.length], ['idle', 0]);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(book.chapters[1].status, 'directing', 'the next one goes on');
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
