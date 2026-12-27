import { extname } from 'node:path';
import { ITALIC_OFF, ITALIC_ON } from '@nv/core';
import { bare, byHeadings, calm, guessLanguage, polish, soundsLikeTitle, UnreadableBook, type Block, type RawBook } from './book.ts';
import { readEpub } from './epub.ts';
import { readPdf } from './pdf.ts';

export { calm, echoes, partWord, portions, soundsLikeTitle, UnreadableBook, type Block, type RawBook, type RawChapter } from './book.ts';

const starts = (bytes: Uint8Array, text: string): boolean => [...text].every((c, i) => bytes[i] === c.charCodeAt(0));

/** Reads a novel, looking at what the file is and not only at how it is called. */
export async function readBook(bytes: Uint8Array, filename: string, onProgress?: (done: number, total: number) => void): Promise<RawBook> {
  const book = starts(bytes, 'PK') ? readEpub(bytes) : starts(bytes, '%PDF') || extname(filename).toLowerCase() === '.pdf' ? await readPdf(bytes, onProgress) : readText(bytes, filename);
  if (!book.chapters.length) throw new UnreadableBook('No encontré texto que leer en este archivo.');
  const { title, author } = fromFilename(filename);
  return { ...book, title: calm(book.title) || title, author: book.author || author };
}

/** "Autor - Título (2019).pdf" and "titulo_de_la_novela.epub". */
export function fromFilename(filename: string): { title: string; author: string } {
  const name = filename.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ').replace(/\s+/g, ' ').trim(), [a, b, ...rest] = name.split(/\s+[-–—]\s+/);
  const title = b && !rest.length && a.split(' ').length <= 4 && b.split(' ').length > 1 ? b : name;
  return { title: title ? title[0].toLocaleUpperCase() + title.slice(1) : 'Sin título', author: title === b ? a : '' };
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;

/** Plain text and Markdown: headings with #, or lines that announce a chapter by themselves. */
function readText(bytes: Uint8Array, filename: string): RawBook {
  if (!/\.(?:txt|md|markdown)$/i.test(filename) || bytes.subarray(0, 2000).includes(0)) throw new UnreadableBook('Ese formato no se puede leer. Sube la novela en PDF o en EPUB.');
  const whole = decode(bytes).replace(/\r\n?/g, '\n');
  // Project Gutenberg wraps the story in legal notes and says what it is before them.
  const [, wrapped] = /\*\*\* ?START OF [^\n]*\n([\s\S]*?)(?:\n\*\*\* ?END OF |$)/i.exec(whole) ?? [];
  const field = (name: string): string => (wrapped && new RegExp(`^${name}: *(.+)$`, 'im').exec(whole)?.[1].trim()) || '';
  const text = (wrapped ?? whole).replace(/^(#{1,6}\s.+)$/gm, '\n$1\n'), rows = text.split('\n').filter(row => row.trim());
  const spaced = text.split(/\n\s*\n/);
  // Without empty lines between them, every line is a paragraph.
  const pieces = (spaced.length < rows.length * 0.06 ? rows : spaced).map(piece => piece.trim()).filter(Boolean);
  const blocks = pieces.map((piece): Block => {
    const [, marks, heading] = HEADING.exec(piece) ?? [];
    if (heading) return { text: emphasis(heading), level: marks.length };
    return { text: emphasis(piece.replace(/\s*\n\s*/g, ' ')), level: !piece.includes('\n') && soundsLikeTitle(piece) ? 2 : 0 };
  });
  const alone = blocks[0]?.level === 1 && blocks.filter(b => b.level === 1).length === 1;
  // A single big heading above all the others is the title of the book.
  const title = field('Title') || (alone ? bare(blocks[0].text) : ''), language = guessLanguage(text.slice(0, 60000));
  if (alone && blocks.some(b => b.level > 1)) blocks.shift();
  const headed = byHeadings(blocks);
  return { title, author: field('Author'), language, chapters: polish(headed, language), index: headed.length > 1 ? 'headings' : 'none', blocks };
}

/** Old text files were written with the alphabet of Windows. */
function decode(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** *Like this* and _like this_ is how plain text says italics. */
const emphasis = (text: string): string =>
  text.replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/(?<![\p{L}\d*_])([*_])(?![\s*_])(.+?)(?<![\s*_])\1(?![\p{L}\d*_])/gu, `${ITALIC_ON}$2${ITALIC_OFF}`);
