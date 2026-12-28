import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailOf, guessNames, guessPlaces, guessWorld, improviseCharacter, improviseDirection, improviseSurvey, needsOf, rng, randomCharacter, toLines, toScenes, type Bible, type ChapterDirection, type CharacterDesign, type LocationDesign } from '../src/index.ts';

const TALLER = [
  'Aquella noche de invierno, la nieve caía despacio sobre los tejados de Valdehierro. En el taller de don Eusebio, el relojero más viejo de la ciudad, ardía un fuego pequeño y cien relojes marcaban cien horas distintas.',
  'Marta, su aprendiza, barría las virutas de latón junto a la chimenea. Tenía doce años, el pelo negro y corto, y unas manos que no sabían estarse quietas.',
  '—Don Eusebio —dijo Marta—, hay un reloj que no suena como los demás.',
  '—Tonterías —gruñó don Eusebio sin levantar la vista—. Todos los relojes suenan igual. Lo que cambia es quien los escucha.',
  'El gato Tuerto saltó del mostrador y se quedó mirando una caja de madera cubierta de polvo.',
  '—Es ese —susurró Marta—. Suena como si alguien llamara a la puerta desde dentro.',
  'El anciano dejó la lupa sobre la mesa. Por primera vez en mucho tiempo, parecía asustado.',
  '—Aléjate de ahí —ordenó don Eusebio—. ¡Ahora mismo!',
  'Pero Marta ya había levantado la tapa. Una luz azul llenó el taller, y todos los relojes se pararon a la vez.',
];
const PRADO = [
  'Al otro lado de la caja no había engranajes, sino un cielo. Marta cayó sobre un prado plateado, bajo una luna tan grande que se le veían las ventanas.',
  'Una mujer alta la esperaba al pie de una escalera. Llevaba una capa gris y una espada vieja colgada a la espalda.',
  '—Llegas tarde —dijo la mujer—. Me llamo Ilena y guardo la escalera.',
  '—¿Qué escalera? —preguntó Marta.',
  '—La que sube a la luna. Alguien ha robado la hora de medianoche, y sin ella nadie podrá despertar mañana.',
  'Marta apretó los puños. Estaba enfadada, y también tenía muchas ganas de llorar.',
  'Ilena sonrió. Desenvainó la espada y el filo se encendió como una vela.',
  '—Quédate detrás de mí —dijo Ilena—. Las sombras muerden.',
];

const read = (paragraphs: string[], title = '', spanish = true) => {
  const lines = toLines(paragraphs), survey = improviseSurvey(lines, title, spanish), { culture } = guessWorld(`${title} ${paragraphs.join(' ')}`, title);
  const known = { characters: survey.characters, places: survey.places }, direction = improviseDirection(lines, 0, lines.length, known, culture, spanish);
  return { lines, survey, culture, direction, people: [...survey.characters, ...direction.newCharacters], places: [...survey.places, ...direction.newPlaces] };
};
const who = (people: CharacterDesign[], id: string): CharacterDesign => people.find(c => c.id === id) ?? assert.fail(`${id} is missing among ${people.map(c => c.id)}`);
const voices = (d: ChapterDirection, scene = 0): Record<number, string> => Object.fromEntries(d.scenes[scene].voices.map(v => [v.line, v.who]));
const acts = (d: ChapterDirection, id: string) => d.scenes.flatMap(s => s.cues.flatMap(c => c.acts.filter(a => a.who === id).map(a => [c.line, a.pose, a.feel, a.held])));

