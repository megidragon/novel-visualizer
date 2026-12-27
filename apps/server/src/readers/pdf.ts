/**
 * PDF: pages of loose words with coordinates. Lines, paragraphs and chapters
 * have to be worked out from where things are and how big they look.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PDFDocumentProxy, PDFPageProxy, TextItem } from 'pdfjs-dist/types/src/display/api.js';
import { ITALIC_OFF, ITALIC_ON, plain, type IndexSource } from '@nv/core';
import { bare, byHeadings, guessLanguage, labelOf, polish, soundsLikeTitle, tidy, undouble, UnreadableBook, wordsIn, type Block, type RawBook, type RawChapter } from './book.ts';

interface Row {
  page: number;
  x0: number;
  x1: number;
  y: number;
  size: number;
  bold: boolean;
  text: string;
  /** The contents printed in the book name it. */
  title?: true;
}

const median = (list: number[]): number => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
/** The value that most of the text shares, or the lowest one with a fair `share` of it. */
function usual(pairs: Iterable<[number, number]>, step: number, share = 1): number {
  const weights = new Map<number, number>();
  for (const [value, weight] of pairs) { const k = Math.round(value / step); weights.set(k, (weights.get(k) ?? 0) + weight); }
  let best = 0, top = -1;
  const near = (k: number): number => (weights.get(k) ?? 0) + ((weights.get(k - 1) ?? 0) + (weights.get(k + 1) ?? 0)) * 0.5;
  for (const k of weights.keys()) if (near(k) > top) { top = near(k); best = k; }
  if (share < 1) best = Math.min(...[...weights.keys()].filter(k => near(k) >= top * share && (weights.get(k) ?? 0) >= near(k) / 2));
  return best * step;
}

const ENDS = /[.!?…:;"”»’)\]—–-]["”»’)\]]*$/;
const CLOSED = /[.!?…"”»’)\]]["”»’)\]]*$/;
const DASH = /^[—–―]\s*\S|^-\s*[\p{Lu}¿¡]/u;

export async function readPdf(bytes: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<RawBook> {
  const require = createRequire(import.meta.url), home = dirname(require.resolve('pdfjs-dist/package.json')), folder = (name: string): string => `${pathToFileURL(join(home, name)).href}/`;
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  let doc: PDFDocumentProxy;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, cMapUrl: folder('cmaps'), cMapPacked: true, standardFontDataUrl: folder('standard_fonts') });
  try {
    doc = await task.promise;
  } catch (error) {
    throw new UnreadableBook((error as Error).name === 'PasswordException' ? 'El PDF está protegido con contraseña.' : 'El archivo PDF está dañado y no se puede abrir.');
  }
  try {
    const fonts = new Map<string, { italic: boolean; bold: boolean }>(), pages: { rows: Row[]; width: number; height: number }[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
      pages.push({ rows: await rowsOf(page, n - 1, fonts), width: view.width, height: view.height });
      page.cleanup();
      if (n % 10 === 0 || n === doc.numPages) onProgress?.(n, doc.numPages);
    }
    const letters = pages.reduce((n, p) => n + p.rows.reduce((m, r) => m + r.text.length, 0), 0);
    if (letters < 400 || letters / doc.numPages < 25) throw new UnreadableBook('Este PDF no contiene texto, solo imágenes de las páginas. Hace falta pasarle un OCR antes.');
    removeFurniture(pages);
    const contents = printedContents(pages), { blocks, starts } = paragraphs(pages);
    const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const language = guessLanguage(blocks.slice(0, 1500).map(b => b.text).join(' ').slice(0, 60000));
    const listed = (await outlined(doc, blocks, starts)) ?? printed(contents, blocks, starts), { list, index } = listed ? { list: listed, index: 'contents' as const } : divide(blocks);
    const title = tidy(info?.Title ?? '');
    return { title: /^(?:microsoft word|untitled|sin t[ií]tulo|documento?\d*)|\.(?:docx?|indd|pdf|qxd|rtf)$/i.test(title) ? '' : title, author: tidy(info?.Author ?? ''), language, chapters: polish(list, language), index, blocks };
  } finally {
    await task.destroy();
  }
}

