/**
 * Finds the chapters of a book with a model, for files whose own index is missing or wrong.
 *
 * The model never reads the whole book. It gets an outline: the lines that may be a title, what follows each
 * printed break and, where there is nothing like that, the beginning of a paragraph now and then. It answers with
 * the rows where chapters start, so it can choose where to cut but it cannot touch the text.
 */
import { BookContents, countWords, toLines, type Line } from '@nv/core';
import { ModelError, type Model } from '../ai/index.ts';
import { calm, echoes, partWord, portions, soundsLikeTitle, type Block } from '../readers/index.ts';
import { insist, type Watcher } from './director.ts';
import { contentsPrompt, contentsSystem, type BookCard } from './prompts.ts';

/** A line of the whole file. Titles have a level, 1 being the largest. */
export type SourceLine = Line & {
  level?: number;
  /** The title of a chapter that was not found in the text: it only shows where that chapter began. */
  added?: true;
};

export interface Part {
  title: string;
  lines: Line[];
}

const words = (lines: readonly Line[]): number => lines.reduce((n, line) => n + countWords(line.text), 0);

/** Everything that was in the file, in order. */
export function sourceOf(blocks: readonly Block[]): SourceLine[] {
  const source: SourceLine[] = [];
  let run: string[] = [];
  const flush = (): void => { source.push(...toLines(run)); run = []; };
  for (const { text, level } of blocks) {
    if (!level) { run.push(text); continue; }
    flush();
    const title = text.replace(/[\u0001\u0002]/g, '').replace(/\s+/g, ' ').trim();
    if (title) source.push({ kind: 'n', text: title, level });
  }
  flush();
  return source;
}

/** For books that were loaded before the whole file was kept. */
export const sourceFromParts = (parts: readonly Part[]): SourceLine[] =>
  parts.flatMap(({ title, lines }): SourceLine[] => [{ kind: 'n', text: title, level: 1, added: true }, ...lines]);

/* ------------------------------------------------------------------ */
/* The outline                                                         */
/* ------------------------------------------------------------------ */

export interface Row {
  line: number;
  text: string;
}

const NUMERAL = /^(?:\d{1,4}|[IVXLCDM]{1,8})[.)]?$/;
const clip = (text: string, size: number): string => (text.length <= size ? text : `${text.slice(0, size).replace(/\s+\S*$/, '')}…`);