test('people look the way the text says', () => {
  const { people } = read([...TALLER, '***', ...PRADO], 'El relojero de la luna');
  const marta = who(people, 'marta'), eusebio = who(people, 'eusebio'), ilena = who(people, 'ilena');
  assert.deepEqual([marta.age, marta.figure, marta.hair, marta.hairColor, marta.role], ['child', 'feminine', 'bob', '#17120f', 'Aprendiza']);
  assert.deepEqual([eusebio.age, eusebio.figure], ['elder', 'masculine']);
  assert.ok(eusebio.accessories.includes('monocle'), 'a watchmaker has something to look at watches with');
  assert.equal(who(people, 'tuerto').species, 'cat');
  assert.deepEqual([ilena.age, ilena.figure, ilena.accessories], ['adult', 'feminine', ['cape', 'sword-back']]);
  assert.equal(ilena.colors[1], '#7f838a', 'the cape is grey');
  assert.ok(!['armor', 'lamellar', 'spacesuit'].includes(marta.outfit) && marta.held === 'none');
});

test('places, hours and weather come from the words', () => {
  const { direction, places } = read([...TALLER, '***', ...PRADO], 'El relojero de la luna'), [first, second] = direction.scenes;
  const at = (id: string): LocationDesign => places.find(p => p.id === id)!;
  assert.deepEqual([first.place, first.time, first.weather], ['workshop', 'night', ['snow']]);
  assert.ok(at('workshop').inside && at('workshop').room === 'shop');
  assert.equal(second.place, 'meadow');
  assert.ok(!at('meadow').inside && at('meadow').structures.includes('stairway'), 'the stairway of the text stands there');
  assert.ok(first.props.some(p => p.item === 'clock') && first.props.some(p => p.item === 'fireplace'));
  assert.ok(first.cues.some(c => c.fx === 'light-rays'), 'a blue light fills the workshop');
});

test('the places a text talks about can be offered one by one', () => {
  const text = 'Entraron en la taberna. Olía a vino. Después subieron al desván, y Ana habló de la biblioteca de su padre.', all = guessPlaces(text, 'rustic');
  assert.deepEqual([all[0].room, all.map(p => p.room).sort()], [all[0].room, ['attic', 'library', 'tavern']]);
  assert.notEqual(all[0].room, 'library', 'where they are comes before what they talk about');
  assert.deepEqual(guessPlaces(text, 'rustic', true, [{ id: 'otra', name: 'La Taberna' }]).map(p => p.room), ['attic', 'library']);
  assert.deepEqual(guessPlaces('No dijo nada.', 'rustic'), []);
});

test('everyone says their own lines', () => {
  const { direction } = read(PRADO), said = voices(direction);
  assert.deepEqual([said[2], said[4]], ['ilena', 'ilena'], 'she gives her name in the middle of her speech');
  assert.equal(said[5], 'marta');
  // The answer has no name in the text: turns decide it.
  const { lines, people, places } = read(PRADO), bible = { characters: people, places, builds: [] } as unknown as Bible;
  const beats = toScenes(lines, direction.scenes, bible, { chapter: 0, firstIndex: 0, start: 0, end: lines.length }).flatMap(s => s.beats);
  assert.equal(beats.find(b => b.text.startsWith('La que sube'))?.who, 'ilena');
});

test('things are done by whoever does them', () => {
  const { direction } = read(['La bruja vivía en el pantano. La bruja era vieja.', 'El lobo los observaba desde la niebla. El lobo era enorme y gris. La bruja levantó su varita y el lobo retrocedió.', '—Fuera —dijo la bruja.', 'El lobo se marchó.']);
  assert.deepEqual(acts(direction, 'la-bruja').filter(a => a[3]), [[1, 'raise', undefined, 'wand']]);
  assert.ok(acts(direction, 'el-lobo').some(a => a[1] === 'recoil' && !a[3]));
  const wolf = who(direction.newCharacters.length ? direction.newCharacters : read(['El lobo gris. El lobo. El lobo.']).people, 'el-lobo');
  assert.equal(wolf.species, 'wolf');
  // Nobody goes on pointing through a whole conversation.
  assert.ok(acts(direction, 'la-bruja').some(a => a[1] === 'stand'));
});

