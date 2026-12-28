import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  already, amend, automate, blank, bring, CharacterDesign, cut, divide, enter, expel, fingerprint, freeMark, give, guessSpeakers, ids, isPiece, join, leave, loosen, LocationDesign, middleOf, missing, MOST_PEOPLE, number, omit, pass, POSES, EMOTIONS, HELD, MARKS,
  recast, recover, reframe, retake, rng, silence, spoken, standings, steady, takeTurns, tell, tidy, timeline, toLines, track, unite, unsay, type Beat, type Bible, type CastEntry, type Scene, type Standing,
} from '../src/index.ts';

const LINES = toLines([
  'Ana cruzó la plaza vacía.', '—¿Hay alguien? —preguntó Ana.', '—Yo —dijo Bruno desde la fuente—. Siempre yo.', 'Se miraron un momento.', '***', 'Por la noche llovió.', '—No me esperes —dijo Ana.', '—Nunca te espero.',
]);
const person = (id: string, more: object = {}): CharacterDesign => CharacterDesign.parse({ id, name: id[0].toUpperCase() + id.slice(1), ...more });
const BIBLE: Bible = {
  logline: '', genre: '', era: '', arts: { now: 'ink', memory: 'pencil', dream: 'papercut', tale: 'shadow', why: '' }, builds: [],
  characters: [person('ana', { held: 'lantern' }), person('bruno'), person('carla'), person('gato', { species: 'cat' }), ...Array.from({ length: 8 }, (_, i) => person(`extra-${i}`))],
  places: [LocationDesign.parse({ id: 'plaza', name: 'La plaza' }), LocationDesign.parse({ id: 'torre', name: 'La torre' })],
};
const entry = (who: string, more: Partial<CastEntry> = {}): CastEntry => ({ who, at: 'center', pose: 'stand', feel: 'neutral', held: undefined, ...more });
/** A scene with as many lines as asked for, from one of the chapter on. */
const scene = (from: number, count: number, more: Partial<Scene> = {}): Scene => ({
  ...blank(LINES, { chapter: 0, title: 'Una escena', place: 'plaza' }), beats: Array.from({ length: count }, (_, i): Beat => ({ line: from + i, kind: 'n', text: `Línea ${from + i}.`, shot: 'medium', move: 'static', acts: [] })), ...more,
});
const one = (s: Scene, beat: number, who: string): Standing => standings(s, beat).find(x => x.who === who)!;
const where = (s: Scene, who: string): string[] => s.beats.map((_, i) => one(s, i, who)?.at ?? '-');
const acts = (s: Scene): [number, string, Record<string, string>][] => s.beats.flatMap((b, i) => b.acts.map(({ who, ...a }): [number, string, Record<string, string>] => [i, who, JSON.parse(JSON.stringify(a))]));

test('what someone does at a line lasts until something else is said', () => {
  const start = scene(0, 5, { cast: [entry('ana'), entry('bruno', { at: 'left' })] });
  const sits = tell(start, 1, 'ana', { pose: 'sit', at: 'seat' });
  assert.deepEqual(sits.beats.map((_, i) => one(sits, i, 'ana').pose), ['stand', 'sit', 'sit', 'sit', 'sit']);
  assert.deepEqual(acts(sits), [[1, 'ana', { at: 'seat', pose: 'sit' }]]);
  assert.deepEqual(acts(start), [], 'the scene it started from is still the same');

  const stands = tell(sits, 3, 'ana', { pose: 'stand' });
  assert.deepEqual(stands.beats.map((_, i) => one(stands, i, 'ana').pose), ['stand', 'sit', 'sit', 'stand', 'stand']);
  // Back to what it was: there is nothing to do any more.
  assert.deepEqual(acts(tell(stands, 3, 'ana', { pose: 'sit' })), acts(sits));
  assert.deepEqual(acts(tell(tell(sits, 1, 'ana', { pose: 'stand' }), 1, 'ana', { at: 'center' })), []);
  assert.equal(tell(start, 2, 'nobody', { pose: 'sit' }), start);
});

