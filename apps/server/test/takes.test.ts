/** A chapter can be directed in more than one way, and all of them are kept. */
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { BookInfo, ChapterInfo, Director, Line, Scene, Version } from '@nv/core';
import { ModelError } from '../src/ai/index.ts';
import type { Library } from '../src/library.ts';
import { house } from './house.ts';
import { scripted } from './scripted.ts';
import { lines, novel, recorder, town } from './town.ts';

/** Every model calls its scenes by its own name. */
const cast = (stop: { at?: string } = {}) => async ({ model, effort }: Pick<Director, 'model' | 'effort'>) => ({
  ...scripted(question => {
    if (question.name === 'book_survey') return JSON.stringify({ logline: 'Un faro.', characters: [{ name: 'Marta' }], places: [{ id: 'faro', name: 'El faro' }] });
    return stop.at === model ? new ModelError('busy', 'Se cayó.') : JSON.stringify({ synopsis: 'Secreto.', scenes: [{ from: 0, title: model || 'el de siempre', place: 'faro', cast: [{ who: 'marta' }] }] });
  }),
  label: model || 'el de siempre', effort,
});
const titles = async (library: Library, book: BookInfo, n: number): Promise<string[]> => Promise.all(book.chapters[n].takes.map(async ({ id }) => (await library.scenes(book, n, id))[0].title));
const files = (folder: string, ...at: string[]): Promise<string[]> => readdir(path.join(folder, ...at)).then(names => names.sort());

test('directing a chapter again loses nothing, and its owner chooses which one is watched', async () => {
  const s = await house({ open: cast(), recorder }), visit = s.visit();
  const { id } = await s.library.addLines({ title: 'Faro', author: '', language: 'es', index: 'contents', chapters: [1, 2].map(n => ({ title: `C${n}`, lines: lines(n) })) }, 'text'), at = `/books/${id}/chapters/0`;
  const book = s.library.get(id)!, chapter = (): ChapterInfo => book.chapters[0];
  await visit('PUT', '/settings', { provider: 'openrouter', model: 'uno', voices: true });
  await visit('POST', `${at}/direct`, {});
  await s.idle();
  await visit('POST', `${at}/direct`, { again: true, director: { model: 'dos', effort: 'high', context: { before: 3, after: 9 } } });
  await s.idle();
  assert.deepEqual([chapter().take, chapter().takes.map(t => [t.id, t.by, t.effort, t.context, t.scenes, t.voiced, t.usage?.calls])], [2, [[1, 'uno', 'medium', null, 1, 1, 1], [2, 'dos', 'high', { before: 0, after: 1 }, 1, 1, 1]]]);
  assert.equal(book.director, null, 'the other model was for that time only');
  assert.deepEqual(await titles(s.library, book, 0), ['uno', 'dos']);
  assert.deepEqual([await files(s.folder, id, 'scenes'), (await files(s.folder, id, 'audio')).length], [['001.2.json', '001.json'], 2]);

  const watched = async (query = ''): Promise<string> => (await visit('GET', `${at}${query}`)).said.scenes[0].title;
  assert.deepEqual([await watched(), await watched('?take=1'), await watched('?take=9')], ['dos', 'uno', 'dos']);
  const { edition } = chapter();
  assert.equal((await visit('PUT', at, { take: 1 })).said.take, 1);
  assert.deepEqual([await watched(), chapter().edition > edition], ['uno', true]);
  assert.equal((await visit('PUT', at, { take: 7 })).status, 404);

  // What is chosen is what the next chapters are told.
  assert.equal((await s.library.told(book, 0))[0].title, 'uno');
  await s.library.settle();
  const again = await house({ folder: s.folder }), back = again.library.get(id)!;
  assert.deepEqual([back.chapters[0].take, await titles(again.library, back, 0)], [1, ['uno', 'dos']]);

  assert.equal((await visit('DELETE', `${at}?take=1`)).said.take, 2, 'without the one that was watched, the last one is');
  await s.library.settle();
  assert.deepEqual([await watched(), await files(s.folder, id, 'scenes'), (await files(s.folder, id, 'audio')).length], ['dos', ['001.2.json'], 1]);
  assert.equal((await visit('DELETE', at)).status, 409, 'the only one stays');
  assert.equal((await visit('DELETE', `${at}?take=1`)).status, 404);
  await visit('POST', `${at}/direct`, { again: true });
  await s.idle();
  assert.deepEqual(chapter().takes.map(t => t.id), [2, 3]);
});

