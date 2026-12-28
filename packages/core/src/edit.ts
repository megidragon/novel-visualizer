/**
 * Directing by hand: everything a person can change in a chapter.
 *
 * A scene is kept as a starting point and what changes at each line, which is
 * what the stage needs. Nobody thinks like that: one looks at a line and says
 * «here she is already sitting». These functions go from one to the other.
 *
 * None of them touches what it is given, so going back is only a matter of
 * keeping the old scenes. Lines are counted by their position in the scene.
 */
import { ARTS, FX, MOVES, SHOTS, STRUCTURES, type EmotionId, type HeldId, type MarkId, type PoseId } from './catalog.ts';
import { FREE_MARKS, reframe, SILENCE } from './direct.ts';
import { prop } from './props.ts';
import { hash } from './random.ts';
import { Act, CastEntry, SceneDirection, type Beat, type Bible, type Line, type Scene } from './schema.ts';
import { anyOf, num, oneOf, str } from './tolerant.ts';

/** People that fit in a scene. */
export const MOST_PEOPLE = 8;
/** Objects that can be brought to one, besides those of the place. */
export const MOST_THINGS = 6;
/** Seconds. */
export const LONGEST_PAUSE = 15;

/** How someone is at one moment. */
export interface Standing {
  who: string;
  at: MarkId;
  pose: PoseId;
  feel: EmotionId;
  /** Undefined = what they usually carry. */
  held: HeldId | undefined;
}
export type Doing = Partial<Omit<Standing, 'who'>>;

const FIELDS = ['at', 'pose', 'feel', 'held'] as const;

/* ------------------------------------------------------------------ */
/* How everyone is                                                     */
/* ------------------------------------------------------------------ */

/** What something that happens does to someone. The stage follows the same rules. */
function step(one: Standing, act: Act): Standing {
  const feel = act.feel ?? one.feel;
  if (act.at === 'offstage') return { ...one, feel, at: 'offstage' };
  // Nobody does anything from outside: they come in to do it.
  return { ...one, feel, pose: act.pose ?? one.pose, held: act.held ?? one.held, at: act.at ?? (one.at === 'offstage' ? 'center' : one.at) };
}

const after = (one: Standing, acts: readonly Act[]): Standing => acts.reduce<Standing>((now, act) => (act.who === one.who ? step(now, act) : now), one);

type Track = readonly (readonly Standing[])[];
const tracks = new WeakMap<object, Track>();

/** Everyone in a scene before its first line (0) and after each of them (1, 2…). */
export function track(scene: Pick<Scene, 'cast' | 'beats'>): Track {
  const kept = tracks.get(scene);
  if (kept) return kept;
  let now: readonly Standing[] = scene.cast.map(({ who, at, pose, feel, held }) => ({ who, at, pose, feel, held }));
  const all: Track = [now, ...scene.beats.map(({ acts }) => (now = acts.length ? now.map(one => after(one, acts)) : now))];
  tracks.set(scene, all);
  return all;
}

/** How they are while a line is said. */
export const standings = (scene: Scene, beat: number): readonly Standing[] => track(scene)[Math.min(beat, scene.beats.length - 1) + 1];
const how = (scene: Scene, moment: number, who: string): Standing | undefined => track(scene)[moment].find(s => s.who === who);
const isHere = (one: Standing | undefined): boolean => one !== undefined && one.at !== 'offstage';

/** The best place where nobody is. */
export const freeMark = (scene: Scene, beat: number): MarkId => {
  const taken = standings(scene, beat).map(s => s.at);
  return FREE_MARKS.find(m => !taken.includes(m)) ?? 'back';
};

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

const change = (scene: Scene, beat: number, how: (beat: Beat) => Beat): Scene => ({ ...scene, beats: scene.beats.map((b, i) => (i === beat ? how(b) : b)) });

/** What someone does at a line, all together. */
const doingAt = ({ acts }: Beat, who: string): Doing => {
  const doing: Doing = {};
  for (const act of acts) if (act.who === who) for (const key of FIELDS) if (act[key]) Object.assign(doing, { [key]: act[key] });
  return doing;
};

