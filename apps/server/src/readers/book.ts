/** What every reader produces, and the decisions they share. */
import { countWords, isBreak, ITALIC_OFF, ITALIC_ON, plain, type IndexSource } from '@nv/core';

export interface RawChapter {
  title: string;
  /** Paragraphs in order. Italics are marked with ITALIC_ON / ITALIC_OFF. */
  paragraphs: string[];
}

export interface RawBook {
  title: string;
  author: string;
  language: string;
  cover?: { type: string; bytes: Uint8Array };
  chapters: RawChapter[];
  /** Where those chapters came from. */
  index: IndexSource;
  /** The whole file in order, with what the chapters left out: another index can be made from it. */
  blocks: Block[];
}

/** A piece of text on its way to a chapter. `level` > 0 marks headings. */
export interface Block {
  text: string;
  level: number;
}

export class UnreadableBook extends Error {}

const NUMERAL = '(?:\\d{1,4}|[ivxlcdm]{1,8}|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|first|second|third|fourth|fifth)';
const LABEL = `(?:cap[ií]tulo|cap\\.?|chapter|ch\\.|chapitre|kapitel|capitolo|cap[ií]tol|parte?|partie|teil|libro|livro|livre|book|volumen?|vol\\.?|acto?|arco|arc|episodio|episode|secci[oó]n)\\s+${NUMERAL}(?:[\\s\\-.]+${NUMERAL})*`;
const NAMED = new RegExp(`^${LABEL}\\b`, 'iu');
const ANNOUNCED = new RegExp(`^(${LABEL})\\s*(?:[-–—:.·|]|$)`, 'iu');
const ALONE = /^(?:pr[oó]log[oou]e?|prologue|prolog|ep[ií]log[oou]e?|epilogue|epilog|interludio|interlude|intermezzo|introducci[oó]n|introduction|pref[aá]cio|prefacio|preface|foreword|afterword|ep[ií]grafe|side story|extra|coda|final|第.{1,8}[章回節话話])\b/iu;

/** Whether a short line reads like the title of a chapter. */
export const soundsLikeTitle = (text: string): boolean => text.length < 110 && (NAMED.test(text) || ALONE.test(text));

/** The "Chapter 12" of "Chapter 12: The well", if the text starts by announcing itself like that. */
export const labelOf = (text: string): string => ANNOUNCED.exec(text)?.[1] ?? '';

/** "Chapter 8 - The well Chapter 8: The well" says it twice. */
export function undouble(title: string): string {
  const label = labelOf(title), again = label ? title.toLowerCase().indexOf(label.toLowerCase(), label.length) : -1;
  return (again > 0 ? title.slice(0, again) : title).replace(/[\s\-–—:|·]+$/u, '').replace(new RegExp(`^(${LABEL})\\s*[-–—|]\\s*`, 'iu'), '$1: ');
}

const BACK_MATTER = /^(?:portada|cubierta|cover|title ?page|half ?title|copyright|cr[eé]ditos|derechos|legal|[ií]ndice(?: de contenidos?)?|contenidos?|tabla de contenidos?|table of contents|contents|toc|sumario|sommaire|dedicatoria|dedication|agradecimientos|acknowledge?ments|remerciements|sobre (?:el|la) autora?|acerca del? autora?|about the authors?|also by .*|otros libros .*|del mismo autor.*|otras obras.*|notas?(?: del? (?:editor|traductor[a]?))?|notes?|footnotes|bibliograf[ií]a|bibliography|glosario|glossary|colof[oó]n|colophon|sinopsis|synopsis|contraportada|back cover|newsletter|preview|avance|landmarks?|p[aá]gina de t[ií]tulo|informaci[oó]n .*|maqueta\w*|start|inicio|the (?:full )?project gutenberg.*)\.?$/iu;

export const isBackMatter = (title: string): boolean => BACK_MATTER.test(title.replace(/[\u0001\u0002]/g, '').trim());

/** Spaces, soft hyphens, ligatures and controls that only made sense on the page. */
export const tidy = (text: string): string =>
  text
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[\ufb00-\ufb06]/g, c => c.normalize('NFKC'))
    .replace(/[\s\u00a0\u2000-\u200a\u202f\u3000]+/g, ' ')
    .replace(new RegExp(`${ITALIC_ON}(\\s*)${ITALIC_OFF}`, 'g'), '$1')
    .replace(new RegExp(`${ITALIC_OFF}(\\s*)${ITALIC_ON}`, 'g'), '$1')
    .trim();

export const bare = (text: string): string => text.replace(/[\u0001\u0002]/g, '').trim();

