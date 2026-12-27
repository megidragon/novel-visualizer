import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITALIC_OFF, ITALIC_ON, toLines } from '@nv/core';
import { fromFilename, readBook, UnreadableBook } from '../src/readers/index.ts';
import { calm, isBackMatter, labelOf, undouble } from '../src/readers/book.ts';
import { epub, pdf, prose, wrap, type Text } from './fixtures.ts';

const p = (text: string): string => `<p>${text}</p>`, long = (seed = 0): string => Array.from({ length: 12 }, (_, i) => p(prose(4, i + seed))).join('');

test('epub: chapters from the table of contents, without covers, legal text or notes', async () => {
  const bytes = epub([
    { name: 'cover.xhtml', body: '<img src="x.png"/>', type: 'cover' },
    { name: 'legal.xhtml', body: p('Todos los derechos reservados. Primera edición de 2020, impresa en algún sitio.') },
    { name: 'part 1.xhtml', body: '<h1>Primera parte</h1>' },
    { name: 'c1.xhtml', body: `<h2>CAPÍTULO 1</h2>${p('Ella pensó en <i>aquella</i> tarde<sup><a href="#n1">1</a></sup>.')}${p('<em>No volveré jamás a este lugar.</em>')}${long()}<aside epub:type="footnote"><p>Nota que nadie quiere oír.</p></aside>` },
    { name: 'c2.xhtml', body: `<div id="a"><h2>Capítulo 2</h2><h3>El pozo</h3>${long(1)}</div><hr/><div id="b"><h2>Capítulo 3</h2>${long(2)}</div>` },
  ], { title: 'EL FARO', nav: '<li><a href="Text/cover.xhtml">Portada</a></li><li><a href="Text/legal.xhtml">Créditos</a></li><li><a href="Text/part%201.xhtml">Parte 1</a><ol><li><a href="Text/c1.xhtml">Capítulo 1</a></li><li><a href="Text/c2.xhtml#a">Capítulo 2: El pozo</a></li><li><a href="Text/c2.xhtml#b">Capítulo 3</a></li></ol></li>', cover: new Uint8Array([137, 80, 78, 71]) });
  const book = await readBook(bytes, 'faro.epub');
  assert.equal(book.title, 'El faro');
  assert.equal(book.author, 'Autora');
  assert.equal(book.language, 'es');
  assert.equal(book.cover?.type, 'image/png');
  assert.deepEqual(book.chapters.map(c => c.title), ['Parte 1 · Capítulo 1', 'Capítulo 2: El pozo', 'Capítulo 3']);
  const [first, second] = book.chapters;
  assert.equal(first.paragraphs[0], `Ella pensó en ${ITALIC_ON}aquella${ITALIC_OFF} tarde.`);
  assert.ok(!first.paragraphs.some(t => t.includes('Nota que')));
  assert.equal(toLines(first.paragraphs)[1].kind, 't', 'a paragraph in italics is a thought');
  assert.ok(!second.paragraphs.some(t => /^Capítulo|^El pozo$/.test(t)), 'the title is not repeated inside');
});

test('epub: old contents, headings only, and nothing at all', async () => {
  const pages = [{ name: 'a.html', body: `<h1>Uno</h1>${long()}` }, { name: 'b.html', body: `<h1>Dos</h1>${long(3)}` }];
  const point = (title: string, src: string): string => `<navPoint><navLabel><text>${title}</text></navLabel><content src="Text/${src}"/></navPoint>`;
  const old = await readBook(epub(pages, { ncx: point('La salida', 'a.html') + point('El regreso', 'b.html') }), 'x.epub');
  assert.deepEqual(old.chapters.map(c => c.title), ['La salida', 'El regreso']);
  assert.deepEqual((await readBook(epub(pages), 'x.epub')).chapters.map(c => c.title), ['Uno', 'Dos']);
  const bareBook = await readBook(epub([{ name: 'a.html', body: long() }, { name: 'b.html', body: long(1) }], { language: '' }), 'x.epub');
  assert.deepEqual(bareBook.chapters.map(c => c.title), ['Parte 1', 'Parte 2']);
  assert.equal(bareBook.language, 'es');
});

test('epub: broken or locked files are explained', async () => {
  await assert.rejects(readBook(new Uint8Array([80, 75, 3, 4, 0, 0]), 'x.epub'), UnreadableBook);
  await assert.rejects(readBook(epub([{ name: 'a.html', body: '<img src="1.jpg"/>' }]), 'x.epub'), /im[aá]genes/);
});

