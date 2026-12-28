/** Reads a book with a model and turns its answers into scenes. */
import {
  BookSurvey, ChapterDirection, guessNames, improviseDirection, improviseSurvey, mainCulture, rng, toScenes, type Act, type Bible, type Line, type Scene, type Shape, type Usage,
} from '@nv/core';
import { ModelError, type Model } from '../ai/index.ts';
import { adopt, fillGaps, fromSurvey } from './bible.ts';
import { chapterPrompt, chapterSystem, surveyPrompt, surveySystem, type BookCard } from './prompts.ts';

export interface Watcher {
  signal?: AbortSignal;
  /** 0..1 */
  onProgress?: (fraction: number) => void;
  onUsage?: (usage: Usage) => void;
  /** Something went wrong but the work goes on. */
  onNotice?: (message: string) => void;
}

const isSpanish = (language: string): boolean => !language || language.startsWith('es');

/** Asks twice when the answer makes no sense; other troubles are left to the caller. */
export async function insist<T>(model: Model, question: { system: string; prompt: string; shape: Shape<T>; name: string; expected: number }, watcher: Watcher, usable: (value: T) => boolean): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = await model.ask({
        ...question, signal: watcher.signal,
        onText: characters => watcher.onProgress?.(Math.min(0.96, characters / question.expected)),
      });
      watcher.onUsage?.(answer.usage);
      if (usable(answer.value)) return answer.value;
      throw new ModelError('answer', 'La IA respondió sin contenido.');
    } catch (error) {
      if (error instanceof ModelError && error.usage) watcher.onUsage?.(error.usage);
      if (attempt > 0 || !(error instanceof ModelError) || error.trouble !== 'answer') throw error;
    }
  }
}

/* ------------------------------------------------------------------ */
/* The whole book                                                      */
/* ------------------------------------------------------------------ */

/** The opening in full and a taste of what comes later, within a budget of characters. */
export function sampleBook(chapters: readonly (readonly Line[])[], budget: number): string {
  const read = (lines: readonly Line[], from: number, room: number): string => {
    const taken: string[] = [];
    for (let i = from, size = 0; i < lines.length && size < room; i++) {
      if (lines[i].kind === 'b') continue;
      taken.push(lines[i].kind === 'd' ? `— ${lines[i].text}` : lines[i].text);
      size += lines[i].text.length;
    }
    return taken.join('\n');
  };
  const parts: string[] = [];
  let room = budget * 0.5;
  let next = 0;
  for (; next < chapters.length && room > 400; next++) {
    const text = read(chapters[next], 0, room);
    parts.push(`[chapter ${next + 1}]\n${text}`);
    room -= text.length;
  }
  const rest = chapters.length - next;
  const tastes = Math.min(rest, 14);
  for (let i = 0; i < tastes; i++) {
    const at = next + Math.floor((i * rest) / tastes);
    const lines = chapters[at];
    parts.push(`[from chapter ${at + 1}]\n${read(lines, Math.floor(lines.length * (0.1 + 0.6 * rng(at)())), (budget * 0.5) / tastes)}`);
  }
  return parts.join('\n\n');
}

export async function surveyBook(book: BookCard, titles: readonly string[], chapters: readonly (readonly Line[])[], model: Model | null, watcher: Watcher = {}): Promise<Bible> {
  const flat = chapters.flat();
  const improvised = (): Bible => fromSurvey(improviseSurvey(flat.slice(0, 1200), book.title, isSpanish(book.language)));
  if (!model) return improvised();
  try {
    const survey = await insist(model, {
      system: surveySystem(model.small),
      prompt: surveyPrompt(book, sampleBook(chapters, model.small ? 8_000 : 48_000), titles, guessNames(flat.slice(0, 9000)).slice(0, 24)),
      shape: BookSurvey, name: 'book_survey', expected: model.small ? 6_000 : 14_000,
    }, watcher, value => value.characters.length + value.places.length > 0);
    return fromSurvey(survey);
  } catch (error) {
    if (!(error instanceof ModelError) || error.trouble === 'setup') throw error;
    watcher.onNotice?.(`El estilo del libro se decidió sin IA. ${error.message}`);
    return improvised();
  }
}

/* ------------------------------------------------------------------ */
/* One chapter                                                         */
/* ------------------------------------------------------------------ */