/** "CAPÍTULO PRIMERO" shouts: titles are stored in sentence case. */
export function calm(title: string): string {
  const text = bare(title).replace(/\s+/g, ' ').replace(/[\s.:–—-]+$/u, '');
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length < 4 || letters !== letters.toLocaleUpperCase()) return text;
  return text.split(' ').map((w, i) => (/^[IVXLCDM]+[.:]?$/.test(w) ? w : i === 0 || /[.:—–]$/.test(text.split(' ')[i - 1]) ? w[0] + w.slice(1).toLocaleLowerCase() : w.toLocaleLowerCase())).join(' ');
}

const COMMON: Record<string, string[]> = {
  es: ['que', 'de', 'la', 'el', 'en', 'los', 'una', 'por', 'con', 'para', 'había', 'pero', 'como', 'más', 'su', 'lo', 'del', 'las', 'no', 'se'],
  en: ['the', 'and', 'of', 'to', 'was', 'he', 'she', 'in', 'that', 'it', 'his', 'her', 'with', 'had', 'you', 'for', 'but', 'not', 'at', 'on'],
  fr: ['le', 'les', 'des', 'et', 'une', 'dans', 'il', 'elle', 'était', 'que', 'pas', 'pour', 'sur', 'avait', 'vous', 'du', 'est', 'qui', 'ne', 'je'],
  pt: ['não', 'uma', 'que', 'os', 'para', 'com', 'ele', 'ela', 'mais', 'do', 'da', 'em', 'um', 'por', 'como', 'mas', 'foi', 'seu', 'sua', 'ao'],
  it: ['che', 'il', 'di', 'non', 'una', 'gli', 'della', 'per', 'era', 'con', 'più', 'sono', 'nel', 'lo', 'si', 'del', 'come', 'ma', 'le', 'aveva'],
  de: ['und', 'der', 'die', 'das', 'nicht', 'ich', 'sie', 'ein', 'war', 'mit', 'auf', 'den', 'es', 'dem', 'von', 'zu', 'sich', 'hatte', 'eine', 'er'],
};

export function guessLanguage(sample: string): string {
  const counts = new Map<string, number>();
  for (const w of sample.toLowerCase().match(/\p{L}+/gu) ?? []) counts.set(w, (counts.get(w) ?? 0) + 1);
  let best = 'en', top = 0;
  for (const [code, list] of Object.entries(COMMON)) {
    const score = list.reduce((sum, w) => sum + (counts.get(w) ?? 0), 0);
    if (score > top) { top = score; best = code; }
  }
  return best;
}

export const wordsIn = (paragraphs: readonly string[]): number => paragraphs.reduce((n, p) => n + countWords(p), 0);

const LONGEST = 9000;

/** Nobody wants a chapter of three hours: very long ones are cut into pieces of about the same length. */
export function portions<T>(items: readonly T[], words: (item: T) => number): T[][] {
  const total = items.reduce((n, item) => n + words(item), 0);
  if (total <= LONGEST * 1.4) return [[...items]];
  const pieces = Math.ceil(total / LONGEST), size = total / pieces, out: T[][] = [[]];
  let count = 0;
  for (const item of items) {
    if (count >= size && out.length < pieces) { out.push([]); count = 0; }
    out[out.length - 1].push(item);
    count += words(item);
  }
  return out;
}

export const partWord = (language: string): string => (language === 'es' || language === 'pt' ? 'Parte' : language === 'fr' ? 'Partie' : language === 'de' ? 'Teil' : 'Part');
/** With fewer words than this, a page may be a dedication, a title or a line of the contents. Or a very short chapter. */
const SLIGHT = 12;

const sameTitle = (a: string, b: string): boolean => plain(labelOf(a) || a) === plain(labelOf(b) || b);

