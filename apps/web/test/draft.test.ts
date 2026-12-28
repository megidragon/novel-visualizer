import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { amend, blank, cut, fingerprint, improviseCharacter, LocationDesign, loosen, tidy, toLines, type Bible, type ChapterContent, type Scene } from '@nv/core';
import { Refused, Unreachable } from '../src/api.ts';
import { Draft, find, type Saving } from '../src/editor/draft.ts';

const LINES = toLines(['Ana cruzó la plaza.', '—¿Hay alguien? —preguntó Ana.', '—Yo —dijo Bruno.', 'Se miraron.', 'Llovía.']);
const BIBLE: Bible = {
  logline: '', genre: '', era: '', arts: { now: 'ink', memory: 'pencil', dream: 'papercut', tale: 'shadow', why: '' }, builds: [],
  characters: [improviseCharacter('Ana', 'victorian'), improviseCharacter('Bruno', 'victorian')], places: [LocationDesign.parse({ id: 'plaza', name: 'La plaza' })],
};
const START = loosen([blank(LINES, { chapter: 0, title: 'Plaza', place: 'plaza' })], BIBLE);
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const pause = (ms = 12): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
/** Waits for what has to happen, however busy the computer is. */
const until = async (draft: Draft, saving: Saving): Promise<void> => { for (let i = 0; draft.state.saving !== saving && i < 400; i++) await pause(5); assert.equal(draft.state.saving, saving); };
const all: Draft[] = [];
after(() => { for (const draft of all) draft.close(); });

/** A server with one chapter, that can go wrong. */
function table(scenes: Scene[] = START) {
  const server = { scenes: copy(scenes), edition: 1, take: 1, saves: 0, wrong: null as Error | null, slow: 0 };
  const content = (): ChapterContent => ({ lines: copy(LINES), scenes: copy(server.scenes), edition: server.edition, take: server.take });
  const draft = new Draft({
    content: content(), bible: () => BIBLE, patience: 4, load: async () => content(),
    async save(sent, base, take) {
      await pause(server.slow);
      if (server.wrong) throw server.wrong;
      if (take !== server.take && base !== null) throw new Refused('No', 'changed');
      if (base !== null && base !== fingerprint(server.scenes)) throw new Refused('No', 'changed');
      server.scenes = tidy(copy(sent), { chapter: 0, lines: LINES, bible: BIBLE })!;
      server.edition++;
      server.saves++;
      return content();
    },
  });
  all.push(draft);
  return { server, draft, kept: () => fingerprint(server.scenes) === fingerprint(draft.state.scenes), title: (text: string, as?: string) => draft.edit(all => all.with(0, { ...all[0], title: text }), { as }) };
}

test('what is done is kept by itself, and can be undone', async () => {
  const { server, draft, kept, title } = table();
  assert.deepEqual([draft.unsaved, draft.state.saving, draft.state.undo], [false, 'saved', false]);
  title('Uno');
  title('Dos');
  assert.deepEqual([draft.unsaved, draft.state.saving, draft.state.undo, draft.state.redo], [true, 'waiting', true, false]);
  await until(draft, 'saved');
  assert.deepEqual([server.saves, kept(), draft.edition], [1, true, 2], 'both at once');

  draft.undo();
  assert.deepEqual([draft.state.scenes[0].title, draft.state.redo], ['Uno', true]);
  draft.undo();
  assert.deepEqual([draft.state.scenes[0].title, draft.state.undo], ['Plaza', false]);
  draft.undo();
  draft.redo();
  assert.equal(draft.state.scenes[0].title, 'Uno');
  await draft.flush();
  assert.deepEqual([server.scenes[0].title, draft.state.saving], ['Uno', 'saved']);
  title('Uno');
  title('Tres');
  assert.equal(draft.state.redo, false);
  assert.equal(draft.edit(all => all), false, 'nothing is not a change');
  assert.equal(draft.edit(() => null), false);
});

test('what is written in a row is undone in a row', () => {
  const { draft, title } = table();
  for (const text of ['A', 'Al', 'Alb', 'Alba']) title(text, 'title');
  draft.undo();
  assert.equal(draft.state.scenes[0].title, 'Plaza');
  title('B', 'title');
  draft.go(3);
  title('Bo', 'title');
  draft.undo();
  assert.equal(draft.state.scenes[0].title, 'B', 'but not across a visit to somewhere else');
});

test('the line that is being edited stays, wherever it goes', () => {
  const { draft } = table();
  draft.go(2);
  draft.edit(all => cut(all, 0, 2));
  assert.deepEqual([find(draft.state.scenes, draft.state.cursor), draft.state.scenes.length], [{ s: 1, i: 0 }, 2]);
  const cursor = draft.state.scenes[1].beats[1].line;
  draft.edit(all => all.with(1, amend(all[1], [1], { shot: 'close' })), { cursor });
  assert.equal(draft.state.cursor, cursor);
  draft.go(4, true);
  assert.deepEqual([draft.state.cursor, draft.state.anchor], [4, cursor]);
  draft.undo();
  assert.deepEqual([draft.state.cursor, draft.state.anchor], [2, 2]);
  assert.deepEqual([find(START, 2.5), find(START, -3), find(START, 999)], [{ s: 0, i: 2 }, { s: 0, i: 0 }, { s: 0, i: START[0].beats.length - 1 }]);
});

