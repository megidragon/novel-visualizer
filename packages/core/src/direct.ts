/**
 * From direction notes to playable scenes.
 *
 * The model is asked for as little as possible: who speaks and the few moments
 * where the camera or the acting matter. Everything it leaves out is decided
 * here with ordinary film grammar, so a terse or sloppy answer still produces
 * a well-covered scene.
 */
import { ANIMALS, HELD, type MarkId, type MoodId, type MoveId, type RoomId, type ShotId } from './catalog.ts';
import { found, PASSING, passage, peopleAround } from './clues.ts';
import { isWindow } from './people.ts';
import { findProp, PROPS, type PropId } from './props.ts';
import { rng, type Rng } from './random.ts';
import type { Act, Beat, Bible, BuildDesign, CastEntry, CharacterDesign, Cue, Line, LocationDesign, Scene, SceneAudio, SceneDirection } from './schema.ts';
import { plain, resolveId, slugify } from './tolerant.ts';
import { untangle } from './untangle.ts';

type Cast = Pick<Bible, 'characters'>;

/** Whoever has exactly this id, name or alias. */
const called = ({ characters }: Cast, slug: string): CharacterDesign | undefined =>
  characters.find(c => c.id === slug) ?? characters.find(c => [c.name, ...c.aliases].some(n => slugify(n) === slug));

/** Finds a character by id, name or alias, in the loose way models refer to them. `share` is how much of the reference has to be in their names. */
export function findCharacter(bible: Cast, reference: string | undefined, share = 0): CharacterDesign | undefined {
  const slug = slugify(reference ?? '');
  if (!slug) return undefined;
  const exact = called(bible, slug);
  if (exact) return exact;
  // Whole families share a surname: whoever has more of the words is the one.
  const words = slug.split('-');
  let best: CharacterDesign | undefined, most = 0;
  for (const c of bible.characters) {
    const own = new Set([c.id, c.name, ...c.aliases].flatMap(n => slugify(n).split('-'))), hits = words.filter(w => own.has(w)), score = hits.reduce((sum, w) => sum + Math.min(w.length, 3), 0);
    if (score > most && hits.length > words.length * share && hits.some(w => w.length > 2)) [best, most] = [c, score];
  }
  return best;
}

/** Where people stand when nobody says where, the best places first. */
export const FREE_MARKS: readonly MarkId[] = ['center', 'left', 'right', 'back-left', 'back-right', 'front-right', 'front-left', 'far-right', 'far-left', 'back'];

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
  const usable = untangle(lines, notes, start, end);
  const scenes: Scene[] = [];
  usable.forEach((asked, i) => {
    let note = asked;
    const until = usable[i + 1]?.from ?? end;
    const own: OwnLine[] = [];
    for (let at = note.from; at < until; at++) if (lines[at] && lines[at].kind !== 'b') own.push({ line: lines[at], at });
    if (!own.length) return;

    const voices = new Map<number, string>(), boxed = inBrackets(own);
    for (const voice of note.voices) {
      const who = findCharacter(bible, voice.who), line = lines[voice.line];
      if (who && line && (line.kind !== 'n' || boxed.has(voice.line))) voices.set(voice.line, who.id);
    }
    for (const { line, at } of own) if (boxed.has(at) && line.same && !voices.has(at) && boxed.has(at - 1) && voices.has(at - 1)) voices.set(at, voices.get(at - 1)!);
    fillSpeakers(own, voices, note.cast.map(c => findCharacter(bible, c.who)).filter(c => c && !ANIMALS.includes(c.species)).map(c => c!.id));

    fillThoughts(own, voices, note, bible);

    const speakers = [...new Set(own.map(o => voices.get(o.at)).filter((w): w is string => Boolean(w)))];
    const cast = settleCast(note, bible, speakers);
    emptyHands(cast, own, bible);
    note = throughWindow(note, cast, bible);
    const visits = haunt(own, voices, note, cast, bible);
    const index = firstIndex + scenes.length;
    const id = `c${chapter + 1}s${index + 1}`, dice = rng(`${id}:${own[0].line.text}`);
    const place = bible.places.find(p => p.id === note.place) ?? bible.places.find(p => slugify(p.name) === note.place) ?? bible.places[0];
    note = { ...note, props: [...note.props, ...bystanders(own, note, cast, place, bible)] };
    const { beats, missing } = directBeats(own, voices, note, cast, visits, bible, place, () => dice);
    scenes.push({
      id, chapter, index,
      title: note.title || place?.name || '',
      place: place?.id ?? '',
      time: note.time,
      weather: note.weather.filter(w => w !== 'clear'),
      mood: note.mood,
      register: note.register,
      cast,
      props: [...note.props, ...missing],
      beats,
    });
  });
  return scenes;
}

