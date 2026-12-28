/** Chapters directed by a person: starting, saving, and what they are made of. */
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { amend, cut, fingerprint, toLines, type BookInfo, type ChapterContent, type Scene } from '@nv/core';
import { ModelError, type Model } from '../src/ai/index.ts';
import type { Recorder } from '../src/voices/index.ts';
import { house, type HouseOptions } from './house.ts';
import { scripted } from './scripted.ts';

const TEXT = [
  ['Marta llegó al faro cuando ya caía la tarde.', '—¿Hay alguien? —preguntó Marta.', '—Nadie que importe —dijo Tomás desde la escalera.', 'Marta dejó el farol sobre la mesa.', '***', 'Por la noche sopló el viento.', '—No va a parar —dijo Tomás.'],
  ['A la mañana siguiente, el mar estaba en calma.', 'Marta bajó a la playa.'],
];

async function desk(options: HouseOptions = {}) {
  // Voices are only for the tests that ask for them.
  const home = await house({ ...options, settings: { voices: false, ahead: false, ...options.settings } }), go = home.visit();
  const book = await home.library.addLines({ title: 'El faro', author: '', language: 'es', index: 'none', chapters: TEXT.map((lines, i) => ({ title: `Capítulo ${i + 1}`, lines: toLines(lines) })) }, 'text');
  const at = `/books/${book.id}`, info = (n = 0): BookInfo['chapters'][number] => home.library.get(book.id)!.chapters[n];
  const idle = async (): Promise<void> => {
    while (home.producer.busy) await new Promise(resolve => setTimeout(resolve, 3));
    await home.library.settle();
  };
  return { ...home, go, book, at, info, idle, sounds: async () => (await readdir(path.join(home.folder, book.id, 'audio'))).sort() };
}
const until = async (ready: () => boolean): Promise<void> => {
  for (let i = 0; !ready(); i++) {
    assert.ok(i < 600, 'it never happened');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
};

/** Writes a file for every scene, and remembers which ones. */
const recorder = (): Recorder & { recorded: string[] } => {
  const recorded: string[] = [];
  return {
    recorded, voices: [{ language: 'es', name: 'prueba', speakers: 1 }], speaks: () => true,
    async record({ scene, target }) {
      recorded.push(scene.beats[0].text);
      await writeFile(`${target}.wav`, 'RIFF');
      return { file: `${path.basename(target)}.wav`, duration: 9, cues: scene.beats.map((_, i) => ({ start: i, end: i + 1 })) };
    },
  };
};

test('a chapter can be started without any AI, from a draft or from nothing', async () => {
  const { go, at, book, info } = await desk({ open: async () => { throw new ModelError('setup', 'Nobody should ask for a model.'); } });
  assert.equal(book.bible, null);
  const blank = await go('POST', `${at}/chapters/0/draft`, { how: 'blank' });
  assert.equal(blank.status, 201);
  const [only] = (blank.said as ChapterContent).scenes;
  assert.deepEqual([blank.said.scenes.length, only.id, only.cast, only.beats.map(b => b.line)], [1, 'c1s1', [], toLines(TEXT[0]).flatMap((l, i) => (l.kind === 'b' ? [] : [i]))]);
  assert.ok(only.beats.every(b => b.auto && b.take), 'nobody has chosen its cameras');
  assert.ok(book.bible!.characters.some(c => c.name === 'Marta') && book.bible!.places.some(p => p.id === only.place), 'its people and places come from the text');
  assert.deepEqual([info().status, info().hand, info().scenes, info(1).status], ['ready', true, ['c1s1'], 'idle']);

  // Nothing is replaced by accident.
  assert.equal((await go('POST', `${at}/chapters/0/draft`, { how: 'auto' })).status, 409);
  const auto = await go('POST', `${at}/chapters/0/draft`, { how: 'auto', again: true }), scenes = (auto.said as ChapterContent).scenes;
  assert.deepEqual([blank.said.take, auto.said.take, info().take, info().takes.map(t => [t.hand, t.by, t.scenes])], [1, 2, 2, [[true, null, 1], [true, null, scenes.length]]], 'nor lost: it is another way of watching it');
  assert.deepEqual((await go('GET', `${at}/chapters/0?take=1`)).said.scenes, blank.said.scenes);
  assert.ok(scenes.length > 1 && scenes.some(s => s.cast.length > 0) && scenes.every(s => s.beats.every(b => b.auto)));
  assert.deepEqual((await go('GET', `${at}/chapters/0`)).said.scenes, scenes);

  // What follows starts where it was left.
  const next = (await go('POST', `${at}/chapters/1/draft`, { how: 'blank' })).said.scenes[0] as Scene;
  assert.deepEqual([next.place, next.time, next.id], [scenes.at(-1)!.place, scenes.at(-1)!.time, 'c2s1']);
  assert.equal((await go('POST', `${at}/chapters/7/draft`, {})).status, 404);
});

test('what is directed by hand is kept, and nobody steps on anybody', async () => {
  const { go, at, library, book, info, folder } = await desk();
  const { scenes } = (await go('POST', `${at}/chapters/0/draft`, { how: 'auto' })).said as ChapterContent, base = fingerprint(scenes), edition = info().edition;
  const mine = scenes.with(0, amend(scenes[0], [1], { shot: 'close', on: scenes[0].cast[0]?.who, text: '¿Hay alguien ahí?' }));
  const saved = await go('PUT', `${at}/chapters/0/scenes`, { scenes: mine, base });
  assert.equal(saved.status, 200);
  assert.equal(fingerprint(saved.said.scenes), fingerprint(mine));
  assert.deepEqual([info().hand, info().status, info().edition], [true, 'ready', edition + 1]);
  await library.settle();
  const again = await house({ folder });
  assert.equal(fingerprint(await again.library.scenes(again.library.get(book.id)!, 0)), fingerprint(mine), 'and it is still there another day');
  assert.equal(again.library.get(book.id)!.chapters[0].hand, true);

  // The other window started from something that no longer exists.
  const late = await go('PUT', `${at}/chapters/0/scenes`, { scenes, base });
  assert.deepEqual([late.status, late.said.refused, typeof late.said.error], [409, 'changed', 'string']);
  assert.equal((await go('PUT', `${at}/chapters/0/scenes`, { scenes: mine, base: fingerprint(mine) })).status, 200);
  assert.equal(info().edition, edition + 1, 'the same thing is not news');
  assert.equal((await go('PUT', `${at}/chapters/0/scenes`, { scenes })).status, 200, 'without a base it wins');
  assert.equal(fingerprint(await library.scenes(book, 0)), base);

  for (const wrong of [undefined, [], [{ beats: [] }], [{ ...scenes[0], beats: [{ line: 99, text: 'x' }] }], [...scenes, ...scenes]]) {
    assert.equal((await go('PUT', `${at}/chapters/0/scenes`, { scenes: wrong })).status, 400);
  }
  assert.equal(fingerprint(await library.scenes(book, 0)), base, 'nothing is lost');
  assert.equal((await go('PUT', `${at}/chapters/1/scenes`, { scenes })).status, 400, 'nor put in another chapter');
});

test('whoever edits goes on while an AI directs the chapter in another way, and nothing of theirs is lost', async () => {
  let give = (): void => undefined;
  const { go, at, info, producer, book, idle, library } = await desk({ open: () => new Promise(resolve => { give = () => resolve(null); }) });
  const { scenes } = (await go('POST', `${at}/chapters/0/draft`, { how: 'auto' })).said as ChapterContent, named = (title: string): Scene[] => scenes.with(0, { ...scenes[0], title });
  producer.direct(book, 0, true);
  await until(() => info().status === 'directing');
  const kept = await go('PUT', `${at}/chapters/0/scenes`, { scenes: named('Uno'), base: fingerprint(scenes), take: 1 });
  assert.deepEqual([kept.status, kept.said.take, info().status, info().scenes.length], [200, 1, 'directing', scenes.length]);
  assert.equal((await go('POST', `${at}/chapters/0/draft`, { how: 'blank', again: true })).said.refused, 'busy', 'only one more at a time');
  assert.equal((await go('POST', `${at}/chapters/1/draft`, { how: 'blank' })).status, 201, 'other chapters are free');

  await go('POST', `${at}/chapters/0/stop`);
  assert.deepEqual([info().status, info().hand, info().takes.length, (await library.scenes(book, 0))[0].title], ['ready', true, 1, 'Uno'], 'it is as they left it');
  give();
  await idle();
  producer.direct(book, 0, true);
  await until(() => info().status === 'directing');
  give();
  await idle();
  assert.deepEqual([info().status, info().take, info().hand, info().takes.map(t => t.hand)], ['ready', 2, undefined, [true, undefined]], 'the new one is watched, and nobody has touched it');

  // They can go on with theirs, which nobody watches now, or watch it again.
  assert.equal((await go('PUT', `${at}/chapters/0/scenes`, { scenes: named('Dos'), base: fingerprint(named('Uno')), take: 1 })).said.take, 1);
  assert.deepEqual([info().take, info().hand, (await library.scenes(book, 0, 1))[0].title, (await library.scenes(book, 0))[0].title === 'Dos'], [2, undefined, 'Dos', false]);
  assert.deepEqual((await go('PUT', `${at}/chapters/0`, { take: 1 })).said.hand, true);

  // In another window somebody throws away the one that is on the table.
  await go('DELETE', `${at}/chapters/0?take=1`);
  const lost = await go('PUT', `${at}/chapters/0/scenes`, { scenes: named('Tres'), base: fingerprint(named('Dos')), take: 1 });
  assert.deepEqual([lost.status, lost.said.refused, info().take], [409, 'changed', 2]);
  const back = await go('PUT', `${at}/chapters/0/scenes`, { scenes: named('Tres'), base: null, take: 1 });
  assert.deepEqual([back.said.take, info().take, info().takes.map(t => [t.id, t.hand])], [3, 3, [[2, undefined], [3, true]]], 'and whoever insists has it back');
});

test('nobody edits what an AI is directing for the first time', async () => {
  let give = (): void => undefined;
  const { go, at, info, producer, book, idle } = await desk({ open: () => new Promise(resolve => { give = () => resolve(null); }) }), { said } = await go('POST', `${at}/chapters/0/draft`, { how: 'blank' });
  await go('DELETE', `${at}/chapters/0`);
  producer.direct(book, 1);
  await until(() => info(1).status === 'directing');
  const mine = said.scenes.map((s: Scene) => ({ ...s, beats: s.beats.filter(b => b.line < 2) }));
  const busy = await go('PUT', `${at}/chapters/1/scenes`, { scenes: mine, base: null });
  assert.deepEqual([busy.status, busy.said.refused], [409, 'busy']);
  give();
  await idle();
  assert.deepEqual([info(1).status, info(1).hand], ['ready', undefined]);
});

test('what an AI said about a scene, for whoever directs what follows, is not lost by changing it by hand', async () => {
  const { go, at, library, book } = await desk({ open: async () => scripted(({ name }) => JSON.stringify(name === 'book_survey'
    ? { logline: 'Un faro.', characters: [{ name: 'Marta' }], places: [{ id: 'faro', name: 'El faro' }] }
    : { synopsis: 'Marta llega al faro.', scenes: [{ from: 0, place: 'faro', cast: [{ who: 'marta' }] }] })) });
  await go('POST', `${at}/chapters/0/direct`, { director: { provider: 'openrouter' } });
  while ((await go('GET', at)).said.chapters[0].status !== 'ready') await new Promise(resolve => setTimeout(resolve, 5));
  const told = async (): Promise<string[]> => (await library.scenes(book, 0)).map(s => s.story ?? ''), before = (await told()).join(' ').trim(), { said } = await go('GET', `${at}/chapters/0`);
  assert.ok(before.includes('Marta llega al faro.') && !('story' in said.scenes[0]), 'only the server knows it');
  await go('PUT', `${at}/chapters/0/scenes`, { scenes: cut(said.scenes, 0, 2), base: fingerprint(said.scenes) });
  assert.deepEqual([(await told()).join(' ').trim(), book.chapters[0].takes[0].by, book.chapters[0].takes[0].hand], [before, 'de mentira', true], 'and who directed it is still known');
});

test('what an AI finds about the book joins what someone has begun by hand in the meantime', async () => {
  const quick = scripted(({ name }) => JSON.stringify(name === 'book_survey'
    ? { logline: 'Un faro.', characters: [{ name: 'Marta', species: 'robot' }, { name: 'Elvira' }], places: [{ id: 'puerto', name: 'El puerto' }] }
    : { scenes: [{ from: 0, place: 'puerto', cast: [{ who: 'elvira' }] }] }));
  const asked: (() => void)[] = [], slow: Model = { ...quick, ask: async question => { await new Promise<void>(resolve => { asked.push(resolve); }); return quick.ask(question); } };
  const { go, at, info, producer, book, idle } = await desk({ open: async () => slow });
  producer.direct(book, 1);
  await until(() => asked.length === 1);
  const { scenes } = (await go('POST', `${at}/chapters/0/draft`, { how: 'auto' })).said as ChapterContent, before = structuredClone(book.bible!);
  asked[0]();
  await until(() => asked.length === 2);
  asked[1]();
  await idle();
  const { characters, places, logline } = book.bible!;
  assert.deepEqual(characters.slice(0, before.characters.length), before.characters, 'nobody changes');
  assert.ok(scenes.every(s => places.some(p => p.id === s.place)));
  assert.deepEqual([characters.at(-1)!.name, places.at(-1)!.name, logline, info(1).status], ['Elvira', 'El puerto', before.logline || 'Un faro.', 'ready']);
});

test('voices are recorded when the hand rests, and only what is new', async () => {
  const mic = recorder(), { go, at, info, idle, sounds } = await desk({ recorder: mic, patience: 250, settings: { voices: true } });
  const put = async (scenes: readonly Scene[]): Promise<Scene[]> => (await go('PUT', `${at}/chapters/0/scenes`, { scenes })).said.scenes;
  const [whole] = ((await go('POST', `${at}/chapters/0/draft`, { how: 'blank' })).said as ChapterContent).scenes;
  let scenes = await put(cut([whole], 0, 3));
  assert.deepEqual([mic.recorded.length, info().voiced], [0, 0], 'not while they are working');
  await until(() => info().voiced === 2);
  await idle();
  assert.deepEqual([mic.recorded.length, (await sounds()).length, info().status], [2, 2, 'ready']);

  // Where the camera is does not change what is heard; what they say does.
  scenes = await put(scenes.with(0, amend(scenes[0], [0], { shot: 'top-down', on: undefined })));
  assert.deepEqual([info().voiced, scenes.every(s => s.audio)], [2, true]);
  scenes = await put(scenes.with(1, amend(scenes[1], [0], { text: 'Otra cosa.' })));
  assert.deepEqual([info().voiced, Boolean(scenes[0].audio), scenes[1].audio, (await sounds()).length], [1, true, undefined, 1]);
  await until(() => info().voiced === 2);
  await idle();
  assert.deepEqual([mic.recorded.slice(2), (await sounds()).length], [['Otra cosa.'], 2]);

  // Another scene before it moves its number and not its voice.
  scenes = await put(cut((await go('GET', `${at}/chapters/0`)).said.scenes, 0, 1));
  assert.deepEqual(scenes.map(s => Boolean(s.audio)), [false, false, true]);
  await until(() => info().voiced === 3);
  await idle();
  assert.deepEqual([mic.recorded.length, (await sounds()).length], [5, 3]);
});

test('whoever does not want voices only gets those they ask for', async () => {
  const mic = recorder(), { go, at, info, idle } = await desk({ recorder: mic, patience: 1 });
  await go('POST', `${at}/chapters/0/draft`, { how: 'blank' });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(mic.recorded.length, 0);
  await go('POST', `${at}/chapters/0/voice`);
  await idle();
  assert.deepEqual([mic.recorded.length, info().voiced], [1, 1]);
});

test('people, places and objects can be made, changed and thrown away', async () => {
  const { go, at, book } = await desk();
  const ana = await go('POST', `${at}/characters`, { name: 'Ana Belén', species: 'robot', outfit: 'nonsense', id: 'marta' });
  assert.deepEqual([ana.status, ana.said.id, ana.said.species], [201, 'ana-belen', 'robot']);
  assert.ok(book.bible!.characters.some(c => c.name === 'Marta'), 'the ones of the text are also there');
  assert.equal((await go('POST', `${at}/characters`, { name: 'Ana Belén' })).said.id, 'ana-belen-2');
  assert.equal((await go('POST', `${at}/characters`, { name: 'Barrel' })).said.id, 'barrel-2', 'nobody is called like a thing');
  assert.equal((await go('POST', `${at}/characters`, { name: '  ' })).status, 400);
  assert.equal((await go('PATCH', `${at}/characters/ana-belen`, { hair: 'bun', name: 'Anabel' })).said.name, 'Anabel');
  assert.equal((await go('PATCH', `${at}/characters/ana-belen`, { name: '' })).status, 400);

  const cave = await go('POST', `${at}/places`, { name: 'La cueva', inside: true }), lens = await go('POST', `${at}/builds`, { name: 'Lente', kind: 'prop', parts: ['ball .5 @0,1,0 glass'] });
  assert.deepEqual([cave.status, cave.said.id, cave.said.inside, lens.status, lens.said.id], [201, 'la-cueva', true, 201, 'lente']);
  assert.equal((await go('POST', `${at}/builds`, { name: 'Nada', parts: ['???'] })).status, 400, 'nobody could see it');
  assert.equal((await go('PATCH', `${at}/builds/lente`, { parts: [] })).status, 400);
  assert.equal((await go('PATCH', `${at}/places/la-cueva`, { props: ['lente'] })).said.props[0], 'lente');

  const [scene] = ((await go('POST', `${at}/chapters/0/draft`, { how: 'blank' })).said as ChapterContent).scenes;
  await go('PUT', `${at}/chapters/0/scenes`, { scenes: [{ ...scene, place: 'la-cueva', beats: scene.beats.with(1, { ...scene.beats[1], who: 'ana-belen' }) }] });
  const [person, place, thing] = [await go('DELETE', `${at}/characters/ana-belen`), await go('DELETE', `${at}/places/la-cueva`), await go('DELETE', `${at}/builds/lente`)];
  assert.deepEqual([person.status, place.status, thing.status], [409, 409, 409]);
  assert.match(person.said.error, /«Anabel» sale en el capítulo 1/);
  assert.match(thing.said.error, /«La cueva»/);

  await go('PUT', `${at}/chapters/0/scenes`, { scenes: [scene] });
  assert.deepEqual([(await go('DELETE', `${at}/characters/ana-belen`)).status, (await go('DELETE', `${at}/places/la-cueva`)).status, (await go('DELETE', `${at}/builds/lente`)).status], [204, 204, 204]);
  assert.ok(!book.bible!.characters.some(c => c.id === 'ana-belen') && !book.bible!.builds.length);
  assert.deepEqual([(await go('DELETE', `${at}/characters/ana-belen`)).status, (await go('POST', `${at}/pets`, { name: 'x' })).status], [404, 404]);
});
