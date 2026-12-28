import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CULTURES, ids, PROPS } from '@nv/core';
import { build, place } from './bench.ts';

test('every object can be put anywhere', () => {
  const all = ids(PROPS), spots = ['left', 'right', 'back', 'front-left', 'back-right'] as const;
  for (let i = 0; i < all.length; i += 5) {
    const props = all.slice(i, i + 5).map((item, k) => ({ item, at: spots[k] }));
    build({ land: 'plain' }, { props });
    build({ inside: true, room: 'hall' }, { props });
  }
});

test('those who only watch stand behind the actors and leave them their place', () => {
  for (const culture of ids(CULTURES)) for (const item of ['crowd', 'troops']) for (const design of [{ land: 'plain', ground: 'dirt', structures: ['house'], layout: 'lone' }, { inside: true, room: 'ballroom' }]) {
    const empty = place({ ...design, culture }), { world, triangles } = place({ ...design, culture }, { props: [{ item, at: 'back' }] }), what = `${item} ${culture} ${design.inside ? 'inside' : 'outside'}`, spot = world.spots.get(item);
    assert.ok(spot && spot.at.z < -1, `${what}: the camera can look at them`);
    assert.ok(triangles - empty.triangles > 3000 && triangles - empty.triangles < 32_000, `${what}: ${triangles - empty.triangles} triangles`);
    for (const id of ['center', 'left', 'right', 'back', 'front-left', 'door'] as const) assert.deepEqual(world.marks[id].at.toArray(), empty.world.marks[id].at.toArray(), `${what}: ${id} is where it was`);
    world.dispose();
    empty.world.dispose();
  }
});