interface OwnLine { line: Line; at: number }

/** Rooms where nobody would gather. */
const PRIVATE = new Set<RoomId>(['bedroom', 'living-room', 'kitchen', 'study', 'office', 'attic', 'infirmary', 'train-car', 'ship-cabin', 'corridor']);

/** The people that the narrator sees around and the director forgot. */
function bystanders(own: readonly OwnLine[], note: SceneDirection, cast: readonly CastEntry[], place: LocationDesign | undefined, { characters }: Cast): Scene['props'] {
  const all = [...note.props.map(p => p.item), ...(place?.props ?? [])].map(findProp);
  if (all.includes('crowd') || all.includes('troops') || (place?.inside && PRIVATE.has(place.room)) || note.register === 'dream') return [];
  // «Los discípulos» in the cast are one person who stands for all of them: the rest go behind.
  const many = cast.some(c => { const name = characters.find(p => p.id === c.who)?.name ?? ''; return /s$/i.test(name.split(/ de(?:l)? | of /)[0]) && findProp(name) === 'crowd'; });
  const who = many ? 'crowd' : peopleAround(passage(own.filter(o => o.line.kind === 'n').map(o => o.line.text).join(' ')));
  return who ? [{ item: who, at: 'back' }] : [];
}

/** Whoever drinks tea in one chapter does not take the cup to every duel. */
function emptyHands(cast: readonly CastEntry[], own: readonly OwnLine[], bible: Cast): void {
  for (const entry of cast) {
    const usual = bible.characters.find(c => c.id === entry.who)?.held, words = usual && PASSING[usual];
    if (words && !entry.held && own.every(({ line }) => found(words, passage(line.text)) < 0)) entry.held = 'none';
  }
}

/** The window of a System is the System, so there are not two of them, and whoever looks at one looks at the other. */
function throughWindow(note: SceneDirection, cast: readonly CastEntry[], bible: Bible): SceneDirection {
  const system = bible.characters.find(c => isWindow(c) && cast.some(entry => entry.who === c.id))?.id;
  if (!system) return note;
  const isIt = (name: string): boolean => { const thing = thingCalled(slugify(name), bible); return thing === 'system-panel' || bible.builds.some(b => b.id === thing && findProp(b.name) === 'system-panel'); };
  return { ...note, props: note.props.filter(p => !isIt(p.item)), cues: note.cues.map(cue => (cue.on && isIt(cue.on) ? { ...cue, on: system } : cue)) };
}

/** Narration between brackets: the messages of a system, a sign, a letter. It is said by somebody when the director says who. */
function inBrackets(own: readonly OwnLine[]): Set<number> {
  const found = new Set<number>();
  let open = false;
  for (const { line, at } of own) {
    open = line.kind === 'n' && ((open && Boolean(line.same)) || /^\s*[[【]/.test(line.text));
    if (open) found.add(at);
    if (/[\]】]/.test(line.text)) open = false;
  }
  return found;
}

/** Lines that a voice without a body stays after it has spoken, and silence that is long enough for it to go. */
const LINGER = 2, HUSH = 5;

