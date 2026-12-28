/** A public book, those who read it and those who direct it in their own way. */
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { BookInfo, PublicBook, Version } from '@nv/core';
import { lines, novel, town } from './town.ts';

test('a book is of whoever brought it until it is published, and then anyone can watch it', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  await s.ana('POST', `${at}/chapters/0/direct`, {});
  await s.idle();
  assert.deepEqual(s.seats, ['ana'], 'whoever directs pays');
  for (const other of [s.luis, s.admin, s.nobody]) {
    assert.equal((await other('GET', at)).status, 404);
    assert.equal((await other('GET', `${at}/chapters/0`)).status, 404);
  }
  assert.deepEqual([(await s.ana('GET', '/books')).said.length, (await s.luis('GET', '/books')).said.length, (await s.admin('GET', '/books')).said.length, (await s.nobody('GET', '/public')).said.length], [1, 0, 0, 0]);
  assert.equal((await s.luis('PUT', `${at}/public`, { on: true })).status, 404);

  assert.ok((await s.ana('PUT', `${at}/public`, { on: true })).said.published);
  const [shelf] = (await s.nobody('GET', '/public')).said as PublicBook[];
  assert.deepEqual([shelf.id, shelf.owner, shelf.watchable, shelf.others], [book.id, 'ana', 1, 0]);
  book.chapters[0].notice = 'Algo de su IA.';
  book.chapters[1].status = 'error';
  book.chapters[1].error = 'Sin saldo.';
  const seen = (await s.nobody('GET', at)).said as BookInfo;
  assert.deepEqual([seen.guest, seen.director, seen.usage.calls, seen.chapters[0].notice, seen.chapters[1].status, seen.chapters[1].error], [true, null, 0, undefined, 'idle', undefined]);
  assert.equal((await s.ana('GET', at)).said.guest, undefined);
  const chapter = (await s.nobody('GET', `${at}/chapters/0`)).said;
  assert.deepEqual([chapter.lines, chapter.scenes.length, 'story' in chapter.scenes[0]], [[], 1, false]);
  assert.equal((await s.ana('GET', `${at}/chapters/0`)).said.lines.length, 2);
  const audio = await s.api.request(`http://localhost/api${at}/audio/${chapter.scenes[0].audio.file}`, { headers: { host: 'localhost' } });
  assert.equal(audio.status, 200);

  // Watching is all that others can do.
  for (const [method, url, body] of [['PATCH', at, { title: 'Mío' }], ['DELETE', at], ['POST', `${at}/direct`, { count: 1 }], ['POST', `${at}/chapters/1/direct`, {}], ['POST', `${at}/index`], ['POST', `${at}/stop`], ['PUT', `${at}/cover`, new Uint8Array([1])], ['DELETE', `${at}/cover`], ['PATCH', `${at}/characters/marta`, { name: 'x' }], ['PATCH', `${at}/places/faro`, {}], ['POST', `${at}/chapters/0/voice`, {}], ['DELETE', `${at}/chapters/0`]] as const) {
    assert.equal((await s.luis(method, url, body)).status, 403, `${method} ${url}`);
    assert.equal((await s.nobody(method, url, body)).status, 401, `${method} ${url}`);
  }
  assert.equal(book.title, 'Faro');

  // Another chapter of the owner is there without publishing anything again.
  await s.ana('POST', `${at}/chapters/2/direct`, {});
  await s.idle();
  assert.equal((await s.nobody('GET', '/public')).said[0].watchable, 2);
  assert.equal((await s.luis('PUT', `${at}/public`, { on: false })).status, 403);
  assert.equal((await s.admin('PUT', `${at}/public`, { on: false })).status, 200, 'whoever runs the application can take it down');
  assert.equal((await s.nobody('GET', at)).status, 404);
  assert.equal((await s.admin('PUT', `${at}/public`, { on: true })).status, 404, 'but not put it back');
});

