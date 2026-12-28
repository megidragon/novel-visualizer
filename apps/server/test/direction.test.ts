import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { toLines, type Line } from '@nv/core';
import { ChatModel } from '../src/ai/chat.ts';
import { readJson } from '../src/ai/json.ts';
import { ModelError, parseAnswer, type Model } from '../src/ai/model.ts';
import { emptyBible } from '../src/direct/bible.ts';
import { directChapter, sampleBook, stretches, surveyBook } from '../src/direct/director.ts';
import { scripted } from './scripted.ts';

const card = { title: 'La torre', author: 'Nadie', language: 'es' };

const chapter = (paragraphs: number, talk = '—¿Quién anda ahí? —preguntó Vera.'): Line[] =>
  toLines(Array.from({ length: paragraphs }, (_, i) => (i % 3 === 1 ? talk : `La torre número ${i} se alzaba sobre la llanura, y el viento traía olor a ceniza y a lluvia vieja.`)));

test('reads JSON wrapped in prose, with comments, loose quotes and missing ends', () => {
  assert.deepEqual(readJson('Claro:\n```json\n{"a": [1, 2,], // dos\n "b": \'x\'}\n```\nListo.')?.value, { a: [1, 2], b: 'x' });
  assert.deepEqual(readJson('{"title": "El "gran" día", "n": 3}')?.value, { title: 'El "gran" día', n: 3 });
  assert.deepEqual(readJson('<think>{"no": 1}</think>{scenes: [{from: 0, place: "torre"}')?.value, { scenes: [{ from: 0, place: 'torre' }] });
  const cut = readJson('{"scenes":[{"from":0,"title":"Uno"},{"from":12,"title":"Do');
  assert.equal(cut?.complete, false);
  assert.deepEqual(cut?.value, { scenes: [{ from: 0, title: 'Uno' }, { from: 12, title: 'Do' }] });
  assert.equal(readJson('No puedo ayudarte con eso.'), null);
});

test('stretches cover every line once and leave no crumbs', () => {
  const lines = chapter(200);
  const pieces = stretches(lines, 4000);
  assert.equal(pieces[0][0], 0);
  assert.equal(pieces[pieces.length - 1][1], lines.length);
  pieces.slice(1).forEach(([start], i) => assert.equal(start, pieces[i][1]));
  const sizes = pieces.map(([a, b]) => lines.slice(a, b).reduce((sum, l) => sum + l.text.length, 0));
  assert.ok(Math.min(...sizes) > 1500, `sizes ${sizes}`);
});

test('a chapter becomes scenes that contain every line, whatever the model forgets', async () => {
  const lines = chapter(400);
  const model = scripted((question, call) => {
    const [, from] = /lines (\d+) to/.exec(question.prompt) ?? [];
    return JSON.stringify({
      newCharacters: call === 0 ? [{ name: 'Vera Luján', species: 'human', outfit: 'trenchcoat', hair: 'red ponytail', colors: ['crimson'] }] : [],
      newPlaces: call === 0 ? [{ id: 'llanura', name: 'La llanura', land: 'plains', structures: ['fortress'], props: ['campfire'] }] : [],
      newBuilds: [{ id: 'roto', name: 'Roto', kind: 'prop', parts: ['esto no es una pieza'] }],
      scenes: [
        { from: Number(from), title: 'El llano', place: 'llanura', time: 'evening', mood: 'suspense', register: 'now', cast: [{ who: 'Vera', at: 'left', pose: 'standing', feel: 'worried' }, { who: 'el-guardian', at: 'left' }] },
        { from: Number(from) + 20, title: 'La cripta', place: 'la-cripta', time: 'night', register: 'now', cast: [], cues: [{ line: Number(from) + 22, shot: 'close-up', on: 'vera', fx: 'thunder' }] },
      ],
    });
  });
  const bible = emptyBible();
  const notices: string[] = [];
  const partial: number[] = [];
  const scenes = await directChapter({ book: card, chapter: 0, title: 'Uno', lines, bible, previous: null, model }, { onNotice: m => notices.push(m), onScenes: s => partial.push(s.length) });

  assert.deepEqual(notices, []);
  assert.ok(partial.length > 1, 'scenes are delivered while the chapter is read');
  assert.deepEqual(scenes.flatMap(s => s.beats.map(b => b.line)), lines.flatMap((l, i) => (l.kind === 'b' ? [] : [i])));
  assert.deepEqual(scenes.map(s => s.id), scenes.map((_, i) => `c1s${i + 1}`));
  assert.equal(new Set(bible.characters.map(c => c.id)).size, bible.characters.length);
  assert.equal(bible.characters[0].outfit, 'coat');
  assert.ok(bible.characters.some(c => c.id === 'el-guardian'), 'people nobody described get a look');
  assert.ok(scenes.every(s => bible.places.some(p => p.id === s.place)), 'every scene happens somewhere');
  assert.equal(bible.builds.length, 0, 'sculptures without parts are dropped');
  const marks = scenes[0].cast.map(c => c.at);
  assert.equal(new Set(marks).size, marks.length, 'nobody stands inside anybody');
  assert.ok(scenes.some(s => s.beats.some(b => b.fx?.kind === 'lightning' || b.shot === 'close')));
  assert.ok(model.prompts[1].includes('PREVIOUS SCENE'));
  assert.ok(model.prompts[1].includes('vera-lujan: Vera Luján'));
});

