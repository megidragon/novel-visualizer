import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookInfo } from '@nv/core';
import { Agents, ModelError, withoutPrograms } from '../src/ai/index.ts';
import { epub, prose } from './fixtures.ts';
import { house } from './house.ts';
import { novel, town } from './town.ts';

type House = Awaited<ReturnType<typeof house>>;

const SURVEY = JSON.stringify({ logline: 'Un faro.', characters: [{ name: 'Marta' }], places: [{ id: 'faro', name: 'El faro' }] });
const SCENES = JSON.stringify({ scenes: [{ from: 0, title: 'La torre', place: 'faro', time: 'dusk', register: 'now', cast: [{ who: 'marta' }] }] });

/** A book whose director is the agent of the reader. */
async function shelf(s: House, title: string): Promise<BookInfo> {
  const form = new FormData(), pages = [1, 2, 3].map(n => ({ name: `c${n}.xhtml`, body: `<h1>Capítulo ${n}</h1>${Array.from({ length: 6 }, (_, k) => `<p>${prose(3, k)}</p>`).join('')}` }));
  form.set('file', new File([epub(pages, { title }) as Uint8Array<ArrayBuffer>], 'libro.epub'));
  const book = (await (await s.api.request('/api/books', { method: 'POST', body: form })).json()) as BookInfo;
  await s.visit()('PATCH', `/books/${book.id}`, { director: { provider: 'agent' } });
  return book;
}

