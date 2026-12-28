/**
 * The shared contract: what a book, its visual bible and its scenes look like.
 *
 * Three layers, from slow to fast:
 *   bible   – decided once per book and grown as chapters are read. It is why a
 *             character looks the same in chapter 1 and chapter 40.
 *   scene   – where, when, who, and what mood.
 *   beat    – one line of text with its camera, acting and effects.
 */
import {
  ACCESSORIES, AGES, ARTS, BACKDROPS, BEARDS, BUILDS, CULTURES, EMOTIONS, FIGURES, FLORA, FX, HAIRS, HEADWEARS, HELD, LANDFORMS, LAYOUTS,
  MARKS, MOODS, MOVES, OUTFITS, POSES, ROOMS, SHOTS, SPECIES, STRUCTURES, SURFACES, TIMES, TRAITS, WATERS, WEATHERS,
  type ArtId, type Entry,
} from './catalog.ts';
import { anyOf, bool, color, int, list, num, obj, oneOf, ref, str, type Infer, type Shape } from './tolerant.ts';

/** Which layer of reality a scene belongs to. Each one is drawn with its own art direction. */
export const REGISTERS = {
  now: { label: 'Presente' },
  memory: { label: 'Recuerdo', hint: 'flashback' },
  dream: { label: 'Sueño', hint: 'dream, vision, hallucination, inner world' },
  tale: { label: 'Leyenda', hint: 'a story told by a character, myth, document' },
} satisfies Record<string, Entry>;
export type RegisterId = keyof typeof REGISTERS;

/* ------------------------------------------------------------------ */
/* Bible                                                               */
/* ------------------------------------------------------------------ */

export const CharacterDesign = obj(
  {
    id: ref('short id'),
    name: str(60),
    aliases: list(str(40), 8),
    role: str(140),
    species: oneOf(SPECIES, 'human', 'species'),
    figure: oneOf(FIGURES, 'neutral', 'figure'),
    age: oneOf(AGES, 'adult', 'age'),
    build: oneOf(BUILDS, 'average', 'build'),
    height: num(0.4, 3, 1),
    skin: color('#d9a883'),
    eyes: color('#4a3426'),
    hair: oneOf(HAIRS, 'short', 'hair'),
    hairColor: color('#2b1d14'),
    beard: oneOf(BEARDS, 'none', 'beard'),
    outfit: oneOf(OUTFITS, 'tunic', 'outfit'),
    colors: list(color('#6b5a48'), 3),
    headwear: oneOf(HEADWEARS, 'none', 'headwear'),
    accessories: list(anyOf(ACCESSORIES, 'accessory'), 3),
    traits: list(anyOf(TRAITS, 'trait'), 4),
    held: oneOf(HELD, 'none', 'held'),
    pitch: num(-1, 1, 0),
    pace: num(-1, 1, 0),
  },
  {
    aliases: 'other names the text uses for them',
    role: 'who they are, one short phrase',
    height: 'compared to others of their age: 1 = average, 0.9 short, 1.1 tall; never metres',
    colors: 'main, secondary, accent of the clothes (for creatures: coat, belly, markings)',
    held: 'what they usually carry',
    pitch: 'voice: -1 deep, 1 high',
    pace: 'voice: -1 slow, 1 fast',
  },
);
export type CharacterDesign = Infer<typeof CharacterDesign>;

