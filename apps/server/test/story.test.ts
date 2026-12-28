import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Line, Scene } from '@nv/core';
import { emptyBible } from '../src/direct/bible.ts';
import { directChapter } from '../src/direct/director.ts';
import { tellStory, type Shelf } from '../src/direct/story.ts';
import { house } from './house.ts';
import { scripted } from './scripted.ts';

const said = (n: number): Line[] => [{ kind: 'n', text: `Texto del ${n}.` }, { kind: 'd', text: `Hola ${n}.` }];
const scene = (n: number, story?: string): Scene => ({ title: `Escena ${n}`, place: 'faro', cast: [{ who: 'marta' }], story }) as unknown as Scene;
const shelf = (count: number, scenes: (n: number) => Scene[] = () => []): Shelf => ({ titles: Array.from({ length: count }, (_, i) => `T${i + 1}`), lines: async n => said(n + 1), scenes: async n => scenes(n) });
const order = (text: string): string[] => [...text.matchAll(/Texto del (\d+)|Chapter (\d+)/g)].map(m => m[1] ?? `r${m[2]}`);

test('the story goes in the order of the book, with what is further back in short', async () => {
  const { text, sent } = await tellStory(shelf(9, n => [scene(n, n === 0 ? 'Marta llega.' : undefined)]), 4, { before: 2, after: 1 }, true, 50_000);
  assert.deepEqual(order(text), ['r1', 'r2', '3', '4', '5', '6']);
  assert.deepEqual(sent, { before: 2, after: 1 });
  assert.match(text, /Chapter 1 \(T1\): Marta llega\./);
  assert.match(text, /Chapter 2 \(T2\): Escena 1 \(faro, marta\)/, 'chapters directed before there were summaries');
  assert.match(text, /—Hola 3\./);
});

test('a chapter directed in one piece is not told twice, and an empty shelf tells nothing', async () => {
  assert.deepEqual(order((await tellStory(shelf(3), 1, { before: 1, after: 1 }, false, 50_000)).text), ['1', '3']);
  assert.equal((await tellStory(shelf(1), 0, { before: 5, after: 5 }, false, 50_000)).text, '');
  assert.equal((await tellStory(shelf(3), 2, { before: 0, after: 0 }, false, 50_000)).text, '', 'nothing before has been directed');
});

test('what does not fit is left out from the furthest', async () => {
  const { sent, text } = await tellStory(shelf(40), 20, { before: 20, after: 19 }, true, 200);
  assert.ok(sent.before >= 1 && sent.before < 20 && sent.after < 19, JSON.stringify(sent));
  assert.ok(order(text).includes('20') && !order(text).includes('1'));
});

test('directing with context sends the story first, saves what happens and says when it did not fit', async () => {
  const answer = JSON.stringify({ synopsis: 'Marta enciende el faro.', scenes: [{ from: 0, title: 'Luz', place: 'faro', cast: [] }] });
  const model = scripted(() => answer), notices: string[] = [], onNotice = (text: string): void => void notices.push(text);
  const job = { book: { title: 'El faro', author: '', language: 'es' }, chapter: 1, title: 'T2', lines: said(2), bible: emptyBible(), previous: null, model };
  const scenes = await directChapter({ ...job, story: { context: { before: 1, after: 0 }, shelf: shelf(3) } }, { onNotice });
  assert.ok(model.prompts[0].startsWith('STORY'));
  assert.ok(model.prompts[0].indexOf('Texto del 1') < model.prompts[0].indexOf('BOOK: El faro'));
  assert.equal(scenes[0].story, 'Marta enciende el faro.');
  assert.deepEqual(notices, []);
  await directChapter({ ...job, story: { context: { before: 1, after: 1 }, shelf: shelf(3) }, model: Object.assign(scripted(() => answer), { room: 10 }) }, { onNotice });
  assert.match(notices[0], /recibió enteros 0 de los capítulos anteriores y 0 de los siguientes/);
  const plain = scripted(() => answer);
  await directChapter({ ...job, model: plain }, {});
  assert.ok(!plain.prompts[0].includes('STORY'));
});

test('how much context is chosen for everything, for a book or for one chapter', async () => {
  const model = scripted(question => (question.name === 'book_survey' ? JSON.stringify({ logline: 'x', characters: [], places: [{ id: 'faro', name: 'Faro' }] }) : JSON.stringify({ synopsis: 'Pasa algo.', scenes: [{ from: 0, title: 'Luz', place: 'faro', cast: [] }] })));
  const s = await house({ open: async () => model }), visit = s.visit();
  const book = await s.library.addLines({ title: 'Faro', author: '', language: 'es', index: 'contents', chapters: [1, 2, 3].map(n => ({ title: `T${n}`, lines: said(n) })) }, 'text');
  const last = async (): Promise<string[]> => (await s.idle(), order(model.prompts.at(-1)!.split('BOOK:')[0]));

  await visit('POST', `/books/${book.id}/chapters/0/direct`, {});
  assert.deepEqual(await last(), []);
  assert.deepEqual((await visit('PUT', '/settings', { context: { before: 9999, after: -3 } })).said.context, { before: 300, after: 0 });
  assert.deepEqual((await visit('PUT', '/settings', { effort: 'high' })).said.context, { before: 300, after: 0 }, 'other changes leave it as it was');
  await visit('POST', `/books/${book.id}/chapters/1/direct`, {});
  assert.deepEqual(await last(), ['1']);
  assert.deepEqual((await visit('PATCH', `/books/${book.id}`, { director: { context: { before: 0, after: 1 } } })).said.director.context, { before: 0, after: 1 });
  await visit('POST', `/books/${book.id}/chapters/1/direct`, { again: true });
  assert.deepEqual(await last(), ['r1', '3']);
  await visit('POST', `/books/${book.id}/chapters/1/direct`, { again: true, director: { context: null } });
  assert.deepEqual(await last(), []);
  await visit('POST', `/books/${book.id}/chapters/1/direct`, { again: true, director: { context: { before: 1, after: 1 } } });
  assert.deepEqual(await last(), ['1', '3']);
  assert.deepEqual(book.director?.context, { before: 0, after: 1 }, 'what is for one time stays there');
  assert.ok((await visit('GET', `/books/${book.id}/chapters/1`)).said.scenes.every((one: Scene) => !('story' in one)));
});
