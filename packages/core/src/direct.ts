/**
 * From direction notes to playable scenes.
 *
 * The model is asked for as little as possible: who speaks and the few moments
 * where the camera or the acting matter. Everything it leaves out is decided
 * here with ordinary film grammar, so a terse or sloppy answer still produces
 * a well-covered scene.
 */
import { ANIMALS, type MarkId, type MoodId, type MoveId, type ShotId } from './catalog.ts';
import { rng, type Rng } from './random.ts';
import type { Act, Beat, Bible, BuildDesign, CastEntry, CharacterDesign, Cue, Line, LocationDesign, Scene, SceneAudio, SceneDirection } from './schema.ts';
import { plain, slugify } from './tolerant.ts';

/** Finds a character by id, name or alias, in the loose way models refer to them. */
export function findCharacter(bible: Pick<Bible, 'characters'>, reference: string | undefined): CharacterDesign | undefined {
  if (!reference) return undefined;
  const slug = slugify(reference);
  if (!slug) return undefined;
  const people = bible.characters;
  const exact = people.find(c => c.id === slug) ?? people.find(c => [c.name, ...c.aliases].some(n => slugify(n) === slug));
  if (exact) return exact;
  const parts = slug.split('-').filter(p => p.length > 2);
  return people.find(c => {
    const own = [c.id, c.name, ...c.aliases].flatMap(n => slugify(n).split('-')).filter(p => p.length > 2);
    return parts.some(p => own.includes(p));
  });
}

const FREE_MARKS: MarkId[] = ['center', 'left', 'right', 'back-left', 'back-right', 'front-right', 'front-left', 'far-right', 'far-left', 'back'];

function settleCast(scene: SceneDirection, bible: Bible, speakers: string[]): CastEntry[] {
  const cast: CastEntry[] = [];
  const taken = new Set<MarkId>();
  const add = (entry: CastEntry): void => {
    if (cast.some(c => c.who === entry.who)) return;
    let at = entry.at;
    if (taken.has(at)) at = FREE_MARKS.find(m => !taken.has(m)) ?? at;
    if (at !== 'offstage') taken.add(at);
    cast.push({ ...entry, at });
  };
  for (const entry of scene.cast) {
    const character = findCharacter(bible, entry.who);
    if (character) add({ ...entry, who: character.id });
  }
  for (const who of speakers) {
    if (cast.length >= 8) break;
    add({ who, at: FREE_MARKS.find(m => !taken.has(m)) ?? 'center', pose: 'stand', feel: 'neutral', held: undefined });
  }
  // Whoever does something without having been announced is about to arrive.
  for (const act of scene.cues.flatMap(cue => cue.acts)) {
    const who = findCharacter(bible, act.who)?.id;
    if (who && cast.length < 8) add({ who, at: 'offstage', pose: 'stand', feel: 'neutral', held: undefined });
  }
  // One person alone belongs in the centre, two people face each other.
  if (cast.length === 1 && (cast[0].at === 'left' || cast[0].at === 'right')) cast[0].at = 'center';
  if (cast.length === 2 && cast.some(c => c.at === 'center') && cast.every(c => c.at === 'center' || c.at === 'left' || c.at === 'right')) {
    const other = cast.find(c => c.at !== 'center');
    const centred = cast.find(c => c.at === 'center');
    if (other && centred) centred.at = other.at === 'left' ? 'right' : 'left';
  }
  return cast;
}

export interface DirectOptions {
  chapter: number;
  /** Index of the first scene inside the chapter. */
  firstIndex: number;
  /** Range of chapter lines these notes cover: [start, end). */
  start: number;
  end: number;
}

