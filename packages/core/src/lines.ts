/**
 * Turns paragraphs into lines: the unit that gets one caption and one voice.
 *
 * This is deterministic on purpose. The model never copies text back to us, it
 * only refers to line numbers, so no sentence of the novel can be lost,
 * paraphrased or invented along the way, and reading costs very few tokens.
 */
import type { Line, LineKind } from './schema.ts';

/** Marks around italics, inserted by the book readers. */
export const ITALIC_ON = '\u0001';
export const ITALIC_OFF = '\u0002';
const ITALICS = /[\u0001\u0002]/g;

const TARGET = 230;
const LIMIT = 330;

const DASH = /[—–―]/;
const OPENERS: Record<string, string> = { '“': '”', '«': '»', '„': '”', '「': '」', '『': '』', '"': '"', '‘': '’' };

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Scene separators: `* * *`, `---`, `⁂`, `~`, and similar. */
export const isBreak = (paragraph: string): boolean => {
  const text = paragraph.replace(ITALICS, '').trim();
  return text.length > 0 && text.length < 24 && /^[\s*·•#~_=\-—–⁂❖◆◇★☆✦✧○●▪■□.]+$/.test(text) && !/^[.…]+$/.test(text);
};

export function toLines(paragraphs: readonly string[]): Line[] {
  const lines: Line[] = [];
  let openQuote = false;
  for (const raw of paragraphs) {
    const paragraph = raw.replace(/[ \t\r\n\u00a0]+/g, ' ').trim();
    if (!paragraph) continue;
    if (isBreak(paragraph)) {
      if (lines.length && lines[lines.length - 1].kind !== 'b') lines.push({ kind: 'b', text: '' });
      openQuote = false;
      continue;
    }
    const italic = wholeItalic(paragraph);
    const clean = paragraph.replace(ITALICS, '').trim();
    if (!clean) continue;
    let pieces: Line[], same = false;
    if (/^\s*(?:[—–―]|-{1,2}\s?(?=[\p{Lu}¿¡«“"]))/u.test(clean)) {
      pieces = splitDashes(clean);
      openQuote = false;
    } else {
      const quoted = splitQuotes(clean, openQuote);
      pieces = quoted.lines;
      same = openQuote && pieces[0]?.kind === 'd';
      openQuote = quoted.open;
    }
    reflect(pieces);
    for (const piece of pieces) {
      const kind: LineKind = italic && piece.kind === 'n' ? 't' : piece.kind;
      for (const text of chunk(piece.text)) same = push(lines, kind, text, same) || same;
    }
  }
  while (lines.length && lines[lines.length - 1].kind === 'b') lines.pop();
  return lines;
}

const THINKING = /^(?:pens(?:ó|é|aba|aban|aron)|se dijo|reflexion(?:ó|aba)|medit(?:ó|aba)|(?:he |she |i |they )?(?:thought|wondered|mused|reflected))(?!\p{L})/iu;

/** `«No puede ser», pensó Ana.` is not said aloud. The comma stays with the quotation marks that we take away. */
function reflect(pieces: Line[]): void {
  let thinking = false;
  pieces.forEach((piece, i) => {
    if (piece.kind === 'n') {
      if (pieces[i - 1] && pieces[i - 1].kind !== 'n') piece.text = piece.text.replace(/^[,;:.\s]+(?=\p{L})/u, '');
      return;
    }
    const next = pieces[i + 1];
    thinking ||= next?.kind === 'n' && THINKING.test(next.text.replace(/^[,;\s]+/, ''));
    if (thinking) piece.kind = 't';
  });
}

function push(lines: Line[], kind: LineKind, text: string, same: boolean): boolean {
  const clean = text.trim();
  if (!/[\p{L}\p{N}]/u.test(clean)) {
    // Loose punctuation belongs to whatever came before it.
    const last = lines[lines.length - 1];
    if (last && last.kind !== 'b' && clean && clean.length < 4) last.text += clean;
    return false;
  }
  lines.push(same ? { kind, text: clean, same } : { kind, text: clean });
  return true;
}

/** A paragraph fully in italics is a thought, a letter or a voice from elsewhere. */
function wholeItalic(paragraph: string): boolean {
  if (!paragraph.includes(ITALIC_ON)) return false;
  const outside = paragraph.replace(/\u0001[^\u0002]*\u0002?/g, '').replace(/[\s.,;:!?…"“”«»()—-]/g, '');
  return outside.length === 0 && words(paragraph) >= 3;
}

/** Spanish and French dialogue: `—Hola —dijo Ana—. ¿Vienes?` */
function splitDashes(paragraph: string): Line[] {
  const body = paragraph.replace(/^\s*(?:[—–―]|-{1,2})\s*/, '');
  const pieces = body.split(DASH);
  const lines: Line[] = [];
  let speaking = true;
  for (const piece of pieces) {
    let text = piece;
    if (lines.length) {
      // `—dijo Ana—. ¿Vienes?`: the full stop closes the previous piece.
      const lead = /^\s*([.,;:…!?]+)(\s|$)/.exec(text);
      if (lead) {
        const last = lines[lines.length - 1];
        if (!/[.,;:…!?]$/.test(last.text)) last.text += lead[1];
        text = text.slice(lead[0].length);
      }
    }
    text = text.trim();
    if (text) lines.push({ kind: speaking ? 'd' : 'n', text });
    speaking = !speaking;
  }
  return lines;
}

/** Quoted dialogue: `“Hello,” said Ann. “Are you coming?”` */
function splitQuotes(paragraph: string, continuing: boolean): { lines: Line[]; open: boolean } {
  const lines: Line[] = [];
  let buffer = '';
  let closer: string | null = null;
  let depth = 0;
  let start = 0;
  const flush = (kind: LineKind): void => {
    const text = buffer.trim();
    if (text) lines.push({ kind, text });
    buffer = '';
  };

  for (let i = 0; i < paragraph.length; i++) {
    const c = paragraph[i];
    if (closer === null) {
      const expected = OPENERS[c];
      const boundary = i === 0 || /[\s([—–\-:]/.test(paragraph[i - 1]);
      const opens = expected !== undefined && (c === '"' ? boundary || buffer.trim() === '' : c === '‘' ? boundary && closesAsSpeech(paragraph, i) : true);
      if (opens) {
        // A quoted word inside a sentence (“the so-called ‘king’”) stays in the narration.
        const end = matching(paragraph, i, c, expected);
        const inner = end === -1 ? paragraph.slice(i + 1) : paragraph.slice(i + 1, end);
        if (isSpeech(inner, paragraph, i, end)) {
          flush('n');
          closer = expected;
          depth = 1;
          start = i;
          continue;
        }
        if (end !== -1) {
          buffer += paragraph.slice(i, end + 1);
          i = end;
          continue;
        }
      }
      buffer += c;
      continue;
    }
    if (c === closer) {
      depth--;
      if (depth === 0) {
        flush('d');
        closer = null;
        continue;
      }
    } else if (OPENERS[c] === closer && c !== closer && i > start) {
      depth++;
    }
    buffer += c;
  }
  const open = closer !== null;
  flush(open ? 'd' : 'n');
  // A speech that runs over several paragraphs only closes in the last one.
  if (continuing && lines.length && lines[0].kind === 'n' && /^[“"«]/.test(paragraph)) lines[0].kind = 'd';
  return { lines, open };
}

function matching(text: string, from: number, open: string, close: string): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === open && open !== close) depth++;
    else if (text[i] === close && (i > from || open !== close)) {
      if (close === '’' && !/[\s.,;:!?)—–]|$/.test(text.slice(i + 1, i + 2))) continue;
      depth--;
      if (depth <= 0) return i;
    }
  }
  return -1;
}

const closesAsSpeech = (text: string, from: number): boolean => {
  const end = matching(text, from, '‘', '’');
  return end !== -1 && /[.,!?…—]$/.test(text.slice(from + 1, end));
};

function isSpeech(inner: string, paragraph: string, from: number, end: number): boolean {
  const text = inner.trim();
  if (!text) return false;
  if (from === 0) return true;
  if (/[.,!?…—:;]$/.test(text)) return true;
  if (words(text) >= 5) return true;
  const before = paragraph.slice(0, from).trimEnd();
  if (/[:,]$/.test(before)) return true;
  return end === -1;
}

/** Splits long passages at sentence ends so that captions stay readable. */
export function chunk(text: string): string[] {
  if (text.length <= LIMIT) return [text];
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["”»’')\]]*\s*|$)/g) ?? [text];
  const result: string[] = [];
  let current = '';
  for (const sentence of sentences.flatMap(splitLong)) {
    // Do not cut after abbreviations ("Sr.", "Dr.") or single initials.
    const glued = /(?:^|\s)(?:\p{Lu}|Sr|Sra|Dr|Dra|Mr|Mrs|Ms|St|Sto|Sta|Ud|Uds|etc|vs)\.\s*$/u.test(current);
    if (current && !glued && current.length + sentence.length > TARGET) {
      result.push(current.trim());
      current = '';
    }
    current += sentence;
  }
  if (current.trim()) result.push(current.trim());
  return result;
}

function splitLong(sentence: string): string[] {
  if (sentence.length <= LIMIT) return [sentence];
  const middle = sentence.length / 2;
  let cut = -1;
  for (const pattern of [/[;:]\s/g, /,\s/g, /\s/g]) {
    let best = Infinity;
    for (const match of sentence.matchAll(pattern)) {
      const at = match.index + match[0].length;
      const distance = Math.abs(at - middle);
      if (distance < best && at > 60 && sentence.length - at > 60) {
        best = distance;
        cut = at;
      }
    }
    if (cut !== -1 && best < sentence.length * 0.35) break;
  }
  if (cut === -1) return [sentence];
  return [...splitLong(sentence.slice(0, cut)), ...splitLong(sentence.slice(cut))];
}

export const countWords = words;