/** Changes what someone does at a line. Nothing at all takes it away. */
const rewrite = (scene: Scene, beat: number, who: string, { at, pose, feel, held }: Doing): Scene => {
  const { acts } = scene.beats[beat], mine = acts.findIndex(a => a.who === who), next = acts.filter(a => a.who !== who);
  if (at || pose || feel || held) next.splice(mine === -1 ? next.length : mine, 0, { who, at, pose, feel, held });
  else if (mine === -1) return scene;
  return change(scene, beat, b => ({ ...b, acts: next }));
};

/**
 * From this line on, someone is somewhere else or in another way. What is the same as before is not written down.
 * `opening`: they are already like that when the scene opens, instead of doing it during its first line.
 */
export function tell(scene: Scene, beat: number, who: string, doing: Doing, opening = false): Scene {
  const before = how(scene, beat, who);
  if (!before) return scene;
  const now = doingAt(scene.beats[opening ? 0 : beat], who), told = FIELDS.filter(key => key in doing);
  if (opening) {
    for (const key of told) delete now[key];
    const cast = scene.cast.map(c => (c.who === who ? { ...c, ...Object.fromEntries(told.map(key => [key, doing[key]])) } : c));
    return rewrite({ ...scene, cast }, 0, who, now);
  }
  for (const key of told) if (doing[key]) Object.assign(now, { [key]: doing[key] });
  if (now.at === 'offstage') return rewrite(scene, beat, who, isHere(before) ? { at: 'offstage', feel: now.feel === before.feel ? undefined : now.feel } : {});
  if (!isHere(before)) now.at ??= 'center';
  for (const key of FIELDS) if (now[key] === before[key]) delete now[key];
  return rewrite(scene, beat, who, now);
}

/** Takes back what someone does at a line, or one part of it. Whoever came in then does not come in any more. */
export function unsay(scene: Scene, beat: number, who: string, key?: keyof Doing): Scene {
  if (!isHere(how(scene, beat, who)) && (!key || key === 'at')) return isHere(how(scene, beat + 1, who)) ? leave(scene, beat, who) : scene;
  const { [key ?? 'at']: _, ...rest } = doingAt(scene.beats[beat], who);
  return rewrite(scene, beat, who, key ? rest : {});
}

/** Someone comes in, or is there from the start. Null when nobody else fits. */
export function bring(scene: Scene, beat: number, who: string, at?: MarkId, opening = false): Scene | null {
  const member = scene.cast.some(c => c.who === who);
  if (!member && scene.cast.length >= MOST_PEOPLE) return null;
  const next: Scene = member ? scene : { ...scene, cast: [...scene.cast, { who, at: 'offstage', pose: 'stand', feel: 'neutral', held: undefined }] };
  // Whoever comes in later is already where they were going to be.
  const later = track(next).slice(beat + 1).map(all => all.find(s => s.who === who)!).find(isHere)?.at, taken = standings(next, beat).map(s => s.at);
  return tell(next, beat, who, { at: at ?? (later && !taken.includes(later) ? later : freeMark(next, beat)) }, opening);
}

/** Someone leaves, and does not do anything else until they come back. */
export function leave(scene: Scene, beat: number, who: string, opening = false): Scene {
  let next = opening ? scene : tell(scene, beat, who, { at: 'offstage' });
  for (let k = opening ? 0 : beat + 1; k < scene.beats.length && isHere(how(scene, k, who)); k++) next = rewrite(next, k, who, {});
  return opening ? { ...next, cast: next.cast.map(c => (c.who === who ? { ...c, at: 'offstage' } : c)) } : next;
}

/** Someone who was already there comes in now, as they are at this line. */
export function enter(scene: Scene, beat: number, who: string): Scene {
  const now = how(scene, beat + 1, who);
  if (!now || !isHere(now) || !isHere(how(scene, beat, who))) return scene;
  let next = scene, k = beat;
  for (; k >= 0; k--) {
    next = rewrite(next, k, who, {});
    if (!isHere(how(scene, k, who))) break;
  }
  if (k < 0) next = { ...next, cast: next.cast.map(c => (c.who === who ? { ...c, at: 'offstage' } : c)) };
  return tell(next, beat, who, now);
}