export function toScenes(lines: readonly Line[], notes: readonly SceneDirection[], bible: Bible, options: DirectOptions): Scene[] {
  const { chapter, firstIndex, start, end } = options;
  const usable = notes
    .filter(n => n.from < end)
    .map(n => ({ ...n, from: Math.max(start, n.from) }))
    .sort((a, b) => a.from - b.from)
    .filter((n, i, all) => i === 0 || n.from > all[i - 1].from);
  if (!usable.length) return [];
  usable[0].from = start;

  const scenes: Scene[] = [];
  usable.forEach((note, i) => {
    const until = usable[i + 1]?.from ?? end;
    const own: { line: Line; at: number }[] = [];
    for (let at = note.from; at < until; at++) if (lines[at] && lines[at].kind !== 'b') own.push({ line: lines[at], at });
    if (!own.length) return;

    const voices = new Map<number, string>();
    for (const voice of note.voices) {
      const who = findCharacter(bible, voice.who);
      if (who) voices.set(voice.line, who.id);
    }
    fillSpeakers(own, voices, note.cast.map(c => findCharacter(bible, c.who)).filter(c => c && !ANIMALS.includes(c.species)).map(c => c!.id));

    const speakers = [...new Set(own.map(o => voices.get(o.at)).filter((w): w is string => Boolean(w)))];
    const cast = settleCast(note, bible, speakers);
    const index = firstIndex + scenes.length;
    const id = `c${chapter + 1}s${index + 1}`;
    const place = bible.places.find(p => p.id === note.place) ?? bible.places.find(p => slugify(p.name) === note.place) ?? bible.places[0];
    scenes.push({
      id, chapter, index,
      title: note.title || place?.name || '',
      place: place?.id ?? '',
      time: note.time,
      weather: note.weather.filter(w => w !== 'clear'),
      mood: note.mood,
      register: note.register,
      cast,
      props: note.props,
      beats: directBeats(own, voices, note, cast, bible, rng(`${id}:${own[0].line.text}`)),
    });
  });
  return scenes;
}

/** People take turns when they talk; use that to fill the lines that nobody attributed. */
function fillSpeakers(own: { line: Line; at: number }[], voices: Map<number, string>, present: readonly string[]): void {
  // `—Hola —dijo Ana—. ¿Vienes?` is one voice interrupted by the narrator, whichever half has a name.
  const paragraphs: { who?: string; lines: number[] }[] = [];
  for (const { line, at } of own) {
    if (!line.same || !paragraphs.length) paragraphs.push({ lines: [] });
    if (line.kind !== 'd') continue;
    const turn = paragraphs[paragraphs.length - 1];
    turn.lines.push(at);
    turn.who ??= voices.get(at);
  }
  const talk = paragraphs.filter(p => p.lines.length), named = talk.findIndex(t => t.who);
  const among = [...new Set([...talk.map(t => t.who), ...present])].filter((w): w is string => Boolean(w));
  if (!talk.length || !among.length) return;
  const start = Math.max(0, named), reply = (to: string | undefined, nearby: typeof talk): string | undefined => nearby.find(t => t.who && t.who !== to)?.who ?? among.find(w => w !== to) ?? to;
  talk[start].who ??= among[0];
  for (let i = start - 1; i >= 0; i--) talk[i].who = reply(talk[i + 1].who, talk.slice(i + 2));
  for (let i = start + 1; i < talk.length; i++) talk[i].who ??= reply(talk[i - 1].who, talk.slice(0, i - 1).reverse());
  for (const { who, lines } of talk) for (const at of lines) if (who && !voices.has(at)) voices.set(at, who);
}

const MOVES_BY_MOOD: Record<MoodId, MoveId[]> = {
  serene: ['static', 'pan-right', 'pan-left', 'push-in'],
  joyful: ['pan-right', 'orbit', 'push-in', 'static'],
  playful: ['pan-left', 'orbit', 'static', 'push-in'],
  romantic: ['push-in', 'orbit', 'static', 'pan-right'],
  melancholic: ['pull-out', 'static', 'pan-left', 'push-in'],
  mysterious: ['push-in', 'pan-left', 'static', 'orbit'],
  tense: ['push-in', 'handheld', 'static', 'push-in'],
  horror: ['push-in', 'handheld', 'pull-out', 'static'],
  desolate: ['pull-out', 'static', 'pan-right', 'crane-up'],
  sacred: ['crane-up', 'push-in', 'static', 'pull-out'],
  dreamlike: ['orbit', 'pan-left', 'crane-up', 'pull-out'],
  epic: ['crane-up', 'orbit', 'push-in', 'pull-out'],
  furious: ['handheld', 'push-in', 'handheld', 'orbit'],
  triumphant: ['crane-up', 'orbit', 'pull-out', 'push-in'],
};