test('English books work too', () => {
  const { culture, people, direction } = read([
    'It was raining the night Detective Ruth Calloway found the body. The street was empty, and the neon sign of the bar went on blinking over the puddles.',
    'Ruth was a tall woman in a grey coat and a black hat. She had short red hair and a scar on her chin.',
    '“You’re late,” said the old man at the door. “I’m Walter. I called you.”',
    '“Traffic,” Ruth said. “Show me.”',
    'Walter lit a lantern and pointed at the stairs. His hands were trembling.',
    '***',
    'The office smelled of dust and old paper. Ruth sat at the desk. She took the pistol from the drawer. Lightning lit up the window.',
  ], 'The Lamp on Harrow Street', false);
  const ruth = who(people, 'ruth-calloway'), walter = who(people, 'walter');
  assert.equal(culture, 'modern');
  assert.deepEqual([ruth.figure, ruth.age, ruth.outfit, ruth.headwear, ruth.hairColor, ruth.traits], ['feminine', 'adult', 'coat', 'fedora', '#a8431f', ['scar']]);
  assert.equal(walter.age, 'elder');
  assert.deepEqual(direction.scenes.map(s => [s.place, s.time]), [['street', 'night'], ['office', 'night']], 'the night goes on in the office');
  assert.deepEqual(direction.scenes[0].weather, ['rain']);
  assert.ok(acts(direction, 'walter').some(a => a[1] === 'point' && a[2] === 'afraid' && a[3] === 'lantern'));
  assert.ok(acts(direction, 'ruth-calloway').some(a => a[3] === 'pistol'), '“She” is Ruth');
  assert.ok(direction.scenes[1].cues.some(c => c.fx === 'lightning'));
});

test('who tells the story in first person is on stage', () => {
  const { people, direction } = read(['Me llamo Clara y tengo doce años. Abrí la puerta de mi casa y me encontré con un perro.', '—¿De dónde sales tú? —pregunté.', 'El perro me miró. El perro parecía triste. Me senté a su lado y el perro me lamió la mano.']);
  const clara = who(people, 'clara');
  assert.deepEqual([clara.age, clara.figure], ['child', 'feminine']);
  assert.equal(voices(direction)[1], 'clara');
  assert.ok(direction.scenes[0].cast.some(c => c.who === 'el-perro'));
});

test('memories, dreams and tales are told apart', () => {
  const register = (text: string): string => read([text, 'Pasó un rato.']).direction.scenes[0].register;
  assert.equal(register('Años atrás, cuando Clara era pequeña, su abuela Rosa la llevaba a la playa.'), 'memory');
  assert.equal(register('Aquella noche soñó con una ciudad de cristal.'), 'dream');
  assert.equal(register('Érase una vez un rey que no sabía dormir.'), 'tale');
  assert.equal(register('La puerta sonó tres veces.'), 'now', '«sonó» is not «soñó»');
});

test('ambiguous words are not taken literally', () => {
  const props = (text: string): string[] => read([text]).direction.scenes[0].props.map(p => p.item);
  assert.deepEqual(props('Marta sacó la mano del bolsillo y vino hacia la casa.'), []);
  assert.notEqual(read(['La caja estaba cubierta de polvo.']).direction.scenes[0].place, 'ship');
  assert.equal(read(['Bruno rió en la cocina.']).direction.scenes[0].place, 'kitchen', '«rió» is not a river');
  assert.deepEqual(guessNames(toLines(['En Madrid llovía. Viajó a Madrid el lunes. Volvió de Madrid en Enero.', '—Buenos días —dijo Bruno.'])), ['Bruno']);
});