/** A short paragraph on its own that is not a sentence. */
function mayBeTitle(source: readonly SourceLine[], i: number): boolean {
  const { kind, text } = source[i];
  if (kind === 'd' || source[i + 1]?.same || text.length > 110) return false;
  return soundsLikeTitle(text) || NUMERAL.test(text) || (text.length < 80 && !/[.!?…,;:"”»]$/.test(text));
}

/** `every` = words that can go by without showing anything. */
export function outline(source: readonly SourceLine[], every: number): Row[] {
  const loose = source.filter((line, i) => !line.level && !line.same && line.kind !== 'b' && mayBeTitle(source, i) && !soundsLikeTitle(line.text) && !NUMERAL.test(line.text)).length;
  // In verse everything looks like a title, so nothing does.
  const verse = loose > 60 && loose > words(source) / 120;
  const rows: { line: number; mark: string; text: string }[] = [];
  let quiet = Infinity;
  source.forEach((line, i) => {
    const before = source[i - 1];
    if (line.kind !== 'b' && !line.same) {
      const title = Boolean(line.level) || (mayBeTitle(source, i) && (!verse || soundsLikeTitle(line.text) || NUMERAL.test(line.text)));
      const mark = line.level ? `#${line.level}` : title ? '?' : before?.kind === 'b' ? '*' : quiet >= every ? '.' : '';
      if (mark) {
        rows.push({ line: i, mark, text: clip(line.text, title ? 120 : 90) });
        quiet = 0;
      }
    }
    quiet += countWords(line.text);
  });
  return rows.map(({ line, mark, text }, i) => ({ line, text: `${line} ${mark} ${text} (${words(source.slice(line, rows[i + 1]?.line))}w)` }));
}

/** Pieces of the outline that fit in a question. */
export function windows(rows: readonly Row[], size: number): Row[][] {
  const pieces: Row[][] = [[]];
  let length = 0;
  for (const row of rows) {
    if (length + row.text.length > size && length) { pieces.push([]); length = 0; }
    pieces[pieces.length - 1].push(row);
    length += row.text.length + 1;
  }
  return pieces;
}

/* ------------------------------------------------------------------ */
/* The chapters                                                        */
/* ------------------------------------------------------------------ */

export type Start = BookContents['chapters'][number];

/** Before the first chapter there is usually a cover and legal text; more than this is something to read. */
const PREFACE = 900;

/** Cuts the book where the model said. `left` counts the words that are in no chapter. */
export function cutParts(source: readonly SourceLine[], starts: readonly Start[], language: string): { parts: Part[]; left: number } {
  const cuts = [...new Map(starts.map(s => [s.line, s])).values()].sort((a, b) => a.line - b.line);
  if (cuts.length && cuts[0].line > 0) {
    const opening = source.slice(0, cuts[0].line);
    cuts.unshift({ line: 0, title: opening.find(line => line.level)?.text ?? '', story: words(opening) > PREFACE });
  }
  const parts: Part[] = [];
  let left = 0, above = '';
  cuts.forEach(({ line, title: given, story }, i) => {
    const title = calm(given), piece = source.slice(line, cuts[i + 1]?.line);
    if (!story) { left += words(piece.filter(l => !l.added)); return; }
    let from = 0;
    // The title is shown before the chapter begins, so the text does not say it again.
    while (from < piece.length && (piece[from].kind === 'b' || (title && echoes(title, piece[from].text)))) from++;
    const lines = piece.slice(from).filter(l => !l.added).map(({ level: _, added: __, ...rest }): Line => rest);
    while (lines.at(-1)?.kind === 'b') lines.pop();
    // «Second part» on a page of its own gives its name to the chapter that follows.
    if (!lines.length) { above = [above, title].filter(Boolean).join(' · '); return; }
    const name = [above, title].filter(Boolean).join(' · ') || `${partWord(language)} ${parts.length + 1}`, pieces = portions(lines, l => countWords(l.text));
    above = '';
    pieces.forEach((own, n) => parts.push({ title: (pieces.length > 1 ? `${name} (${n + 1})` : name).slice(0, 140), lines: own }));
  });
  return { parts, left };
}

/** Asks for the chapters, a stretch of the outline at a time. */
export async function findContents(book: BookCard, source: readonly SourceLine[], known: readonly string[], model: Model, watcher: Watcher = {}): Promise<{ parts: Part[]; left: number }> {
  const rows = outline(source, model.small ? 900 : 500), pieces = windows(rows, model.small ? 7_000 : 45_000), starts: Start[] = [];
  for (const [i, piece] of pieces.entries()) {
    watcher.signal?.throwIfAborted();
    const { value: { chapters } } = await insist(model, {
      system: contentsSystem, shape: BookContents, name: 'book_contents', expected: Math.max(400, piece.length * 40),
      prompt: contentsPrompt({ book, known, rows: piece.map(row => row.text), part: i + 1, parts: pieces.length, found: starts.slice(-6) }),
    }, { ...watcher, onProgress: fraction => watcher.onProgress?.((i + fraction) / pieces.length) }, value => value.chapters.length > 0 || pieces.length > 1);
    const shown = new Set(piece.map(row => row.line));
    starts.push(...chapters.filter(c => shown.has(c.line)));
    watcher.onProgress?.((i + 1) / pieces.length);
  }
  const result = cutParts(source, starts, book.language);
  if (!starts.some(s => s.story) || !result.parts.length) throw new ModelError('answer', 'La IA no reconoció ningún capítulo.');
  return result;
}