/** A voice without a body is on stage while it has something to say, and a ghost while the page remembers it: they appear, and fade away afterwards. Gives where each one appears, and when it goes. */
function haunt(own: readonly OwnLine[], voices: Map<number, string>, note: SceneDirection, cast: CastEntry[], bible: Bible): { homes: Map<string, MarkId>; exits: Map<number, string[]> } {
  const homes = new Map<string, MarkId>(), exits = new Map<number, string[]>();
  for (const entry of cast) {
    const ghost = bible.characters.find(c => c.id === entry.who && c.species === 'ghost');
    if (!ghost && !bodiless(bible, entry.who)) continue;
    const linger = ghost ? LINGER * 2 : LINGER, silence = ghost ? HUSH * 2 : HUSH, forms = formsOf(ghost);
    const named = (line: Line): boolean => line.kind === 'n' && forms.some(form => ` ${plain(line.text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${form} `));
    const busy = new Set(note.cues.filter(c => [c.on, ...c.acts.map(a => a.who)].some(who => findCharacter(bible, who)?.id === entry.who)).map(c => c.line));
    const signs = own.flatMap(({ at, line }, i) => (voices.get(at) === entry.who || busy.has(at) || named(line) ? [i] : []));
    if (!signs.length) continue;
    if (entry.at !== 'offstage') homes.set(entry.who, entry.at);
    if (signs[0] > 1) entry.at = 'offstage';
    signs.forEach((sign, k) => {
      const until = signs[k + 1] ?? own.length + 1, leaves = own[sign + linger + 1]?.at;
      if (until - sign > silence && leaves !== undefined) exits.set(leaves, [...(exits.get(leaves) ?? []), entry.who]);
    });
  }
  return { homes, exits };
}

/** What the narrator may call somebody. */
const formsOf = (c: CharacterDesign | undefined): string[] => [...new Set([c?.name ?? '', ...(c?.aliases ?? [])].flatMap(n => [n, ...n.split(' ')]).map(plain).filter(n => n.length > 2))];

const bodiless = (bible: Cast, who: string): boolean => bible.characters.find(c => c.id === who)?.species === 'wisp';