export const LocationDesign = obj(
  {
    id: ref('short id'),
    name: str(80),
    inside: bool(false),
    room: oneOf(ROOMS, 'living-room', 'room'),
    land: oneOf(LANDFORMS, 'plain', 'land'),
    ground: anyOf(SURFACES, 'ground'),
    water: oneOf(WATERS, 'none', 'water'),
    backdrop: oneOf(BACKDROPS, 'hills', 'backdrop'),
    flora: list(anyOf(FLORA, 'flora'), 4),
    culture: oneOf(CULTURES, 'rustic', 'culture'),
    layout: oneOf(LAYOUTS, 'none', 'layout'),
    structures: list(anyOf(STRUCTURES, 'structure'), 4),
    ruined: bool(false),
    props: list(str(60, '', 'prop'), 10),
    colors: list(color('#8a7a5a'), 4),
  },
  {
    inside: 'true = a room (uses room); false = outdoors (uses land, water, backdrop, flora, layout, structures)',
    ground: 'also the floor when inside',
    layout: 'how the structures are arranged',
    props: 'ids from the prop list or from your own builds',
    colors: 'the colour identity of the place: 2-4 colours',
  },
);
export type LocationDesign = Infer<typeof LocationDesign>;

/**
 * A custom object sculpted by the model, one text line per part. See
 * `blueprint.ts` for the language.
 */
export const BuildDesign = obj(
  {
    id: ref('short id'),
    name: str(60),
    kind: oneOf({ prop: { label: 'Objeto' }, landmark: { label: 'Hito' } }, 'prop', '"prop" | "landmark"'),
    parts: list(str(240, '', 'line'), 60),
  },
  { kind: 'prop = furniture or object size; landmark = building size, stands behind the action' },
);
export type BuildDesign = Infer<typeof BuildDesign>;

export const ArtPlan = obj(
  {
    now: oneOf(ARTS, 'watercolor', 'art'),
    memory: oneOf(ARTS, 'pencil', 'art'),
    dream: oneOf(ARTS, 'papercut', 'art'),
    tale: oneOf(ARTS, 'shadow', 'art'),
    why: str(300),
  },
  {
    now: 'the main look of the book',
    memory: 'flashbacks',
    dream: 'dreams, visions, inner worlds',
    tale: 'legends and stories told inside the story',
    why: 'one sentence for the reader, in the language of the book',
  },
);
export type ArtPlan = Infer<typeof ArtPlan>;

export interface Bible {
  logline: string;
  genre: string;
  era: string;
  arts: ArtPlan;
  characters: CharacterDesign[];
  places: LocationDesign[];
  builds: BuildDesign[];
}

/* ------------------------------------------------------------------ */
/* Scenes                                                              */
/* ------------------------------------------------------------------ */

export const CastEntry = obj(
  {
    who: ref('character id'),
    at: oneOf(MARKS, 'center', 'mark'),
    pose: oneOf(POSES, 'stand', 'pose'),
    feel: oneOf(EMOTIONS, 'neutral', 'emotion'),
    held: anyOf(HELD, 'held'),
  },
  { held: '"" unless different from usual' },
);
export type CastEntry = Infer<typeof CastEntry>;

export const Act = obj(
  {
    who: ref('character id'),
    pose: anyOf(POSES, 'pose'),
    feel: anyOf(EMOTIONS, 'emotion'),
    at: anyOf(MARKS, 'mark'),
    held: anyOf(HELD, 'held'),
  },
  { held: 'what they take in their hands now; "none" to put it away' },
);
export type Act = Infer<typeof Act>;

const Cue = obj(
  {
    line: int(-1),
    shot: anyOf(SHOTS, 'shot'),
    on: ref('character or prop id'),
    move: anyOf(MOVES, 'move'),
    acts: list(Act, 6),
    fx: anyOf(FX, 'fx'),
  },
  {
    line: 'line number where it happens',
    shot: '"" lets the engine choose',
    on: 'who or what the camera looks at, and where the fx appears',
    move: '"" lets the engine choose',
    acts: 'who changes pose, emotion, place or what they hold at this line; "" keeps what they had',
    fx: '"" most of the time',
  },
);
export type Cue = Infer<typeof Cue>;

const Voice = obj({ line: int(-1), who: ref('character id') });
export type Voice = Infer<typeof Voice>;

