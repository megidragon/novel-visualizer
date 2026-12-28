import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findProp, PROPS, parsePart, ids, prop, writePart } from '../src/index.ts';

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

test('objects are found by what they are, in both languages', () => {
  const named: [string, string | null][] = [
    ['wooden chair', 'chair'], ['Silla', 'chair'], ['silla_ebano', 'chair'], ['stone lanterns', 'stone-lantern'], ['a pile of old books', 'books'], ['ledger', 'books'], ['coffee table', 'table'], ['mesa de café', 'table'],
    ['balanza_piedra', 'scales'], ['tres relojes', 'clock'], ['Velas rojas', 'candle'], ['candles', 'candle'], ['discípulos', 'crowd'], ['soldiers', 'troops'],
    // What is not in the store is not changed for something that only shares an adjective with it.
    ['veleta_iglesia', null], ['grulla_piedra', null], ['lista-fuego', null], ['window-hospital', null], ['gibberish thing', null], ['', null],
  ];
  for (const [name, id] of named) assert.equal(findProp(name), id, name);
  for (const id of ids(PROPS)) assert.equal(findProp(PROPS[id].label), id, PROPS[id].label);
});