/** People take turns when they talk; use that to fill the lines that nobody attributed. */
function fillSpeakers(own: readonly { line: Pick<Line, 'kind' | 'same'>; at: number }[], voices: Map<number, string>, present: readonly string[]): void {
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

/** All that is thought in a paragraph is of one person: whoever the director named in any of its lines, or whoever they show in it. */
function fillThoughts(own: readonly OwnLine[], voices: Map<number, string>, note: SceneDirection, bible: Bible): void {
  const paragraphs = own.reduce<OwnLine[][]>((all, o) => { if (o.line.same && all.length) all.at(-1)!.push(o); else all.push([o]); return all; }, []);
  for (const paragraph of paragraphs) {
    const thoughts = paragraph.filter(o => o.line.kind === 't').map(o => o.at), silent = thoughts.filter(at => !voices.has(at));
    if (!silent.length) continue;
    const cues = note.cues.filter(c => thoughts.includes(c.line)), shown = cues.flatMap(c => [c.on, ...c.acts.map(a => a.who)]).map(who => called(bible, slugify(who ?? ''))?.id);
    const who = [...thoughts.map(at => voices.get(at)), ...shown].find(who => who && !bodiless(bible, who));
    if (who) for (const at of silent) voices.set(at, who);
  }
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

/** Sentences that leave out their subject go on about whoever the last one was: "Se levantó de golpe", "She stood up". */
const ELLIPTIC = /^\W*(?:(?:y|pero|luego|después|entonces|and|but|then|so)[, ]+)?(?!hab[ií]a|hac[ií]a)(?:(?:no|se|le|les|lo|la|los|las)\s+){0,3}(?:\p{L}+(?:ó|aba|ía|aron|ieron|aban|ían)|dijo|hizo|puso|tuvo|vio|dio|quiso|supo|trajo|pudo|he|she|they)(?!\p{L})/iu;

/** Shots that need nobody in them. */
/** Shots that are about somebody. */
const PERSONAL = new Set<ShotId>(['full', 'medium', 'close', 'low-angle', 'high-angle', 'dutch', 'profile']);

const INTENSE = new Set(['furious', 'afraid', 'crying', 'surprised', 'pained', 'angry']);

/** `dice` is asked once for each line: it can be the same for all of them. `enters`: whoever speaks from nowhere comes in to do it. */
function directBeats(
  own: readonly OwnLine[], voices: Map<number, string>, note: Pick<SceneDirection, 'cues' | 'mood' | 'props'>, cast: readonly CastEntry[], { homes, exits }: ReturnType<typeof haunt>, bible: Bible, place: LocationDesign | undefined, dice: (at: number) => Rng, enters = true,
): { beats: Beat[]; missing: Scene['props'] } {
  const missing: Scene['props'] = [];
  const known = new Set(cast.map(c => c.who)), solid = cast.filter(c => !bodiless(bible, c.who)).map(c => c.who);
  const windows = new Set(bible.characters.filter(isWindow).map(c => c.id));
  /** Where everyone on stage is at each moment. */
  const present = new Map<string, MarkId>(cast.flatMap(c => (c.at === 'offstage' ? [] : [[c.who, c.at] as const])));
  const feelings = new Map(cast.map(c => [c.who, c.feel as string]));
  const hands = new Map(cast.map(c => [c.who, c.held ?? bible.characters.find(p => p.id === c.who)?.held as string | undefined]));
  const things = new Set([...note.props.map(p => p.item), ...(place?.props ?? [])].map(name => thingCalled(name, bible)));
  /** What a cue points at: somebody, something that is there or, when it is not, whoever has it in their hands. */
  const aim = (reference: string | undefined, near: MarkId = 'back'): string | undefined => {
    const slug = slugify(reference ?? ''), person = slug && called(bible, slug);
    if (!slug) return undefined;
    if (person) return person.id;
    const thing = thingCalled(slug, bible), held = resolveId(slug, HELD);
    if (thing && things.has(thing)) return thing;
    const owner = held && [...hands].find(([who, what]) => what === held && present.has(who))?.[0];
    if (owner) return owner;
    if (enters && thing === slug && missing.length < 3) {
      // What the camera is asked to look at has to be there.
      missing.push({ item: thing, at: near });
      things.add(thing);
      return thing;
    }
    if (thing || held || bible.places.some(p => p.id === slug)) return undefined;
    // A white feather is not the White Crane.
    const alike = findCharacter(bible, slug, 0.5)?.id;
    return alike && present.has(alike) ? alike : undefined;
  };
  const cues = new Map<number, Cue[]>();
  for (const cue of note.cues) {
    const target = own.find(o => o.at >= cue.line) ?? own[own.length - 1];
    cues.set(target.at, [...(cues.get(target.at) ?? []), cue]);
  }

  const names = cast.map(c => ({ who: c.who, forms: formsOf(findCharacter(bible, c.who)) }));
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

  const labels = [...things].flatMap(id => (id ? [{ id, words: wordsFor(id, bible) }] : []));
  /** An object of the stage that the text names. */
  const seen = (text: string): string | undefined => {
    const words = new Set(plain(text).split(/[^\p{L}\p{N}]+/u)), around = peopleAround(passage(text));
    return labels.find(l => l.words.some(w => words.has(w)))?.id ?? (around && things.has(around) ? around : undefined);
  };

  let last: { shot: ShotId; on?: string } | null = null;
  let sinceWide = 0;
  let lastSpeaker: string | undefined;
  let lastVoice: string | undefined;
  /** The last one the text named or somebody saw doing something. */
  let lately = solid.length === 1 ? solid[0] : undefined;
  const choose = (random: Rng, options: ShotId[], on: string | undefined): ShotId => {
    const fresh = options.filter(s => !(last && last.shot === s && last.on === on));
    return random.pick(fresh.length ? fresh : options);
  };

  const beats = own.map(({ line, at }, i) => {
    const here = cues.get(at) ?? [], random = dice(at);
    const cue = here.find(c => c.shot) ?? here[0];
    const acts: Act[] = [];
    const free = (who: string): MarkId => [homes.get(who), ...FREE_MARKS].find(m => m && ![...present.values()].includes(m)) ?? 'back';
    for (const who of exits.get(at) ?? []) if (present.delete(who)) acts.push({ who, pose: undefined, feel: undefined, at: 'offstage', held: undefined });
    let comes: string | undefined;
    for (const c of here) {
      for (const act of c.acts) {
        const who = findCharacter(bible, act.who)?.id;
        if (!who || !known.has(who)) continue;
        let mark = act.at ?? (present.has(who) ? undefined : free(who));
        // A window hangs in the air rather than in front of somebody.
        if (mark && mark !== 'offstage' && windows.has(who) && [...present].some(([other, at]) => other !== who && at === mark)) mark = 'air';
        if (mark && mark !== 'offstage' && !present.has(who)) comes = who;
        if (mark === 'offstage') present.delete(who);
        else if (mark) present.set(who, mark);
        acts.push({ ...act, who, at: mark });
        if (act.feel) feelings.set(who, act.feel);
        if (act.held) hands.set(who, act.held);
      }
    }
    const said = mentioned(line.text), target = aim(cue?.on, acts.map(a => present.get(a.who)).find(Boolean)), before = own[i - 1]?.line, after = own[i + 1]?.line;
    /** They come in now, because they are needed. */
    const enter = (who: string): void => {
      const mark = free(who);
      present.set(who, mark);
      acts.push({ who, pose: undefined, feel: undefined, at: mark, held: undefined });
    };
    // Whoever the camera is asked to look at has to be there.
    if (enters && target && known.has(target) && !present.has(target) && !acts.some(a => a.who === target)) enter(target);
    const busy = acts.filter(a => present.has(a.who) && !bodiless(bible, a.who)), acting = (busy.find(a => a.who === said) ?? busy.find(a => a.pose || a.at) ?? busy.at(0))?.who;
    // A thought that nobody claimed is of whoever the picture, the narrator or the moment is about.
    const thinker = (): string | undefined => [target, after?.same && after.kind === 'n' ? mentioned(after.text) : undefined, acting, lately, solid.find(who => present.has(who))].find(who => who && solid.includes(who));
    const kind = line.kind === 'n' && voices.has(at) ? 'd' : line.kind;
    const speaker = voices.get(at) ?? (kind === 't' ? thinker() : undefined);
    if (enters && speaker && kind === 'd' && known.has(speaker) && !present.has(speaker) && !acts.some(a => a.who === speaker)) {
      // A voice from nobody would confuse.
      enter(speaker);
    }
    // «—Va a contenerse —dijo en voz baja»: the narrator is still with whoever has just spoken.
    const teller = kind === 'n' && line.same && before && before.kind !== 'n' && lastVoice && present.has(lastVoice) ? lastVoice : undefined;
    const named = speaker && present.has(speaker) ? speaker : said ?? teller ?? acting;
    // Many sentences do not name their subject; they usually go on about whoever the last one was.
    const since = lately && present.has(lately) ? lately : undefined;
    const subject = named ?? (kind !== 'n' ? undefined : ELLIPTIC.test(line.text) ? since ?? solid.find(who => present.has(who)) : random.chance(0.6) ? since : undefined);
    lately = [acting, named, target].find(who => who && solid.includes(who)) ?? lately;
    if (speaker) lastVoice = speaker;
    const effect = here.find(c => c.fx);

    let shot: ShotId;
    const thing = kind === 'n' && !target && !named ? seen(line.text) : undefined;
    let on = target ?? thing ?? subject;
    if (cue?.shot) {
      shot = cue.shot;
    } else if (i === 0) {
      shot = 'establishing';
    } else if (last && line.text.length < 48 && subject === last.on && random.chance(0.6)) {
      shot = last.shot;
    } else if (on && kind === 't') {
      shot = choose(random, ['close', 'extreme-close', 'profile'], on);
    } else if (on && speaker) {
      const heated = INTENSE.has(feelings.get(speaker) ?? '');
      const exchange = lastSpeaker !== undefined && lastSpeaker !== speaker;
      shot = heated
        ? choose(random, ['close', 'low-angle', 'close', 'extreme-close'], on)
        : exchange && present.size > 1
          ? choose(random, ['over-shoulder', 'medium', 'close', 'medium', 'two-shot'], on)
          : choose(random, ['medium', 'close', 'profile', 'full'], on);
    } else if (thing === 'crowd' || thing === 'troops') {
      shot = choose(random, ['medium', 'full', 'wide'], on);
    } else if (thing) {
      shot = choose(random, ['detail', 'close', 'medium'], on);
    } else if (on) {
      shot = choose(random, sinceWide > 5 ? ['wide', 'full', 'behind'] : ['medium', 'full', 'low-angle', 'profile', 'behind', 'close', 'high-angle'], on);
    } else {
      shot = choose(random, present.size ? ['wide', 'establishing', 'wide'] : ['wide', 'establishing', 'top-down'], undefined);
    }
    // The rock may be in the picture, but the ghost that appears on it is the news.
    if (cue?.shot && comes && on && !known.has(on) && PERSONAL.has(shot)) on = comes;
    // With nobody to look at, what is written is what the stage draws.
    if (!on && !ALONE.has(shot)) shot = shot === 'detail' || present.size ? 'wide' : 'establishing';
    if (shot === 'establishing' || shot === 'wide') {
      sinceWide = 0;
      on = target;
    } else sinceWide++;
    if (speaker) lastSpeaker = speaker;

    const held: boolean = last !== null && last.shot === shot && last.on === on;
    const move: MoveId = cue?.move ?? (i === 0 ? random.pick<MoveId>(['push-in', 'crane-down', 'pan-right', 'pan-left']) : held ? 'static' : random.pick(MOVES_BY_MOOD[note.mood]));
    last = { shot, on };

    const beat: Beat = { line: at, kind, text: line.text, shot, move, acts };
    if (speaker) beat.who = speaker;
    if (on) beat.on = on;
    if (effect?.fx) beat.fx = { kind: effect.fx, on: aim(effect.on) };
    return beat;
  });
  return { beats, missing };
}

/** The id under which the stage knows an object: one that was made for the book, or one from the store. */
function thingCalled(name: string, { builds }: Bible): string | undefined {
  const own = builds.find(b => b.id === name) ?? builds.find(b => plain(b.name) === plain(name));
  return own?.id ?? findProp(name) ?? undefined;
}

/** What the text may call an object: the name that it was given, or the first word of its label and the last one of its id. */
function wordsFor(id: string, { builds }: Bible): string[] {
  const own = builds.find(b => b.id === id), label = plain(own?.name ?? PROPS[id as PropId]?.label ?? '');
  return [label.split(' ')[0], id.split('-').at(-1)!, ...(own ? [id.split('-')[0]] : [])].filter(w => w.length > 3);
}

/** Shots that need nobody. The stage draws a wide one instead of the others when there is no one to look at. */
export const ALONE: ReadonlySet<ShotId> = new Set<ShotId>(['establishing', 'wide', 'top-down']);

/** Chooses again the camera of the lines nobody has chosen one for. The others stay as they are, and count for what comes next. */
export function reframe(scene: Scene, bible: Bible): Scene {
  const { beats } = scene;
  if (!beats.some(b => b.auto)) return scene;
  const own = beats.map(({ kind, text }, at) => ({ line: { kind, text }, at })), voices = new Map(beats.flatMap(({ who }, at) => (who ? [[at, who] as const] : [])));
  const cues = beats.map(({ shot, on = '', move, acts, auto }, line): Cue => ({ line, acts, fx: undefined, ...(auto ? { shot: undefined, on: '', move: undefined } : { shot, on, move }) }));
  const views = directBeats(own, voices, { mood: scene.mood, cues, props: scene.props }, scene.cast, { homes: new Map(), exits: new Map() }, bible, bible.places.find(p => p.id === scene.place) ?? bible.places[0], at => rng(`${beats[at].line}:${beats[at].auto}`), false).beats;
  let same = true;
  const next = beats.map((beat, i): Beat => {
    const { shot, on, move } = views[i];
    if (!beat.auto || (shot === beat.shot && on === beat.on && move === beat.move && !beat.with)) return beat;
    same = false;
    const { on: _, with: __, ...rest } = beat;
    return { ...rest, shot, move, ...(on && { on }) };
  });
  return same ? scene : { ...scene, beats: next };
}

/** Who would say each line of dialogue without a name, taking turns with those that have one. By their position in the scene. */
export function takeTurns({ beats, cast }: Pick<Scene, 'beats' | 'cast'>, lines: readonly Line[], bible: Bible): Map<number, string> {
  const own = beats.map(({ kind, line }, at) => ({ line: { kind, same: lines[Math.floor(line)]?.same ?? (line % 1 ? true : undefined) }, at }));
  const said = new Map(beats.flatMap(({ who, kind }, at) => (who && kind === 'd' ? [[at, who] as const] : []))), known = new Set(said.keys());
  fillSpeakers(own, said, cast.map(c => bible.characters.find(p => p.id === c.who)).filter(c => c && !ANIMALS.includes(c.species)).map(c => c!.id));
  for (const at of known) said.delete(at);
  return said;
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
export const readingTime = (text: string): number => (text ? Math.max(1.6, 0.7 + text.length / 15.5) : 0);

/** How long a moment without words lasts when nobody says it. */
export const SILENCE = 2.5;
/** Seconds of silence after a line, besides the usual breath. */
export const pauseAfter = ({ text, hold }: Pick<Beat, 'text' | 'hold'>): number => hold ?? (text ? 0 : SILENCE);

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
    now = end + GAP + pauseAfter(beat);
    return { start, end };
  });
  return { cues, duration: now + 0.4 };
}