test('what does not reach the end leaves the others as they were', async () => {
  const stop: { at?: string } = {}, s = await house({ open: cast(stop), recorder }), visit = s.visit();
  const { id } = await s.library.addLines({ title: 'Faro', author: '', language: 'es', index: 'contents', chapters: [{ title: 'C', lines: lines(1) }] }, 'text'), at = `/books/${id}/chapters/0`, book = s.library.get(id)!;
  await visit('PUT', '/settings', { provider: 'openrouter', model: 'uno', voices: true });
  await visit('POST', `${at}/direct`, {});
  await s.idle();
  const before = structuredClone(book.chapters[0]);

  stop.at = 'dos';
  await visit('POST', `${at}/direct`, { again: true, director: { model: 'dos' } });
  await s.idle();
  assert.deepEqual([book.chapters[0].status, book.chapters[0].notice, book.chapters[0].takes], ['ready', 'No se pudo dirigir de nuevo. Se cayó.', before.takes]);

  s.producer.direct(book, 0, true);
  s.producer.cancel(book, 0);
  await s.idle();
  assert.deepEqual([book.chapters[0].status, book.chapters[0].notice, book.chapters[0].takes, await files(s.folder, id, 'scenes'), (await files(s.folder, id, 'audio')).length], ['ready', 'No se pudo dirigir de nuevo. Se cayó.', before.takes, ['001.json'], 1], 'and stopping it changes nothing');
});

test('one that is stopped halfway leaves nothing, although the next one takes its number', async () => {
  let arrived = (): void => undefined;
  const models = cast(), halfway = new Promise<void>(resolve => (arrived = resolve));
  const s = await house({ recorder, open: async settings => {
    const model = await models(settings);
    // It answers the first part of the chapter and thinks about the second one for ever.
    return settings.model !== 'lento' ? model : { ...model, ask: question => (question.prompt.includes('part 2 of') ? (arrived(), new Promise((_, reject) => question.signal!.addEventListener('abort', () => reject(new Error('stopped'))))) : model.ask(question)) };
  } });
  const long = Array.from({ length: 300 }, (_, i): Line => ({ kind: 'n', text: `La línea ${i} dice que el mar estaba en calma y que nadie miraba hacia la torre.` }));
  const { id } = await s.library.addLines({ title: 'Faro', author: '', language: 'es', index: 'contents', chapters: [{ title: 'C', lines: long }] }, 'text'), book = s.library.get(id)!;
  s.producer.direct(book, 0, false, { provider: 'openrouter', model: 'uno' });
  await s.idle();
  const [, was] = [await titles(s.library, book, 0), structuredClone(book.chapters[0].takes)];

  s.producer.direct(book, 0, true, { provider: 'openrouter', model: 'lento' });
  await halfway;
  assert.deepEqual([book.chapters[0].status, book.chapters[0].take, (await s.library.scenes(book, 0))[0].title, (await s.library.scenes(book, 0, 2))[0].title], ['directing', 1, 'uno', 'lento'], 'meanwhile the other one can be watched');
  s.producer.cancel(book, 0);
  s.producer.direct(book, 0, true, { provider: 'openrouter', model: 'tres' });
  await s.idle();
  const { take, takes } = book.chapters[0], saved = JSON.parse(await readFile(path.join(s.folder, id, 'scenes', '001.2.json'), 'utf8')) as Scene[];
  assert.deepEqual([take, takes[0], await titles(s.library, book, 0), saved[0].title, await files(s.folder, id, 'scenes')], [2, was[0], ['uno', 'tres'], 'tres', ['001.2.json', '001.json']]);
  assert.deepEqual((await files(s.folder, id, 'audio')).length, takes.reduce((sum, t) => sum + t.voiced, 0), 'nor its recordings');
});

