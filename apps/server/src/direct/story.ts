/**
 * The story around a chapter, for a model that would otherwise only see its lines: what happened before, the
 * chapter in full when it is directed in pieces, and what comes after.
 */
import { tokensIn, type Context, type Line, type Scene } from '@nv/core';

/** Where the rest of the book is read from. */
export interface Shelf {
  titles: readonly string[];
  lines(chapter: number): Promise<readonly Line[]>;
  /** Its direction, or nothing if it has none. */
  scenes(chapter: number): Promise<readonly Scene[]>;
}

export interface Story {
  text: string;
  /** Chapters in full that it holds. Fewer than those asked for when they do not fit. */
  sent: Context;
}

/** What is known of the chapters before, however many there are. */
const RECAP = 8_000;

/** The text as it is printed, without the numbers that directing needs. */
function prose(lines: readonly Line[]): string {
  let text = '';
  for (const { kind, text: words, same } of lines) text += kind === 'b' ? '\n***' : `${same ? ' ' : '\n'}${kind === 'd' ? '—' : ''}${words}`;
  return text.trim();
}

/** What happened in a chapter: what whoever directed it wrote down or, in those from before, the titles of its scenes. */
function recap(scenes: readonly Scene[]): string {
  const told = scenes.flatMap(scene => scene.story ?? []).join(' ');
  if (told) return told;
  return scenes.map(({ title, place, cast }) => `${title} (${[place, ...cast.map(c => c.who)].filter(Boolean).join(', ')})`).join('; ').slice(0, 700);
}

/** `whole`: the chapter itself goes in several pieces, and each one has to know the others. `room` is in tokens. */
export async function tellStory(shelf: Shelf, chapter: number, context: Context, whole: boolean, room: number): Promise<Story> {
  const head = (n: number, words: string): string => `CHAPTER ${n + 1}${shelf.titles[n] ? ` (${shelf.titles[n]})` : ''}, ${words}`;
  const before: string[] = [], after: string[] = [], recaps: string[] = [];
  const last = shelf.titles.length - 1, wanted: Context = { before: Math.min(context.before, chapter), after: Math.min(context.after, last - chapter) };
  let left = room, own = '';
  const fits = (text: string): boolean => {
    const size = tokensIn(text);
    if (size > left) return false;
    left -= size;
    return true;
  };

  if (whole) {
    const text = `${head(chapter, 'the one you are directing, in full')}\n${prose(await shelf.lines(chapter))}`;
    if (fits(text)) own = text;
  }
  // Something is always kept for what happened further back.
  const back = wanted.before < chapter ? Math.min(RECAP, left * 0.15) : 0;
  left -= back;
  // The nearest ones first, from both sides. The first one that does not fit closes its side.
  for (let i = 1, past = true, future = true; past || future; i++) {
    if ((past &&= i <= wanted.before)) {
      const text = `${head(chapter - i, 'before this one, in full')}\n${prose(await shelf.lines(chapter - i))}`;
      if ((past = fits(text))) before.unshift(text);
    }
    if ((future &&= i <= wanted.after)) {
      const text = `${head(chapter + i, 'after this one, in full')}\n${prose(await shelf.lines(chapter + i))}`;
      if ((future = fits(text))) after.push(text);
    }
  }
  left = Math.min(RECAP, left + back);
  for (let n = chapter - before.length - 1; n >= 0; n--) {
    const said = recap(await shelf.scenes(n));
    if (!said) continue;
    const text = `Chapter ${n + 1}${shelf.titles[n] ? ` (${shelf.titles[n]})` : ''}: ${said}`;
    if (!fits(text)) break;
    recaps.unshift(text);
  }

  const parts = [recaps.length ? `WHAT HAPPENED BEFORE, in short\n${recaps.join('\n')}` : '', ...before, own, ...after].filter(Boolean);
  return {
    text: parts.length ? [
      'STORY\nBackground, so that you know who everyone is, what is at stake and what each line really means. Use it to tell who speaks, who is there, where they are and how they feel. Direct none of it: only the numbered lines under TEXT. Do not reveal in titles or looks what has not happened yet.',
      ...parts, 'END OF THE STORY',
    ].join('\n\n') : '',
    sent: { before: before.length, after: after.length },
  };
}