/** Joins the scattered words of a page into rows, from top to bottom. */
async function rowsOf(page: PDFPageProxy, index: number, fonts: Map<string, { italic: boolean; bold: boolean }>): Promise<Row[]> {
  const content = await page.getTextContent(), items = content.items.filter((i): i is TextItem => 'str' in i && i.str.length > 0);
  // Fonts say whether they are italic only after the page is prepared for drawing.
  if (items.some(i => !fonts.has(i.fontName))) {
    await page.getOperatorList().catch(() => null);
    for (const name of new Set(items.map(i => i.fontName))) {
      if (fonts.has(name)) continue;
      let real = content.styles[name]?.fontFamily ?? '';
      try { const f = page.commonObjs.get(name) as { name?: string; bold?: boolean; italic?: boolean } | null; real = `${f?.name ?? ''}${f?.bold ? ' Bold' : ''}${f?.italic ? ' Italic' : ''}`; } catch { /* the font never loaded: plain */ }
      fonts.set(name, { italic: /ital|obliq|cursiv|slanted/i.test(real), bold: /bold|black|heavy|semibold|demi/i.test(real) });
    }
  }
  const groups: { y: number; size: number; items: TextItem[] }[] = [];
  for (const item of items) {
    const [a, b, , , , y] = item.transform as number[], size = item.height || Math.hypot(a, b);
    // Rotated text is decoration.
    if (Math.abs(b) > Math.abs(a) || !item.str.trim()) { if (!item.str.trim() && groups.length) groups[groups.length - 1].items.push(item); continue; }
    let group = groups.findLast(g => Math.abs(g.y - y) < Math.max(g.size, size) * 0.42);
    if (!group) groups.push(group = { y, size, items: [] });
    else if (size > group.size) { group.size = size; group.y = y; }
    group.items.push(item);
  }
  return groups.map(g => {
    const list = g.items.map(i => ({ i, x: (i.transform as number[])[4] })).sort((a, b) => a.x - b.x);
    let text = '', end = -Infinity, slanted = false, heavy = 0, count = 0;
    const sizes: [number, number][] = [];
    for (const { i, x } of list) {
      const font = fonts.get(i.fontName), italic = Boolean(font?.italic), size = i.height || g.size;
      if (text && x - end > size * 0.17 && !/\s$/.test(bare(text)) && !/^\s/.test(i.str)) text += ' ';
      if (i.str.trim() && italic !== slanted) { text += italic ? ITALIC_ON : ITALIC_OFF; slanted = italic; }
      text += i.str;
      end = Math.max(end, x + i.width);
      if (i.str.trim()) { count += i.str.length; if (font?.bold) heavy += i.str.length; sizes.push([size, i.str.length]); }
    }
    if (slanted) text += ITALIC_OFF;
    const solid = list.filter(l => l.i.str.trim());
    return { page: index, x0: solid[0]?.x ?? 0, x1: Math.max(...solid.map(l => l.x + l.i.width)), y: g.y, size: usual(sizes, 0.25), bold: heavy > count * 0.7, text: tidy(text) };
  }).filter(r => r.text).sort((a, b) => b.y - a.y);
}