test('whoever speaks is somebody, even if they have no name and it is only once', () => {
  const market = [
    'Amina subió la última escalera del mercado con un saco al hombro.',
    '—¡Lámparas que nunca se apagan! —gritaba un vendedor de barba blanca.',
    '—¿Y si no quiero que duren tanto? —preguntó Amina.',
    '—Entonces no vienes a comprar —dijo el vendedor, y se echó a reír.',
    'El viejo Harún dejó de reír.',
    '—No la vendas —le dijo su abuela.',
  ];
  const { people, direction } = read(market), seller = who(people, 'el-vendedor');
  assert.deepEqual([seller.age, seller.figure, seller.beard, seller.hairColor], ['elder', 'masculine', 'full', '#e6e2d8']);
  assert.deepEqual([who(people, 'la-abuela').figure, who(people, 'la-abuela').age, who(people, 'harun').age], ['feminine', 'elder', 'elder']);
  assert.deepEqual(Object.values(voices(direction)), ['el-vendedor', 'amina', 'el-vendedor', 'la-abuela'], 'what the seller says is not for Amina');
  const { people: few } = read(['Bruno abrió la puerta.', '—¿Quién es? —preguntó Bruno.', '—Yo —dijo una voz.', '—¿Quién? —repitió la pregunta Bruno.', '—Nadie —susurró el otro.', '—Vete —dijo el viejo con desgana.']);
  assert.deepEqual(few.map(c => c.name), ['Bruno', 'El viejo'], 'a voice, a question and the other one are nobody');
  const { people: english } = read(['Tom opened the door.', '“Who is it?” asked Tom.', '“Lamps for sale,” said an old merchant.', '“Go away,” his grandmother said.'], '', false);
  assert.deepEqual(english.map(c => c.name).sort(), ['The grandmother', 'The merchant', 'Tom']);
  assert.equal(who(english, 'the-grandmother').figure, 'feminine');
});

test('a close look goes to what the words name', () => {
  assert.equal(detailOf('El colgante de su cuello se calentó de golpe.'), 'chest');
  assert.equal(detailOf('Sus dedos rozaron el filo.'), 'held');
  assert.equal(detailOf('Una lágrima le tembló en las pestañas.'), 'eyes');
  assert.equal(detailOf('Her boots creaked in the snow.'), 'feet');
  assert.equal(detailOf('Lin apretó los dientes.'), 'head');
  assert.equal(detailOf('Se marchó a paso lento, sin decir nada.'), undefined);
});

test('the same name always looks the same, and no two books share everything', () => {
  assert.deepEqual(improviseCharacter('Bruno', 'nordic'), improviseCharacter('Bruno', 'nordic'));
  const looks = new Set(['Ana', 'Bruno', 'Carla', 'Darío', 'Elsa', 'Fermín'].map(n => { const c = improviseCharacter(n, 'rustic'); return `${c.hair} ${c.outfit} ${c.headwear} ${c.colors[0]}`; }));
  assert.ok(looks.size >= 5);
  const arts = new Set(['La aldea', 'El molino', 'Trigo', 'Tierra', 'Los surcos', 'Barro', 'La siega'].map(title => guessWorld('La granja estaba en la aldea, junto al molino.', title).art));
  assert.ok(arts.size > 1, 'books of a kind are not all drawn alike');
  assert.ok(randomCharacter(rng('x'), 'modern').outfit);
  for (let i = 0; i < 20; i++) {
    const { figure, age } = randomCharacter(rng(`${i}`), 'medieval', { figure: 'feminine', age: 'elder' });
    assert.deepEqual([figure, age], ['feminine', 'elder'], 'another look, but the same person');
  }
});

test('a scene needs its people, its place and the things made for it, and nothing else of the book', () => {
  const build = (id: string) => ({ id, name: id, parts: [] }) as never, person = (id: string) => ({ id, name: id }) as CharacterDesign, spot = (id: string, props: string[]) => ({ id, name: id, props }) as unknown as LocationDesign;
  const bible = { characters: [person('eva'), person('leo'), person('ana')], places: [spot('casa', ['mesa', 'altar']), spot('mar', ['faro'])], builds: [build('altar'), build('faro'), build('nave')] } as unknown as Bible;
  const needs = needsOf({ place: 'casa', cast: [{ who: 'leo' }, { who: 'nadie' }], props: [{ item: 'nave' }] } as never, bible);
  assert.deepEqual(needs.flat().map(n => n?.id), ['leo', undefined, 'casa', 'altar', 'nave']);
  assert.equal(needsOf({ place: 'otro', cast: [], props: [] } as never, bible)[1]?.id, 'casa', 'without a place of its own it is played in the first one');
});
