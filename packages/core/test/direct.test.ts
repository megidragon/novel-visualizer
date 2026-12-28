import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CharacterDesign, findCharacter, isWindow, LocationDesign, rightHeights, SceneDirection, toLines, toScenes, type Beat, type Bible, type Line, type Scene } from '../src/index.ts';

const bible = (people: object[], places: object[] = [{ id: 'patio', name: 'El patio', land: 'plain' }]): Bible =>
  ({ characters: people.map(p => CharacterDesign.parse(p)), places: places.map(p => LocationDesign.parse(p)), builds: [] }) as unknown as Bible;
const stage = (text: string[] | Line[], note: object, book: Bible): Scene => {
  const lines = typeof text[0] === 'string' ? toLines(text as string[]) : (text as Line[]);
  return toScenes(lines, [SceneDirection.parse({ from: 0, place: 'patio', ...note })], book, { chapter: 0, firstIndex: 0, start: 0, end: lines.length })[0];
};
const about = (scene: Scene, text: string): Beat => scene.beats.find(b => b.text.includes(text)) ?? assert.fail(`nobody reads «${text}»`);

test('a surname that a whole family shares does not mix them up', () => {
  const book = bible([{ id: 'bai-su', name: 'Bai Su' }, { id: 'bai-zheng', name: 'Bai Zheng', aliases: ['el patriarca'] }, { id: 'senora-qin', name: 'Señora Qin' }]);
  assert.equal(findCharacter(book, 'patriarca-bai-zheng')?.id, 'bai-zheng');
  assert.equal(findCharacter(book, 'El Patriarca')?.id, 'bai-zheng');
  assert.equal(findCharacter(book, 'joven bai su')?.id, 'bai-su');
  assert.equal(findCharacter(book, 'el de la puerta'), undefined);
});

test('the camera looks at the thing it was sent to, and not at somebody with a similar name', () => {
  const book = bible([{ id: 'sistema-cuentas', name: 'Sistema de Cuentas', species: 'wisp' }, { id: 'grulla-blanca', name: 'Grulla Blanca' }, { id: 'su', name: 'Su', held: 'candle' }]);
  const scene = stage(['La vela ardía.', 'El libro estaba abierto.', 'Una pluma cayó.', 'La luz tembló.', 'Allí seguía ella.'], {
    cast: [{ who: 'su', at: 'left' }, { who: 'grulla-blanca', at: 'right' }], props: [{ item: 'books', at: 'center' }],
    cues: [{ line: 1, shot: 'detail', on: 'libro-cuentas' }, { line: 2, shot: 'close', on: 'pluma-blanca' }, { line: 3, shot: 'detail', on: 'candle' }, { line: 4, shot: 'close', on: 'Grulla' }],
  }, book);
  assert.equal(about(scene, 'libro').on, 'books');
  assert.notEqual(about(scene, 'pluma').on, 'grulla-blanca');
  assert.equal(about(scene, 'tembló').on, 'su', 'she is the one who holds the candle');
  assert.equal(about(scene, 'ella').on, 'grulla-blanca');
});

test('what the camera is told to look at is there, even if nobody brought it', () => {
  const scene = stage(['Se detuvo ante la mesa.', 'La balanza no se movía.'], { cast: [{ who: 'su', at: 'left' }], cues: [{ line: 1, shot: 'detail', on: 'scales' }] }, bible([{ id: 'su', name: 'Su' }]));
  assert.equal(about(scene, 'balanza').on, 'scales');
  assert.deepEqual(scene.props.map(p => p.item), ['scales']);
});

test('who appears on a rock is the news, and not the rock', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'viejo', name: 'El Viejo Gu', species: 'ghost' }]);
  const film = (shot: string): Beat => about(stage(['Su cayó junto a las piedras.', 'Una luz verdosa tomó forma sobre la roca.'], {
    cast: [{ who: 'su', at: 'left' }], props: [{ item: 'boulder', at: 'back' }], cues: [{ line: 1, shot, on: 'boulder', acts: [{ who: 'viejo', at: 'back', pose: 'float' }] }],
  }, book), 'verdosa');
  assert.equal(film('medium').on, 'viejo');
  assert.equal(film('detail').on, 'boulder', 'unless the rock is what has to be seen');
});

test('a close-up of nothing would be a picture of the floor', () => {
  const scene = stage(Array.from({ length: 24 }, (_, i) => `El viento número ${i} pasó sobre las piedras del camino vacío.`), { cues: [{ line: 4, shot: 'detail' }, { line: 9, shot: 'close', on: 'nadie-que-exista' }] }, bible([]));
  for (const beat of scene.beats) assert.ok(beat.on || ['establishing', 'wide', 'high-angle', 'top-down'].includes(beat.shot), `${beat.shot} of nothing`);
});

