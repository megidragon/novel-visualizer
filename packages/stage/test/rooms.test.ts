import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ids, PROPS, ROOMS, type CultureId } from '@nv/core';
import { ROOM_KINDS, WILD_DRESS } from '../src/world/rooms.ts';
import { place } from './bench.ts';

test('all the furniture of the 27 rooms exists and is written properly', () => {
  for (const [room, kind] of Object.entries(ROOM_KINDS)) {
    for (const [taste, dress] of [...Object.entries(kind.dress), ['wild', WILD_DRESS]]) {
      for (const word of dress.split(/\s+/).filter(Boolean)) {
        const hit = /^([a-z-]+)@(-?[\d.]+),(-?[\d.]+)(?:\^(-?[\d.]+))?(?:\/(-?[\d.]+))?(?:\*([\d.]+))?$/.exec(word);
        assert.ok(hit, `${room}/${taste}: «${word}»`);
        assert.ok(Object.hasOwn(PROPS, hit[1]), `${room}/${taste}: there is no «${hit[1]}»`);
        assert.ok(Math.abs(Number(hit[2])) <= 1 && Math.abs(Number(hit[3])) <= 1, `${room}/${taste}: «${word}» is outside`);
      }
    }
  }
});

// One culture for each family of furniture.
const TASTES: CultureId[] = ['victorian', 'chinese', 'arabic', 'modern', 'scifi', 'primitive'];
for (const culture of TASTES) {
  test(`every room can be built in a ${culture} way`, () => {
    for (const room of ids(ROOMS)) {
      const { world, triangles } = place({ inside: true, room, culture }, { marks: ['seat', 'height'] });
      assert.ok(world.room, room);
      assert.ok(triangles > 400 && triangles < 320_000, `${room}: ${triangles} triangles`);
      world.dispose();
    }
  });
}
