/** Text to phonemes, with eSpeak NG compiled to WebAssembly. */
import ESpeakNg from 'espeak-ng';

/** Read out loud, an abbreviation is the word it stands for. */
const SPOKEN: Record<string, [pattern: RegExp, word: string][]> = {
  es: [
    [/\bSr\.(?=\s)/g, 'señor'], [/\bSra\.(?=\s)/g, 'señora'], [/\bSrta\.(?=\s)/g, 'señorita'], [/\bDr\.(?=\s)/g, 'doctor'], [/\bDra\.(?=\s)/g, 'doctora'], [/\bD\.(?=\s\p{Lu})/gu, 'don'],
    [/\bUds?\.(?=\s)/g, 'usted'], [/\bVds?\.(?=\s)/g, 'usted'], [/\bSto\.(?=\s)/g, 'santo'], [/\bSta\.(?=\s)/g, 'santa'], [/\betc\./g, 'etcétera.'], [/\bn\.º\s?/g, 'número '], [/\bpág\.(?=\s)/g, 'página'],
  ],
  en: [
    [/\bMr\.(?=\s)/g, 'mister'], [/\bMrs\.(?=\s)/g, 'missis'], [/\bMs\.(?=\s)/g, 'miss'], [/\bDr\.(?=\s)/g, 'doctor'], [/\bSt\.(?=\s\p{Lu})/gu, 'saint'], [/\bProf\.(?=\s)/g, 'professor'],
    [/\bCapt\.(?=\s)/g, 'captain'], [/\bLt\.(?=\s)/g, 'lieutenant'], [/\betc\./g, 'etcetera.'], [/\bvs\.(?=\s)/g, 'versus'],
  ],
};

export interface Clause {
  text: string;
  /** Punctuation the voice model understands: it shapes the melody. */
  mark: ',' | '.' | '?' | '!' | ';' | ':';
}

/** Splits a caption into sentences, and those into clauses. */
export function sentences(text: string, language: string): Clause[][] {
  let clean = text.normalize('NFC').replace(/[\u0001\u0002*_]/g, '');
  for (const [pattern, word] of SPOKEN[language.slice(0, 2)] ?? []) clean = clean.replace(pattern, word);
  const result: Clause[][] = [];
  let current: Clause[] = [];
  // Marks inside numbers (3,5 or 1.000 or 10:30) are not pauses.
  for (const piece of clean.matchAll(/((?:[^.,;:!?…—–()«»“”"\n]|[.,:](?=\d))+)([.,;:!?…—–()«»“”"\n]*)/g)) {
    const words = piece[1].replace(/^[\s¿¡'’-]+|[\s-]+$/g, '');
    const marks = piece[2];
    const ending = marks.includes('?') ? '?' : marks.includes('!') ? '!' : /[.…\n]/.test(marks) ? '.' : null;
    if (/[\p{L}\p{N}]/u.test(words)) current.push({ text: words, mark: ending ?? (marks.includes(';') ? ';' : marks.includes(':') ? ':' : ',') });
    else if (ending && current.length) current[current.length - 1].mark = ending;
    if (ending && current.length) {
      result.push(current);
      current = [];
    }
  }
  if (current.length) {
    current[current.length - 1].mark = '.';
    result.push(current);
  }
  return result;
}

async function espeak(lines: readonly string[], voice: string): Promise<string[]> {
  const module = await ESpeakNg({
    arguments: ['--phonout', 'out', '-q', '-b', '1', '--ipa', '-v', voice, '-f', 'in.txt'],
    preRun: [m => m.FS.writeFile('in.txt', `${lines.join('\n\n')}\n`)],
    print: () => undefined,
    printErr: () => undefined,
  });
  return module.FS.readFile('out', { encoding: 'utf8' }).split('\n').map(row => row.trim()).filter(Boolean);
}

/** One phoneme string per clause, in the same order. */
export async function phonemize(clauses: readonly string[], voice: string): Promise<string[]> {
  if (!clauses.length) return [];
  const rows = await espeak(clauses, voice);
  if (rows.length === clauses.length) return rows;
  if (clauses.length === 1) return [rows.join(' ')];
  // Something in there reads as two clauses; halving finds it without starting the engine for each one.
  const middle = clauses.length >> 1;
  return [...(await phonemize(clauses.slice(0, middle), voice)), ...(await phonemize(clauses.slice(middle), voice))];
}