test('others direct their own version, with their own AI, and readers choose', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  assert.equal((await s.luis('POST', `${at}/version`)).status, 404);
  await s.ana('POST', `${at}/chapters/0/direct`, {});
  await s.idle();
  await s.ana('PUT', `${at}/public`, { on: true });
  assert.equal((await s.nobody('POST', `${at}/version`)).status, 401);
  assert.equal((await s.ana('POST', `${at}/version`)).status, 409);

  const made = await s.luis('POST', `${at}/version`), mine = made.said as BookInfo;
  assert.deepEqual([made.status, mine.owner, mine.of?.id, mine.title, mine.chapters.length, mine.chapters[0].status, mine.bible?.characters[0].name], [201, 'luis', book.id, 'Faro', 3, 'idle', 'Marta']);
  assert.equal((await s.luis('POST', `${at}/version`)).said.id, mine.id, 'one each');
  assert.equal((await s.nobody('GET', `${at}/versions`)).said.length, 1, 'nothing to watch in it yet');

  s.seats.length = 0;
  await s.luis('POST', `/books/${mine.id}/chapters/0/direct`, {});
  await s.luis('POST', `/books/${mine.id}/chapters/1/direct`, {});
  await s.idle();
  assert.deepEqual(new Set(s.seats), new Set(['luis']));
  const all = (await s.nobody('GET', `${at}/versions`)).said as Version[];
  assert.deepEqual(all.map(v => [v.by, v.original, v.mine, Object.keys(v.chapters)]), [['ana', true, false, ['0']], ['luis', false, false, ['0', '1']]]);
  assert.deepEqual((await s.nobody('GET', '/public')).said.map((b: PublicBook) => [b.id, b.watchable, b.others]), [[book.id, 2, 1]]);
  const titles = await Promise.all([book.id, mine.id].map(async id => (await s.nobody('GET', `/books/${id}/chapters/0`)).said.scenes[0].title));
  assert.deepEqual(titles, ['Luz ana', 'Luz luis']);
  assert.equal(book.chapters[1].status, 'idle', 'the original does not change');
  assert.deepEqual((await s.luis('GET', '/books')).said.map((b: BookInfo) => b.id), [mine.id]);

  // A version cannot touch what it shares.
  await s.luis('PATCH', `/books/${mine.id}`, { title: 'Otro' });
  assert.equal((await s.luis('GET', `/books/${mine.id}`)).said.title, 'Faro');
  assert.equal((await s.luis('POST', `/books/${mine.id}/index`)).status, 409);
  assert.equal((await s.ana('POST', `/books/${mine.id}/chapters/2/direct`, {})).status, 403);
  await s.ana('PATCH', at, { title: 'El faro' });
  assert.equal((await s.nobody('GET', `/books/${mine.id}`)).said.title, 'El faro', 'and follows its original');

  // Taking out one chapter, hiding it, and hiding the whole book.
  assert.equal((await s.luis('DELETE', `/books/${mine.id}/chapters/0`)).status, 200);
  assert.deepEqual(Object.keys((await s.nobody('GET', `${at}/versions`)).said[1].chapters), ['1']);
  assert.deepEqual([(await readdir(path.join(s.folder, book.id, 'versions', mine.id.split('~')[1], 'scenes'))).length, (await readdir(path.join(s.folder, book.id, 'versions', mine.id.split('~')[1], 'audio'))).length], [1, 1]);
  await s.luis('PUT', `/books/${mine.id}/public`, { on: false });
  assert.equal((await s.nobody('GET', `/books/${mine.id}`)).status, 404);
  assert.equal((await s.nobody('GET', `${at}/versions`)).said.length, 1);
  assert.equal((await s.luis('GET', `${at}/versions`)).said.length, 2);
  assert.deepEqual([(await s.ana('GET', `/books/${mine.id}`)).status, (await s.ana('GET', `${at}/versions`)).said.length], [404, 1], 'not even the owner of the book sees what its author took back');
  await s.luis('PUT', `/books/${mine.id}/public`, { on: true });
  await s.ana('PUT', `${at}/public`, { on: false });
  assert.equal((await s.luis('GET', `/books/${mine.id}`)).status, 404, 'its text is not public any more');
  assert.deepEqual((await s.luis('GET', '/books')).said, []);
  assert.equal((await s.ana('GET', `/books/${mine.id}`)).status, 200, 'its owner still sees what others made of it');
  await s.ana('PUT', `${at}/public`, { on: true });
  assert.equal((await s.nobody('GET', `/books/${mine.id}/chapters/1`)).said.scenes.length, 1, 'and it comes back as it was');

  // After a restart too.
  await s.library.settle();
  const again = await town(s.folder);
  const back = (await again.luis('GET', `/books/${mine.id}`)).said as BookInfo;
  assert.deepEqual([back.title, back.chapters.map(c => c.status), back.owner, back.of?.id], ['El faro', ['idle', 'ready', 'idle'], 'luis', book.id]);
  assert.equal((await again.nobody('GET', `/books/${mine.id}/chapters/1`)).said.scenes[0].title, 'Luz luis');
  assert.equal((await again.ana('DELETE', `/books/${mine.id}`)).status, 204, 'the owner of the book can take versions out');
  assert.equal((await again.nobody('GET', `${at}/versions`)).said.length, 1);
  await again.ana('DELETE', at);
  assert.ok(!(await readdir(s.folder)).includes(book.id));
});

