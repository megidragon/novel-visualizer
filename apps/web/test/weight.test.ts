import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roughly, weight } from '../src/parts/weight.ts';

test('what a context adds to a chapter', () => {
  const words = [1000, 1000, 1000, 1000];
  assert.equal(weight(words, 0, { before: 0, after: 0 }), 0, 'a short first chapter has nothing before and goes in one piece');
  assert.equal(weight(words, 1, { before: 1, after: 0 }), 1700);
  assert.equal(weight(words, 1, { before: 5, after: 9 }), 5100, 'there are no more chapters than those of the book');
  assert.equal(weight([1000, 4000], 1, { before: 1, after: 0 }), 2 * (1700 + 6800), 'in two pieces, everything goes twice');
  assert.ok(weight([1000, 4000], 1, { before: 1, after: 0 }, true) > weight([1000, 4000], 1, { before: 1, after: 0 }));
  assert.equal(weight([], 0, { before: 3, after: 3 }), 0);
});

test('with two figures', () => {
  assert.deepEqual([0, 40, 1234, 35_678, 912_345].map(roughly).map(t => t.replace(/\D/g, '')), ['100', '100', '1200', '36000', '910000']);
});
