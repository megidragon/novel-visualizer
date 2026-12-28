import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunk, finer, isBreak, ITALIC_OFF, ITALIC_ON, toLines, type Line } from '../src/index.ts';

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

test('long lines are performed in pieces that know which line they come from', () => {
  const walk = 'Caminó despacio por la orilla del lago helado sin mirar atrás.', long = Array(5).fill(walk).join(' ');
  const lines = toLines(['Llovía.', long, '—Ven aquí —dijo Ana.', '* * *', 'Nadie vino.']), { lines: pieces, at } = finer(lines);
  assert.ok(pieces.length > lines.length && pieces.every(piece => piece.text.length <= 220));
  assert.equal(pieces.map(piece => piece.text).join(' '), lines.map(line => line.text).join(' '));
  assert.deepEqual([...new Set(at.map(Math.floor))], lines.map((_, n) => n), 'none is lost, and they are in order');
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.equal(new Set(at).size, at.length);
  assert.ok(pieces.every((piece, i) => Number.isInteger(at[i]) || (piece.same && piece.kind === 'n')), 'the rest of a line goes on in the same paragraph');
  assert.deepEqual(finer(toLines(['Llovía.', '—Ven aquí —dijo Ana.'])).at, [0, 1, 2], 'and what is short stays as it was');
});

test('what stands between single quotation marks is thought, or said when the narrator says so', () => {
  const pieces = (...lines: Line[]): string[] => finer(lines).lines.map(l => `${l.kind}${l.same ? '+' : ''}:${l.text}`), n = (text: string, same = false): Line => ({ kind: 'n', text, ...(same && { same }) }), talk: Line = { kind: 'd', text: 'Hola' };
  assert.deepEqual(pieces(n("'¿Cómo es tan fuerte...?' Ye retrocedió."), talk), ['t:¿Cómo es tan fuerte...?', 'n+:Ye retrocedió.', 'd:Hola']);
  assert.deepEqual(pieces(n("Miró al cielo. '¡Abre el cofre!', ordenó Ye."), talk), ['n:Miró al cielo.', 'd+:¡Abre el cofre!', 'n+:ordenó Ye.', 'd:Hola']);
  assert.deepEqual(pieces(n("'¡Abre el cofre!' Dijo Ye en su mente."), talk).slice(0, 2), ['t:¡Abre el cofre!', 'n+:Dijo Ye en su mente.']);
  assert.deepEqual(pieces(n("'Hello,' said Ann. 'It's late, isn't it?'")), ['d:Hello', 'n+:said Ann.', "d+:It's late, isn't it?"], 'a book without other marks');
  assert.deepEqual(pieces(n("'Una idea larga."), n('Y como sigue.', true), n("Aquí acaba.' Se levantó.", true), talk), ['t:Una idea larga.', 't+:Y como sigue.', 't+:Aquí acaba.', 'n+:Se levantó.', 'd:Hola']);
  assert.deepEqual(pieces(n("Bajó la cabeza. '¡Aguanta! Hay una herencia que solo nosotros conocemos', le dijo la voz."), talk).slice(0, 3), ['n:Bajó la cabeza.', 'd+:¡Aguanta! Hay una herencia que solo nosotros conocemos', 'n+:le dijo la voz.'], 'the stop may be outside');
  assert.deepEqual(pieces(n("'Este chico da miedo', pensó Gui Lao."), talk).slice(0, 2), ['t:Este chico da miedo', 'n+:pensó Gui Lao.']);
  assert.deepEqual(pieces(n("'Nadie cerró esto."), n('Otro día.'), talk), ['t:Nadie cerró esto.', 'n:Otro día.', 'd:Hola']);
  for (const text of ["No sabía que 'el niño de oro' era él.", "The dogs' owners didn't see Tom's.", "'Tis late, they said.", "Rock 'n' roll.", "Usó la 'Palma Divina', decía el libro."]) assert.deepEqual(pieces(n(text), talk), [`n:${text}`, 'd:Hola']);
});