test('a scene cut by the end of a stretch goes on in the next one', async () => {
  const lines = chapter(100);
  const model = scripted(question => {
    const [, from] = /lines (\d+) to/.exec(question.prompt) ?? [];
    return JSON.stringify({
      newPlaces: [{ id: 'torre', name: 'La torre' }],
      scenes: [{ from: Number(from), title: 'La torre', place: 'torre', time: 'dusk', register: 'now', cast: [{ who: Number(from) ? 'bruno' : 'vera', at: 'center', pose: 'sit' }] }],
    });
  }, true);
  const bible = emptyBible();
  const scenes = await directChapter({ book: card, chapter: 4, title: 'Cinco', lines, bible, previous: null, model });
  assert.ok(model.prompts.length > 1);
  assert.equal(scenes.length, 1);
  assert.equal(scenes[0].id, 'c5s1');
  assert.deepEqual(new Set(scenes[0].cast.map(c => c.who)), new Set(['vera', 'bruno']));
  assert.equal(scenes[0].beats.length, lines.length);
  const second = scenes[0].beats[stretches(lines, 4200)[0][1]];
  assert.notEqual(second.shot, 'establishing');
  assert.ok(second.acts.some(act => act.who === 'vera') || !scenes[0].cast.some(c => c.who === 'vera' && c.pose !== 'sit'));
});

test('who speaks is told apart from the scenes, and each scene gets its own', async () => {
  const lines = toLines(['—Buenas noches —dijo Vera.', '—No tan buenas.', 'Hace mil años, el rey habló.', '—¡Venid!', 'Vera suspiró.', '—¿Y después?']);
  const said = lines.flatMap((line, i) => (line.kind === 'd' ? [i] : []));
  const model = scripted(() => JSON.stringify({
    newCharacters: ['Vera', 'Bruno', 'Rey'].map(name => ({ name })), newPlaces: [{ id: 'torre', name: 'La torre' }, { id: 'corte', name: 'La corte' }],
    voices: ['vera', 'bruno', 'rey', 'vera'].map((who, i) => ({ line: said[i], who })),
    // Not even in order.
    scenes: [{ from: 5, place: 'torre', cast: [{ who: 'vera' }] }, { from: 0, place: 'torre', cast: [{ who: 'vera' }, { who: 'bruno' }] }, { from: 3, place: 'corte', register: 'tale', cast: [{ who: 'rey' }] }],
  }));
  const scenes = await directChapter({ book: card, chapter: 0, title: 'Uno', lines, bible: emptyBible(), previous: null, model });
  assert.deepEqual(scenes.map(s => [s.place, s.beats.filter(b => b.kind === 'd').map(b => b.who)]), [['torre', ['vera', 'bruno']], ['corte', ['rey']], ['torre', ['vera']]]);
});