test('the first line is how the scene opens, or something that happens in it', () => {
  const start = scene(0, 3, { cast: [entry('ana')] });
  const opens = tell(start, 0, 'ana', { pose: 'kneel', held: 'sword' }, true);
  assert.deepEqual([acts(opens), opens.cast[0].pose, opens.cast[0].held], [[], 'kneel', 'sword']);
  const happens = tell(start, 0, 'ana', { pose: 'kneel' });
  assert.deepEqual([acts(happens), happens.cast[0].pose], [[[0, 'ana', { pose: 'kneel' }]], 'stand']);
  // Saying how it opens takes the place of what happened in that line.
  const both = tell(tell(happens, 0, 'ana', { feel: 'sad' }), 0, 'ana', { pose: 'lie' }, true);
  assert.deepEqual([acts(both), one(both, 0, 'ana').pose, both.cast[0].feel], [[[0, 'ana', { feel: 'sad' }]], 'lie', 'neutral']);
});

test('people come in, leave and come back', () => {
  const start = scene(0, 8, { cast: [entry('ana')] }), arrives = bring(start, 3, 'bruno')!;
  assert.deepEqual(where(arrives, 'bruno'), ['offstage', 'offstage', 'offstage', 'left', 'left', 'left', 'left', 'left'], 'to the best free place');
  assert.equal(bring(start, 3, 'bruno', 'door')!.beats[3].acts[0].at, 'door');
  assert.deepEqual(bring(start, 0, 'bruno', undefined, true)!.cast[1], entry('bruno', { at: 'left' }));

  // Whoever leaves does nothing else: otherwise a gesture would bring them back.
  const busy = tell(tell(arrives, 5, 'bruno', { feel: 'sad' }), 6, 'bruno', { at: 'right', pose: 'sit' }), gone = leave(busy, 4, 'bruno');
  assert.deepEqual(where(gone, 'bruno'), ['offstage', 'offstage', 'offstage', 'left', 'offstage', 'offstage', 'offstage', 'offstage']);
  const back = bring(gone, 6, 'bruno', 'back')!;
  assert.deepEqual(where(back, 'bruno').slice(3), ['left', 'offstage', 'offstage', 'back', 'back']);
  assert.deepEqual(where(leave(back, 3, 'bruno'), 'bruno').slice(2), ['offstage', 'offstage', 'offstage', 'offstage', 'back', 'back'], 'their next entrance is still there');

  // «They come in here» means that they were not before.
  const later = enter(tell(start, 1, 'ana', { pose: 'sit' }), 2, 'ana');
  assert.deepEqual([where(later, 'ana').slice(0, 4), one(later, 2, 'ana').pose, later.cast[0].at], [['offstage', 'offstage', 'center', 'center'], 'sit', 'offstage']);
  assert.deepEqual(where(enter(back, 7, 'bruno'), 'bruno').slice(3), ['left', 'offstage', 'offstage', 'offstage', 'back'], 'only this time');
  assert.equal(enter(back, 5, 'bruno'), back);

  // And the other way round: whoever was coming is already there.
  const waiting = already(tell(back, 6, 'bruno', { pose: 'sit' }), 'bruno');
  assert.deepEqual([waiting.cast[1].at, where(waiting, 'bruno')], ['left', ['left', 'left', 'left', 'left', 'offstage', 'offstage', 'back', 'back']]);
  const late = already(tell(bring(start, 3, 'bruno')!, 3, 'bruno', { pose: 'kneel', held: 'sword' }), 'bruno');
  assert.deepEqual([acts(late), late.cast[1].pose, late.cast[1].held], [[], 'kneel', 'sword']);
  assert.equal(already(late, 'bruno'), late);

  // «Not yet», said at the beginning.
  const absent = leave(tell(start, 2, 'ana', { feel: 'happy' }), 0, 'ana', true);
  assert.ok(where(absent, 'ana').every(at => at === 'offstage') && absent.cast.length === 1);
  assert.equal(bring(back, 0, 'bruno', undefined, true)!.cast[1].at, 'left', 'and whoever comes later is already where they will be');
});

