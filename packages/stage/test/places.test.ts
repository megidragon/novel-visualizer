import { test } from 'node:test';
import { BACKDROPS, CULTURES, FLORA, ids, LANDFORMS, LAYOUTS, WATERS } from '@nv/core';
import { build } from './bench.ts';

const cultures = ids(CULTURES);

test('every kind of land, with every water', () => {
  const waters = ids(WATERS);
  ids(LANDFORMS).forEach((land, i) => build({ land, water: waters[i % waters.length] }));
  waters.forEach(water => build({ land: 'plain', water }));
});

test('every backdrop and every layout', () => {
  ids(BACKDROPS).forEach(backdrop => build({ backdrop }));
  ids(LAYOUTS).forEach((layout, i) => build({ layout, structures: ['house', 'tower'], culture: cultures[i] }));
});

test('every plant, in good and bad weather', () => {
  ids(FLORA).forEach((plant, i) => build({ land: 'hills', flora: [plant] }, { weather: i % 3 === 0 ? ['snow'] : i % 3 === 1 ? ['storm'] : [] }));
});