/** Lays paragraphs out like a book: justified lines, first line indented, running head and page number. */
function layout(chapters: { title: string; size: number; paragraphs: string[] }[]): Text[][] {
  const pages: Text[][] = [];
  let page: Text[] = [], y = 0;
  const turn = (): void => { page = [{ text: 'EL FARO', x: 180, y: 560, size: 8 }, { text: String(pages.length + 1), x: 205, y: 28, size: 9 }]; pages.push(page); y = 520; };
  for (const c of chapters) {
    turn();
    page.push({ text: c.title, x: 130, y: y - 20, size: c.size, font: 'F2' });
    y -= 70;
    for (const t of c.paragraphs) wrap(t, 62).forEach((row, i, rows) => { if (y < 60) turn(); page.push({ text: i < rows.length - 1 && row.length < 58 ? row.padEnd(58) : row, x: i === 0 ? 86 : 72, y }); y -= 14; });
  }
  return pages;
}

test('pdf: paragraphs and chapters come back from the layout', async () => {
  const paragraphs = Array.from({ length: 14 }, (_, i) => prose(3, i)), dialogue = ['—¿Quién anda ahí? —preguntó Marta.', '—Nadie —respondió una voz.'];
  const book = await readBook(pdf(layout([{ title: 'CAPÍTULO 1', size: 18, paragraphs: [...dialogue, ...paragraphs] }, { title: 'CAPÍTULO 2', size: 18, paragraphs }]), { Title: 'Microsoft Word - faro.docx', Author: 'A. Nadie' }), 'A. Nadie - El faro perdido.pdf');
  assert.equal(book.title, 'El faro perdido');
  assert.equal(book.author, 'A. Nadie');
  assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1', 'Capítulo 2']);
  assert.deepEqual(book.chapters[0].paragraphs, [...dialogue, ...paragraphs]);
  assert.deepEqual(book.chapters[1].paragraphs, paragraphs);
});

test('pdf: a short tale full of talk keeps its chapters and its paragraphs', async () => {
  const talk = ['—¿Qué escalera? —preguntó Marta.', 'El gato bostezó.', '—La que sube a la luna, y sin ella nadie podrá volver a despertar cuando llegue la mañana.', 'Marta apretó los puños.', '—Entonces subiremos.', prose(2, 3), '—¡Tuerto! ¿Has sido tú?', 'La campana cayó.'];
  const chapters = ['Capítulo 1. El taller', 'Capítulo 2. La escalera', 'Capítulo 3. La medianoche'].map((title, i) => ({ title, size: 16, paragraphs: [...talk, prose(3, i), prose(2, i + 9)] }));
  const book = await readBook(pdf(layout(chapters)), 'x.pdf');
  assert.deepEqual(book.chapters.map(c => c.title), chapters.map(c => c.title));
  assert.deepEqual(book.chapters.map(c => c.paragraphs), chapters.map(c => c.paragraphs));
});

test('pdf: words split at the end of a row are put together, and scans are refused', async () => {
  const rows = ['Aquella noche nadie quiso hablar del incen-', 'dio que había destruido el molino viejo, ni de', 'los que faltaban a la mesa desde entonces.'];
  const page = (seed: number): Text[] => [...rows, ...wrap(prose(9, seed), 46)].map((text, i) => ({ text, y: 540 - i * 14 }));
  const book = await readBook(pdf([page(0), page(1)]), 'x.pdf');
  assert.match(book.chapters[0].paragraphs[0], /^Aquella noche nadie quiso hablar del incendio que/);
  await assert.rejects(readBook(pdf([[], [], []]), 'x.pdf'), /OCR/);
});

test('titles', () => {
  assert.equal(undouble('Capítulo 8 - La sombra Capítulo 8: La sombra'), 'Capítulo 8: La sombra');
  assert.equal(labelOf('Capítulo 12. El pozo'), 'Capítulo 12');
  assert.equal(labelOf('Capítulos de una vida'), '');
  assert.equal(calm('LIBRO II: LA CAÍDA'), 'Libro II: La caída');
  assert.ok(isBackMatter('Índice') && isBackMatter('About the Author') && !isBackMatter('Notas de un suicida'));
  assert.deepEqual(fromFilename('Mary Shelley - Frankenstein o el moderno Prometeo (1818).epub'), { title: 'Frankenstein o el moderno Prometeo', author: 'Mary Shelley' });
});