test('what was said about someone at a line can be taken back', () => {
  const start = scene(0, 4, { cast: [entry('ana')] }), s = tell(tell(start, 1, 'ana', { pose: 'sit', feel: 'sad' }), 1, 'ana', { held: 'sword' });
  assert.deepEqual(acts(unsay(s, 1, 'ana', 'held')), [[1, 'ana', { pose: 'sit', feel: 'sad' }]]);
  assert.deepEqual(acts(unsay(s, 1, 'ana')), []);
  const comes = tell(bring(start, 2, 'bruno')!, 2, 'bruno', { pose: 'kneel' });
  assert.deepEqual(acts(unsay(comes, 2, 'bruno', 'pose')), [[2, 'bruno', { at: 'left' }]]);
  assert.ok(where(unsay(comes, 2, 'bruno', 'at'), 'bruno').every(at => at === 'offstage'));
  assert.equal(unsay(start, 2, 'nobody'), start);
});

test('whoever speaks is on stage', () => {
  const start = { ...scene(0, 5), beats: scene(0, 5).beats.map((b, i): Beat => (i % 2 ? { ...b, kind: 'd' } : b)) };
  const said = give(start, [1], 'ana');
  assert.deepEqual([said.beats[1].who, where(said, 'ana')], ['ana', ['offstage', 'center', 'center', 'center', 'center']]);
  const changed = give(said, [1], 'bruno');
  assert.deepEqual([changed.beats[1].who, changed.cast.map(c => c.who)], ['bruno', ['bruno']], 'and nobody is left there for having been chosen by mistake');
  assert.deepEqual(give(tell(said, 3, 'ana', { feel: 'sad' }), [1], 'bruno').cast.map(c => c.who), ['ana', 'bruno'], 'unless they do something else');
  assert.deepEqual(give(start, [0, 2], 'ana').cast, [], 'whoever reads what happens does not have to be there');
  const talk = give(give(start, [1, 3], 'ana'), [3], 'bruno');
  assert.deepEqual([where(talk, 'ana')[1], where(talk, 'bruno')], ['center', ['offstage', 'offstage', 'offstage', 'left', 'left']]);
  const first = give({ ...start, beats: start.beats.slice(1) }, [0], 'ana');
  assert.deepEqual([first.cast[0].at, acts(first)], ['center', []], 'at the first line they are already there');
  assert.equal('who' in give(said, [1], undefined).beats[1], false);
});

test('only so many people fit', () => {
  let full = scene(0, 2);
  for (let i = 0; i < MOST_PEOPLE; i++) full = bring(full, 0, `extra-${i}`, undefined, true)!;
  assert.equal(new Set(full.cast.map(c => c.at)).size, MOST_PEOPLE, 'each one in a place');
  assert.equal(bring(full, 1, 'ana'), null);
  assert.ok(bring(full, 1, 'extra-3'));
  assert.equal(freeMark(full, 0), 'far-left');
});

test('whoever leaves the scene leaves no trace but the voice', () => {
  const s = scene(0, 3, { cast: [entry('ana'), entry('bruno')] });
  const beats: Beat[] = [
    { ...s.beats[0], on: 'bruno', acts: [{ who: 'bruno', pose: 'sit', feel: undefined, at: undefined, held: undefined }], fx: { kind: 'aura', on: 'bruno' } },
    { ...s.beats[1], kind: 'd', who: 'ana', on: 'bruno', with: 'bruno' }, { ...s.beats[2], kind: 'd', who: 'bruno', on: 'ana' },
  ];
  const [a, b, c] = expel({ ...s, beats }, 'bruno').beats;
  assert.deepEqual([a.on, a.acts, a.fx], [undefined, [], { kind: 'aura' }]);
  assert.deepEqual([b.on, b.with], ['ana', undefined], 'the camera goes to whoever speaks');
  assert.deepEqual([c.who, c.on], ['bruno', 'ana']);
  const swapped = recast({ ...s, beats }, 'bruno', 'carla');
  assert.ok(!JSON.stringify(swapped).includes('bruno'));
  assert.deepEqual([swapped.cast[1].who, swapped.beats[0].fx?.on, swapped.beats[2].who], ['carla', 'carla', 'carla']);
});

