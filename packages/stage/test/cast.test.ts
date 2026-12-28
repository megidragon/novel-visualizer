import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { ACCESSORIES, AGES, BEARDS, BUILDS, CharacterDesign, EMOTIONS, HAIRS, HEADWEARS, HELD, ids, OUTFITS, POSES, SPECIES, TRAITS, type HeldId } from '@nv/core';
import type { AnchorId, Puppet } from '../src/actors/puppet.ts';
import { summon } from '../src/actors/summon.ts';
import { Ids } from '../src/gfx/mesher.ts';
import { inspect, shared } from './bench.ts';

const ANCHORS: AnchorId[] = ['top', 'head', 'eyes', 'nose', 'chest', 'hand', 'offhand', 'held', 'feet'], point = new Vector3();
const moment = { dt: 0.05, look: [6, 20] as [number, number], talk: 0.4, speaking: true, wind: 1 };
const arrive = (design: object): Puppet => summon(CharacterDesign.parse({ id: 'who', name: 'Who', ...design }), shared, new Ids(800, 899));

/** Moves for a moment and checks that nothing has flown away. */
function rehearse(puppet: Puppet, what: string): void {
  for (let i = 0; i < 4; i++) puppet.update({ ...moment, time: i * 0.05 });
  for (const id of ANCHORS) {
    puppet.anchor(id, point);
    assert.ok(point.toArray().every(Number.isFinite), `${what}: ${id} is nowhere`);
    assert.ok(point.length() < 4 + puppet.height * 4, `${what}: ${id} is ${point.length().toFixed(1)} m away`);
  }
  for (const { from, to } of puppet.limbs()) assert.ok([...from.toArray(), ...to.toArray()].every(Number.isFinite), `${what}: an arm is nowhere`);
}

test('every species takes every pose with every feeling', () => {
  const feelings = ids(EMOTIONS);
  for (const species of ids(SPECIES)) {
    const puppet = arrive({ species });
    const triangles = inspect(puppet.group, species);
    assert.ok(triangles > 300 && triangles < 220_000, `${species}: ${triangles} triangles`);
    assert.ok(puppet.height > 0.05 && puppet.height < 14, `${species}: ${puppet.height} m tall`);
    ids(POSES).forEach((pose, i) => {
      puppet.pose(pose, i % 2 === 0);
      puppet.feel(feelings[i % feelings.length], true);
      rehearse(puppet, `${species} ${pose}`);
    });
    puppet.dispose();
  }
});

test('a System is a window that can always be read', () => {
  const actor = arrive({ species: 'wisp', name: 'El Sistema', role: 'la voz que da las misiones' }), light = arrive({ species: 'wisp', name: 'Campanilla' }), out = new Vector3(), centre = new Vector3();
  assert.ok(actor.girth > light.girth * 1.5, 'and other lights are still lights');
  const triangles = inspect(actor.group, 'window');
  assert.ok(triangles > 60 && triangles < 4000, `${triangles} triangles`);
  for (const pose of ids(POSES)) {
    actor.pose(pose, true);
    for (const turn of [0, 70, 180, -120]) {
      actor.group.rotation.y = (turn * Math.PI) / 180;
      rehearse(actor, `window ${pose}`);
      actor.anchor('hand', out).sub(actor.anchor('chest', centre));
      assert.ok(Math.abs(out.x) > Math.abs(out.z) * 1.4, `${pose}: it faces the audience, whoever it talks to`);
    }
  }
  actor.dispose();
  light.dispose();
});

test('every outfit, hair and hat goes with every body', () => {
  const lists = { outfit: ids(OUTFITS), hair: ids(HAIRS), headwear: ids(HEADWEARS), beard: ids(BEARDS), age: ids(AGES), build: ids(BUILDS) };
  const figures = ['feminine', 'masculine', 'neutral'];
  for (let i = 0; i < 81; i++) {
    const design = { ...Object.fromEntries(Object.entries(lists).map(([key, all], k) => [key, all[(i * (k + 1) + k) % all.length]])), figure: figures[i % 3], height: 0.8 + (i % 5) * 0.12 };
    const puppet = arrive(design);
    inspect(puppet.group, JSON.stringify(design));
    rehearse(puppet, JSON.stringify(design));
    puppet.dispose();
  }
});

test('animals dress up too', () => {
  const wearers = ['cat', 'horse', 'rabbit', 'owl', 'serpent', 'slime', 'dragon', 'crane'] as const, bare = new Map(wearers.map(species => { const puppet = arrive({ species }); const size = inspect(puppet.group, species); puppet.dispose(); return [species, size]; }));
  ids(HEADWEARS).forEach((headwear, i) => {
    for (const species of [wearers[i % 8], wearers[(i + 3) % 8]]) {
      const what = `${species} with ${headwear}`, puppet = arrive({ species, headwear, accessories: [['cape', 'glasses'], ['satchel', 'monocle'], ['goggles', 'scarf'], ['eyepatch', 'necklace']][i % 4] });
      const triangles = inspect(puppet.group, what);
      if (headwear !== 'none' && headwear !== 'mask') assert.ok(triangles > bare.get(species)!, `${what}: nothing on its head`);
      rehearse(puppet, what);
      puppet.dispose();
    }
  });
});

test('every accessory, mark and object', () => {
  const extras = [...ids(ACCESSORIES).map(a => ({ accessories: [a] })), ...ids(TRAITS).map(t => ({ traits: [t] }))];
  for (const design of extras) {
    for (const species of ['human', 'cat']) {
      const puppet = arrive({ species, ...design });
      inspect(puppet.group, JSON.stringify(design));
      puppet.dispose();
    }
  }
  const puppet = arrive({});
  for (const held of ids(HELD) as HeldId[]) {
    puppet.hold(held);
    for (const pose of ['stand', 'walk', 'attack', 'read', 'aim', 'sit'] as const) { puppet.pose(pose, true); rehearse(puppet, `${held} ${pose}`); }
    inspect(puppet.group, held);
  }
  puppet.dispose();
});

test('the camera knows about the heads of big animals, and only a dragon needs more room than its mark', () => {
  for (const species of ids(SPECIES)) {
    const puppet = arrive({ species });
    puppet.update({ ...moment, time: 0 });
    puppet.anchor('nose', point);
    assert.equal(puppet.reach > 2.4, species === 'dragon', `${species}: ${puppet.reach.toFixed(2)} m`);
    if (['dragon', 'horse', 'ox', 'bear', 'tiger', 'deer', 'wolf'].includes(species)) assert.ok(Math.abs(Math.hypot(point.x, point.z) - puppet.reach) < 0.6, `${species}: the nose is ${Math.hypot(point.x, point.z).toFixed(2)} m ahead, not ${puppet.reach.toFixed(2)}`);
    if (['dragon', 'horse', 'ox'].includes(species)) assert.ok(puppet.limbs().some(l => (l.thick ?? 0) > 0.1), species);
  }
});
