import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookContents, toLines } from '@nv/core';
import { cutParts, findContents, outline, sourceFromParts, sourceOf, windows, type SourceLine } from '../src/direct/contents.ts';
import { readBook, type Block } from '../src/readers/index.ts';
import { epub, pdf, prose, type Text } from './fixtures.ts';
import { scripted } from './scripted.ts';

const p = (text: string): string => `<p>${text}</p>`, long = (seed = 0): string => Array.from({ length: 12 }, (_, i) => p(prose(4, i + seed))).join('');
const card = { title: 'El faro', author: '', language: 'es' };
const text = (seed: number, n = 12): Block[] => Array.from({ length: n }, (_, i) => ({ text: prose(4, i + seed), level: 0 }));

test('every reader says where its chapters come from', async () => {
  const pages = [{ name: 'a.html', body: `<h1>Uno</h1>${long()}` }, { name: 'b.html', body: `<h1>Dos</h1>${long(3)}` }];
  const nav = '<li><a href="Text/a.html">La salida</a></li><li><a href="Text/b.html">El regreso</a></li>';
  assert.equal((await readBook(epub(pages, { nav }), 'x.epub')).index, 'contents');
  assert.equal((await readBook(epub(pages), 'x.epub')).index, 'headings');
  assert.equal((await readBook(epub([{ name: 'a.html', body: long() }, { name: 'b.html', body: long(1) }]), 'x.epub')).index, 'none');
  const file = (words: string): Uint8Array => new TextEncoder().encode(words);
  assert.equal((await readBook(file(`Capítulo 1\n\n${prose(9)}\n\nCapítulo 2\n\n${prose(9)}`), 'x.txt')).index, 'headings');
  assert.equal((await readBook(file(`${prose(9)}\n\n${prose(9)}`), 'x.txt')).index, 'none');
});

test('epub: a page of links made by hand is an index too', async () => {
  const link = (file: string, title: string): string => `<p><a href="${file}">${title}</a></p>`;
  const book = await readBook(epub([
    { name: 'toc.html', body: link('a.html', 'La salida') + link('b.html', 'El pozo') + link('b.html#dos', 'El regreso') },
    { name: 'a.html', body: long() }, { name: 'b.html', body: `${long(1)}<p id="dos">${prose(4)}</p>${long(2)}` },
  ]), 'x.epub');
  assert.equal(book.index, 'contents');
  assert.deepEqual(book.chapters.map(c => c.title), ['La salida', 'El pozo', 'El regreso']);
});

test('pdf: the contents printed on a page, with the numbers of the paper', async () => {
  const titles = ['La salida', 'El pozo', 'Un farol en la niebla', 'El regreso'];
  const page = (rows: string[], first?: string): Text[] => [...(first ? [{ text: first, y: 500, x: 72 }] : []), ...rows.map((row, i) => ({ text: row, y: 470 - i * 14 }))];
  // Titles look like any other line: only the printed page says that they are titles.
  const body = titles.flatMap((title, i) => [0, 1].map(k => page(Array.from({ length: 22 }, (_, n) => prose(1, i * 3 + k + n).slice(0, 60)), k ? undefined : title)));
  const contents: Text[] = [{ text: 'Índice', y: 520, size: 11 }, ...titles.map((title, i) => ({ text: `${title} ${'.'.repeat(20)} ${i * 2 + 1}`, y: 480 - i * 16 }))];
  for (const pages of [[contents, ...body], [page(['Para nadie en particular, que siempre estuvo ahí.']), contents, ...body]]) {
    const book = await readBook(pdf(pages), 'x.pdf');
    assert.equal(book.index, 'contents');
    assert.deepEqual(book.chapters.map(c => c.title), titles);
    assert.ok(!JSON.stringify(book.chapters).includes('.....'), 'the page itself is left out');
  }
});

