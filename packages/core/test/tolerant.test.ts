import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CharacterDesign, HAIRS, parseColor, parsePart, resolveId, SceneDirection, STRUCTURES, SURFACES, WEATHERS, toScenes, toLines, type Bible } from '../src/index.ts';

test('ids survive spelling, synonyms, plurals and Spanish', () => {
  assert.equal(resolveId('Fortress', STRUCTURES), 'castle');
  assert.equal(resolveId('houses', STRUCTURES), 'house');
  assert.equal(resolveId('Molino', STRUCTURES), 'windmill');
  assert.equal(resolveId('twin tails', HAIRS), 'twin-tails');
  assert.equal(resolveId('light rain', WEATHERS), 'rain');
  assert.equal(resolveId('fresh snow', SURFACES), 'snow');
  assert.equal(resolveId('qwerty', STRUCTURES), null);
});

test('colours accept hex, short hex and names', () => {
  assert.equal(parseColor('#ABCDEF'), '#abcdef');
  assert.equal(parseColor('#abc'), '#aabbcc');
  assert.equal(parseColor('dark red'), '#b3322c');
  assert.equal(parseColor(12), null);
});

test('parsing never throws and always yields something drawable', () => {
  for (const junk of [null, undefined, 3, 'text', [], {}, { hair: 7, colors: 'red', accessories: 'cape', height: 'tall' }]) {
    const who = CharacterDesign.parse(junk);
    assert.equal(who.species, 'human');
    assert.ok(who.height > 0);
  }
  const who = CharacterDesign.parse({ colors: 'red', accessories: 'cape' });
  assert.deepEqual([who.colors, who.accessories], [['#b3322c'], ['cape']]);
});

test('the sculpting language forgives formatting', () => {
  assert.deepEqual(parsePart('cyl .3 .25 .9 @0,1,0 plank #7a4a22')?.n, [0.3, 0.25, 0.9]);
  assert.equal(parsePart('Cylinder 1 1 2 metal')?.mat, 'iron');
  assert.deepEqual(parsePart('lathe 0,0 .3,.1 .2,.8 bronze')?.pts.length, 3);
  assert.deepEqual(parsePart('box 1 1 1 @ 1 , 2 , 3 wood')?.at, [1, 2, 3]);
  assert.equal(parsePart('a lovely chair'), null);
  assert.equal(parsePart('lathe 1,2'), null);
});

test('sparse notes still cover every line of the text', () => {
  const lines = toLines(['Ana entró en la sala.', '—¿Quién eres? —preguntó Ana.', '—Tu hermano.', '***', 'Al otro lado del mar, Bruno dormía.']);
  const bible = { characters: [CharacterDesign.parse({ id: 'ana', name: 'Ana Ruiz' }), CharacterDesign.parse({ id: 'bruno', name: 'Bruno' })], places: [], builds: [] } as unknown as Bible;
  const notes = [
    SceneDirection.parse({ from: 0, cast: [{ who: 'Ana' }], voices: [{ line: 1, who: 'ana' }, { line: 3, who: 'bruno' }] }),
    SceneDirection.parse({ from: 5, cast: [{ who: 'bruno', pose: 'lying' }] }),
  ];
  const scenes = toScenes(lines, notes, bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length });
  assert.equal(scenes.length, 2);
  assert.deepEqual(scenes.flatMap(s => s.beats.map(b => b.line)), [0, 1, 2, 3, 5]);
  assert.equal(scenes[0].beats[3].who, 'bruno');
  assert.deepEqual(scenes[0].cast.map(c => c.who), ['ana', 'bruno']);
  assert.notEqual(scenes[0].cast[0].at, scenes[0].cast[1].at);
  assert.equal(scenes[0].beats[0].shot, 'establishing');
  assert.equal(scenes[1].cast[0].pose, 'lie');
});