/** Only what an agent has: the token, and nothing of the browser. */
const agent = (s: House, token: string) => async (url: string, body?: string): Promise<{ status: number; word: string; id: string; guide: string; text: string; json: any }> => {
  const response = await s.api.request(`/api/agent${url}`, { method: body === undefined ? 'GET' : 'POST', body, headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-length': `${Buffer.byteLength(body)}` }) } });
  const text = await response.text(), [word, id, guide] = text.split('\n')[0].split(' ');
  return { status: response.status, word, id, guide, text, json: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
};
const tokenOf = async (s: House, jar = {}): Promise<string> => (await s.visit(jar)('POST', '/token')).said.token;

test('an agent orders chapters, takes the work, brings the answers and is told when it ends', async () => {
  const s = await house(), visit = s.visit(), book = await shelf(s, 'El faro'), come = agent(s, await tokenOf(s)), at = `/books/${book.id}`;
  assert.deepEqual((await come('/books')).json, [{ id: book.id, title: 'El faro', author: 'Autora', language: 'es', agent: true, waiting: false, pending: 3 }]);
  assert.equal((await come(`${at}/task`)).word, 'DONE');
  for (const wrong of ['{}', '{"count":0}', '{"chapters":[0]}', '{"chapters":[4]}', '{"chapters":[]}', 'nada']) assert.equal((await come(`${at}/direct`, wrong)).status, 400, wrong);
  assert.deepEqual([(await come(`${at}/direct`, '{"chapters":[1]}')).status, (await come(`${at}/direct`, '{"count":1}')).json.waiting], [202, true]);
  assert.deepEqual((await visit('GET', at)).said.agent, { seen: null });

  const first = await come(`${at}/task`);
  assert.deepEqual([first.status, first.word, first.guide], [200, 'TASK', 'book_survey']);
  assert.match(first.text, /BOOK: El faro/);
  assert.equal((await come(`${at}/task`)).id, first.id, 'asking twice does not lose it');
  assert.match((await come('/guides/book_survey')).text, /art director/);
  assert.equal((await come('/guides/constructor')).status, 404);
  assert.ok((await visit('GET', at)).said.agent.seen);

  for (const bad of ['no sé hacerlo', '{"characters": [{"name": "Mar']) assert.deepEqual([(await come(`${at}/tasks/${first.id}`, bad)).status, (await come(`${at}/task`)).id], [422, first.id]);
  assert.equal((await come(`${at}/tasks/${first.id}`, SURVEY)).word, 'ACCEPTED');
  assert.equal((await come(`${at}/tasks/${first.id}`, SURVEY)).status, 409);

  for (let chapter = 1; chapter <= 2; chapter++) {
    const task = await come(`${at}/task`);
    assert.equal(task.guide, 'chapter_direction');
    assert.match(task.text, new RegExp(`CHAPTER: Capítulo ${chapter}`));
    assert.equal((await come(`${at}/tasks/${task.id}`, SCENES)).word, 'ACCEPTED');
  }
  assert.equal((await come(`${at}/task`)).word, 'DONE');
  assert.deepEqual((await come(at)).json.chapters.map((c: { number: number; status: string; scenes: number }) => [c.number, c.status, c.scenes]), [[1, 'ready', 1], [2, 'ready', 1], [3, 'idle', 0]]);
  const { said } = await visit('GET', at);
  assert.deepEqual([said.bible.logline, said.usage.calls, 'agent' in said], ['Un faro.', 3, false]);
});

test('an agent that does not come keeps nobody waiting', async () => {
  const s = await house(), visit = s.visit(), slow = await shelf(s, 'Uno'), other = await shelf(s, 'Dos'), quick = await shelf(s, 'Tres'), come = agent(s, await tokenOf(s));
  await visit('PATCH', `/books/${quick.id}`, { director: { provider: 'none' } });
  for (const { id } of [slow, other, quick]) await visit('POST', `/books/${id}/direct`, { count: 1 });
  for (let i = 0; i < 200 && s.library.get(quick.id)?.chapters[0].status !== 'ready'; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(s.library.get(quick.id)?.chapters[0].status, 'ready');
  assert.match((await come(`/books/${other.id}/task`)).text, /BOOK: Dos/);

  const { id } = await come(`/books/${slow.id}/task`);
  await visit('POST', `/books/${slow.id}/stop`);
  assert.deepEqual([(await come(`/books/${slow.id}/tasks/${id}`, SURVEY)).status, (await come(`/books/${slow.id}/task`)).word, s.library.get(slow.id)?.chapters[0].status, s.library.get(slow.id)?.agent], [409, 'DONE', 'idle', undefined]);
  await visit('POST', `/books/${other.id}/stop`);
});

test('an agent cannot spend what another AI costs', async () => {
  const s = await house(), book = await shelf(s, 'El faro'), come = agent(s, await tokenOf(s));
  await s.visit()('PATCH', `/books/${book.id}`, { director: { provider: 'openrouter' } });
  for (const what of ['direct', 'index']) assert.equal((await come(`/books/${book.id}/${what}`, '{"count":1}')).status, 409);
  assert.equal(s.library.get(book.id)?.chapters[0].status, 'idle');
  assert.equal((await come('/books/ninguno/task')).status, 404);
});

test('an agent does not throw away what someone has directed by hand, unless they agree', async () => {
  const s = await house(), visit = s.visit(), book = await shelf(s, 'El faro'), come = agent(s, await tokenOf(s)), at = `/books/${book.id}`;
  await visit('POST', `${at}/chapters/1/draft`, { how: 'blank' });
  assert.deepEqual((await come(at)).json.chapters.map((c: { hand: boolean; scenes: number }) => [c.hand, c.scenes]), [[false, 0], [true, 1], [false, 0]]);
  const refused = await come(`${at}/direct`, '{"chapters":[1,2],"again":true}');
  assert.equal(refused.status, 409);
  assert.match(refused.json.error, /a mano estos capítulos: 2\..*"hand": true/);
  assert.deepEqual(s.library.get(book.id)?.chapters.map(c => c.status), ['idle', 'ready', 'idle'], 'not even the others');
  assert.equal((await come(`${at}/direct`, '{"chapters":[2]}')).json.waiting, false, 'without «again» it stays as it is');
  assert.equal((await come(`${at}/direct`, '{"chapters":[2],"again":true,"hand":true}')).json.waiting, true);
  await visit('POST', `${at}/stop`);
  assert.deepEqual([s.library.get(book.id)?.chapters[1].status, s.library.get(book.id)?.chapters[1].hand], ['ready', true], 'and it is still there if nothing comes of it');
});

test('each user has a token that can be seen again, changed and taken away, and only opens the door of the agents', async () => {
  const s = await house(), home = await tokenOf(s), PASSWORD = 'una frase de prueba', ana = {}, luis = {};
  assert.equal((await agent(s, home)('/books')).status, 200);
  for (const [name, jar] of [['ana', ana], ['luis', luis]] as const) {
    await s.accounts.set(name, PASSWORD);
    await s.visit(jar)('POST', '/session', { name, password: PASSWORD });
  }
  assert.equal((await agent(s, home)('/books')).status, 401, 'the one from before there were users');
  assert.equal((await s.visit()('GET', '/token')).status, 401);
  assert.equal((await s.visit(ana)('GET', '/token')).said.token, null);
  const hers = await tokenOf(s, ana), his = await tokenOf(s, luis);
  assert.match(hers, /^nv_[\w-]{43}$/);
  assert.deepEqual([(await s.visit(ana)('GET', '/token')).said.token, (await s.visit(luis)('GET', '/token')).said.token], [hers, his]);

  for (const url of ['/books', '/state', '/token', '/manual', '/agents', '/agent/../books']) assert.equal((await s.api.request(`/api${url}`, { headers: { authorization: `Bearer ${hers}` } })).status, 401, url);
  for (const wrong of ['inventado', '', `${hers}x`]) assert.equal((await agent(s, wrong)('/books')).status, 401);
  assert.equal((await s.visit(ana)('GET', '/agent/books')).status, 401, 'a session is not a token');

  const next = await tokenOf(s, ana);
  assert.deepEqual([(await agent(s, hers)('/books')).status, (await agent(s, next)('/books')).status, (await agent(s, his)('/books')).status], [401, 200, 200]);
  await s.visit(ana)('DELETE', '/token');
  assert.equal((await agent(s, next)('/books')).status, 401);
  await s.accounts.remove('luis');
  await s.accounts.set('luis', PASSWORD);
  assert.deepEqual([(await agent(s, his)('/books')).status, await s.accounts.token('luis')], [401, null], 'who comes later with the same name');
});

test('an agent works only for whoever its token belongs to, also in their version of the book of another', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`, hers = agent(s, (await s.ana('POST', '/token')).said.token), his = agent(s, (await s.luis('POST', '/token')).said.token), boss = agent(s, (await s.admin('POST', '/token')).said.token);
  await s.ana('PATCH', at, { director: { provider: 'agent' } });
  assert.deepEqual([(await hers('/books')).json.map((b: { id: string }) => b.id), (await his('/books')).json, (await boss('/books')).json], [[book.id], [], []]);
  await s.ana('PUT', `${at}/public`, { on: true });
  for (const other of [his, boss]) for (const [url, body] of [[at], [`${at}/task`], [`${at}/direct`, '{"count":1}'], [`${at}/index`, ''], [`${at}/tasks/x`, '{}']] as const) assert.equal((await other(url, body)).status, 404, 'what is public is only watched');

  const mine = (await s.luis('POST', `${at}/version`)).said as BookInfo, there = `/books/${mine.id}`;
  await s.luis('PATCH', there, { director: { provider: 'agent' } });
  assert.deepEqual((await his('/books')).json, [{ id: mine.id, title: 'Faro', author: 'Yo', language: 'es', version: true, agent: true, waiting: false, pending: 3 }]);
  assert.equal((await hers(there)).status, 404);
  assert.equal((await his(`${there}/index`, '')).status, 409, 'its chapters are those of the original');
  assert.equal((await his(`${there}/direct`, '{"chapters":[2]}')).json.waiting, true);
  assert.equal((await hers(`${at}/task`)).word, 'DONE', 'nobody does the work of another');
  for (let task = await his(`${there}/task`); task.word === 'TASK'; task = await his(`${there}/task`)) assert.equal((await his(`${there}/tasks/${task.id}`, task.guide === 'book_survey' ? SURVEY : SCENES)).word, 'ACCEPTED');
  await s.idle();
  assert.deepEqual([book.chapters[1].status, (await his(there)).json.chapters.map((c: { status: string; versions: number }) => [c.status, c.versions])], ['idle', [['idle', 0], ['ready', 1], ['idle', 0]]]);
  assert.deepEqual(s.seats, [], 'and no key is used');
  assert.equal(((await s.nobody('GET', `/books/${mine.id}`)).said as BookInfo).agent, undefined, 'whether an agent comes is only for its reader');

  // The manual only talks about what they can direct.
  const about = async (visit: typeof s.ana, id: string): Promise<string> => JSON.stringify((await visit('GET', `/manual?book=${id}`)).said);
  assert.deepEqual([(await about(s.luis, mine.id)).includes(`/books/${mine.id}/task`), (await about(s.luis, book.id)).includes(book.id)], [true, false]);
  await s.ana('PUT', `${at}/public`, { on: false });
  assert.deepEqual([(await his('/books')).json, (await his(`${there}/task`)).status], [[], 404], 'its text is not public any more');
});

test('whoever does not run the application orders a few chapters at a time, and an agent does not fill it either', async () => {
  const s = await town(), book = await novel(s, 'ana', Array.from({ length: 40 }, (_, i) => i)), at = `/books/${book.id}`, come = agent(s, (await s.ana('POST', '/token')).said.token);
  await s.ana('PATCH', at, { director: { provider: 'agent' } });
  assert.equal((await come(`${at}/direct`, '{"count":40}')).status, 202);
  assert.equal(book.chapters.filter(c => c.status !== 'idle').length, 20);
  assert.equal((await come(`${at}/direct`, '{"count":1}')).status, 429);
  await s.ana('POST', `${at}/stop`);
  assert.deepEqual([book.agent, book.chapters.every(c => c.status === 'idle')], [undefined, true]);
});

test('an agent can direct a single chapter of a book that another AI directs', async () => {
  const s = await house(), visit = s.visit(), book = await shelf(s, 'El faro'), come = agent(s, await tokenOf(s)), at = `/books/${book.id}`;
  await visit('PATCH', at, { director: { provider: 'openrouter' } });
  await visit('POST', `${at}/chapters/1/direct`, { director: { provider: 'agent' } });
  assert.deepEqual((await come('/books')).json.map((b: { agent: boolean; waiting: boolean }) => [b.agent, b.waiting]), [[false, true]]);
  for (let task = await come(`${at}/task`); task.word === 'TASK'; task = await come(`${at}/task`)) await come(`${at}/tasks/${task.id}`, task.guide === 'book_survey' ? SURVEY : SCENES);
  assert.deepEqual([s.library.get(book.id)?.chapters.map(c => c.status), s.library.get(book.id)?.chapters[1].takes.length, s.library.get(book.id)?.agent], [['idle', 'ready', 'idle'], 1, undefined]);
  assert.equal((await come(`${at}/direct`, '{"count":1}')).status, 409, 'and not the others');
});

test('the manual carries the address of this server and the book, and never a token', async () => {
  const s = await house(), book = await shelf(s, 'El faro'), token = await tokenOf(s);
  const response = await s.api.request(`/api/manual?book=${book.id}`, { headers: { host: 'localhost:4321' } }), text = await response.text();
  assert.match(response.headers.get('content-disposition') ?? '', /^attachment; filename="novel-visualizer-api-[\w-]+\.md"$/);
  assert.ok(text.includes(`http://localhost:4321/api/agent/books/${book.id}/task`) && text.includes('El faro') && !text.includes(token) && !text.includes('undefined'));
});

test('a question nobody answers ends by itself', async () => {
  const question = { system: '', prompt: '', name: 'x', shape: { parse: (v: unknown) => v, json: () => ({}), doc: () => '' } };
  // Its clock does not keep the program open.
  const alive = setTimeout(() => undefined, 5000);
  await assert.rejects(new Agents(20).model('libro').ask(question), (error: unknown) => error instanceof ModelError && error.trouble === 'setup');
  clearTimeout(alive);
});

test('far from the reader, only the programs that are there, or are in use, are shown', () => {
  const list = (['claude-cli', 'agent', 'codex', 'grok', 'openrouter'] as const).map(id => ({ id, label: id, hint: '', effort: false, ready: id === 'grok' || id === 'agent', detail: '', models: [] }));
  assert.deepEqual(withoutPrograms(list, new Set(['codex'])).map(p => p.id), ['agent', 'codex', 'grok', 'openrouter']);
});
