import { test } from 'node:test';
import { CULTURES, ids, STRUCTURES } from '@nv/core';
import { build } from './bench.ts';

const cultures = ids(CULTURES);

test('every building', () => {
  ids(STRUCTURES).forEach((structure, i) => build({ structures: [structure], layout: 'lone', culture: cultures[i % cultures.length] }));
});