test('a camera without anyone to look at is written as what will be seen', () => {
  const lines = toLines(['El mar golpeaba las rocas.', 'Una ventana seguía despierta.', 'Ana miró el farol.', 'Nadie dijo nada.']);
  const bible = { characters: [CharacterDesign.parse({ id: 'ana', name: 'Ana' })], places: [], builds: [] } as unknown as Bible, shots = ['low-angle', 'detail', 'top-down', 'close'];
  const seen = (who: string[], on = ''): string[] => toScenes(lines, [SceneDirection.parse({ from: 0, cast: who.map(id => ({ who: id })), cues: shots.map((shot, line) => ({ line, shot, on })) })], bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length })[0].beats.map(b => b.shot);
  assert.deepEqual(seen([]), ['establishing', 'wide', 'top-down', 'establishing']);
  assert.deepEqual(seen(['ana'], 'ana'), shots, 'with someone, nothing changes');
  assert.deepEqual(seen([], 'barrel'), shots, 'things can be looked at too');
  assert.deepEqual(seen([], 'lantern'), seen([]), 'unless they are in the hands of nobody');
});

test('people take turns when nobody says who speaks', () => {
  const people = ['ana', 'bruno', 'carla', 'gato'].map(id => CharacterDesign.parse({ id, name: id, species: id === 'gato' ? 'cat' : 'human' }));
  const speakers = (paragraphs: string[], cast: string[], voices: [number, string][]): string => {
    const lines = toLines(paragraphs), note = SceneDirection.parse({ from: 0, cast: cast.map(who => ({ who })), voices: voices.map(([line, who]) => ({ line, who })) });
    return toScenes(lines, [note], { characters: people, places: [], builds: [] } as unknown as Bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length }).flatMap(s => s.beats).filter(b => b.kind === 'd').map(b => b.who?.[0] ?? '-').join('');
  };
  assert.equal(speakers(['—¿Qué escalera? —preguntó Ana.', '—La de siempre.', '—¿Cuál? —dijo ella—. ¿Esta?', '—Esa.'], ['ana', 'bruno'], [[0, 'ana']]), 'abaab');
  assert.equal(speakers(['—¿Quién eres?', '—Tu hermano —dijo Bruno—. Abre.'], ['ana', 'bruno'], [[1, 'bruno']]), 'abb', 'the question before is by the other one');
  assert.equal(speakers(['—Uno.', '—Dos.', '—Tres.', '—Cuatro.'], ['ana', 'bruno', 'carla'], [[0, 'carla'], [1, 'bruno']]), 'cbcb', 'a third person listens');
  assert.equal(speakers(['—¿Hola?', '—¿Hay alguien?'], ['ana', 'gato'], [[0, 'ana']]), 'aa', 'cats do not answer');
});

test('things change hands in the middle of a scene', () => {
  const lines = toLines(['Ana encendió la linterna.', '—Toma, llévala tú —dijo Ana.', 'Bruno la apagó.']);
  const bible = { characters: [CharacterDesign.parse({ id: 'ana', name: 'Ana', held: 'book' }), CharacterDesign.parse({ id: 'bruno', name: 'Bruno' })], places: [], builds: [] } as unknown as Bible;
  const note = SceneDirection.parse({
    from: 0, cast: [{ who: 'ana', held: 'lantern' }, { who: 'bruno' }],
    cues: [{ line: 1, acts: [{ who: 'ana', held: 'none' }, { who: 'bruno', held: 'farol', feel: 'happy' }] }, { line: 3, acts: [{ who: 'bruno', held: '' }] }],
  });
  const [scene] = toScenes(lines, [note], bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length });
  assert.deepEqual(scene.cast.map(c => c.held), ['lantern', undefined]);
  const acts = scene.beats.flatMap(b => b.acts.map(a => [b.line, a.who, a.held]));
  assert.deepEqual(acts.filter(([line]) => line === 1), [[1, 'ana', 'none'], [1, 'bruno', 'lantern']]);
  // Nothing said means nothing changes.
  assert.ok(acts.filter(([line]) => line === 3).every(([, , held]) => held === undefined));
});