/** Running heads, page numbers and watermarks: what repeats at the edges of the pages. */
function removeFurniture(pages: { rows: Row[]; height: number }[]): void {
  const key = (r: Row): string => bare(r.text).toLowerCase().replace(/\d+/g, '#').replace(/\b[ivxlc]+\b/g, '#').replace(/\s+/g, ' ');
  const edge = (p: { rows: Row[]; height: number }): Row[] => p.rows.filter((r, i) => (i < 2 || i >= p.rows.length - 2) && (r.y > p.height * 0.86 || r.y < p.height * 0.13));
  const seen = new Map<string, number>(), spot = (r: Row): string => `${key(r)}@${Math.round(r.y / 2)}`;
  for (const p of pages) for (const k of new Set(edge(p).flatMap(r => [key(r), spot(r)]))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const often = Math.max(3, Math.min(8, pages.length * 0.04));
  // Names of web sites and other stamps, repeated anywhere on the page.
  const stamps = new Map<string, number>(), stamp = (r: Row): string => { const t = bare(r.text); return t.length > 2 && t.length < 50 && !/^[—–\-"“«¿¡']|[.!?…"”»,;:]$/.test(t) && !labelOf(t) ? t.toLowerCase() : ''; };
  for (const p of pages) for (const r of p.rows) { const k = stamp(r); if (k) stamps.set(k, (stamps.get(k) ?? 0) + 1); }
  const many = Math.max(6, pages.length * 0.04), titled = new Set<string>();
  /** «Capítulo 3» at the top of a page is its title the first time and a running head from then on. */
  /** In a short document twice is enough, if it looks like something apart from the text. */
  const again = (r: Row, rows: Row[]): boolean => { const i = rows.indexOf(r), next = rows[i < rows.length / 2 ? i + 1 : i - 1]; return pages.length < 60 && (seen.get(spot(r)) ?? 0) >= 2 && Boolean(next) && (Math.abs(next.size - r.size) > 0.6 || Math.abs(next.y - r.y) > r.size * 2); };
  const isTitle = (r: Row): boolean => { const t = bare(r.text), first = Boolean(labelOf(t)) && !titled.has(t); if (first) titled.add(t); return first; };
  for (const p of pages) {
    p.rows = p.rows.filter(r => (stamps.get(stamp(r)) ?? 0) < many);
    const drop = new Set(edge(p).filter(r => /^[\s\-–—•.|[\]()]*(?:\d{1,4}|[ivxlc]{1,7})[\s\-–—•.|[\]()]*$/i.test(bare(r.text)) || (((seen.get(key(r)) ?? 0) >= often || again(r, p.rows)) && !isTitle(r)) || /(?:https?:\/\/|www\.)\S+|^p[aá]g(?:ina|\.)?\s*\d+/i.test(r.text)));
    if (drop.size) p.rows = p.rows.filter(r => !drop.has(r));
  }
}

function paragraphs(pages: { rows: Row[]; width: number; height: number }[]): { blocks: Block[]; starts: { page: number; y: number }[] } {
  const rows = pages.flatMap(p => p.rows), weigh = (f: (r: Row) => number): [number, number][] => rows.map(r => [f(r), r.text.length]);
  const body = usual(weigh(r => r.size), 0.25), text = rows.filter(r => Math.abs(r.size - body) < body * 0.09);
  const gaps: number[] = [];
  for (const p of pages) for (let i = 1; i < p.rows.length; i++) { const g = p.rows[i - 1].y - p.rows[i].y; if (g > 0 && g < body * 3.2) gaps.push(g); }
  const leading = usual(gaps.map(g => [g, 1]), 0.5) || body * 1.3;
  // Left and right pages may have different margins. Where there is a lot of talk, most of the rows are first rows, and those are indented.
  const edges = [0, 1].map(side => { const own = text.filter(r => r.page % 2 === side), list = own.length > 8 ? own : text; return { left: usual(list.map(r => [r.x0, r.text.length > 40 ? 3 : 1]), 1, 0.3), right: usual(list.filter(r => r.text.length > 30).map(r => [r.x1, 1]), 2) || Math.max(...list.map(r => r.x1)) }; });
  const loose = median(gaps) > leading * 1.35;

  const blocks: Block[] = [], starts: { page: number; y: number }[] = [];
  let open: { text: string; last: Row; level: number } | null = null;
  const close = (): void => { if (open) blocks.push({ text: open.text, level: open.level }); open = null; };
  const begin = (row: Row, level: number): void => { close(); open = { text: row.text, last: row, level }; starts.push({ page: row.page, y: row.y }); };
  for (const page of pages) page.rows.forEach((row, i) => {
    const { left, right } = edges[row.page % 2], wide = Math.max(1, right - left), above = page.rows[i - 1], below = page.rows[i + 1];
    const plainText = bare(row.text), short = plainText.length < 95 && row.x1 - row.x0 < wide * 0.9, middle = Math.abs((row.x0 + row.x1) / 2 - (left + right) / 2) < wide * 0.07 && row.x0 > left + wide * 0.08;
    const apart = (!above || above.y - row.y > leading * 1.5) && (!below || row.y - below.y > leading * 1.25);
    // Headings are bigger, or say so, or stand alone in bold.
    let level = 0;
    if (row.title) level = 2;
    else if (short && /[\p{L}\d]/u.test(plainText)) {
      if (row.size > body * 1.5) level = 1;
      else if (row.size > body * 1.13) level = 2;
      else if (soundsLikeTitle(plainText) && plainText.length < 80 && (apart || row.bold || middle || !above) && !/[,;]$/.test(plainText)) level = 2;
      else if (row.bold && apart && plainText.length < 70 && !CLOSED.test(plainText)) level = 3;
      else if (middle && apart && /^(?:\d{1,3}|[IVXLC]{1,7})\.?$/.test(plainText)) level = 2;
    }
    const last = open?.last, previous = open as { text: string; last: Row; level: number } | null;
    // Web novels announce chapters in plain text, with nothing around them.
    if (!level && plainText.length < 180 && labelOf(plainText) && (!previous || previous.level || !above || above.y - row.y > leading * 1.4 || CLOSED.test(bare(previous.text)) || last!.x1 < edges[last!.page % 2].right - wide * 0.15)) level = 2;
    if (!level && previous?.level && last && last.page === row.page && last.x1 > left + wide * 0.8 && last.y - row.y < leading * 1.2 && labelOf(bare(previous.text))) {
      // Is this row the rest of a long title, or already the story?
      const whole = `${bare(previous.text)} ${plainText}`, once = undouble(bare(previous.text)), twice = once.length < bare(previous.text).length - 3;
      const rest = twice ? plain(whole).endsWith(plain(once.replace(/^[^:]*:\s*/, ''))) : row.x1 < left + wide * 0.55 && !CLOSED.test(plainText) || Boolean(below && row.y - below.y > leading * 1.45 && plainText.length < 80);
      if (rest) { previous.text = whole; previous.last = row; return; }
    }
    if (level) {
      if (previous?.level && last && last.page === row.page && last.y - row.y < Math.max(last.size, row.size) * 2.1 && Math.abs(last.size - row.size) < 1 && !labelOf(plainText) && previous.text.length + plainText.length < 130) { previous.text += ` ${row.text}`; previous.last = row; } else begin(row, level);
      return;
    }
    if (!last || !previous || previous.level) { begin(row, 0); return; }
    const before = edges[last.page % 2], turned = last.page !== row.page, gap = turned ? 0 : last.y - row.y;
    const indent = row.x0 - left, was = last.x0 - before.left, full = last.x1 > before.right - wide * 0.08, ended = ENDS.test(bare(previous.text));
    let fresh = false;
    if (gap > leading * 1.42) fresh = !loose || ended;
    else if (indent > body * 0.7 && indent < wide * 0.4 && was < body * 0.5) fresh = true;
    else if (DASH.test(plainText) && (ended || !full)) fresh = true;
    else if (indent > body * 0.7 && was > body * 0.7 && ended && !full) fresh = true;
    else if (indent > body * 0.7 && indent < wide * 0.4 && CLOSED.test(bare(previous.text))) fresh = Math.abs(indent - was) > 1 || !full || /^[—–"“«¿¡\p{Lu}]/u.test(plainText);
    else if (!full && CLOSED.test(bare(previous.text))) fresh = true;
    if (fresh) { begin(row, 0); return; }
    previous.text = join2(previous.text, row.text);
    previous.last = row;
  });
  close();
  return { blocks, starts };
}

/** Joins two rows, undoing the hyphen that split a word. */
function join2(a: string, b: string): string {
  const off = a.endsWith(ITALIC_OFF) && b.startsWith(ITALIC_ON), left = off ? a.slice(0, -1) : a, right = off ? b.slice(1) : b;
  if (/\p{L}[-\u2010\u00ad]$/u.test(left) && /^\p{Ll}/u.test(right)) return left.slice(0, -1) + right;
  return /[—–]$/.test(left) && !/\s[—–]$/.test(left) ? left + right : `${left} ${right}`;
}

/** Chapters from the bookmarks of the document, when they are worth it. */
async function outlined(doc: PDFDocumentProxy, blocks: Block[], starts: { page: number; y: number }[]): Promise<RawChapter[] | null> {
  const outline = await doc.getOutline().catch(() => null);
  if (!outline?.length) return null;
  type Entry = (typeof outline)[number];
  const cuts = new Map<number, string>();
  const visit = async (entries: Entry[], depth: number): Promise<void> => {
    for (const e of entries) {
      try {
        const dest = typeof e.dest === 'string' ? await doc.getDestination(e.dest) : e.dest;
        if (dest) {
          const page = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]), y = (dest[1] as { name?: string } | undefined)?.name === 'XYZ' ? (dest[3] as number | null) : null;
          let at = starts.findIndex(s => s.page > page || (s.page === page && (y === null || s.y <= y + 4)));
          // The heading may sit a little above the place the bookmark points to.
          const title = tidy(e.title), near = [at - 2, at - 1, at, at + 1, at + 2].find(k => blocks[k] && starts[k].page === page && blocks[k].level > 0);
          if (near !== undefined) at = near;
          if (at >= 0) cuts.set(at, cuts.has(at) ? `${cuts.get(at)} · ${title}` : title);
        }
      } catch { /* a bookmark that goes nowhere */ }
      if (depth < 2 && e.items?.length) await visit(e.items as Entry[], depth + 1);
    }
  };
  await visit(outline, 0);
  return cutAt(cuts, blocks);
}