test('a thought is of whoever the narrator says, and of the same person until the paragraph ends', () => {
  const book = bible([{ id: 'wei', name: 'Wei Lian' }, { id: 'yue', name: 'Shen Yue' }]);
  const lines: Line[] = [
    { kind: 'n', text: 'Shen Yue sonrió.' }, { kind: 't', text: 'Aquí está el elegido.' }, { kind: 'n', text: 'pensó Wei Lian.', same: true }, { kind: 't', text: 'Si hoy lo mato, todo termina.', same: true },
    { kind: 'd', text: 'Va a contenerse.' }, { kind: 'n', text: 'dijo en voz baja.', same: true },
  ];
  const cast = [{ who: 'wei', at: 'left' }, { who: 'yue', at: 'right' }], alone = stage(lines, { cast, voices: [{ line: 4, who: 'yue' }] }, book), told = stage(lines, { cast, voices: [{ line: 3, who: 'yue' }, { line: 4, who: 'yue' }] }, book);
  assert.equal(about(alone, 'elegido').who, 'wei');
  assert.equal(about(told, 'elegido').who, 'yue', 'what the director says wins, for the whole paragraph');
  assert.equal(about(alone, 'en voz baja').on ?? 'yue', 'yue', 'the picture stays with whoever has just spoken');
});

test('a voice without a body comes when it speaks and goes when it has nothing to say', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'sistema', name: 'El Sistema', species: 'wisp' }]);
  const text = Array.from({ length: 24 }, (_, i) => `Su caminó otro poco por el patio, y ya eran ${i} pasos.`);
  text[8] = '—Misión nueva.';
  const scene = stage(text, { cast: [{ who: 'su', at: 'center' }, { who: 'sistema', at: 'air' }], voices: [{ line: 8, who: 'sistema' }] }, book), moves = scene.beats.flatMap(b => b.acts.filter(a => a.who === 'sistema' && a.at).map(a => [b.line, a.at]));
  assert.equal(scene.cast.find(c => c.who === 'sistema')?.at, 'offstage');
  assert.deepEqual(moves, [[8, 'air'], [11, 'offstage']]);
});

test('a ghost is there while the page remembers it', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'gui', name: 'Gui Lao', species: 'ghost' }]), text = Array.from({ length: 30 }, (_, i) => `Su barrió otro escalón, y ya eran ${i}.`);
  text[6] = '—Ten paciencia, muchacho.';
  text[9] = 'La risa de Gui Lao levantó el polvo.';
  const scene = stage(text, { cast: [{ who: 'su', at: 'center' }, { who: 'gui', at: 'back-left' }], voices: [{ line: 6, who: 'gui' }] }, book);
  assert.equal(scene.cast.find(c => c.who === 'gui')?.at, 'offstage');
  assert.deepEqual(scene.beats.flatMap(b => b.acts.filter(a => a.who === 'gui' && a.at).map(a => [b.line, a.at])), [[6, 'back-left'], [14, 'offstage']]);
});

test('whoever the camera is sent to comes in, and a window does not cover anybody', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'yue', name: 'Yue' }, { id: 'sistema', name: 'Sistema', species: 'wisp' }]);
  const scene = stage(['Su esperaba.', 'La puerta se abrió por fin.', 'Una luz azul llenó la sala.', '—Bienvenido.'], {
    cast: [{ who: 'su', at: 'center' }, { who: 'yue', at: 'offstage' }, { who: 'sistema', at: 'offstage' }], voices: [{ line: 3, who: 'sistema' }],
    cues: [{ line: 1, shot: 'full', on: 'yue' }, { line: 2, shot: 'medium', on: 'sistema', acts: [{ who: 'sistema', at: 'center' }] }],
  }, book);
  assert.ok(about(scene, 'puerta').acts.some(a => a.who === 'yue' && a.at && a.at !== 'offstage' && a.at !== 'center'));
  assert.equal(about(scene, 'azul').acts.find(a => a.who === 'sistema')?.at, 'air');
});

test('a cup is only in the scenes that name it, and a sword is always there', () => {
  const book = bible([{ id: 'su', name: 'Su', held: 'cup' }, { id: 'yue', name: 'Yue', held: 'sword' }]), hands = (text: string, held = ''): unknown[] => stage([text], { cast: [{ who: 'su', at: 'left', held }, { who: 'yue', at: 'right' }] }, book).cast.map(c => c.held || undefined);
  assert.deepEqual(hands('Su bebió un sorbo de té.'), [undefined, undefined], 'what they usually carry');
  assert.deepEqual(hands('Su cruzó la espada con Yue.'), ['none', undefined]);
  assert.deepEqual(hands('Su cruzó la espada con Yue.', 'jian'), ['jian', undefined]);
});