const INTENSE = new Set(['furious', 'afraid', 'crying', 'surprised', 'pained', 'angry']);

function directBeats(
  own: { line: Line; at: number }[], voices: Map<number, string>, note: SceneDirection, cast: CastEntry[], bible: Bible, random: Rng,
): Beat[] {
  const known = new Set(cast.map(c => c.who));
  /** Where everyone on stage is at each moment. */
  const present = new Map<string, MarkId>(cast.flatMap(c => (c.at === 'offstage' ? [] : [[c.who, c.at] as const])));
  const feelings = new Map(cast.map(c => [c.who, c.feel as string]));
  const cues = new Map<number, Cue[]>();
  for (const cue of note.cues) {
    const target = own.find(o => o.at >= cue.line) ?? own[own.length - 1];
    cues.set(target.at, [...(cues.get(target.at) ?? []), cue]);
  }

  const names = cast.map(c => {
    const design = findCharacter(bible, c.who);
    const forms = [design?.name ?? '', ...(design?.aliases ?? [])].flatMap(n => [n, ...n.split(' ')]).map(plain).filter(n => n.length > 2);
    return { who: c.who, forms: [...new Set(forms)] };
  });
  const mentioned = (text: string): string | undefined => {
    const flat = ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
    let found: string | undefined;
    let first = Infinity;
    for (const { who, forms } of names) {
      if (!present.has(who)) continue;
      for (const form of forms) {
        const at = flat.indexOf(` ${form} `);
        if (at !== -1 && at < first) {
          first = at;
          found = who;
        }
      }
    }
    return found;
  };

  let last: { shot: ShotId; on?: string } | null = null;
  let sinceWide = 0;
  let lastSpeaker: string | undefined;
  /** The last one the text named. */
  let lately = cast.length === 1 ? cast[0].who : undefined;
  const choose = (options: ShotId[], on: string | undefined): ShotId => {
    const fresh = options.filter(s => !(last && last.shot === s && last.on === on));
    return random.pick(fresh.length ? fresh : options);
  };

  return own.map(({ line, at }, i) => {
    const here = cues.get(at) ?? [];
    const cue = here.find(c => c.shot) ?? here[0];
    const acts: Act[] = [];
    const free = (): MarkId => FREE_MARKS.find(m => ![...present.values()].includes(m)) ?? 'back';
    for (const c of here) {
      for (const act of c.acts) {
        const who = findCharacter(bible, act.who)?.id;
        if (!who || !known.has(who)) continue;
        const mark = act.at ?? (present.has(who) ? undefined : free());
        if (mark === 'offstage') present.delete(who);
        else if (mark) present.set(who, mark);
        acts.push({ ...act, who, at: mark });
        if (act.feel) feelings.set(who, act.feel);
      }
    }
    const speaker = line.kind === 'd' || line.kind === 't' ? voices.get(at) : undefined;
    if (speaker && line.kind === 'd' && known.has(speaker) && !present.has(speaker) && !acts.some(a => a.who === speaker)) {
      // A voice from nobody would confuse: they come in to say it.
      const mark = free();
      present.set(speaker, mark);
      acts.push({ who: speaker, pose: undefined, feel: undefined, at: mark, held: undefined });
    }
    const named = speaker && present.has(speaker) ? speaker : mentioned(line.text);
    // Many sentences do not name their subject; they usually go on about whoever the last one was.
    const subject = named ?? (line.kind === 'n' && lately && random.chance(0.6) ? lately : undefined);
    if (named) lately = named;
    const target = cue?.on ? (findCharacter(bible, cue.on)?.id ?? cue.on) : undefined;
    const effect = here.find(c => c.fx);

    let shot: ShotId;
    let on = target ?? subject;
    if (cue?.shot) {
      shot = cue.shot;
    } else if (i === 0) {
      shot = 'establishing';
    } else if (last && line.text.length < 48 && subject === last.on && random.chance(0.6)) {
      shot = last.shot;
    } else if (on && line.kind === 't') {
      shot = choose(['close', 'extreme-close', 'profile'], on);
    } else if (on && speaker) {
      const heated = INTENSE.has(feelings.get(speaker) ?? '');
      const exchange = lastSpeaker !== undefined && lastSpeaker !== speaker;
      shot = heated
        ? choose(['close', 'low-angle', 'close', 'extreme-close'], on)
        : exchange && present.size > 1
          ? choose(['over-shoulder', 'medium', 'close', 'medium', 'two-shot'], on)
          : choose(['medium', 'close', 'profile', 'full'], on);
    } else if (on) {
      shot = choose(sinceWide > 5 ? ['wide', 'full', 'behind'] : ['medium', 'full', 'low-angle', 'profile', 'behind', 'close', 'high-angle'], on);
    } else {
      shot = choose(present.size ? ['wide', 'establishing', 'detail', 'high-angle', 'wide'] : ['wide', 'detail', 'establishing', 'top-down'], undefined);
    }
    if (shot === 'establishing' || shot === 'wide') {
      sinceWide = 0;
      on = target;
    } else sinceWide++;
    if (speaker) lastSpeaker = speaker;

    const held: boolean = last !== null && last.shot === shot && last.on === on;
    const move: MoveId = cue?.move ?? (i === 0 ? random.pick<MoveId>(['push-in', 'crane-down', 'pan-right', 'pan-left']) : held ? 'static' : random.pick(MOVES_BY_MOOD[note.mood]));
    last = { shot, on };

    const beat: Beat = { line: at, kind: line.kind, text: line.text, shot, move, acts };
    if (speaker) beat.who = speaker;
    if (on) beat.on = on;
    if (effect?.fx) beat.fx = { kind: effect.fx, on: effect.on ? (findCharacter(bible, effect.on)?.id ?? effect.on) : undefined };
    return beat;
  });
}