test('from outside they can be watched too, and nothing else', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  await s.ana('PUT', '/settings', { voices: false });
  for (const again of [false, true]) {
    await s.ana('POST', `${at}/chapters/0/direct`, { again });
    await s.idle();
  }
  await s.ana('PUT', `${at}/public`, { on: true });
  const seen = (await s.nobody('GET', at)).said as BookInfo;
  assert.deepEqual(seen.chapters[0].takes.map(t => [t.id, t.by, 'usage' in t, 'seconds' in t]), [[1, 'de mentira', false, false], [2, 'de mentira', false, false]]);
  const mine = (await s.luis('POST', `${at}/version`)).said as BookInfo;
  for (let i = 0; i < 2; i++) {
    await s.luis('POST', `/books/${mine.id}/chapters/0/direct`, { again: true });
    await s.idle();
  }
  const all = (await s.nobody('GET', `${at}/versions`)).said as Version[];
  assert.deepEqual(all.map(v => [v.by, v.takes[0].now, v.takes[0].all.map(t => t.id), v.takes[1]]), [['ana', 2, [1, 2], undefined], ['luis', 2, [1, 2], undefined]]);
  assert.equal((await s.nobody('GET', `${at}/chapters/0?take=1`)).said.scenes.length, 1);
  for (const [visit, status] of [[s.luis, 403], [s.nobody, 401]] as const) for (const [method, body] of [['PUT', { take: 1 }], ['DELETE', undefined]] as const) assert.equal((await visit(method, `${at}/chapters/0?take=1`, body)).status, status);

  // In a version even the only one can go, and the chapter with it.
  assert.equal((await s.luis('DELETE', `/books/${mine.id}/chapters/0?take=2`)).said.take, 1);
  const left = (await s.luis('DELETE', `/books/${mine.id}/chapters/0`)).said as ChapterInfo;
  assert.deepEqual([left.status, left.take, left.takes, left.scenes], ['idle', 0, [], []]);
  assert.deepEqual(await files(s.folder, book.id, 'versions', mine.id.split('~')[1], 'scenes'), []);
});

test('the takes of a version go with its chapter when the original gets another index', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  for (const again of [false, true]) {
    await s.ana('POST', `${at}/chapters/1/direct`, { again });
    await s.idle();
  }
  await s.ana('PUT', `${at}/public`, { on: true });
  const mine = s.library.get((await s.luis('POST', `${at}/version`)).said.id)!;
  for (let i = 0; i < 2; i++) {
    await s.luis('POST', `/books/${mine.id}/chapters/1/direct`, { again: true });
    await s.idle();
  }
  const kept = async (one: BookInfo, n: number): Promise<unknown> => [one.chapters[n].take, one.chapters[n].takes.length, (await Promise.all([1, 2].map(id => s.library.scenes(one, n, id)))).map(([scene]) => [scene.id, scene.chapter, s.library.audio(one, scene.audio!.file) !== null])];
  await s.library.reindex(book, [2, 1].map(n => ({ title: `Otro ${n}`, lines: lines(n) })), { from: 'ai' });
  for (const each of [book, mine]) assert.deepEqual(await kept(each, 0), [2, 2, [['c1s1', 0, true], ['c1s1', 0, true]]], each.id);
  await s.ana('DELETE', `${at}/chapters/0?take=1`);
  await s.library.undoIndex(book);
  assert.deepEqual(await kept(mine, 1), [2, 2, [['c2s1', 1, true], ['c2s1', 1, true]]]);
  assert.deepEqual([book.chapters[1].takes.map(t => t.voiced), book.chapters[1].take], [[0, 1], 2], 'the recordings of the one that was deleted are gone, and it knows');
  await s.library.reindex(book, [1, 2, 3].map(n => ({ title: `C${n}`, lines: lines(n) })), { from: 'ai' });
  assert.ok((await s.library.scenes(book, 1)).every(scene => s.library.audio(book, scene.audio!.file)), 'and deleting the oldest index leaves those of now');
});