test('without a server nothing is lost', async () => {
  const { server, draft, kept, title } = table();
  server.wrong = new Unreachable('No');
  title('Uno');
  await until(draft, 'offline');
  assert.deepEqual([draft.unsaved, server.saves], [true, 0]);
  title('Dos');
  server.wrong = null;
  await draft.flush();
  assert.deepEqual([draft.state.saving, kept()], ['saved', true]);
});

test('what is done while it is being saved is saved later', async () => {
  const { server, draft, kept, title } = table();
  server.slow = 15;
  title('Uno');
  const saving = draft.flush();
  title('Dos');
  await saving;
  assert.deepEqual([server.scenes[0].title, draft.unsaved], ['Uno', true]);
  await draft.flush();
  assert.deepEqual([server.scenes[0].title, draft.state.saving, kept()], ['Dos', 'saved', true]);
});

test('two windows do not step on each other', async () => {
  const { server, draft, title } = table(), other = copy(START).map(s => ({ ...s, title: 'De otra persona' }));
  // Nobody has touched anything here: the news are simply taken in.
  Object.assign(server, { scenes: other, edition: 7 });
  await draft.hear(7);
  assert.deepEqual([draft.state.scenes[0].title, draft.state.saving, draft.edition, draft.state.undo], ['De otra persona', 'saved', 7, false]);

  title('Mío');
  Object.assign(server, { scenes: copy(START), edition: 8 });
  await draft.hear(8);
  assert.deepEqual([draft.state.saving, draft.state.scenes[0].title], ['changed', 'Mío'], 'someone has to choose');
  await pause(20);
  assert.equal(server.scenes[0].title, 'Plaza', 'and until then nothing is sent');
  await draft.settle('mine');
  assert.deepEqual([server.scenes[0].title, draft.state.saving], ['Mío', 'saved']);

  title('Mío otra vez');
  Object.assign(server, { scenes: other, edition: 20 });
  await draft.flush();
  assert.equal(draft.state.saving, 'changed');
  await draft.settle('theirs');
  assert.deepEqual([draft.state.scenes[0].title, draft.state.saving, draft.unsaved], ['De otra persona', 'saved', false]);
  draft.undo();
  assert.equal(draft.state.scenes[0].title, 'Mío otra vez', 'whoever chose the wrong one gets theirs back');
  await draft.flush();
  assert.equal(server.scenes[0].title, 'Mío otra vez');
});

test('an AI at work is waited for', async () => {
  const { server, draft, title, kept } = table();
  server.wrong = new Refused('No', 'busy');
  title('Uno');
  await until(draft, 'busy');
  assert.equal(draft.unsaved, true);
  // It was stopped before it changed anything.
  server.wrong = null;
  server.edition = 5;
  await draft.hear(5);
  await until(draft, 'saved');
  assert.equal(kept(), true);
});

test('starting over can be undone', async () => {
  const { server, draft, kept, title } = table();
  title('Mucho trabajo');
  await draft.flush();
  server.scenes = copy(START);
  server.edition++;
  draft.restart({ lines: copy(LINES), scenes: copy(START), edition: server.edition, take: ++server.take });
  assert.deepEqual([draft.state.scenes[0].title, draft.unsaved, draft.state.saving, draft.state.undo], ['Plaza', false, 'saved', true]);
  draft.undo();
  await draft.flush();
  assert.deepEqual([server.scenes[0].title, kept()], ['Mucho trabajo', true]);
});

test('voices arrive on their own and stay with what they say', async () => {
  const { server, draft } = table(), audio = { file: 'a.wav', duration: 9, cues: [] };
  assert.equal(draft.heard(draft.state.scenes[0]).audio, undefined);
  Object.assign(server, { scenes: server.scenes.map(s => ({ ...s, audio })), edition: 2 });
  const before = draft.state.scenes;
  await draft.hear(2);
  assert.equal(draft.state.scenes, before, 'nothing has been changed by anybody');
  assert.deepEqual(draft.heard(before[0]).audio, audio);
  assert.equal(draft.heard(before[0]), draft.heard(before[0]));
  draft.edit(all => all.with(0, amend(all[0], [0], { shot: 'close' })));
  assert.deepEqual(draft.heard(draft.state.scenes[0]).audio, audio, 'a camera is not heard');
  draft.edit(all => all.with(0, amend(all[0], [0], { text: 'Otra cosa.' })));
  assert.equal(draft.heard(draft.state.scenes[0]).audio, undefined);
  assert.ok(draft.state.scenes.every(s => !('audio' in s)));
});

test('what is changed is always the same take, until it is not there', async () => {
  const { server, draft, title } = table();
  draft.restart({ lines: copy(LINES), scenes: copy(START), edition: 2, take: server.take = 2 });
  assert.equal(draft.take, 2, 'starting over is another one');
  title('En la segunda');
  await until(draft, 'saved');
  assert.deepEqual([server.scenes[0].title, draft.take], ['En la segunda', 2]);

  // Somebody throws it away: what is left is the first one, and nobody writes over it.
  Object.assign(server, { scenes: copy(START), take: 1, edition: 9 });
  title('Sin guardar');
  await draft.hear(9);
  assert.deepEqual([draft.state.saving, draft.take, server.scenes[0].title], ['changed', 2, 'Plaza']);
  await draft.settle('theirs');
  assert.deepEqual([draft.take, draft.state.scenes[0].title, draft.state.saving], [1, 'Plaza', 'saved']);

  // The same words in another take are not the same chapter.
  Object.assign(server, { take: 3, edition: 12 });
  await draft.hear(12);
  assert.deepEqual([draft.take, draft.state.saving, draft.state.undo], [3, 'saved', false]);
});