const staging = {
  from: int(-1),
  title: str(80),
  place: ref('place id'),
  time: oneOf(TIMES, 'afternoon', 'time'),
  weather: list(anyOf(WEATHERS, 'weather'), 2),
  mood: oneOf(MOODS, 'serene', 'mood'),
  register: oneOf(REGISTERS, 'now', '"now" | "memory" | "dream" | "tale"'),
  cast: list(CastEntry, 8),
  props: list(obj({ item: str(60, '', 'prop'), at: oneOf(MARKS, 'back-left', 'mark') }), 6),
  cues: list(Cue, 160),
};
export const SceneDirection = obj({ ...staging, voices: list(Voice, 400) });
export type SceneDirection = Infer<typeof SceneDirection>;

/** What is asked of the model: the voices go apart, but if it writes them in the scenes they are welcome. */
const asked = obj(staging, {
  from: 'first line of the scene; it lasts until the next scene starts',
  title: 'in the language of the book',
  props: 'objects of this scene that the place lacks',
  cues: 'camera, acting and effects; two of every three lines have one',
});
const StagedScene: Shape<SceneDirection> = { parse: SceneDirection.parse, json: asked.json, doc: asked.doc };

/**
 * What the model answers after reading a stretch of a chapter. The voices come before the scenes, and all together:
 * whoever listens to the whole conversation before staging it mixes up fewer voices and forgets none.
 */
export const ChapterDirection = obj(
  {
    newCharacters: list(CharacterDesign, 12),
    newPlaces: list(LocationDesign, 8),
    newBuilds: list(BuildDesign, 4),
    voices: list(Voice, 400),
    scenes: list(StagedScene, 12),
    synopsis: str(900),
  },
  {
    newCharacters: 'only people not in the bible yet',
    newPlaces: 'only places not in the bible yet',
    newBuilds: 'custom objects this text needs and the prop list lacks',
    voices: 'who says each D line and who thinks each T line, from the first to the last',
    synopsis: 'what happens in these lines, in two or three sentences with names, in the language of the book; whoever directs the next chapters will read it',
  },
);
export type ChapterDirection = Infer<typeof ChapterDirection>;

/** What the model answers after surveying the whole book. */
export const BookSurvey = obj(
  {
    logline: str(400),
    genre: str(80),
    era: str(80),
    arts: ArtPlan,
    characters: list(CharacterDesign, 14),
    places: list(LocationDesign, 8),
    builds: list(BuildDesign, 4),
  },
  {
    logline: 'one sentence without spoilers, in the language of the book',
    genre: 'in the language of the book',
    era: 'period and setting, in the language of the book',
  },
);
export type BookSurvey = Infer<typeof BookSurvey>;

/** What the model answers after looking for the chapters in the outline of a book. */
export const BookContents = obj({
  chapters: list(obj(
    { line: int(-1), title: str(140), story: bool(true) },
    { line: 'number of the row where it starts', title: 'as the book prints it, in its language', story: 'false = not part of the story, to be left out' },
  ), 1200),
});
export type BookContents = Infer<typeof BookContents>;

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

/** n = narration, d = dialogue, t = thought, b = scene break printed in the book. */
export type LineKind = 'n' | 'd' | 't' | 'b';

/** The smallest unit of text: one caption, one voice. The model annotates lines; it never rewrites them. */
export interface Line {
  kind: LineKind;
  text: string;
  /** It goes on in the paragraph of the line before: `—No —dijo Ana—. Vete.` is three lines and one paragraph. */
  same?: true;
}

export interface Beat {
  /**
   * Index of the line inside its chapter. Whoever directs by hand can cut a line in pieces and leave moments
   * without words between two of them: those have a number in between, so 12.5 still comes from line 12. The long
   * lines that are cut by themselves are 12, 12.33 and 12.67.
   */
  line: number;
  kind: LineKind;
  /** Empty = a moment without words. */
  text: string;
  /** Character id of the speaker, when known. */
  who?: string;
  shot: NonNullable<Cue['shot']>;
  on?: string;
  /** Who shares a shot of two. Without it, whoever they are dealing with. */
  with?: string;
  move: NonNullable<Cue['move']>;
  acts: Act[];
  fx?: { kind: NonNullable<Cue['fx']>; on?: string };
  /** Seconds of silence when it ends. */
  hold?: number;
  /** Nobody has chosen this camera: it changes with what happens. Each number is another proposal. */
  auto?: number;
  /** The luck of the camera: another word is the same shot from another angle. Without it, it depends on the place of the line. */
  take?: string;
}

