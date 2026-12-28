import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { BACKDROPS, CULTURES, FLORA, ids, LANDFORMS, LAYOUTS, LocationDesign, rng, WATERS, type StructureId } from '@nv/core';
import { footprint, planLots } from '../src/world/layout.ts';
import { STRUCTURE_KINDS } from '../src/world/structures.ts';
import { shapeLand } from '../src/world/terrain.ts';
import { build, place } from './bench.ts';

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

const SCALES = { id: 'scales', name: 'The great scales', kind: 'landmark', parts: ['box 2 .4 2 @0,0,0 stone #777777', 'cyl .3 .3 5 @0,.4,0 stone #888888', 'box 5 .2 .2 @0,5.3,0 bronze #aa8833'] };

test('what a book is proudest of stands in sight', () => {
  for (const layout of ids(LAYOUTS)) for (const at of ['left', 'back', 'right'] as const) {
    const { world } = place({ land: 'valley', layout, structures: ['hall', 'gate', 'wall', 'tower'], culture: 'chinese' }, { props: [{ item: 'scales', at }], builds: [SCALES] });
    const spot = world.spots.get('scales'), stalls = new Vector3(0, 2.4, 9);
    assert.ok(spot && spot.at.z < -3 && spot.at.z > -14, `${layout} ${at}: at ${spot?.at.z.toFixed(1)}`);
    assert.ok(world.clear(stalls, stalls.clone().lerp(new Vector3(spot.at.x, spot.at.y + 2, spot.at.z), 0.75)), `${layout} ${at}: something hides it`);
    for (const id of ['far-left', 'left', 'center', 'right', 'far-right'] as const) assert.ok(Math.abs(world.marks[id].at.y) < 0.35, `${layout} ${at}: the stage is not level at ${id}: ${world.marks[id].at.y.toFixed(2)}`);
    world.dispose();
  }
});

test('and in a room it is as large as the ceiling lets it be', () => {
  for (const room of ['temple-hall', 'study', 'crypt', 'attic']) for (const own of [true, false]) {
    const { world } = place({ inside: true, room, culture: 'chinese', props: own ? ['scales'] : [] }, { props: own ? [] : [{ item: 'scales', at: 'back' }], builds: [SCALES] }), spot = world.spots.get('scales');
    assert.ok(spot && world.room, `${room}: it is there`);
    assert.ok(spot.size > 0.8 && spot.at.y * 2 < world.room.h + 0.2, `${room}: ${spot.size.toFixed(1)} m, up to ${(spot.at.y * 2).toFixed(1)} of ${world.room.h.toFixed(1)}`);
    world.dispose();
  }
});

test('no building falls on the actors, whatever the order in which they were asked for', () => {
  const lists: StructureId[][] = [['stairway', 'palace', 'gate'], ['gate', 'wall', 'hall'], ['hall', 'gate', 'wall', 'stairway'], ['palace', 'stairway'], ['statue', 'stairway', 'temple'], ['wall', 'castle', 'tower'], ['house', 'church', 'palace'], ['stairway']];
  for (const layout of ids(LAYOUTS)) for (const structures of lists) {
    const design = LocationDesign.parse({ id: 'there', name: 'There', layout, structures, culture: 'chinese' });
    for (const lot of planLots(design, shapeLand('plain', undefined, 'none', 3), rng(layout)).lots) {
      // Those in a circle look at its middle.
      const f = footprint(lot), gap = lot.yaw % 90 ? Math.hypot(lot.x, lot.z) - STRUCTURE_KINDS[lot.kind].d / 2 : Math.hypot(Math.max(0, Math.abs(f.x) - f.w / 2), Math.max(0, Math.abs(f.z) - f.d / 2));
      assert.ok(gap > 3.4, `${layout} ${structures}: the ${lot.kind} is ${gap.toFixed(1)} m from the middle of the stage`);
    }
  }
});

test('everybody can see who sits on the throne', () => {
  for (const culture of ['chinese', 'medieval', 'egyptian'] as const) for (const props of [['crowd', 'throne'], ['throne', 'crowd', 'banner', 'bell'], ['crowd', 'throne', 'troops', 'brazier']]) for (const layout of ['courtyard', 'plaza'] as const) {
    const { world } = place({ land: 'plain', culture, layout, structures: ['hall'], props }, { marks: ['seat', 'height', 'left', 'right'] }), { seat } = world.marks;
    const face = new Vector3(seat.at.x, seat.at.y + 1.15, seat.at.z);
    for (const x of [-0.6, 0, 0.6]) {
      const eye = new Vector3(seat.at.x * 0.6 + x, 1.7, seat.at.z + 5.5);
      assert.ok(world.clear(eye, face.clone().lerp(eye, 0.3)), `${culture} ${layout} ${props}: somebody hides the throne at ${x} m from the lane`);
    }
    world.dispose();
  }
});