/** What a scene takes from the book: its people, its place and the things that were made for it. */
export function needsOf(scene: Pick<Scene, 'cast' | 'place' | 'props'>, bible: Bible): [people: (CharacterDesign | undefined)[], place: LocationDesign | undefined, builds: BuildDesign[]] {
  const place = bible.places.find(p => p.id === scene.place) ?? bible.places[0], things = new Set([...(place?.props ?? []), ...scene.props.map(p => p.item)]);
  return [scene.cast.map(c => bible.characters.find(p => p.id === c.who)), place, bible.builds.filter(b => things.has(b.id))];
}

/* ------------------------------------------------------------------ */
/* Timing                                                              */
/* ------------------------------------------------------------------ */

const GAP = 0.35;

/** Reading time of a line when there is no recorded voice. */
export const readingTime = (text: string): number => Math.max(1.6, 0.7 + text.length / 15.5);

export interface Timeline {
  cues: { start: number; end: number }[];
  duration: number;
}

export function timeline(scene: Pick<Scene, 'beats' | 'audio'>): Timeline {
  const audio: SceneAudio | undefined = scene.audio;
  if (audio && audio.cues.length === scene.beats.length) return { cues: audio.cues, duration: audio.duration };
  let now = 0.4;
  const cues = scene.beats.map(beat => {
    const start = now;
    const end = start + readingTime(beat.text);
    now = end + GAP;
    return { start, end };
  });
  return { cues, duration: now + 0.4 };
}