/** Whoever was coming in later is there from the start, in the same place and in the same way. */
export function already(scene: Scene, who: string): Scene {
  const all = track(scene), k = isHere(how(scene, 0, who)) ? 0 : all.findIndex(now => isHere(now.find(s => s.who === who)));
  if (k < 1) return scene;
  const { at, pose, feel, held } = how(scene, k, who)!;
  let next: Scene = { ...scene, cast: scene.cast.map(c => (c.who === who ? { ...c, at, pose, feel, held } : c)) };
  for (let i = 0; i < k; i++) next = rewrite(next, i, who, {});
  return next;
}

/** Nobody looks at someone who is no longer in the scene, nor does anything happen to them. */
function forget(beat: Beat, was: Scene['cast'], is: Scene['cast']): Beat {
  const { on, with: other, fx, acts } = beat, member = (who: string): boolean => is.some(c => c.who === who), gone = (who: string): boolean => !member(who) && was.some(c => c.who === who);
  if (!(on && gone(on)) && !(other && gone(other)) && !(fx?.on && gone(fx.on)) && !acts.some(a => gone(a.who))) return beat;
  const next: Beat = { ...beat, acts: acts.filter(a => !gone(a.who)) };
  if (other && gone(other)) delete next.with;
  if (fx?.on && gone(fx.on)) next.fx = { kind: fx.kind };
  if (on && gone(on)) {
    if (beat.who && member(beat.who)) next.on = beat.who;
    else delete next.on;
  }
  return next;
}

/** Takes someone out of the scene. What they say is still heard. */
export function expel(scene: Scene, who: string): Scene {
  const cast = scene.cast.filter(c => c.who !== who);
  return { ...scene, cast, beats: scene.beats.map(b => forget(b, scene.cast, cast)) };
}

/** Someone else does and says everything that one person did. */
export function recast(scene: Scene, who: string, by: string): Scene {
  const other = <T extends string | undefined>(id: T): T | string => (id === who ? by : id);
  return {
    ...scene, cast: scene.cast.map(c => ({ ...c, who: other(c.who) })),
    beats: scene.beats.map(b => ({
      ...b, acts: b.acts.map(a => ({ ...a, who: other(a.who) })), ...(b.who && { who: other(b.who) }), ...(b.on && { on: other(b.on) }), ...(b.with && { with: other(b.with) }),
      ...(b.fx && { fx: { ...b.fx, on: other(b.fx.on) } }),
    })),
  };
}

/** What everyone usually carries. */
type Usual = (who: string) => HeldId | undefined;
const usualOf = ({ characters }: Pick<Bible, 'characters'>): Usual => who => characters.find(c => c.id === who)?.held;