/** Null when a list of chapters leaves most of the book in one of them: something better may be found. */
function cutAt(cuts: ReadonlyMap<number, string>, blocks: Block[]): RawChapter[] | null {
  const list = [...cuts.keys()].sort((a, b) => a - b), text = (from: number, to: number): string[] => blocks.slice(from, to).map(b => b.text), total = wordsIn(blocks.map(b => b.text));
  if (list.length < 2) return null;
  const chapters = list.map((from, i) => ({ title: cuts.get(from)!, paragraphs: text(from, list[i + 1] ?? blocks.length) }));
  if (Math.max(...chapters.map(c => wordsIn(c.paragraphs))) > Math.max(16000, total * 0.5)) return null;
  const first = text(0, list[0]);
  return wordsIn(first) > 900 ? [{ title: '', paragraphs: first }, ...chapters] : chapters;
}

/** «The well ........ 23» */
const ENTRY = /^(.*\p{L}.*?|\d{1,3}|[IVXLC]{1,7})[\s.·•…_-]*[\s.·•…_](\d{1,4})$/u;
const letters = (text: string): string => plain(text).replace(/[^\p{L}\p{N}]+/gu, '');

interface Contents {
  entries: { title: string; number: number }[];
  /** The pages it takes. */
  own: ReadonlySet<number>;
}

