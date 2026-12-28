import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROPS, parsePart, resolveId, ids, prop, writePart } from '../src/index.ts';

test('every line of every built-in object can be drawn', () => {
  for (const id of ids(PROPS)) {
    for (const line of prop(id)!.parts) assert.ok(parsePart(line), `${id}: ${line}`);
  }
});

test('a part is written with the words it is read from', () => {
  for (const id of ids(PROPS)) {
    for (const line of prop(id)!.parts) {
      const part = parsePart(line)!, written = writePart(part);
      assert.deepEqual(parsePart(written), part, `${id}: ${line} -> ${written}`);
      assert.ok(written.length <= 240, `${id}: ${written}`);
    }
  }
  assert.equal(writePart(parsePart('Cube 1 0.50 .3 @ 0, 1.2345, -0.2 metal #FFCC00 rot=0,45,0 mirror=x row=3,0,.25,0 bevel=.02 light=#ffc27a,1')!), 'box 1 .5 .3 @0,1.235,-.2 iron #ffcc00 rot=0,45,0 mirror=x row=3,0,.25,0 bevel=.02 light=#ffc27a,1');
});

test('objects are found by loose names', () => {
  assert.equal(resolveId('wooden chair', PROPS), 'chair');
  assert.equal(resolveId('Silla', PROPS), 'chair');
  assert.equal(resolveId('stone lanterns', PROPS), 'stone-lantern');
  assert.equal(resolveId('gibberish thing', PROPS), null);
});
