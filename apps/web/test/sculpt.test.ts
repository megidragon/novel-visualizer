import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePart, SHAPES, writePart, type ShapeId } from '@nv/core';
import { copiesOf, KINDS, partsOf, READY, reshape, sizesOf, spanOf, stack, stretch, topOf } from '../src/parts/sculpt.ts';

const ALL = Object.keys(KINDS) as ShapeId[], near = (a: number, b: number): boolean => Math.abs(a - b) < 0.002;

test('every shape can be added, and so can what is already put together', () => {
  assert.deepEqual([...ALL].sort(), Object.keys(SHAPES).sort());
  for (const id of ALL) {
    const part = parsePart(KINDS[id].start)!;
    assert.equal(part?.shape, id);
    assert.ok(part.pts.length || sizesOf(part).length === KINDS[id].sizes.length, id);
  }
  for (const [id, , ...lines] of READY) assert.equal(partsOf(lines).length, lines.length, id);
});

test('a piece keeps its size and its place when it changes of shape', () => {
  const box = parsePart('box .8 .6 .4 @1,.5,-1 gold #ff0000 rot=0,30,0 mirror=x')!;
  for (const id of ALL) {
    const other = reshape(box, id), [w, h] = spanOf(other), bottom = other.at[1] - (KINDS[id].middle ? h / 2 : 0);
    assert.ok(near(w, 0.8), `${id}: ${w}`);
    // Neither a disc nor a ring is as tall as a box.
    assert.ok(near(h, 0.6) || id === 'disc' || id === 'ring', `${id}: ${h}`);
    assert.ok(near(bottom, 0.5), `${id}: ${bottom}`);
    assert.deepEqual([other.mat, other.color, other.rot, other.mirror, other.at[0]], ['gold', '#ff0000', [0, 30, 0], 'x', 1]);
    assert.ok(parsePart(writePart(other)), writePart(other));
    const back = reshape(other, 'box');
    if (id !== 'disc' && id !== 'ring') assert.ok(near(back.n[0], 0.8) && near(back.n[1], 0.6) && near(back.at[1], 0.5), `${id}: ${writePart(back)}`);
  }
});

test('what is added stands on top of what there was', () => {
  const table = stack(stack([], ['box .06 .5 .06 @.4,0,.2 wood mirror=xz']), ['box 1 .05 .6 plank']), lamp = stack(table, ['cyl .03 .03 .2 paper', 'ball .05 @0,.3,0 flame']);
  assert.deepEqual(lamp.map(p => p.at[1]), [0, 0.5, 0.55, 0.85]);
  assert.ok(near(topOf(lamp[3]), 0.9));
  assert.ok(near(topOf(parsePart('box 1 .1 1 row=3,0,.4,0')!), 0.9));
  assert.equal(copiesOf(table[0]), 4);
  assert.equal(copiesOf(parsePart('ball .1 row=3,.2,0,0 mirror=x')!), 6);
});

test('what is drawn point by point can be stretched whole', () => {
  const vase = parsePart('lathe .1,0 .2,.3 .1,.6')!, wide = { ...vase, pts: stretch(vase, 0, 0.8) }, tall = { ...vase, pts: stretch(vase, 1, 1.2) };
  assert.deepEqual(spanOf(wide).map(v => Math.round(v * 100)), [80, 60, 80]);
  assert.deepEqual(spanOf(tall).map(v => Math.round(v * 100)), [40, 120, 40]);
  assert.ok(parsePart(writePart({ ...vase, pts: stretch(vase, 0, 0) })));
});