/** Timing of the recorded voice for each beat, in seconds. */
export interface SceneAudio {
  file: string;
  duration: number;
  cues: { start: number; end: number }[];
}

export interface Scene {
  id: string;
  chapter: number;
  /** Position inside the chapter. */
  index: number;
  title: string;
  place: string;
  time: SceneDirection['time'];
  weather: SceneDirection['weather'];
  mood: SceneDirection['mood'];
  register: RegisterId;
  /** Overrides the art direction of the register. */
  art?: ArtId;
  cast: CastEntry[];
  props: SceneDirection['props'];
  beats: Beat[];
  audio?: SceneAudio;
  /** What happens from here on, for whoever directs what follows. Only in the first scene of each answer. */
  story?: string;
}

/* ------------------------------------------------------------------ */
/* Library                                                             */
/* ------------------------------------------------------------------ */

export type ChapterStatus = 'idle' | 'queued' | 'directing' | 'voicing' | 'ready' | 'error';

/** One of the ways in which a chapter has been directed. They are kept, to compare them and to choose. */
export interface Take {
  /** 1 is the first one. */
  id: number;
  /** When it was finished. Null in those from before this was written down, which know nothing else either. */
  at: string | null;
  /** The model that directed it. Null = none, it was improvised. */
  by: string | null;
  effort?: Effort;
  /** Someone has changed it by hand, or has made it that way from the beginning. */
  hand?: true;
  /** How much of the story it was given. */
  context?: Context | null;
  scenes: number;
  /** Scenes that have a recorded voice. */
  voiced: number;
  notice?: string;
  /** What it cost, and how long it took to direct it. */
  usage?: Usage;
  seconds?: number;
}

export interface ChapterInfo {
  title: string;
  lines: number;
  words: number;
  status: ChapterStatus;
  /** Every way in which it has been directed to the end, the oldest first. */
  takes: Take[];
  /** The one of them that is watched unless someone asks for another. 0 = there is none yet. */
  take: number;
  /** Scenes that can already be watched: those of that take, or the first ones of a chapter that has none. */
  scenes: string[];
  /** Another number whenever anything in them changes. */
  edition: number;
  /** Scenes that already have a recorded voice. */
  voiced: number;
  /** 0..1 while directing or voicing. */
  progress?: number;
  error?: string;
  /** Something the reader should know although the chapter works. */
  notice?: string;
  /** What is watched was directed or changed by hand. */
  hand?: true;
}

/**
 * Where the list of chapters came from.
 *   contents – the table of contents of the file
 *   headings – the titles recognised in the text
 *   none     – neither: the text is whole, or cut into pieces
 *   ai       – a model read an outline of the book
 */
export type IndexSource = 'contents' | 'headings' | 'none' | 'ai';

export interface BookIndex {
  /** Null in books loaded before this was written down. */
  from: IndexSource | null;
  /** Another number whenever the chapters are others. */
  edition: number;
  /** The model that made it. */
  by?: string;
  /** Words it left out because they are not part of the story. */
  left?: number;
  /** The one it had before is still there. */
  undo?: boolean;
  /** 0..1 while a model is making another one. */
  progress?: number;
  /** Why the last attempt did not work. */
  error?: string;
}

/** Who directs a book, and how much of it they get to know. */
export type Director = Pick<Settings, 'provider' | 'model' | 'effort' | 'context'>;

