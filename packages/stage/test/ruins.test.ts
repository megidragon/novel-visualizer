import { test } from 'node:test';
import { CULTURES, ids, STRUCTURES } from '@nv/core';
import { build } from './bench.ts';

const cultures = ids(CULTURES);

test('every building in ruins, along a street', () => {
  ids(STRUCTURES).forEach((structure, i) => build({ structures: [structure], layout: 'street', culture: cultures[(i + 7) % cultures.length], ruined: true }));
});