/** Makes everyone be at each line, from one on, as they are in `wanted`. Only what is missing is written down. */
function match(scene: Scene, from: number, wanted: Track, usual: Usual): Scene {
  let next = scene;
  for (const [i, all] of wanted.entries()) for (const { who } of next.cast) {
    const is = how(next, from + i + 1, who)!, will = all.find(s => s.who === who);
    if (!isHere(will)) {
      if (isHere(is)) next = tell(next, from + i, who, { at: 'offstage' });
      continue;
    }
    const held = will!.held ?? usual(who), carries = is.held ?? usual(who);
    if (is.at !== will!.at || is.pose !== will!.pose || is.feel !== will!.feel || held !== carries) next = tell(next, from + i, who, { ...will, held: held === carries ? undefined : held });
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Lines                                                               */
/* ------------------------------------------------------------------ */

const CAMERA = ['shot', 'on', 'with', 'move'] as const;

/** Changes some lines; undefined takes something away. Whoever chooses anything of a camera makes it theirs. */
export function amend(scene: Scene, which: readonly number[], news: Partial<Beat>): Scene {
  const mine = CAMERA.some(key => key in news);
  return {
    ...scene,
    beats: scene.beats.map((beat, i) => {
      if (!which.includes(i)) return beat;
      const next = { ...beat, ...news };
      if (mine) delete next.auto;
      for (const key of Object.keys(news) as (keyof Beat)[]) if (next[key] === undefined) delete next[key];
      return next;
    }),
  };
}

/** Another word for the luck of a camera. */
const another = ({ take = '', line }: Beat): string => {
  const n = /~(\d+)$/.exec(take);
  return n ? take.slice(0, n.index) + `~${Number(n[1]) + 1}` : `${take || line}~2`;
};

/** Another picture of the same: another angle of a chosen shot, or another shot when nobody has chosen it. */
export const retake = (scene: Scene, which: readonly number[]): Scene => ({
  ...scene, beats: scene.beats.map((b, i) => (which.includes(i) ? { ...b, take: another(b), ...(b.auto && { auto: b.auto + 1 }) } : b)),
});

/**
 * Someone says some lines, or nobody knows who. Whoever is not there comes in to say them, since a voice from nobody
 * would confuse; and whoever had come in only for that goes back.
 */
export function give(scene: Scene, which: readonly number[], who: string | undefined): Scene {
  let next = amend(scene, which, { who });
  for (const i of which) {
    const { who: old, kind } = scene.beats[i];
    if (old && old !== who && !isHere(how(next, i, old)) && isHere(how(next, i + 1, old)) && FIELDS.every(key => key === 'at' || !doingAt(next.beats[i], old)[key])) {
      const later = next.beats.some((b, k) => k !== i && (b.who === old || b.on === old || b.with === old || b.acts.some(a => a.who === old)));
      if (!later) next = expel(next, old);
    }
    if (who && kind === 'd' && !isHere(how(next, i + 1, who) ?? undefined)) next = bring(next, i, who, undefined, i === 0) ?? next;
  }
  return next;
}

/** Leaves the camera of some lines to the application. */
export const automate = (scene: Scene, which: readonly number[]): Scene => ({ ...scene, beats: scene.beats.map((b, i) => (which.includes(i) && !b.auto ? { ...b, auto: 1 } : b)) });

/** The number for something new that goes after a line, before whatever comes next in the chapter. */
const between = (scenes: readonly Scene[], s: number, i: number): number => {
  const { line } = scenes[s].beats[i], next = scenes[s].beats[i + 1] ?? scenes[s + 1]?.beats[0];
  return (line + Math.min(next?.line ?? Infinity, Math.floor(line) + 1)) / 2;
};
const insert = (scenes: readonly Scene[], s: number, after: number, scene: Scene, beat: Beat): Scene[] => scenes.with(s, { ...scene, beats: scene.beats.toSpliced(after + 1, 0, beat) });

/** Where a text is best cut in two: at the end of a sentence, or at least of a clause, as near the middle as possible. */
export function middleOf(text: string): number {
  const middle = text.length / 2;
  for (const pattern of [/[.!?…]+["”»’')\]]*\s+/g, /[;:,—]\s+/g, /\s+/g]) {
    const cuts = [...text.matchAll(pattern)].map(m => m.index + m[0].length).filter(at => at > 0 && at < text.length);
    const best = cuts.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
    if (best && Math.abs(best - middle) < text.length * 0.42) return best;
  }
  return 0;
}

/** Cuts a line in two, so that each piece can have its own picture. The same scenes when there is nothing to cut there. */
export function divide(scenes: readonly Scene[], s: number, i: number, at = middleOf(scenes[s].beats[i].text)): Scene[] {
  const scene = scenes[s], beat = scene.beats[i], first = beat.text.slice(0, at).trim(), rest = beat.text.slice(at).trim();
  if (!first || !rest) return [...scenes];
  const line = between(scenes, s, i), { hold, fx: _, ...own } = beat;
  const kept = change(scene, i, b => { const { hold: __, ...all } = b; return { ...all, text: first }; });
  return insert(scenes, s, i, kept, { ...own, line, text: rest, acts: [], auto: beat.auto ?? 1, take: `${line}`, ...(hold && { hold }) });
}

/** Whether a line and the next one are pieces of the same one of the book. */
export const isPiece = ({ beats }: Scene, i: number): boolean => i + 1 < beats.length && Math.floor(beats[i].line) === Math.floor(beats[i + 1].line);

/** Puts a line together with its next piece, or takes away the silence after it. */
export function unite(scene: Scene, i: number, bible: Bible): Scene {
  if (!isPiece(scene, i)) return scene;
  // Whichever has words gives the picture; the first, when both do.
  const [a, b] = scene.beats.slice(i, i + 2), main = b.text && !a.text ? b : a, { hold: _, ...own } = main, hold = a.text && b.text ? b.hold : main.hold, fx = a.fx ?? b.fx;
  const beat: Beat = { ...own, line: a.line, text: [a.text, b.text].filter(Boolean).join(' '), acts: a.acts, ...(hold && { hold }), ...(fx && { fx }) };
  return match({ ...scene, beats: scene.beats.toSpliced(i, 2, beat) }, i, track(scene).slice(i + 2), usualOf(bible));
}

/** A moment without words after a line: the picture goes on for some seconds. */
export function silence(scenes: readonly Scene[], s: number, i: number): Scene[] {
  const { shot, on, with: other, take, auto } = scenes[s].beats[i], line = between(scenes, s, i);
  return insert(scenes, s, i, scenes[s], { line, kind: 'n', text: '', shot, move: 'static', acts: [], hold: SILENCE, ...(on && { on }), ...(other && { with: other }), ...(auto ? { auto, take: `${line}` } : { take: take ?? `${line}` }) });
}

/* ------------------------------------------------------------------ */
/* Scenes                                                              */
/* ------------------------------------------------------------------ */

/** Gives every scene its number. */
export const number = (scenes: readonly Scene[], chapter = scenes[0]?.chapter ?? 0): Scene[] => scenes.map((scene, index) => {
  const id = `c${chapter + 1}s${index + 1}`;
  return scene.id === id && scene.index === index && scene.chapter === chapter ? scene : { ...scene, id, index, chapter };
});

/**
 * Writes down the luck of every camera. It used to depend on the number of the scene and of the line, and cutting a
 * scene must not turn the pictures of all those that come after it.
 */
export const steady = (scenes: readonly Scene[]): Scene[] => scenes.map(scene => (scene.beats.every(b => b.take) ? scene : { ...scene, beats: scene.beats.map((b, i) => (b.take ? b : { ...b, take: `${scene.id}:${i}` })) }));

const replace = (scenes: readonly Scene[], at: number, count: number, ...by: Scene[]): Scene[] => number(scenes.toSpliced(at, count, ...by), scenes[0]?.chapter);
/** A stretch of a scene as a scene of its own, which opens as everyone was there. */
function stretch(scene: Scene, from: number, to: number): Scene {
  const all = track(scene).slice(from, to + 1), { audio: _, ...own } = scene, seen = new Set(all.flatMap(a => a.filter(isHere).map(s => s.who))), cast = all[0].filter(s => seen.has(s.who)).map(s => ({ ...s }));
  return { ...own, cast, beats: scene.beats.slice(from, to).map(b => forget(b, scene.cast, cast)) };
}

/** Another scene starts at a line. Everyone goes on as they were. */
export function cut(scenes: readonly Scene[], s: number, i: number): Scene[] {
  const scene = scenes[s];
  if (i <= 0 || i >= scene.beats.length) return [...scenes];
  return replace(scenes, s, 1, stretch(scene, 0, i), { ...stretch(scene, i, scene.beats.length), title: '' });
}

/** A scene and the next one in a single one, where the first is. Null when there are too many people for that. */
export function join(scenes: readonly Scene[], s: number, bible: Bible): Scene[] | null {
  const a = scenes[s], b = scenes[s + 1];
  if (!a || !b) return null;
  const cast = [...a.cast, ...b.cast.filter(c => !a.cast.some(o => o.who === c.who)).map((c): CastEntry => ({ ...c, at: 'offstage' }))];
  if (cast.length > MOST_PEOPLE) return null;
  const { audio: _, ...own } = a, props = [...a.props, ...b.props.filter(p => !a.props.some(o => o.item === p.item))].slice(0, MOST_THINGS);
  return replace(scenes, s, 2, match({ ...own, cast, props, beats: [...a.beats, ...b.beats] }, a.beats.length, track(b).slice(1), usualOf(bible)));
}

/** The line where a scene stops being the one before: those up to `i` go to the previous one, or those from `i` on to the next. */
export function pass(scenes: readonly Scene[], s: number, i: number, to: 'previous' | 'next'): Scene[] {
  const scene = scenes[s], other = scenes[to === 'next' ? s + 1 : s - 1], { beats } = scene;
  if (!other) return [...scenes];
  const { audio: _, ...open } = other;
  if (to === 'next') {
    // They take that scene as it opens.
    const moved = beats.slice(i).map(b => forget({ ...b, acts: [] }, scene.cast, other.cast));
    return replace(scenes, s, 2, ...(i > 0 ? [stretch(scene, 0, i)] : []), { ...open, beats: [...moved, ...other.beats] });
  }
  // They take that scene as it was left. Places are not the same in another one, but gestures are.
  const left = track(other).at(-1)!, moved = beats.slice(0, i + 1).map(b => forget({
    ...b, acts: b.acts.filter(a => a.at !== 'offstage' && isHere(left.find(s => s.who === a.who)) && (a.pose || a.feel || a.held)).map(a => ({ ...a, at: undefined })),
  }, scene.cast, other.cast));
  return replace(scenes, s - 1, 2, { ...open, beats: [...other.beats, ...moved] }, ...(i + 1 < beats.length ? [stretch(scene, i + 1, beats.length)] : []));
}

/** Leaves some lines of a scene out of the show. What happened in them has happened. Null when they are all there is. */
export function omit(scenes: readonly Scene[], s: number, which: readonly number[], bible: Bible): Scene[] | null {
  const scene = scenes[s], kept = [...scene.beats.keys()].filter(i => !which.includes(i));
  if (kept.length === scene.beats.length) return [...scenes];
  if (!kept.length) return scenes.length > 1 ? replace(scenes, s, 1) : null;
  const all = track(scene), { audio: _, ...own } = scene;
  const next: Scene = { ...own, cast: all[kept[0]].map(c => ({ ...c })), beats: kept.map(i => scene.beats[i]) };
  return replace(scenes, s, 1, match(next, 0, kept.map(i => all[i + 1]), usualOf(bible)));
}

/** Lines of the chapter that nobody will see. */
export function missing(scenes: readonly Scene[], lines: readonly Line[]): number[] {
  const seen = new Set(scenes.flatMap(s => s.beats.map(b => Math.floor(b.line))));
  return [...lines.keys()].filter(i => lines[i].kind !== 'b' && !seen.has(i));
}

const fresh = ({ kind, text }: Line, line: number): Beat => ({ line, kind, text, shot: 'wide', move: 'static', acts: [], auto: 1, take: `${line}` });

/** Brings a line back, to the scene where the one before it is. */
export function recover(scenes: readonly Scene[], lines: readonly Line[], line: number): Scene[] {
  const s = Math.max(0, scenes.findLastIndex(({ beats }) => beats[0].line < line)), { audio: _, ...own } = scenes[s];
  return replace(scenes, s, 1, { ...own, beats: [...own.beats, fresh(lines[line], line)].sort((a, b) => a.line - b.line) });
}

/** Where a chapter starts when it is directed from nothing: one scene with all its text, a camera that follows it and nobody on stage. */
export const blank = (lines: readonly Line[], { chapter, title, place, time = 'afternoon', mood = 'serene' }: Pick<Scene, 'chapter' | 'title' | 'place'> & Partial<Pick<Scene, 'time' | 'mood'>>): Scene => ({
  id: `c${chapter + 1}s1`, chapter, index: 0, title, place, time, weather: [], mood, register: 'now', cast: [], props: [],
  beats: [...lines.entries()].flatMap(([i, line]) => (line.kind === 'b' ? [] : [fresh(line, i)])),
});

/** A chapter directed without anyone choosing its cameras: from now on they follow what is changed. */
export const loosen = (scenes: readonly Scene[], bible: Bible): Scene[] => steady(scenes).map(s => reframe(automate(s, [...s.beats.keys()]), bible));

/* ------------------------------------------------------------------ */
/* Comparing and keeping                                               */
/* ------------------------------------------------------------------ */

/** Everything a recording depends on. While it is the same, so is the voice. */
export const spoken = ({ register, beats }: Pick<Scene, 'register' | 'beats'>): string => JSON.stringify([register === 'dream', beats.map(b => [b.text, b.kind === 't', b.who ?? '', b.hold ?? 0])]);

/** Tells apart two directions of a chapter, whether or not they have a voice. */
export function fingerprint(scenes: readonly Scene[]): string {
  const text = JSON.stringify(scenes.map(s => [
    s.title, s.place, s.time, s.weather, s.mood, s.register, s.art ?? '', s.cast.map(c => [c.who, c.at, c.pose, c.feel, c.held ?? '']), s.props.map(p => [p.item, p.at]),
    s.beats.map(b => [b.line, b.kind, b.text, b.who ?? '', b.shot, b.on ?? '', b.with ?? '', b.move, b.acts.map(a => [a.who, a.at ?? '', a.pose ?? '', a.feel ?? '', a.held ?? '']), b.fx ? [b.fx.kind, b.fx.on ?? ''] : '', b.hold ?? 0, b.auto ?? 0, b.take ?? '']),
  ]));
  return `${hash(text).toString(36)}-${text.length.toString(36)}`;
}

const recordOf = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const listOf = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(recordOf) : []);

const Look = { title: str(80), art: anyOf(ARTS, 'art'), text: str(4000), shot: oneOf(SHOTS, 'medium', 'shot'), move: oneOf(MOVES, 'static', 'move'), fx: anyOf(FX, 'fx'), take: str(60), hold: num(0, LONGEST_PAUSE, 0), auto: num(0, 1e6, 0) };

/**
 * Makes sure that what comes from outside can be played: it only talks about people, places and things of the book.
 * Null when its lines are not those of the chapter in their order: saving that would lose part of the text.
 */
export function tidy(value: unknown, { chapter, lines, bible }: { chapter: number; lines: readonly Line[]; bible: Bible }): Scene[] | null {
  const people = new Set(bible.characters.map(c => c.id)), person = (id: unknown): string | undefined => (typeof id === 'string' && people.has(id) ? id : undefined);
  const thing = (id: unknown): string | undefined => (typeof id === 'string' && (prop(id) || Object.hasOwn(STRUCTURES, id) || bible.builds.some(b => b.id === id)) ? id : undefined);
  let last = -1;
  const scenes: Scene[] = [];
  for (const raw of listOf(value)) {
    const { time, weather, mood, register, props } = SceneDirection.parse({ ...raw, voices: [], cues: [] }), art = Look.art.parse(raw.art);
    const cast: CastEntry[] = [];
    for (const entry of listOf(raw.cast)) {
      const who = person(entry.who);
      if (who && cast.length < MOST_PEOPLE && !cast.some(c => c.who === who)) cast.push({ ...CastEntry.parse(entry), who });
    }
    const member = (id: unknown): string | undefined => { const who = person(id); return who && cast.some(c => c.who === who) ? who : undefined; };
    const beats: Beat[] = [];
    for (const b of listOf(raw.beats)) {
      const { line } = b, origin = typeof line === 'number' && line > last ? lines[Math.floor(line)] : undefined;
      if (typeof line !== 'number' || !origin || origin.kind === 'b') return null;
      last = line;
      const text = Look.text.parse(b.text), effect = recordOf(b.fx), kind = Look.fx.parse(effect.kind), take = Look.take.parse(b.take), auto = Math.round(Look.auto.parse(b.auto)), hold = Look.hold.parse(b.hold);
      const who = person(b.who), on = member(b.on) ?? thing(b.on), other = member(b.with), spot = member(effect.on) ?? thing(effect.on);
      beats.push({
        line, kind: b.kind === 'n' || b.kind === 'd' || b.kind === 't' ? b.kind : origin.kind, text, shot: Look.shot.parse(b.shot), move: Look.move.parse(b.move),
        acts: listOf(b.acts).flatMap(a => { const by = member(a.who); return by ? [{ ...Act.parse(a), who: by }] : []; }).slice(0, MOST_PEOPLE * 2),
        ...(who && { who }), ...(on && { on }), ...(other && { with: other }), ...(kind && { fx: { kind, ...(spot && { on: spot }) } }), ...(take && { take }), ...(auto && { auto }),
        ...(text ? hold && { hold } : { hold: hold || SILENCE }),
      });
    }
    if (!beats.length) continue;
    const place = bible.places.find(p => p.id === raw.place) ?? bible.places[0];
    scenes.push({ id: '', chapter, index: 0, title: Look.title.parse(raw.title), place: place?.id ?? '', time, weather: weather.filter(w => w !== 'clear'), mood, register, ...(art && { art }), cast, props, beats });
  }
  return scenes.length ? number(scenes, chapter) : null;
}
