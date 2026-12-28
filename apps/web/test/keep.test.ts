import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keep } from '../src/keep.ts';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const book = { id: 'a', bible: { arts: { now: 'ink' }, characters: [{ id: 'eva', colors: ['#fff', '#000'] }, { id: 'leo', colors: [] }] }, chapters: [{ status: 'ready' }, { status: 'idle' }] };

test('a book that comes again without changes is the same book', () => {
  assert.equal(keep(book, copy(book)), book);
});

test('what changes is new, and so is what holds it; the rest stays', () => {
  const next = copy(book);
  next.chapters[1].status = 'directing';
  const made = keep(book, next);
  assert.deepEqual(made, next);
  assert.notEqual(made, book);
  assert.equal(made.bible, book.bible, 'nobody has to be drawn again because a chapter moves');
  assert.equal(made.chapters[0], book.chapters[0]);

  const grown = copy(book);
  grown.bible.characters.push({ id: 'ana', colors: ['#f00'] });
  const more = keep(book, grown);
  assert.deepEqual(more, grown);
  assert.notEqual(more.bible, book.bible);
  assert.deepEqual(more.bible.characters.map((c, i) => c === book.bible.characters[i]), [true, true, false]);
});

test('what goes away goes away', () => {
  assert.deepEqual(keep({ a: 1, b: 2 }, { a: 1 }), { a: 1 });
  assert.deepEqual(keep([1, 2, 3], [1, 2]), [1, 2]);
  assert.deepEqual(keep({ a: undefined } as object, { b: undefined }), { b: undefined });
  assert.equal(keep({ a: 1 }, null), null);
  assert.deepEqual(keep(undefined, { a: [] }), { a: [] });
  assert.deepEqual(keep([], {}), {});
});