test('the outline shows titles and breaks, and a paragraph now and then', () => {
  const source = sourceOf([{ text: 'EL FARO', level: 1 }, { text: 'I', level: 0 }, ...text(0), { text: '* * *', level: 0 }, ...text(5), { text: 'El pozo', level: 0 }, { text: '—No —dijo Ana—. Vete.', level: 0 }, ...text(2, 60)]);
  const rows = outline(source, 900), marks = rows.map(row => row.text.split(' ')[1]);
  assert.deepEqual(marks.slice(0, 5), ['#1', '?', '*', '?', '.']);
  assert.match(rows[3].text, /^\d+ \? El pozo \(\d+w\)$/);
  assert.ok(marks.slice(4).every(mark => mark === '.') && marks.length > 6, marks.join(' '));
  assert.deepEqual(rows.map(row => source[row.line].same), rows.map(() => undefined), 'only where a paragraph begins');
  assert.equal(windows(rows, 200).flat().length, rows.length);
  assert.ok(windows(rows, 200).length > 1);

  const verse = sourceOf(Array.from({ length: 400 }, (_, i) => ({ text: `Verso ${i} que no acaba en punto`, level: 0 })));
  assert.ok(outline(verse, 500).length < 10, 'verses are not titles');
});

test('chapters are cut where the model says, without losing or repeating a word', () => {
  const source = sourceOf([
    { text: 'Todos los derechos reservados.', level: 0 }, { text: 'PRIMERA PARTE', level: 1 }, { text: 'Capítulo 1', level: 2 }, { text: 'El pozo', level: 3 }, ...text(0), { text: 'Una carta', level: 3 }, ...text(4), { text: 'Capítulo 2', level: 2 }, ...text(2), { text: 'Gracias por leer.', level: 0 },
  ]);
  const at = (words: string): number => source.findIndex(line => line.text === words);
  const { parts, left } = cutParts(source, [
    { line: at('PRIMERA PARTE'), title: 'PRIMERA PARTE', story: true }, { line: at('Capítulo 1'), title: 'Capítulo 1: El pozo', story: true },
    { line: at('Capítulo 2'), title: 'Capítulo 2', story: true }, { line: at('Gracias por leer.'), title: 'Agradecimientos', story: false },
  ], 'es');
  assert.deepEqual(parts.map(part => part.title), ['Primera parte · Capítulo 1: El pozo', 'Capítulo 2']);
  assert.deepEqual(parts[0].lines, [...toLines(text(0).map(b => b.text)), { kind: 'n', text: 'Una carta' }, ...toLines(text(4).map(b => b.text))]);
  assert.deepEqual(parts[1].lines, toLines(text(2).map(b => b.text)));
  assert.equal(left, 7);

  const whole = cutParts(sourceOf([...text(0, 40), ...text(1, 500)]), [{ line: 0, title: 'Todo', story: true }], 'es').parts;
  assert.deepEqual(whole.slice(0, 2).map(part => part.title), ['Todo (1)', 'Todo (2)']);
});

test('titles that were never in the text do not end up in it', () => {
  const source = sourceFromParts([{ title: 'Parte 1', lines: toLines([prose(4)]) }, { title: 'Parte 2', lines: toLines([prose(4, 1)]) }]);
  const { parts } = cutParts(source, [{ line: 0, title: 'El faro', story: true }], 'es');
  assert.deepEqual(parts, [{ title: 'El faro', lines: toLines([prose(4), prose(4, 1)]) }]);
});

test('a long outline is asked in pieces, and numbers nobody showed are ignored', async () => {
  const source: SourceLine[] = sourceOf(Array.from({ length: 400 }, (_, i) => [{ text: `Capítulo ${i + 1}`, level: 0 }, ...text(i, 2)]).flat());
  const model = scripted(({ prompt }) => JSON.stringify({
    chapters: [...prompt.matchAll(/^(\d+) \? (Capítulo \d+)/gm)].map(([, line, title]) => ({ line: Number(line), title, story: true })).concat({ line: 99_999, title: 'Nada', story: true }),
  }), true);
  const steps: number[] = [];
  const { parts, left } = await findContents(card, source, ['Parte 1'], model, { onProgress: n => steps.push(n) });
  assert.deepEqual(parts.map(part => part.title), Array.from({ length: 400 }, (_, i) => `Capítulo ${i + 1}`));
  assert.equal(left, 0);
  assert.ok(model.prompts.length > 1 && model.prompts.every(prompt => prompt.length < 9000));
  assert.match(model.prompts[1], /YOUR LAST ENTRIES[\s\S]*Capítulo/);
  assert.equal(steps.at(-1), 1);
  await assert.rejects(findContents(card, source, [], scripted(() => '{"chapters":[]}')), /sin contenido/);
  assert.deepEqual(BookContents.parse({ chapters: [{ line: '12', title: 'x' }] }).chapters, [{ line: 12, title: 'x', story: true }]);
});