/** Last pass, the same for every format: drops the furniture of the book and gives every chapter a sensible size and title. */
export function polish(chapters: RawChapter[], language: string): RawChapter[] {
  const part = partWord(language);
  const pages = chapters.map(chapter => {
    const title = undouble(calm(chapter.title));
    const paragraphs = chapter.paragraphs.map(tidy).filter(p => p && (/[\p{L}\p{N}]/u.test(p) || isBreak(p)));
    // The title often comes again as the first paragraph.
    while (paragraphs.length && title && echoes(title, bare(paragraphs[0]))) paragraphs.shift();
    return { title, paragraphs, words: wordsIn(paragraphs) };
  }).filter(({ title, words }) => words >= 2500 || !isBackMatter(title));
  const full = pages.filter(p => p.words >= SLIGHT), first = pages.indexOf(full[0]), last = pages.indexOf(full[full.length - 1]);
  // A book of tiny pages is a single chapter.
  if (!full.length) return pages.some(p => p.words) ? [{ title: pages.find(p => p.title)?.title || `${part} 1`, paragraphs: pages.flatMap(p => p.paragraphs) }] : [];
  const out: RawChapter[] = [];
  let pending = '', carried: string[] = [];
  pages.forEach((page, index) => {
    const { title } = page;
    if (page.words < SLIGHT) {
      const inside = index > first && index < last;
      // Before and after the story, the contents repeat the title of every chapter.
      if (!inside && title && full.some(p => sameTitle(p.title, title))) return;
      if (!page.words || BIGGER.test(title)) {
        // A page that only says "Part One" gives its name to what follows, and its quotation too.
        if (!soundsLikeTitle(title) || index === pages.length - 1) return;
        const quotation = page.paragraphs.findIndex(p => countWords(p) > 4 || /[.!?…»”"]$/.test(bare(p)));
        pending = title;
        if (quotation !== -1) carried.push(...page.paragraphs.slice(quotation));
        return;
      }
      if (!soundsLikeTitle(title)) {
        // Dedications come before the story and thanks after it. In between, not a word is lost.
        if (inside) out[out.length - 1].paragraphs.push(...(title ? [title] : []), ...page.paragraphs);
        return;
      }
    }
    const pieces = portions([...carried, ...page.paragraphs], countWords);
    // Two chapters are never one inside the other.
    const under = pending && !sameTitle(pending, title) && (BIGGER.test(pending) || !labelOf(pending) || !labelOf(title));
    const name = under ? [pending, title].filter(Boolean).join(' · ') : title;
    pending = '';
    carried = [];
    pieces.forEach((paragraphs, i) => out.push({ title: pieces.length > 1 ? `${name || part} (${i + 1})` : name, paragraphs }));
  });
  // Without anything better, chapters are numbered.
  return out.map((c, i) => ({ ...c, title: (c.title || `${part} ${i + 1}`).slice(0, 140) }));
}

/** Whether a paragraph only says the title of its chapter again, or a piece of it. */
export function echoes(title: string, first: string): boolean {
  if (!first || first.length > title.length + 6) return false;
  const a = plain(title).replace(/[^a-z0-9]+/g, ''), b = plain(first).replace(/[^a-z0-9]+/g, '');
  return b.length > 0 && (a === b || (a.includes(b) && (b.length > 3 || soundsLikeTitle(first) || /^\d+$/.test(b))));
}

const BIGGER = /^(?:parte?|partie|teil|libro|livro|livre|book|volumen?|vol\.?|arco?|acto?)\s/iu;

/** Books that say "Chapter 7" mean it, whatever size they print it in. */
function trustLabels(blocks: readonly Block[]): readonly Block[] {
  const announced = blocks.filter(b => b.level > 0 && labelOf(bare(b.text)) && !BIGGER.test(b.text));
  if (announced.length < 3) return blocks;
  return blocks.map(b => { if (!b.level) return b; const text = bare(b.text); return { ...b, level: labelOf(text) ? (BIGGER.test(text) ? 1 : 2) : soundsLikeTitle(text) ? 2 : 7 }; });
}

/** Groups blocks under their headings. */
export function byHeadings(source: readonly Block[]): RawChapter[] {
  const blocks = trustLabels(source), heads = blocks.filter(b => b.level > 0 && b.level < 7);
  // The level that repeats is the chapter; bigger ones are parts, smaller ones are inside.
  const levels = [...new Set(heads.map(h => h.level))].sort((a, b) => a - b);
  const total = blocks.reduce((n, b) => n + countWords(b.text), 0);
  let level = levels.at(-1) ?? 0;
  for (const l of levels) {
    const n = heads.filter(h => h.level <= l).length;
    if (n >= 2 && total / n < LONGEST) { level = l; break; }
  }
  const chapters: RawChapter[] = [{ title: '', paragraphs: [] }];
  let fresh = false;
  for (const block of blocks) {
    const current = chapters[chapters.length - 1];
    if (block.level > 0 && block.level <= level) {
      // "Chapter 3" followed by "The well" is a single title.
      if (fresh && current.title.length + block.text.length < 120 && !(labelOf(current.title) && labelOf(block.text) && !BIGGER.test(current.title) && undouble(current.title) !== undouble(block.text))) current.title = `${current.title}${/[.:!?…]$/.test(current.title) ? ' ' : ': '}${bare(block.text)}`;
      else chapters.push({ title: bare(block.text), paragraphs: [] });
      fresh = true;
    } else {
      current.paragraphs.push(block.text);
      fresh = false;
    }
  }
  return chapters.filter(c => c.title || c.paragraphs.length);
}
