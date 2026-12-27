import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunk, isBreak, ITALIC_OFF, ITALIC_ON, toLines } from '../src/index.ts';

const show = (paragraphs: string[]) => toLines(paragraphs).map(l => `${l.kind}:${l.text}`);

test('Spanish dashes split speech from the narrator', () => {
  assert.deepEqual(show(['—Hola —dijo Ana—. ¿Vienes conmigo?']), ['d:Hola', 'n:dijo Ana.', 'd:¿Vienes conmigo?']);
  assert.deepEqual(show(['—¡No! —gritó.']), ['d:¡No!', 'n:gritó.']);
  assert.deepEqual(show(['- Vámonos ya.']), ['d:Vámonos ya.']);
});

test('a dash inside narration is not dialogue', () => {
  assert.deepEqual(show(['La torre —vieja, torcida— seguía en pie.']), ['n:La torre —vieja, torcida— seguía en pie.']);
});

test('English quotes split speech from the narrator', () => {
  assert.deepEqual(show(['“Hello,” said Ann. “Are you coming?”']), ['d:Hello,', 'n:said Ann.', 'd:Are you coming?']);
  assert.deepEqual(show(['"Stop!" he cried.']), ['d:Stop!', 'n:he cried.']);
  assert.deepEqual(show(["‘Stop!’ he cried. It was the boys’ fault."]), ['d:Stop!', 'n:he cried. It was the boys’ fault.']);
});

test('a quoted term stays in the narration', () => {
  assert.deepEqual(show(['They called him the “king” of the docks.']), ['n:They called him the “king” of the docks.']);
  assert.deepEqual(show(['Lo llamaban «el rey» del puerto.']), ['n:Lo llamaban «el rey» del puerto.']);
});

test('a speech can run over several paragraphs', () => {
  assert.deepEqual(show(['“First part of a long speech.', '“And the second part.”']).map(l => l[0]), ['d', 'd']);
});

test('italic paragraphs are thoughts and breaks are kept once', () => {
  assert.deepEqual(show(['Uno dos tres.', '* * *', '***', `${ITALIC_ON}No debería estar aquí.${ITALIC_OFF}`, '---']), ['n:Uno dos tres.', 'b:', 't:No debería estar aquí.']);
  assert.ok(isBreak('⁂') && !isBreak('...') && !isBreak('IV'));
});

test('long passages are cut at sentence ends and nothing is lost', () => {
  const text = Array.from({ length: 14 }, (_, i) => `Esta es la frase número ${i} y habla del Sr. Pérez con calma.`).join(' ');
  const pieces = chunk(text);
  assert.ok(pieces.length > 2 && pieces.every(p => p.length <= 340));
  assert.equal(pieces.join(' ').replace(/\s+/g, ' '), text);
  assert.ok(pieces.every(p => !/Sr\.$/.test(p)));
  const endless = 'palabra, '.repeat(120).trim();
  assert.ok(chunk(endless).every(p => p.length <= 340));
});

test('quoted thoughts are not said aloud', () => {
  assert.deepEqual(show(['«No puede ser», pensó Marta, y cerró la puerta.']), ['t:No puede ser', 'n:pensó Marta, y cerró la puerta.']);
  assert.deepEqual(show(['“So that’s how it is,” thought Ruth.']), ['t:So that’s how it is,', 'n:thought Ruth.']);
  assert.deepEqual(show(['—No puede ser —dijo Marta.']), ['d:No puede ser', 'n:dijo Marta.']);
});

test('lines remember which paragraph they belong to', () => {
  const same = (paragraphs: string[]): string => toLines(paragraphs).map(l => (l.same ? '+' : '|')).join('');
  assert.equal(same(['—Hola —dijo Ana—. ¿Vienes?', '—No.', 'Llovía.']), '|++||');
  assert.equal(same(['“First part of a long speech.', '“And the second part.”', '“Another voice.”']), '|+|', 'a speech over several paragraphs is one voice');
});