export interface BookInfo {
  id: string;
  title: string;
  author: string;
  language: string;
  format: BookFormat;
  createdAt: string;
  words: number;
  cover: Cover | null;
  chapters: ChapterInfo[];
  index: BookIndex;
  /** Null = whoever is chosen in the settings. */
  director: Director | null;
  /** Null until the book has been surveyed. */
  bible: Bible | null;
  surveying?: boolean;
  /** While something waits for the agent of the reader: when it last came by, in ISO, or null if it has not come yet. */
  agent?: { seen: string | null };
  narrator: NarratorVoice;
  usage: Usage;
  /** Who brought it. Null in those from before there were users, which belong to whoever runs the application. */
  owner: string | null;
  /** Since when anyone can watch it. Null = only its owner. */
  published: string | null;
  /** Only in a version: the public book it directs in its own way. They share the text and nothing else. */
  of?: { id: string; owner: string | null };
  /** It belongs to someone else, and this is what can be seen from outside. */
  guest?: true;
}

export type BookFormat = 'pdf' | 'epub' | 'text' | 'demo';

/** Nobody has directed it yet, or it stopped halfway. */
export const isPending = ({ status, scenes }: ChapterInfo): boolean => status === 'error' || (status === 'idle' && !scenes.length);

export const isWorking = ({ status }: ChapterInfo): boolean => status === 'queued' || status === 'directing' || status === 'voicing';

/** The cover printed in the book, a picture taken from its own stage or one that its owner chose. */
export interface Cover {
  from: 'book' | 'stage' | 'own';
  version: number;
  /** What there was before choosing one, to go back to it. */
  was?: 'book' | 'stage';
}

export type NarratorVoice = 'low' | 'high';

/** What directing the book has cost so far. */
export interface Usage {
  calls: number;
  input: number;
  output: number;
  /** Dollars, when the service says how much it charges. */
  cost?: number;
}

export type BookSummary = Pick<BookInfo, 'id' | 'title' | 'author' | 'language' | 'format' | 'createdAt' | 'words' | 'cover' | 'owner' | 'published' | 'of'> & {
  chapters: number;
  chaptersReady: number;
  scenes: number;
  art: ArtId | null;
};

export const summarize = ({ id, title, author, language, format, createdAt, words, cover, owner, published, of, chapters, bible }: BookInfo): BookSummary => ({
  id, title, author, language, format, createdAt, words, cover, owner, published, ...(of && { of }),
  chapters: chapters.length,
  chaptersReady: chapters.filter(chapter => chapter.scenes.length > 0).length,
  scenes: chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0),
  art: bible?.arts.now ?? null,
});

/** A book in the public library. */
export type PublicBook = BookSummary & {
  /** Chapters with something to watch, whoever directed them. */
  watchable: number;
  /** How many people have directed some of it, besides its owner. */
  others: number;
};

/** What someone has directed of a public book. The one of its owner is the first. */
export interface Version {
  /** The book to ask for to watch it. */
  id: string;
  by: string | null;
  original: boolean;
  mine: boolean;
  published: boolean;
  /** Another number whenever anything changes in it. */
  stamp: number;
  /** Something of it is being directed. */
  busy: boolean;
  /** The edition of each chapter that can be watched, by its position. */
  chapters: Record<number, number>;
  /** Those that have been directed in more than one way, and which one its author prefers. */
  takes: Record<number, { now: number; all: Pick<Take, 'id' | 'at' | 'by' | 'effort' | 'hand'>[] }>;
}

export type LibraryEvent =
  | { type: 'book'; book: BookInfo }
  | { type: 'removed'; id: string }
  | { type: 'settings'; settings: Settings };

/** What the reading page needs of one chapter. */
export interface ChapterContent {
  lines: Line[];
  scenes: Scene[];
  /** The one of its `ChapterInfo` when it was read. */
  edition: number;
  /** Which of the ways in which it has been directed this is. 0 = none of them is finished. */
  take: number;
}

