import { test } from 'node:test';
import { ids, PROPS } from '@nv/core';
import { build } from './bench.ts';

test('every object can be put anywhere', () => {
  const all = ids(PROPS), spots = ['left', 'right', 'back', 'front-left', 'back-right'] as const;
  for (let i = 0; i < all.length; i += 5) {
    const props = all.slice(i, i + 5).map((item, k) => ({ item, at: spots[k] }));
    build({ land: 'plain' }, { props });
    build({ inside: true, room: 'hall' }, { props });
  }
});