/** Cuts a chapter into stretches of about the same length, preferably where the book itself pauses. */
export function stretches(lines: readonly Line[], size: number): [start: number, end: number][] {
  const result: [number, number][] = [];
  let left = lines.reduce((sum, line) => sum + line.text.length, 0);
  let start = 0;
  let length = 0;
  // A short tail directed on its own would lack context, so what is left is always shared out evenly.
  for (let pieces = Math.max(1, Math.round(left / size)), i = 0; pieces > 1 && i < lines.length - 1; i++) {
    length += lines[i].text.length;
    const next = lines[i + 1];
    const pause = next.kind === 'b' ? 0.7 : next.kind === 'n' && lines[i].kind !== 'd' ? 0.95 : 1.15;
    if (length < (left / pieces) * pause) continue;
    result.push([start, i + 1]);
    start = i + 1;
    left -= length;
    length = 0;
    pieces--;
  }
  if (start < lines.length) result.push([start, lines.length]);
  return result;
}

const LONGEST = 140;

/** When a stretch ends in the middle of a scene, the next one picks it up instead of cutting. */
export function join(scenes: Scene[], next: Scene[]): Scene[] {
  const last = scenes[scenes.length - 1];
  const first = next[0];
  const same = last && first && last.place === first.place && last.time === first.time && last.register === first.register;
  if (!same || last.beats.length + first.beats.length > LONGEST) return [...scenes, ...next];
  const opening = first.beats[0];
  const changes: Act[] = [];
  for (const entry of first.cast) {
    if (last.cast.some(c => c.who === entry.who)) changes.push({ who: entry.who, pose: entry.pose, feel: entry.feel, at: undefined, held: entry.held });
    else last.cast.push({ ...entry, at: last.cast.some(c => c.at === entry.at) ? 'back-right' : entry.at });
  }
  opening.acts = [...changes.filter(change => !opening.acts.some(act => act.who === change.who)), ...opening.acts].slice(0, 6);
  if (opening.shot === 'establishing') opening.shot = 'wide';
  last.beats.push(...first.beats);
  for (const prop of first.props) if (last.props.length < 6 && !last.props.some(p => p.item === prop.item)) last.props.push(prop);
  const joined = [...scenes, ...next.slice(1)];
  joined.forEach((scene, i) => {
    scene.index = i;
    scene.id = `c${scene.chapter + 1}s${i + 1}`;
  });
  return joined;
}

export interface ChapterJob {
  book: BookCard;
  chapter: number;
  title: string;
  lines: readonly Line[];
  /** Grows while the chapter is read. */
  bible: Bible;
  previous: Scene | null;
  model: Model | null;
}

/** `onScenes` receives everything directed so far, so a reader can start watching before the chapter is finished. */
export async function directChapter(job: ChapterJob, watcher: Watcher & { onScenes?: (scenes: Scene[]) => void } = {}): Promise<Scene[]> {
  const { book, chapter, lines, bible, model } = job;
  const spanish = isSpanish(book.language);
  const pieces = stretches(lines, model ? (model.small ? 4_200 : 12_000) : 1_000_000);
  let scenes: Scene[] = [];
  for (const [i, [start, end]] of pieces.entries()) {
    watcher.signal?.throwIfAborted();
    const inner: Watcher = { ...watcher, onProgress: fraction => watcher.onProgress?.((i + fraction) / pieces.length) };
    const improvise = (): ChapterDirection => improviseDirection(lines, start, end, bible, mainCulture(bible, lines.slice(start, end).map(l => l.text).join(' ')), spanish);
    let direction: ChapterDirection;
    if (model) {
      try {
        direction = await insist(model, {
          system: chapterSystem(model.small),
          prompt: chapterPrompt({ book, chapterTitle: job.title, part: i + 1, parts: pieces.length, lines, start, end, bible, previous: scenes[scenes.length - 1] ?? job.previous }),
          shape: ChapterDirection, name: 'chapter_direction', expected: lines.slice(start, end).reduce((sum, l) => sum + l.text.length, 0) * 1.1 + 1500,
        }, inner, value => value.scenes.length > 0);
      } catch (error) {
        if (!(error instanceof ModelError) || error.trouble === 'setup') throw error;
        watcher.onNotice?.(`${pieces.length > 1 ? `La parte ${i + 1} de ${pieces.length}` : 'Este capítulo'} se dirigió sin IA. ${error.message}`);
        direction = improvise();
      }
    } else direction = improvise();
    adopt(bible, direction);
    fillGaps(bible, direction, lines, spanish);
    scenes = join(scenes, toScenes(lines, direction.scenes, bible, { chapter, firstIndex: scenes.length, start, end }));
    watcher.onScenes?.(scenes);
    watcher.onProgress?.((i + 1) / pieces.length);
  }
  return scenes;
}
