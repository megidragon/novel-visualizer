import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROPS, parsePart, resolveId, ids, prop } from '../src/index.ts';

test('every line of every built-in object can be drawn', () => {
  for (const id of ids(PROPS)) {
    for (const line of prop(id)!.parts) assert.ok(parsePart(line), `${id}: ${line}`);
  }
});

test('objects are found by loose names', () => {
  assert.equal(resolveId('wooden chair', PROPS), 'chair');
  assert.equal(resolveId('Silla', PROPS), 'chair');
  assert.equal(resolveId('stone lanterns', PROPS), 'stone-lantern');
  assert.equal(resolveId('gibberish thing', PROPS), null);
});