test('a camera chosen by nobody follows the scene, and a chosen one stays', () => {
  const s = loosen([blank(LINES, { chapter: 0, title: '', place: 'plaza' })], BIBLE)[0];
  assert.deepEqual([s.beats[0].shot, s.beats.length], ['establishing', LINES.filter(l => l.kind !== 'b').length]);
  assert.ok(s.beats.every(b => !b.on), 'there is nobody to look at');
  const talk = s.beats.findIndex(b => b.kind === 'd'), cast = [entry('ana', { at: 'left' }), entry('bruno', { at: 'right' })];
  const said = reframe(amend({ ...s, cast }, [talk], { who: 'ana' }), BIBLE);
  assert.equal(said.beats[talk].on, 'ana');
  assert.equal(reframe(said, BIBLE), said, 'the same scene gives the same camera');

  const chosen = amend(said, [talk], { shot: 'top-down', on: undefined });
  assert.deepEqual([chosen.beats[talk].auto, 'on' in chosen.beats[talk]], [undefined, false]);
  const moved = reframe(tell(chosen, 0, 'ana', { feel: 'furious' }, true), BIBLE);
  assert.deepEqual(moved.beats[talk], chosen.beats[talk]);
  assert.equal(reframe(automate(moved, [talk]), BIBLE).beats[talk].on, 'ana');

  // Asking again gives something else sooner or later, and only there.
  const seen = new Set<string>();
  let next = said;
  for (let i = 0; i < 12; i++) { next = reframe(retake(next, [talk]), BIBLE); seen.add(next.beats[talk].shot); }
  assert.ok(seen.size > 2, [...seen].join());
  assert.equal(next.beats[talk].auto, 13);
  assert.equal(next.beats[0], said.beats[0]);
  assert.deepEqual(retake(chosen, [talk]).beats[talk].shot, 'top-down', 'a chosen shot is only taken from another angle');
  assert.notEqual(retake(chosen, [talk]).beats[talk].take, retake(retake(chosen, [talk]), [talk]).beats[talk].take);
});

test('dialogue is shared out in turns', () => {
  const s = { ...blank(LINES, { chapter: 0, title: '', place: 'plaza' }), cast: [entry('ana'), entry('bruno'), entry('gato')] }, first = s.beats.findIndex(b => b.kind === 'd');
  const turns = takeTurns(amend(s, [first], { who: 'bruno' }), LINES, BIBLE);
  assert.ok(!turns.has(first), 'the ones that were known are not news');
  const said = s.beats.flatMap((b, i) => (b.kind === 'd' ? [turns.get(i) ?? 'bruno'] : []));
  assert.deepEqual(said, ['bruno', 'ana', 'ana', 'bruno', 'ana'], 'both halves of a paragraph are of the same voice');
});

test('cutting a scene and putting it together again changes nothing on stage', () => {
  let s = scene(0, 9, { cast: [entry('ana', { at: 'left' }), entry('bruno', { at: 'right', pose: 'sit' })], props: [{ item: 'barrel', at: 'back' }] });
  s = tell(tell(leave(bring(s, 2, 'carla')!, 6, 'carla'), 4, 'ana', { feel: 'sad', held: 'sword' }), 5, 'bruno', { pose: 'stand', at: 'front-left' });
  const states = track(s).slice(1);
  for (let at = 1; at < 9; at++) {
    const parts = cut([s], 0, at);
    assert.deepEqual(parts.map(p => [p.id, p.index, p.beats.length]), [['c1s1', 0, at], ['c1s2', 1, 9 - at]]);
    assert.deepEqual(parts.flatMap(p => p.beats.map((_, i) => standings(p, i).filter(x => x.at !== 'offstage'))), states.map(all => all.filter(x => x.at !== 'offstage')), `cut at ${at}`);
    const [whole] = join(parts, 0, BIBLE)!, order = (all: readonly Standing[]): Standing[] => all.filter(x => x.at !== 'offstage').sort((a, b) => a.who.localeCompare(b.who));
    assert.deepEqual(whole.beats.map((_, i) => order(standings(whole, i))), states.map(order), `joined at ${at}`);
    assert.deepEqual([whole.title, whole.props.length], ['Una escena', 1]);
  }
  assert.deepEqual(cut([s], 0, 4).map(p => p.cast.map(c => c.who)), [['ana', 'bruno', 'carla'], ['ana', 'bruno', 'carla']]);
  assert.deepEqual(cut([s], 0, 2)[0].cast.map(c => c.who), ['ana', 'bruno'], 'whoever has not come yet is not in the first part');
  assert.deepEqual(cut([s], 0, 7)[1].cast.map(c => c.who), ['ana', 'bruno'], 'nor whoever has left in the second');
});