/** The contents printed on one of the first pages, or of the last ones. The titles it names are marked in the text. */
function printedContents(pages: { rows: Row[] }[]): Contents {
  const entries: Contents['entries'] = [], own = new Set<number>(), near = Math.max(12, pages.length * 0.1);
  for (const [page, { rows }] of pages.entries()) {
    if (page > near && page < pages.length - near) continue;
    const found = rows.map(r => ENTRY.exec(bare(r.text))), hits = found.filter(Boolean).length, named = rows.slice(0, 3).some(r => /^(?:[ií]ndice|contenidos?|tabla de contenidos?|sumario|(?:table of )?contents)\b/i.test(bare(r.text)));
    const numbers = found.flatMap(m => (m ? [Number(m[2])] : [])), rising = numbers.filter((n, i) => !i || n >= numbers[i - 1]).length;
    if (hits < (named || own.has(page - 1) ? 2 : 5) || hits < rows.length * 0.45 || rising < hits * 0.85) continue;
    own.add(page);
    found.forEach((m, i) => {
      if (!m) return;
      // A long title takes two rows, and only the second one has the number.
      const above = found[i - 1] === null && labelOf(bare(rows[i - 1].text)) && !labelOf(m[1]) ? `${bare(rows[i - 1].text)} ` : '';
      entries.push({ title: `${above}${m[1]}`.replace(/[\s.·•…_]+$/u, ''), number: Number(m[2]) });
    });
  }
  const rows = pages.flatMap((p, page) => (own.has(page) ? [] : p.rows));
  let from = 0;
  for (const { title } of entries) {
    const found = rows.findIndex((r, i) => i >= from && r.text.length < 180 && letters(r.text) === letters(title));
    if (found !== -1) { rows[found].title = true; from = found + 1; }
  }
  return { entries, own };
}

