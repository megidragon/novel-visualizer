import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { CharacterDesign, type MoveId, type ShotId } from '@nv/core';
import { Actor } from '../src/actors/actor.ts';
import { Ids } from '../src/gfx/mesher.ts';
import { frame, type Take } from '../src/play/camera.ts';
import type { World } from '../src/world/world.ts';
import { place, shared } from './bench.ts';

const RAD = Math.PI / 180;
const film = (shot: ShotId, on: Actor, world: World, seed = 'a'): Take => frame({ shot, move: 'static', on, facing: 0, thing: null, partner: null, cast: [on], world, lens: 1, aspect: 16 / 9, span: 5, seed });
const enter = (design: object, world: World): Actor => { const actor = new Actor(CharacterDesign.parse({ id: 'who', name: 'Who', ...design }), shared, new Ids(800, 899)); actor.enter(world); actor.show(); return actor; };
const move = (actor: Actor): void => { for (let i = 0; i < 6; i++) actor.update(0.05, i * 0.05, 1); };

test('things by the walls of a room are never filmed through the darkness outside', () => {
  for (const culture of ['chinese', 'victorian', 'modern']) for (const room of ['study', 'bedroom', 'hall']) for (const at of ['far-left', 'back-right', 'left', 'far-right'] as const) {
    const { world } = place({ inside: true, room, culture }, { props: [{ item: 'system-panel', at }] }), thing = world.spots.get('system-panel');
    assert.ok(thing && world.room, `${culture} ${room}: the panel is there`);
    for (const lens of [1, 1.7, 2.2]) for (const move of ['static', 'pull-out'] as MoveId[]) for (let i = 0; i < 6; i++) {
      const { from, to } = frame({ shot: 'detail' as ShotId, move, on: null, facing: 0, thing: { at: thing.at, size: thing.size }, partner: null, cast: [], world, lens, aspect: 16 / 9, span: 5, seed: `${i}` });
      for (const v of [from, to]) {
        const c = Math.cos(v.el * RAD) * v.dist, x = v.target.x + Math.sin(v.az * RAD) * c, z = v.target.z + Math.cos(v.az * RAD) * c, front: number = world.room.d / 2;
        if (z <= front) continue;
        const through: number = x + ((v.target.x - x) * (z - front)) / (z - v.target.z);
        assert.ok(Math.abs(through) < world.room.w / 2, `${culture} ${room} ${at}, lens ${lens}: seen through x = ${through.toFixed(1)} of ${(world.room.w / 2).toFixed(1)}`);
      }
    }
    world.dispose();
  }
});

test('a scene decides where its things are', () => {
  const where = (at: 'far-left' | 'far-right'): number => { const { world } = place({ inside: true, room: 'study', culture: 'chinese', props: ['system-panel'] }, { props: [{ item: 'system-panel', at }] }), x = world.spots.get('system-panel')!.at.x; world.dispose(); return x; };
  assert.ok(where('far-left') < -0.5 && where('far-right') > 0.5);
});

test('who falls from a chair lies where there is room, and is seen from above', () => {
  for (const room of ['study', 'office', 'classroom', 'kitchen']) {
    const { world } = place({ inside: true, room, culture: 'modern' }, { marks: ['seat'] }), who = enter({ species: 'human' }, world), { seat } = world.marks;
    who.place(seat, true);
    who.pose('sit', true);
    move(who);
    assert.ok(film('medium', who, world).from.target.y > 0.8, `${room}: sitting, at the height of the chest`);
    if (seat.rest !== 'sit') continue;
    who.pose('lie', true);
    move(who);
    assert.ok(who.group.position.distanceTo(new Vector3(seat.at.x, 0, seat.at.z)) > 0.7, `${room}: not under the chair`);
    const face = who.anchor('head', new Vector3());
    for (const shot of ['full', 'medium', 'close', 'high-angle'] as ShotId[]) for (const seed of ['a', 'b', 'c']) {
      const { from: v } = film(shot, who, world, seed);
      assert.ok(v.el > 20 && v.target.y < 0.6 && v.target.distanceTo(face) < 1.1, `${room} ${shot}: from ${v.el.toFixed(0)}°, ${v.target.distanceTo(face).toFixed(1)} m from the face`);
    }
    who.dispose();
    world.dispose();
  }
});

test('the detail of a window with writing is the whole window', () => {
  const { world } = place({}), system = enter({ name: 'Sistema', species: 'wisp' }, world);
  system.place(world.marks.air, true);
  move(system);
  const { from: v } = film('detail', system, world), tall = 2 * Math.tan((v.fov * RAD) / 2) * v.dist;
  assert.ok(tall > 0.94 && tall < 4, `${tall.toFixed(2)} m of picture`);
  system.dispose();
  world.dispose();
});

test('the detail of a person shows what the line speaks of', () => {
  const { world } = place({}), who = enter({ species: 'human' }, world);
  who.place(world.marks.center, true);
  move(who);
  for (const [part, anchor] of [['chest', 'chest'], ['eyes', 'eyes'], ['head', 'head'], ['feet', 'feet'], ['held', 'hand']] as const) for (const seed of ['a', 'b']) {
    const { from: v } = frame({ shot: 'detail', move: 'static', on: who, part, facing: 0, thing: null, partner: null, cast: [who], world, lens: 1, aspect: 16 / 9, span: 5, seed }), off = v.target.distanceTo(who.anchor(anchor, new Vector3()));
    assert.ok(off < 0.25, `${part}: ${off.toFixed(2)} m away`);
  }
  who.dispose();
  world.dispose();
});
