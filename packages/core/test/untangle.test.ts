import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SceneDirection, toLines, toScenes, type Bible, type Line } from '../src/index.ts';

const CAVE = toLines([
  '—¿Quién fue el primero? —preguntó Ana.', // 0, 1
  '—Siéntate —dijo el viejo—. Es una historia larga.', // 2, 3, 4
  'Hace mil años, un rey subió a la montaña.', // 5
  '—Dame tu voz —pidió el rey.', // 6, 7
  'Y la montaña se la dio.', // 8
  '—¿Y después? —preguntó Ana.', // 9, 10
  'El fuego crujió.', // 11
  '—Después nada —contestó el viejo.', // 12, 13
  'Ana se levantó.', // 14
]);
const person = (id: string, name: string) => ({ id, name, aliases: [], species: 'human' });
const bible = { characters: [person('ana', 'Ana'), person('viejo', 'El viejo'), person('rey', 'El rey')], places: [{ id: 'cueva', name: 'Cueva' }, { id: 'monte', name: 'Monte' }] } as unknown as Bible;
const note = (value: Record<string, unknown>): SceneDirection => SceneDirection.parse(value);
const direct = (notes: SceneDirection[], lines: readonly Line[] = CAVE) => toScenes(lines, notes, bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length });
const outline = (notes: SceneDirection[]) => direct(notes).map(s => [s.beats[0].line, s.place, s.register]);

const voices = (list: Record<number, string>) => Object.entries(list).map(([line, who]) => ({ line: Number(line), who }));
const LEGEND = note({ from: 5, title: 'El rey', place: 'monte', register: 'tale', cast: [{ who: 'rey', at: 'center' }], voices: voices({ 6: 'rey' }), cues: [{ line: 5, shot: 'establishing' }] });
const cave = (more: Record<string, unknown> = {}): SceneDirection => note({
  from: 0, title: 'La cueva', place: 'cueva', register: 'now', cast: [{ who: 'ana', at: 'left', pose: 'stand' }, { who: 'viejo', at: 'right', pose: 'stand' }],
  voices: voices({ 0: 'ana', 2: 'viejo', 4: 'viejo', 9: 'ana', 12: 'viejo' }), cues: [{ line: 2, acts: [{ who: 'viejo', pose: 'sit-floor', feel: 'calm' }] }, { line: 11, acts: [{ who: 'viejo', feel: 'sad' }] }, { line: 14, acts: [{ who: 'ana', pose: 'walk' }] }], ...more,
});

test('coming back from a legend is a scene, also when its notes are in the scene before the legend', () => {
  assert.deepEqual(outline([cave(), LEGEND]), [[0, 'cueva', 'now'], [5, 'monte', 'tale'], [9, 'cueva', 'now']]);
  const [first, , back] = direct([cave(), LEGEND]);
  assert.deepEqual(back.beats.filter(b => b.kind === 'd').map(b => b.who), ['ana', 'viejo']);
  assert.deepEqual(back.cast.map(c => [c.who, c.pose, c.feel]), [['ana', 'stand', 'neutral'], ['viejo', 'sit-floor', 'calm']], 'everyone is as they were left');
  assert.deepEqual(back.beats.flatMap(b => b.acts.map(a => [b.line, a.who, a.pose ?? a.feel])), [[11, 'viejo', 'sad'], [14, 'ana', 'walk']]);
  assert.deepEqual(first.beats.flatMap(b => b.acts.map(a => b.line)), [2], 'and what happens later is not done before leaving');
});

test('it starts where the paragraph does', () => {
  // Only the narrator and what comes after were annotated: the line of Ana in the same paragraph goes with them.
  const scenes = outline([cave({ voices: voices({ 0: 'ana', 12: 'viejo' }), cues: [{ line: 10 }, { line: 14 }] }), LEGEND]);
  assert.deepEqual(scenes.at(-1), [9, 'cueva', 'now']);
});

test('what is said twice, or once by mistake, makes no scenes', () => {
  const all = voices({ 0: 'ana', 2: 'viejo', 4: 'viejo', 6: 'rey', 9: 'ana', 12: 'viejo' }), back = note({ from: 9, place: 'cueva', register: 'now', cast: [{ who: 'ana' }] });
  assert.equal(direct([cave({ voices: all }), LEGEND, back]).length, 3, 'the return was already there');
  assert.equal(direct([cave({ voices: all, cues: [] }), LEGEND]).length, 2, 'a list of all the voices of the chapter says nothing about scenes');
  assert.equal(direct([cave({ voices: voices({ 0: 'ana', 9: 'ana' }), cues: [] }), LEGEND]).length, 2);
});

test('who speaks is known wherever it was written', () => {
  const [, legend, back] = direct([cave({ voices: voices({ 0: 'ana', 2: 'viejo', 6: 'ana', 9: 'ana', 12: 'viejo' }), cues: [] }), LEGEND, note({ from: 9, place: 'cueva', register: 'now', cast: [{ who: 'viejo' }, { who: 'ana' }] })]);
  assert.deepEqual(back.beats.filter(b => b.kind === 'd').map(b => b.who), ['ana', 'viejo']);
  assert.equal(legend.beats[1].who, 'rey', 'but the scene of the line knows best');
});

test('two scenes that start in the same line are one', () => {
  const twice = direct([cave({ voices: voices({ 0: 'ana' }), cues: [] }), cave({ voices: voices({ 2: 'viejo' }), cues: [{ line: 3, fx: 'smoke' }] })]);
  assert.equal(twice.length, 1);
  assert.deepEqual([twice[0].beats[0].who, twice[0].beats[2].who, twice[0].beats[3].fx?.kind], ['ana', 'viejo', 'smoke']);
  assert.deepEqual(outline([note({ from: 0, place: 'monte' }), cave({ voices: voices({ 0: 'ana', 2: 'viejo' }), cues: [] })]), [[0, 'cueva', 'now']], 'an empty one gives way');
  assert.deepEqual(direct([]), []);
});