test('scenes with other people can be joined, unless they are too many', () => {
  const day = scene(0, 3, { cast: [entry('ana', { held: 'sword' })] }), night = scene(3, 3, { place: 'torre', cast: [entry('ana', { at: 'door', pose: 'sit' }), entry('bruno')] });
  const [whole] = join([day, night], 0, BIBLE)!;
  assert.deepEqual([where(whole, 'ana'), where(whole, 'bruno'), whole.place], [['center', 'center', 'center', 'door', 'door', 'door'], ['offstage', 'offstage', 'offstage', 'center', 'center', 'center'], 'plaza']);
  assert.equal(one(whole, 3, 'ana').held, 'lantern', 'she goes back to what she usually carries');
  const alone = join([{ ...night, beats: day.beats }, { ...day, beats: night.beats }], 0, BIBLE)![0];
  assert.deepEqual(where(alone, 'bruno').slice(2), ['center', 'offstage', 'offstage', 'offstage']);
  const crowd = (from: number, a: number): Scene => scene(from, 2, { cast: Array.from({ length: 5 }, (_, i) => entry(`extra-${a + i}`)) });
  assert.equal(join([crowd(0, 0), crowd(2, 3)], 0, BIBLE)?.[0].cast.length, 8);
  assert.equal(join([crowd(0, 0), { ...crowd(2, 3), cast: [...crowd(2, 3).cast, entry('ana')] }], 0, BIBLE), null);
  assert.equal(join([day], 0, BIBLE), null);
});

test('lines go to the scene before or after', () => {
  const a = tell(scene(0, 4, { cast: [entry('ana'), entry('bruno', { at: 'left' })] }), 3, 'ana', { feel: 'afraid' }), b = scene(4, 4, { place: 'torre', cast: [entry('bruno', { at: 'right', pose: 'sit' }), entry('carla')] });
  b.beats[0] = { ...b.beats[0], on: 'carla', acts: [{ who: 'bruno', at: 'door', pose: undefined, feel: 'happy', held: undefined }, { who: 'carla', at: undefined, pose: 'run', feel: undefined, held: undefined }] };
  const back = pass([a, b], 1, 1, 'previous');
  assert.deepEqual(back.map(s => s.beats.map(x => x.line)), [[0, 1, 2, 3, 4, 5], [6, 7]]);
  assert.deepEqual([one(back[0], 4, 'bruno').at, one(back[0], 4, 'bruno').feel, back[0].beats[4].on], ['left', 'happy', undefined], 'gestures come along, places do not');
  assert.deepEqual([back[1].cast.find(c => c.who === 'bruno')?.at, back[1].cast.find(c => c.who === 'carla')?.pose], ['door', 'run'], 'what is left opens as it was');

  const forth = pass([a, b], 0, 2, 'next');
  assert.deepEqual(forth.map(s => s.beats.map(x => x.line)), [[0, 1], [2, 3, 4, 5, 6, 7]]);
  assert.deepEqual([forth[1].cast, acts(forth[1])[0][0]], [b.cast, 2], 'and that scene goes on as it was');
  assert.deepEqual(pass([a, b], 0, 0, 'next').map(s => [s.id, s.place, s.beats.length]), [['c1s1', 'torre', 8]]);
  assert.deepEqual(pass([a, b], 1, 3, 'previous').map(s => [s.id, s.place, s.beats.length]), [['c1s1', 'plaza', 8]]);
  assert.equal(pass([a], 0, 2, 'next').length, 1, 'there is nowhere to go');
});