function printed({ entries, own }: Contents, blocks: Block[], starts: { page: number; y: number }[]): RawChapter[] | null {
  if (entries.length < 2) return null;
  // Where the text says each title, always going forwards.
  const at = entries.map(() => -1), shifts = new Map<number, number>();
  let from = 0;
  entries.forEach(({ title, number }, i) => {
    const key = letters(title), label = letters(labelOf(title));
    const found = blocks.findIndex((b, k) => {
      if (k < from || own.has(starts[k].page) || b.text.length > 180) return false;
      const text = letters(b.text);
      return text === key || (Boolean(label) && letters(labelOf(bare(b.text))) === label) || (b.level > 0 && key.length > 5 && (text.startsWith(key) || key.endsWith(text) && text.length > 5));
    });
    if (found === -1) return;
    at[i] = found;
    from = found + 1;
    const shift = starts[found].page - number;
    shifts.set(shift, (shifts.get(shift) ?? 0) + 1);
  });
  // The numbers of the paper are not those of the file, but the difference is always the same.
  const [shift, votes] = [...shifts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const cuts = new Map<number, string>();
  entries.forEach(({ title, number }, i) => {
    let k = at[i];
    const far = k !== -1 && Math.abs(starts[k].page - number - shift) > 1;
    if (votes > 1 && (k === -1 || far)) k = starts.findIndex(s => s.page === number + shift);
    if (k !== -1 && !cuts.has(k)) cuts.set(k, title);
  });
  if (cuts.size < entries.length * 0.7) return null;
  const last = Math.max(...cuts.keys()), after = starts.findIndex((s, k) => k > last && own.has(s.page));
  if (after !== -1) cuts.set(after, 'Índice');
  return cutAt(cuts, blocks);
}

function divide(blocks: Block[]): { list: RawChapter[]; index: IndexSource } {
  // A size used all over the place is not for chapter titles.
  const words = wordsIn(blocks.map(b => b.text));
  for (const deepest of [3, 2, 1]) {
    const chapters = byHeadings(blocks.map(b => (b.level > deepest ? { ...b, level: 0 } : b))), real = chapters.filter(c => wordsIn(c.paragraphs) > 60);
    // Titles that say «Capítulo 2» can be trusted even when the chapters are very short.
    const sure = real.filter(c => labelOf(c.title)).length > real.length * 0.6;
    if (real.length > 1 && words / real.length > (sure ? 60 : 350)) {
      const [first, ...rest] = chapters;
      return { list: first && !first.title && wordsIn(first.paragraphs) < Math.min(900, words * 0.1) ? rest : chapters, index: 'headings' };
    }
  }
  return { list: [{ title: '', paragraphs: blocks.map(b => b.text) }], index: 'none' };
}