test('anyone with a user can direct their version by hand too, and it is the only thing they can change', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  await s.ana('POST', `${at}/chapters/0/direct`, {});
  await s.idle();
  await s.ana('PUT', `${at}/public`, { on: true });
  const original = (await s.ana('GET', `${at}/chapters/0`)).said, seats = s.seats.length;
  for (const [method, url, body] of [['PUT', `${at}/chapters/0/scenes`, { scenes: original.scenes, base: null }], ['POST', `${at}/chapters/1/draft`, { how: 'auto' }], ['POST', `${at}/characters`, { name: 'Eva' }], ['PATCH', `${at}/characters/marta`, { name: 'Eva' }], ['DELETE', `${at}/places/faro`]] as const) {
    assert.deepEqual([(await s.luis(method, url, body)).status, (await s.nobody(method, url, body)).status], [403, 401], `${method} ${url}`);
  }

  const mine = (await s.luis('POST', `${at}/version`)).said as BookInfo, there = `/books/${mine.id}`;
  const made = await s.luis('POST', `${there}/chapters/0/draft`, { how: 'auto' });
  assert.deepEqual([made.status, made.said.take, made.said.lines.length, s.seats.length], [201, 1, 2, seats], 'without anyone paying');
  const scenes = made.said.scenes.with(0, { ...made.said.scenes[0], title: 'A mano' });
  assert.equal((await s.luis('PUT', `${there}/chapters/0/scenes`, { scenes, base: null, take: 1 })).status, 200);
  assert.equal((await s.luis('POST', `${there}/characters`, { name: 'Eva' })).status, 201);
  assert.ok(!book.bible!.characters.some(c => c.name === 'Eva'), 'the original does not change');
  await s.library.settle();
  const seen = (await s.nobody('GET', `${there}/chapters/0`)).said;
  assert.deepEqual([seen.scenes[0].title, seen.lines, (await s.ana('GET', `${at}/chapters/0`)).said.scenes[0].title], ['A mano', [], 'Luz ana']);

  // Those who watch know how each one was made.
  await s.luis('POST', `${there}/chapters/0/direct`, { again: true, director: { provider: 'openrouter' } });
  await s.idle();
  const all = (await s.nobody('GET', `${at}/versions`)).said as Version[];
  assert.deepEqual(all.map(v => v.takes[0]?.all.map(t => [t.id, t.by, t.hand])), [undefined, [[1, null, true], [2, 'de mentira', undefined]]]);
});

test('a version keeps its chapters when the original changes its index', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  await s.ana('PUT', `${at}/public`, { on: true });
  const mine = (await s.luis('POST', `${at}/version`)).said as BookInfo;
  for (const n of [1, 2]) await s.luis('POST', `/books/${mine.id}/chapters/${n}/direct`, {});
  await s.idle();
  const before = (await s.nobody('GET', `${at}/versions`)).said[1] as Version;
  // The second one is now two, and the third is somewhere else.
  await s.library.reindex(book, [{ title: 'C1', lines: lines(1) }, { title: 'C2a', lines: lines(2).slice(0, 1) }, { title: 'C2b', lines: lines(2).slice(1) }, { title: 'C3', lines: lines(3) }], { from: 'ai' });
  const moved = (await s.nobody('GET', `${at}/versions`)).said[1] as Version;
  assert.deepEqual(Object.keys(moved.chapters), ['3']);
  assert.ok(moved.stamp > before.stamp && moved.chapters[3] > before.chapters[2]);
  const [scene] = (await s.nobody('GET', `/books/${mine.id}/chapters/3`)).said.scenes;
  assert.deepEqual([scene.id, scene.chapter], ['c4s1', 3]);

  await s.library.settle();
  const again = await town(s.folder), same = again.library.get(book.id)!;
  assert.deepEqual(Object.keys((await again.nobody('GET', `${at}/versions`)).said[1].chapters), ['3']);
  assert.ok(await again.producer.undoIndex(same));
  assert.deepEqual(Object.keys((await again.nobody('GET', `${at}/versions`)).said[1].chapters), ['1', '2'], 'what had no place comes back');
  assert.equal((await again.nobody('GET', `/books/${mine.id}/chapters/1`)).said.scenes.length, 1);
});