test('lines can be left out and brought back', () => {
  const whole = scene(0, 4, { cast: [entry('ana')] }), s = tell(tell(whole, 1, 'ana', { pose: 'sit' }), 2, 'ana', { feel: 'sad' });
  const [short] = omit([s], 0, [1, 2], BIBLE)!;
  assert.deepEqual([short.beats.map(b => b.line), one(short, 1, 'ana').pose, one(short, 1, 'ana').feel], [[0, 3], 'sit', 'sad'], 'what happened has happened');
  assert.equal(omit([s], 0, [0, 1], BIBLE)![0].cast[0].pose, 'sit');
  assert.equal(omit([s], 0, [0, 1, 2, 3], BIBLE), null, 'something has to be left');
  assert.deepEqual(omit([s, scene(5, 2)], 0, [0, 1, 2, 3], BIBLE)!.map(x => [x.id, x.beats.length]), [['c1s1', 2]]);

  assert.deepEqual(missing([short], LINES.slice(0, 4)), [1, 2]);
  const again = recover([short], LINES, 2);
  assert.deepEqual([again[0].beats.map(b => b.line), again[0].beats[1].text, again[0].beats[1].auto], [[0, 2, 3], LINES[2].text, 1]);
  assert.deepEqual(recover([scene(3, 2), scene(6, 2)], LINES, 1).map(x => x.beats.map(b => b.line)), [[1, 3, 4], [6, 7]]);
  assert.deepEqual(recover([scene(0, 2), scene(6, 2)], LINES, 3).map(x => x.beats.map(b => b.line)), [[0, 1, 3], [6, 7]]);
});

test('a long line can have several pictures, and moments without words', () => {
  const text = 'La plaza estaba vacía. Al fondo, junto a la fuente, alguien había dejado un farol encendido.';
  const base = scene(0, 3, { cast: [entry('ana')] }), s = { ...base, beats: base.beats.with(1, { ...base.beats[1], text, hold: 2, fx: { kind: 'smoke' as const } }) };
  assert.equal(text.slice(middleOf(text)), 'Al fondo, junto a la fuente, alguien había dejado un farol encendido.');
  const [two] = divide([s], 0, 1), [four] = divide(divide([two], 0, 1), 0, 3);
  assert.deepEqual(two.beats.map(b => b.line), [0, 1, 1.5, 2]);
  assert.deepEqual([two.beats[1].hold, two.beats[2].hold, two.beats[2].auto, two.beats[2].fx], [undefined, 2, 1, undefined]);
  assert.equal(four.beats.filter(b => Math.floor(b.line) === 1).map(b => b.text).join(' '), text, 'not a word is lost');
  assert.ok(four.beats.every((b, i, all) => i === 0 || b.line > all[i - 1].line));
  assert.deepEqual([isPiece(two, 1), isPiece(two, 2)], [true, false]);

  const acted = tell(two, 2, 'ana', { pose: 'sit' }), whole = unite(acted, 1, BIBLE);
  assert.deepEqual([whole.beats[1].text, whole.beats[1].hold, whole.beats[1].fx?.kind, one(whole, 1, 'ana').pose], [text, 2, 'smoke', 'sit']);
  assert.equal(unite(two, 0, BIBLE), two, 'lines of the book are not mixed');
  assert.equal(divide([s], 0, 0, 0)[0], s);

  const [quiet] = silence([s], 0, 1);
  assert.deepEqual([quiet.beats[2].line, quiet.beats[2].text, quiet.beats[2].shot, quiet.beats[2].take], [1.5, '', 'medium', '1.5']);
  const { cues, duration } = timeline(quiet), { cues: before, duration: shorter } = timeline(s);
  assert.equal(cues[2].start, cues[2].end);
  assert.ok(cues[3].start - cues[2].start > 2.4 && Math.abs(duration - shorter - (cues[3].start - cues[2].start)) < 1e-9);
  assert.ok(before[2].start - before[1].end > 2.3, 'and a line can be followed by a pause');
  assert.deepEqual(unite(quiet, 1, BIBLE).beats.map(b => [b.line, b.text, b.hold]), s.beats.map(b => [b.line, b.text, b.hold]));
});

test('pictures do not turn when the scenes before them change', () => {
  const [a, b] = steady([scene(0, 3), { ...scene(3, 2), id: 'c1s2', index: 1 }]), parts = cut([a, b], 0, 1);
  assert.deepEqual(parts.map(s => [s.id, s.beats.map(x => x.take)]), [['c1s1', ['c1s1:0']], ['c1s2', ['c1s1:1', 'c1s1:2']], ['c1s3', ['c1s2:0', 'c1s2:1']]]);
  assert.equal(steady([a])[0], a);
  assert.deepEqual(number(parts, 4).map(s => [s.id, s.chapter]), [['c5s1', 4], ['c5s2', 4], ['c5s3', 4]]);
});