/** `effort`: whether it can be told how much to think. */
export const PROVIDERS = {
  'claude-cli': { label: 'Claude Code', hint: 'Usa la sesión de Claude Code de este equipo', effort: true },
  agent: { label: 'Claude Code o Codex, con tu token', hint: 'El agente de tu equipo, con tu plan y sin instalar nada: recoge el trabajo por la API', effort: false },
  'claude-api': { label: 'API de Claude', hint: 'Usa tu cuenta de la API de Anthropic, con sesión o con clave', effort: true },
  codex: { label: 'ChatGPT (Codex)', hint: 'Usa la sesión de Codex de este equipo, con tu plan de ChatGPT', effort: true },
  gemini: { label: 'Gemini de Google', hint: 'Usa Antigravity CLI o Gemini CLI, con tu cuenta de Google o con clave', effort: true },
  grok: { label: 'Grok', hint: 'Usa Grok Build, el programa de xAI, con tu cuenta o con clave', effort: true },
  openrouter: { label: 'OpenRouter', hint: 'Cualquier modelo de OpenRouter, con tu clave', effort: true },
  lmstudio: { label: 'LM Studio', hint: 'Un modelo local: el libro no sale de este equipo', effort: false },
  none: { label: 'Sin IA', hint: 'Dirección automática por palabras clave, limitada pero inmediata', effort: false },
} satisfies Record<string, Entry & { effort: boolean }>;
export type CustomId = `custom-${string}`;
export type ProviderId = keyof typeof PROVIDERS | CustomId;

/** A service the reader added: anything that speaks the chat completions protocol of OpenAI. */
export interface CustomProvider {
  id: CustomId;
  name: string;
  /** Base address, up to and including its version: `https://example.com/v1`. */
  url: string;
  /** The one it uses when no other is chosen. */
  model: string;
}

export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];

/** What a model does when it lacks a level: the next one it has, or the one before. Null if it has none. */
export function nearestEffort(wanted: Effort, has: readonly Effort[] = EFFORTS): Effort | null {
  const from = EFFORTS.indexOf(wanted);
  return [...EFFORTS.slice(from), ...EFFORTS.slice(0, from).reverse()].find(e => has.includes(e)) ?? null;
}

/**
 * How much of the story a model reads before it directs a chapter, besides the sheets of people and places.
 * It always includes the whole chapter and what is known of the ones before. These are the chapters around it that
 * it reads in full. Null = none of this, only the last scene before.
 */
export interface Context {
  before: number;
  after: number;
}
export const MOST_CONTEXT: Context = { before: 300, after: 100 };

/** Close enough to warn of what something will cost. */
export const tokensIn = (text: string): number => {
  const dense = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  return Math.ceil(dense + (text.length - dense) / 3.4);
};
export const TOKENS_PER_WORD = 1.7;

export interface Settings {
  provider: ProviderId;
  /** Empty = the provider's default. */
  model: string;
  effort: Effort;
  context: Context | null;
  /** Record voices after directing a chapter. */
  voices: boolean;
  /** Direct the next chapter while one is being watched. */
  ahead: boolean;
  custom: CustomProvider[];
}

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  hint: string;
  effort: boolean;
  ready: boolean;
  /** Why it is not ready, or how it is reached. */
  detail: string;
  /** Only suggestions, the best one first: any other name can be written. */
  models: string[];
  /** The levels of the models that do not have them all. */
  efforts?: Record<string, Effort[]>;
  /** For those reached with a key: whether there is one, and never which. `page` means that it was written in the settings. */
  key?: { from: 'page' | 'file' | null };
}

/** Who is looking, and whether that matters. */
export interface SessionInfo {
  required: boolean;
  user: string | null;
  /** Without any, someone has to create the first one from the terminal. */
  users: boolean;
  /** Runs the application: the programs and the services of this computer are theirs. */
  admin: boolean;
  /** Whether anyone can create an account. */
  signUp: boolean;
}

export interface VoiceBankInfo {
  language: string;
  name: string;
  speakers: number;
}

/** Everything the interface needs to know about the machine it runs on. */
export interface AppState {
  settings: Settings;
  providers: ProviderStatus[];
  voices: VoiceBankInfo[];
}