test('the window of a System is the System', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'sistema', name: 'El Sistema', species: 'wisp' }, { id: 'hada', name: 'Hada', species: 'wisp', role: 'enseña el sistema de magia' }, { id: 'voz', name: 'Nara', species: 'wisp', role: 'la voz del ordenador de a bordo' }]);
  assert.deepEqual(book.characters.filter(isWindow).map(c => c.id), ['sistema', 'voz']);
  const text = ['Su abrió los ojos.', '—Misión nueva.', 'Las letras seguían flotando delante de su nariz.', 'Su suspiró.'], note = { cast: [{ who: 'su', at: 'center' }], props: [{ item: 'system-panel', at: 'right' }, { item: 'table', at: 'left' }], cues: [{ line: 2, shot: 'detail', on: 'system-panel' }] };
  const scene = stage(text, { ...note, cast: [...note.cast, { who: 'sistema', at: 'right' }], voices: [{ line: 1, who: 'sistema' }] }, book), alone = stage(text, { ...note, voices: [{ line: 1, who: 'su' }] }, book);
  assert.deepEqual([scene.props.map(p => p.item), about(scene, 'letras').on], [['table'], 'sistema']);
  assert.deepEqual([alone.props.map(p => p.item), about(alone, 'letras').on], [['system-panel', 'table'], 'system-panel']);
});

test('the messages between brackets are said by whoever the director says', () => {
  const lines: Line[] = [{ kind: 'n', text: 'Su miró el aire.' }, { kind: 'n', text: '[Misión cumplida.' }, { kind: 'n', text: 'Recompensa: diez monedas.]', same: true }, { kind: 'n', text: 'No dijo nada.' }];
  const scene = stage(lines, { cast: [{ who: 'su', at: 'center' }], voices: [{ line: 0, who: 'su' }, { line: 1, who: 'sistema' }] }, bible([{ id: 'su', name: 'Su' }, { id: 'sistema', name: 'Sistema', species: 'wisp' }]));
  assert.deepEqual(scene.beats.map(b => [b.kind, b.who]), [['n', undefined], ['d', 'sistema'], ['d', 'sistema'], ['n', undefined]]);
});

test('where the narrator sees a crowd there is one, and only once', () => {
  const book = bible([{ id: 'su', name: 'Su' }, { id: 'discipulos', name: 'Discípulos de la secta' }], [{ id: 'patio', name: 'El patio', land: 'plain' }, { id: 'alcoba', name: 'La alcoba', inside: true, room: 'bedroom' }]);
  const crowds = (text: string, note: object = {}): number => stage([text, 'Su bajó la mirada.'], { cast: [{ who: 'su', at: 'center' }], ...note }, book).props.filter(p => p.item === 'crowd').length;
  assert.equal(crowds('Los espectadores guardaron silencio.'), 1);
  assert.equal(crowds('La multitud se apartó.', { props: [{ item: 'crowd', at: 'left' }] }), 1);
  assert.equal(crowds('No había nadie.', { cast: [{ who: 'su', at: 'center' }, { who: 'discipulos', at: 'left' }] }), 1);
  assert.equal(crowds('—La multitud me espera —dijo Su.'), 0, 'somebody only talks about it');
  assert.equal(crowds('Una multitud de estrellas cubría el cielo.'), 0);
  assert.equal(crowds('Recordó a la multitud.', { place: 'alcoba' }), 0);
  assert.equal(about(stage(['Su entró.', 'La multitud calló de golpe.'], { cast: [{ who: 'su', at: 'center' }] }, book), 'calló').on, 'crowd');
});

test('heights that came in metres are brought back to a comparison', () => {
  const people = (...rows: [name: string, height: number, more?: object][]): CharacterDesign[] => { const all = rows.map(([name, height, more]) => ({ ...CharacterDesign.parse({ name, ...more }), height })); rightHeights(all); return all; };
  const metres = people(['a', 1.86, { figure: 'masculine' }], ['b', 1.68, { figure: 'feminine' }], ['c', 1.2, { age: 'child' }], ['d', 1.02]);
  for (const p of metres) assert.ok(p.height > 0.85 && p.height < 1.2, `${p.name} ${p.height}`);
  assert.ok(metres[0].height > 1, 'whoever is tall is still tall');
  const children = people(['a', 0.62, { age: 'child' }], ['b', 0.8, { age: 'child' }], ['c', 1.1, { age: 'child' }], ['d', 1], ['e', 1.04]).map(p => p.height);
  assert.deepEqual(children, [0.93, 0.9, 1.1, 1, 1.04], 'next to an adult, small, tall for their age');
  const giant = people(['a', 1.02], ['b', 0.95], ['c', 1.05], ['giant', 1.7]);
  assert.equal(giant[3].height, 1.7, 'one giant among ordinary people is a giant');
  assert.equal(people(['dragon', 1.9, { species: 'dragon' }], ['x', 1.8, { species: 'dragon' }])[0].height, 1.9);
});