test('a voice is worth keeping while nobody says anything else', () => {
  const s = scene(0, 3, { cast: [entry('ana')] }), voice = spoken(s);
  assert.equal(spoken(amend(tell(s, 1, 'ana', { pose: 'sit' }), [0], { shot: 'close', move: 'orbit', kind: 'd' })), voice);
  for (const other of [amend(s, [1], { who: 'ana' }), amend(s, [1], { text: 'Otra cosa.' }), amend(s, [1], { kind: 't' }), amend(s, [1], { hold: 1 }), { ...s, register: 'dream' as const }, silence([s], 0, 0)[0]]) assert.notEqual(spoken(other), voice);
});

test('whatever comes from outside can be played, and nothing of the text is lost', () => {
  const context = { chapter: 2, lines: LINES, bible: BIBLE }, s = loosen([{ ...blank(LINES, { chapter: 2, title: 'Plaza', place: 'plaza' }), cast: [entry('ana'), entry('bruno', { at: 'left' })] }], BIBLE);
  const mine = cut(silence(divide([amend(bring(s[0], 2, 'carla')!, [1], { who: 'ana', shot: 'two-shot', on: 'ana', with: 'bruno', fx: { kind: 'shake' } })], 0, 0, 4), 0, 3), 0, 4), sent = JSON.parse(JSON.stringify(mine));
  assert.equal(fingerprint(tidy(sent, context)!), fingerprint(mine), 'what is right stays as it is');
  assert.deepEqual(tidy(sent, context)!.map(x => x.id), ['c3s1', 'c3s2']);

  const wild = tidy([{
    place: 'nowhere', time: 'half past nine', mood: 7, weather: 'rain', art: 'qwerty', cast: [{ who: 'ana', pose: 'sitting' }, { who: 'ana' }, { who: 'zeus' }, 'bruno'], props: [{ item: 'barrel', at: 'back' }],
    beats: [{ line: 0, shot: 'nonsense', on: 'zeus', who: 'zeus', acts: [{ who: 'bruno', pose: 'sit' }, { who: 'ana', feel: 'happy' }], fx: { kind: 'boom' }, hold: 900 }, { line: 1, text: 'Hola', on: 'barrel', kind: 'x' }],
  }], context)!;
  assert.deepEqual([wild[0].place, wild[0].weather, wild[0].art, wild[0].cast.map(c => [c.who, c.pose])], ['plaza', ['rain'], undefined, [['ana', 'sit']]]);
  const [a, b] = wild[0].beats;
  assert.deepEqual([a.shot, a.on, a.who, a.acts.length, a.fx, a.hold, a.text], ['medium', undefined, undefined, 1, undefined, 15, '']);
  assert.deepEqual([b.on, b.kind], ['barrel', LINES[1].kind]);

  for (const lost of [null, [], 'scenes', [{ beats: [] }], [{ beats: [{ line: 3 }, { line: 3 }] }], [{ beats: [{ line: 5 }] }, { beats: [{ line: 2 }] }], [{ beats: [{ line: 999 }] }], [{ beats: [{ line: LINES.findIndex(l => l.kind === 'b') }] }], [{ beats: [{ text: 'x' }] }]]) assert.equal(tidy(lost, context), null, JSON.stringify(lost));
});