test('a chapter is never lost for being short', async () => {
  const entry = (title: string, file: string): string => `<li><a href="Text/${file}">${title}</a></li>`;
  const book = await readBook(epub([
    { name: 'gift.html', body: p('Para mi madre.') },
    { name: 'c1.html', body: `<h2>Capítulo 1</h2>${long()}` },
    { name: 'c2.html', body: `<h2>Capítulo 2</h2>${p('Mi madre es un pez.')}` },
    { name: 'part.html', body: `<h1>Segunda parte</h1>${p('«Nadie vuelve del todo».')}${p('Un marinero')}` },
    { name: 'c3.html', body: `<h2>Capítulo 3</h2>${long(1)}` },
    { name: 'map.html', body: p('Aquí el mar terminaba.') },
    { name: 'c4.html', body: `<h2>Capítulo 4</h2>${long(2)}` },
    { name: 'end.html', body: `<h2>Epílogo</h2>${p('Y volvió.')}` },
    { name: 'thanks.html', body: p('Gracias por leer.') },
  ], { nav: entry('Para', 'gift.html') + entry('Capítulo 1', 'c1.html') + entry('Capítulo 2', 'c2.html') + entry('Parte 2', 'part.html') + entry('Capítulo 3', 'c3.html') + entry('Un mapa', 'map.html') + entry('Capítulo 4', 'c4.html') + entry('Epílogo', 'end.html') + entry('Gracias', 'thanks.html') }), 'x.epub');
  assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1', 'Capítulo 2', 'Parte 2 · Capítulo 3', 'Capítulo 4', 'Epílogo']);
  assert.deepEqual(book.chapters[1].paragraphs, ['Mi madre es un pez.']);
  assert.deepEqual(book.chapters[2].paragraphs.slice(0, 2), ['«Nadie vuelve del todo».', 'Un marinero']);
  assert.deepEqual(book.chapters[2].paragraphs.slice(-2), ['Un mapa', 'Aquí el mar terminaba.']);
});

test('the contents are not taken for chapters', async () => {
  const list = [1, 2, 3].map(n => `<h2>Capítulo ${n}</h2>${p(`La isla, página ${n * 10}`)}`).join(''), chapters = [1, 2, 3].map(n => `<h2>Capítulo ${n}. La isla</h2>${long(n)}`).join('');
  for (const body of [list + chapters, chapters + list]) {
    const book = await readBook(epub([{ name: 'a.html', body }]), 'x.epub');
    assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1. La isla', 'Capítulo 2. La isla', 'Capítulo 3. La isla']);
  }
});

test('epub: Project Gutenberg without its legal notes', async () => {
  const note = (id: string): string => `<section class="pg-boilerplate pgheader" id="${id}"><h2>The Project Gutenberg eBook of X</h2>${p('This ebook is for the use of anyone anywhere at no cost and with almost no restrictions whatsoever.')}</section>`;
  const book = await readBook(epub([{ name: 'a.html', body: `${note('pg-header')}<h2>Capítulo 1</h2>${long()}<h2>Capítulo 2</h2>${long(1)}${note('pg-footer')}` }]), 'x.epub');
  assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1', 'Capítulo 2']);
  assert.ok(!JSON.stringify(book.chapters).includes('restrictions'));
});

const file = (text: string): Uint8Array => new TextEncoder().encode(text);

test('text: titles, chapters and italics', async () => {
  const markdown = await readBook(file(`# El faro perdido\n\n## Capítulo 1. La isla\nElla pensó en *aquella* tarde.\n\n${prose(6)}\n\n***\n\n${prose(3)}\n\n## Capítulo 2. El pozo\n\n**Nadie** respondió.\n`), 'borrador.md');
  assert.equal(markdown.title, 'El faro perdido');
  assert.deepEqual(markdown.chapters.map(c => c.title), ['Capítulo 1. La isla', 'Capítulo 2. El pozo']);
  assert.deepEqual(markdown.chapters[0].paragraphs, [`Ella pensó en ${ITALIC_ON}aquella${ITALIC_OFF} tarde.`, prose(6), '***', prose(3)]);
  assert.deepEqual(markdown.chapters[1].paragraphs, ['Nadie respondió.']);

  const rows = (text: string): string => wrap(text, 60).join('\r\n');
  const novel = await readBook(file(`The Project Gutenberg eBook of X\r\n\r\nTitle: El faro\r\nAuthor: A. Nadie\r\n\r\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\r\n\r\nCAPÍTULO I\r\n\r\n${rows(prose(5))}\r\n\r\n${rows(prose(4, 2))}\r\n\r\nCAPÍTULO II\r\n\r\n${rows(prose(5, 1))}\r\n\r\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\r\n\r\nLegal.`), 'pg1.txt');
  assert.deepEqual([novel.title, novel.author], ['El faro', 'A. Nadie']);
  assert.deepEqual(novel.chapters, [{ title: 'Capítulo I', paragraphs: [prose(5), prose(4, 2)] }, { title: 'Capítulo II', paragraphs: [prose(5, 1)] }]);

  const tight = await readBook(file(['Capítulo 1', ...Array.from({ length: 30 }, (_, i) => prose(2, i))].join('\n')), 'x.txt');
  assert.equal(tight.chapters[0].paragraphs.length, 30, 'one paragraph per line');
  const old = await readBook(Uint8Array.from(`${prose(9)} Mañana volverá el niño.`, c => c.charCodeAt(0)), 'x.txt');
  assert.match(old.chapters[0].paragraphs[0], /Mañana volverá el niño\.$/, 'the alphabet of old Windows files');
});