test('whoever narrates is another in every take, sooner or later', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  for (const again of [false, true]) {
    await s.ana('POST', `${at}/chapters/0/direct`, { again });
    await s.idle();
  }
  await s.ana('PATCH', at, { narrator: 'high' });
  await s.idle();
  assert.deepEqual([book.chapters[0].takes.map(t => t.voiced), (await files(s.folder, book.id, 'audio')).length], [[0, 1], 1]);
  await s.ana('PUT', `${at}/chapters/0`, { take: 1 });
  await s.idle();
  assert.deepEqual([book.chapters[0].voiced, book.chapters[0].takes.map(t => t.voiced)], [1, [1, 1]], 'and it is recorded when it is chosen');
});

test('books from before there were takes', async () => {
  const s = await house(), { id } = await s.library.addLines({ title: 'Faro', author: '', language: 'es', index: 'contents', chapters: [1, 2, 3, 4, 5].map(n => ({ title: `C${n}`, lines: lines(n) })) }, 'text');
  await s.library.settle();
  const file = path.join(s.folder, id, 'book.json'), old = JSON.parse(await readFile(file, 'utf8')) as BookInfo;
  const was = [{ status: 'ready', scenes: ['c1s1'], voiced: 1, hand: true }, { status: 'error', scenes: ['c2s1'], error: 'x' }, { status: 'directing', scenes: ['c3s1'] }, { status: 'queued', scenes: ['c4s1'] }, { status: 'idle' }];
  old.chapters.forEach((chapter, n) => {
    for (const key of ['takes', 'take'] as const) delete (chapter as Partial<ChapterInfo>)[key];
    Object.assign(chapter, was[n]);
  });
  await writeFile(file, JSON.stringify(old));
  const now = (await house({ folder: s.folder })).library.get(id)!;
  assert.deepEqual(now.chapters.map(c => [c.status, c.take, c.takes.length, c.scenes.length]), [['ready', 1, 1, 1], ['error', 0, 0, 1], ['idle', 0, 0, 0], ['ready', 1, 1, 1], ['idle', 0, 0, 0]]);
  assert.deepEqual([now.chapters[0].hand, now.chapters[0].takes[0]], [true, { id: 1, at: null, by: null, scenes: 1, voiced: 1, hand: true }], 'and what was made by hand still says so');
});

test('there is an end to how many are kept', async () => {
  const s = await town(), book = await novel(s);
  book.chapters[0].takes = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, at: null, by: null, scenes: 1, voiced: 0 }));
  assert.equal((await s.ana('POST', `/books/${book.id}/chapters/0/direct`, { again: true })).status, 409);
  await s.ana('POST', `/books/${book.id}/chapters/1/draft`, { how: 'blank' });
  const { scenes } = (await s.ana('GET', `/books/${book.id}/chapters/1`)).said, mine = scenes.map((scene: Scene) => ({ ...scene, id: 'c1s1', chapter: 0 }));
  assert.equal((await s.ana('POST', `/books/${book.id}/chapters/0/draft`, { how: 'blank', again: true })).status, 409);
  assert.equal((await s.ana('PUT', `/books/${book.id}/chapters/0/scenes`, { scenes: mine, base: null, take: 77 })).status, 409, 'neither by hand');
  assert.deepEqual([(await s.ana('PUT', `/books/${book.id}/chapters/0/scenes`, { scenes: mine, base: null, take: 7 })).said.take, book.chapters[0].takes.length], [7, 20], 'but those that are there can be changed');
});