test('after any number of changes everything still fits together', () => {
  const people = BIBLE.characters.slice(0, 5).map(c => c.id), context = { chapter: 0, lines: LINES, bible: BIBLE };
  for (let seed = 0; seed < 60; seed++) {
    const dice = rng(seed);
    let scenes = loosen([blank(LINES, { chapter: 0, title: '', place: 'plaza' })], BIBLE);
    for (let turn = 0; turn < 60; turn++) {
      const s = dice.int(0, scenes.length - 1), now = scenes[s], i = dice.int(0, now.beats.length - 1), who = dice.pick(people), opening = i === 0 && dice.chance(0.7), frozen = JSON.stringify(scenes);
      const edit = (next: Scene | null): Scene[] => (next ? scenes.with(s, reframe(next, BIBLE)) : scenes);
      const next = dice.pick<() => Scene[] | null>([
        () => edit(bring(now, i, who, undefined, opening)), () => edit(bring(now, i, who, undefined, opening)), () => edit(leave(now, i, who, opening)), () => edit(enter(now, i, who)), () => edit(expel(now, who)),
        () => edit(tell(now, i, who, { pose: dice.pick(ids(POSES)), at: dice.pick(ids(MARKS)) }, opening)), () => edit(tell(now, i, who, { feel: dice.pick(ids(EMOTIONS)), held: dice.pick(ids(HELD)) }, opening)),
        () => edit(give(now, [i], dice.chance(0.8) ? who : undefined)), () => edit(unsay(now, i, who, dice.pick([undefined, 'at', 'pose', 'feel', 'held'] as const))), () => edit(already(now, who)), () => edit(recast(now, who, dice.pick(people.filter(p => p === who || !now.cast.some(c => c.who === p))))), () => edit(now.cast.length ? amend(now, [i], { shot: 'two-shot', on: dice.pick(now.cast).who, with: dice.pick(now.cast).who }) : null), () => edit(automate(now, [i])), () => edit(retake(now, [i])), () => divide(scenes, s, i), () => edit(unite(now, i, BIBLE)), () => silence(scenes, s, i),
        () => cut(scenes, s, i), () => cut(scenes, s, i), () => join(scenes, s, BIBLE), () => pass(scenes, s, i, 'next'), () => pass(scenes, s, i, 'previous'), () => omit(scenes, s, [i], BIBLE), () => { const [line] = missing(scenes, LINES); return line === undefined ? null : recover(scenes, LINES, line); },
      ])();
      assert.equal(JSON.stringify(scenes), frozen, 'nothing touches what it is given');
      scenes = next ?? scenes;
      const lines = scenes.flatMap(x => x.beats.map(b => b.line)), saved = tidy(JSON.parse(JSON.stringify(scenes)), context);
      assert.ok(lines.every((l, k) => k === 0 || l > lines[k - 1]), `seed ${seed}: ${lines}`);
      assert.ok(saved && fingerprint(saved) === fingerprint(scenes), `seed ${seed}, turn ${turn}: it is saved as it is`);
      for (const [k, x] of scenes.entries()) {
        assert.deepEqual([x.id, x.index], [`c1s${k + 1}`, k]);
        assert.ok(x.beats.length > 0 && x.cast.length <= MOST_PEOPLE && new Set(x.cast.map(c => c.who)).size === x.cast.length);
        for (const b of x.beats) assert.ok(b.acts.every(a => x.cast.some(c => c.who === a.who)) && new Set(b.acts.map(a => a.who)).size === b.acts.length);
      }
    }
  }
});

test('the text says who speaks, and whoever it does not name takes turns', () => {
  const lines = toLines(['—Llega usted tarde —dijo el viejo.', '—El mar no entiende de horarios —respondió Ana—. ¿Es usted Bruno?', '—Bruno, el farero.', 'Ana sonrió.', '—Pase —dijo Bruno—. Hace frío.']);
  const s = blank(lines, { chapter: 0, title: '', place: 'plaza' }), talk = s.beats.flatMap((b, i) => (b.kind === 'd' ? [i] : []));
  const found = guessSpeakers(s, lines, BIBLE), said = talk.map(i => [s.beats[i].text, found.get(i)]);
  assert.deepEqual(said.slice(1), [['El mar no entiende de horarios', 'ana'], ['¿Es usted Bruno?', 'ana'], ['Bruno, el farero.', 'bruno'], ['Pase', 'bruno'], ['Hace frío.', 'bruno']]);
  // Whoever already has a name keeps it, and the others count on it.
  assert.equal(guessSpeakers(amend(s, [talk[0]], { who: 'ana' }), lines, BIBLE).has(talk[0]), false);
  assert.equal(guessSpeakers(give(s, talk, 'ana'), lines, BIBLE).size, 0);
});