test('an answer that is cut short is asked for the rest', async () => {
  const lines = chapter(60), last = lines.length - 1, asked: string[] = [], notices: string[] = [];
  const cut = (scenes: (from: number) => object[]): Model => ({
    label: 'corta', small: false,
    ask: async question => {
      const [, from] = /lines (\d+) to/.exec(question.prompt)!;
      asked.push(from);
      return parseAnswer(JSON.stringify({ newPlaces: [{ id: 'torre', name: 'La torre' }, { id: 'llano', name: 'El llano' }], scenes: scenes(Number(from)) }), question.shape, { calls: 1, input: 1, output: 1 }, asked.length === 1);
    },
  });
  const direct = (model: Model) => directChapter({ book: card, chapter: 0, title: 'Uno', lines, bible: emptyBible(), previous: null, model }, { onNotice: m => notices.push(m) });
  const whole = (scenes: { beats: { line: number }[] }[]): void => assert.deepEqual(scenes.flatMap(s => s.beats.map(b => b.line)), lines.map((_, i) => i));

  // The last scene was half written: it is asked for again, from its beginning.
  let scenes = await direct(cut(from => (from ? [{ from, place: 'llano', time: 'night' }] : [{ from: 0, place: 'torre' }, { from: 30, place: 'llano' }])));
  whole(scenes);
  assert.deepEqual([asked, scenes.map(s => [s.beats[0].line, s.place, s.time])], [['0', '30'], [[0, 'torre', 'afternoon'], [30, 'llano', 'night']]]);

  // With a single scene, from the last thing that happened in it. And it is still one scene.
  asked.length = 0;
  scenes = await direct(cut(from => [{ from, place: 'torre', cues: from ? [] : [{ line: 4 }, { line: 21 }] }]));
  whole(scenes);
  assert.deepEqual([asked, scenes.length], [['0', '22'], 1]);

  // What is hardly begun, or hardly missing, is not worth another question.
  for (const line of [2, last - 1]) {
    asked.length = 0;
    whole(await direct(cut(from => [{ from, place: 'torre', cues: [{ line }] }])));
    assert.equal(asked.length, 1);
  }
  assert.deepEqual(notices, []);
});

test('when the model declines or babbles the understudy directs, and the reader is told', async () => {
  const lines = chapter(12);
  for (const trouble of [new ModelError('refused', 'No quiso.'), 'Lo siento, no.']) {
    const notices: string[] = [];
    const model = scripted(() => trouble);
    const scenes = await directChapter({ book: card, chapter: 0, title: 'Uno', lines, bible: emptyBible(), previous: null, model }, { onNotice: m => notices.push(m) });
    assert.ok(scenes.length > 0);
    assert.equal(notices.length, 1);
    assert.equal(model.prompts.length, typeof trouble === 'string' ? 2 : 1, 'nonsense is asked again once');
  }
  const broken = scripted(() => new ModelError('setup', 'Falta la clave.'));
  await assert.rejects(directChapter({ book: card, chapter: 0, title: 'Uno', lines, bible: emptyBible(), previous: null, model: broken }), /Falta la clave/);
});

test('the survey reads the opening and tastes the rest of the book', async () => {
  const chapters = Array.from({ length: 40 }, () => chapter(60));
  const sample = sampleBook(chapters, 9000);
  assert.ok(sample.length < 14000, `${sample.length}`);
  assert.ok(sample.includes('[chapter 1]') && sample.includes('[from chapter 3'));
  const model = scripted(() => JSON.stringify({ logline: 'Una torre.', arts: { now: 'grabado', memory: 'watercolour' }, characters: [{ name: 'Vera' }, { name: 'vera' }], places: [{ name: 'La torre', land: 'cliffs' }] }));
  const bible = await surveyBook(card, chapters.map((_, i) => `${i}`), chapters, model);
  assert.equal(bible.arts.now, 'engraving');
  assert.equal(bible.characters.length, 1);
  assert.equal(bible.places[0].id, 'la-torre');
  const improvised = await surveyBook(card, [], chapters, null);
  assert.ok(improvised.places.length > 0);
});

test('chat servers: streams the answer and gives up on schemas they do not support', async () => {
  const bodies: { response_format?: unknown }[] = [];
  const server = createServer((request, response) => {
    let data = '';
    request.on('data', chunk => (data += chunk)).on('end', () => {
      bodies.push(JSON.parse(data));
      if (bodies.length === 1) return void response.writeHead(400).end('{"error":"response_format not supported"}');
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const content of ['Aquí va: {"log', 'line":"Una ', 'torre."}']) response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
      response.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 7, completion_tokens: 3 } })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { BookSurvey } = await import('@nv/core');
    const model = new ChatModel({ service: 'Prueba', url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'x', small: true, maxTokens: 100 });
    const seen: number[] = [];
    const answer = await model.ask({ system: 's', prompt: 'p', shape: BookSurvey, name: 'survey', onText: n => seen.push(n) });
    assert.equal(answer.value.logline, 'Una torre.');
    assert.deepEqual(answer.usage, { calls: 1, input: 7, output: 3 });
    assert.equal(seen.length, 3);
    assert.ok(bodies[0].response_format && !bodies[1].response_format);
  } finally {
    server.close();
  }
  await assert.rejects(new ChatModel({ service: 'Prueba', url: 'http://127.0.0.1:9/v1', model: 'x', small: true, maxTokens: 1 }).ask({ system: '', prompt: '', shape: (await import('@nv/core')).BookSurvey, name: 'x' }), /no responde/);
});
