/**
 * A small schema language for data written by language models.
 *
 * A normal validator answers "is this valid?" and throws the scene away when a
 * model writes `"fortress"` where we expected `"castle"`. These shapes answer
 * "what is the closest valid thing?" instead: `parse` never throws and always
 * returns something the stage can draw. The same definition also yields the
 * JSON Schema for structured output and a terse, TypeScript-like description
 * for prompts, so the three can never drift apart.
 */
import { ids, type Entry } from './catalog.ts';

export interface Shape<T> {
  parse(value: unknown): T;
  json(): Record<string, unknown>;
  doc(indent?: string): string;
}

export type Infer<S> = S extends Shape<infer T> ? T : never;

export const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const slugify = (text: string): string =>
  plain(text)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/** Words models like to use for things the catalog names differently. */
const SYNONYMS: Record<string, string> = {
  // structures
  cottage: 'house', cabin: 'hut', mansion: 'palace', manor: 'palace', fortress: 'castle', keep: 'castle',
  citadel: 'castle', cathedral: 'church', monastery: 'temple', mosque: 'temple', market: 'stall', shop: 'stall',
  mill: 'windmill', fountain: 'well', obelisk: 'monolith', graveyard: 'tomb', mausoleum: 'tomb', pier: 'dock',
  boat: 'ship', starship: 'spaceship', stairs: 'stairway', arch: 'gate', torii: 'gate', apartment: 'skyscraper',
  // land and ground
  mountain: 'peaks', mountains: 'peaks', forest: 'hills', desert: 'dunes', beach: 'shore', coast: 'shore',
  cave: 'cavern', city: 'plain', field: 'plain', lakeside: 'riverbank', marsh: 'swamp', sky: 'floating',
  stone: 'rock', street: 'cobble', wood: 'planks', concrete: 'asphalt', tiles: 'flagstone', tile: 'flagstone', soil: 'dirt',
  // time and weather
  day: 'morning', daytime: 'morning', midday: 'noon', evening: 'sunset', midnight: 'night', twilight: 'dusk', sunrise: 'dawn',
  cloudy: 'overcast', rainy: 'rain', snowy: 'snow', foggy: 'fog', sunny: 'clear', none: 'none', thunderstorm: 'storm', windy: 'dust',
  // mood
  peaceful: 'serene', calm: 'serene', happy: 'joyful', funny: 'playful', comedic: 'playful', humorous: 'playful', sad: 'melancholic',
  nostalgic: 'melancholic', suspenseful: 'tense', suspense: 'tense', scary: 'horror', ominous: 'horror', dark: 'mysterious',
  heroic: 'epic', angry: 'furious', solemn: 'sacred', surreal: 'dreamlike', hopeful: 'triumphant', lonely: 'desolate',
  // people
  elf: 'human', dwarf: 'human', demon: 'human', vampire: 'human', god: 'human', man: 'human', woman: 'human', cyborg: 'robot', android: 'robot',
  spirit: 'ghost', fairy: 'wisp', lion: 'tiger', goat: 'deer', donkey: 'horse', cow: 'ox', crow: 'bird', raven: 'bird', eagle: 'bird',
  snake: 'serpent', wyvern: 'dragon', drake: 'dragon', lung: 'eastern-dragon', male: 'masculine', female: 'feminine', young: 'teen', youth: 'teen', old: 'elder', elderly: 'elder', 'middle-aged': 'adult',
  muscular: 'athletic', thin: 'slim', fat: 'stout', heavy: 'stout', medium: 'average', normal: 'average',
  hanfu: 'robe', robes: 'robe', cultivator: 'robe', jeans: 'casual', 't-shirt': 'casual', trenchcoat: 'coat', jacket: 'coat', plate: 'armor',
  knight: 'armor', monk: 'priest', nun: 'priest', princess: 'gown', tuxedo: 'suit', military: 'uniform', soldier: 'uniform',
  standing: 'stand', sitting: 'sit', seated: 'sit', kneeling: 'kneel', walking: 'walk', running: 'run', fighting: 'guard', casting: 'cast',
  meditating: 'meditate', lying: 'lie', sleeping: 'lie', reading: 'read', praying: 'pray', pointing: 'point', bowing: 'bow', crouching: 'crouch',
  angry_: 'angry', scared: 'afraid', fearful: 'afraid', shocked: 'surprised', serious: 'determined', worried: 'suspicious', joyful_: 'happy',
  smiling: 'happy', arrogant: 'smug', proud_: 'smug', exhausted: 'tired', hurt: 'pained', loving: 'tender',
  // direction
  'close-up': 'close', closeup: 'close', 'extreme-close-up': 'extreme-close', 'medium-shot': 'medium', 'wide-shot': 'wide', 'full-shot': 'full',
  ots: 'over-shoulder', aerial: 'top-down', overhead: 'top-down', insert: 'detail', zoom: 'push-in', 'zoom-in': 'push-in', 'zoom-out': 'pull-out',
  dolly: 'push-in', still: 'static', front: 'center', middle: 'center', background: 'back', thunder: 'lightning', earthquake: 'shake',
};

const tokens = (text: string): string[] => plain(text).split(/[^\p{L}\p{N}]+/u).filter(t => t.length > 2);

/** Finds the catalog id closest to whatever was written, or null when nothing resembles it. */
export function resolveId<K extends string>(value: unknown, catalog: Record<K, Entry>): K | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const slug = slugify(value);
  if (slug in catalog) return slug as K;

  const compact = slug.replace(/-/g, '');
  for (const id of ids(catalog)) {
    if (id.replace(/-/g, '') === compact || slugify(catalog[id].label) === slug) return id;
  }
  const synonym = SYNONYMS[slug];
  if (synonym && synonym in catalog) return synonym as K;
  if (slug.endsWith('s') && slug.slice(0, -1) in catalog) return slug.slice(0, -1) as K;

  const words = tokens(value);
  let best: K | null = null;
  let bestScore = 0;
  for (const id of ids(catalog)) {
    const own = tokens(id);
    const label = tokens(catalog[id].label);
    let score = 0;
    for (const word of words) {
      const root = SYNONYMS[word] ?? word;
      if (own.includes(word) || own.includes(root)) score += 3;
      else if (label.includes(word)) score += 2.5;
      else if (own.some(o => o.length > 3 && (o.startsWith(word) || word.startsWith(o)))) score += 1.5;
    }
    score /= Math.max(1, own.length * 0.5 + 0.5);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return bestScore >= 1 ? best : null;
}

const NAMED_COLORS: Record<string, string> = {
  black: '#1b1a1d', white: '#f3f0e8', gray: '#85858a', grey: '#85858a', silver: '#c3c8cf', red: '#b3322c', crimson: '#8e1c2b', pink: '#e79ab0',
  orange: '#d9772f', yellow: '#e2b93b', gold: '#d3a13a', golden: '#d3a13a', brown: '#6d4a2f', tan: '#c7a27a', beige: '#dcc9a8', cream: '#efe3c8',
  green: '#4c8a4f', jade: '#4fa583', emerald: '#2c8d63', olive: '#75793c', teal: '#2f8583', cyan: '#4fb9c9', blue: '#3b66a6', navy: '#22315c',
  azure: '#5b9bd5', indigo: '#403a83', violet: '#7a55a8', purple: '#6b3f8f', lavender: '#b3a2d6', blonde: '#e0c074', blond: '#e0c074', auburn: '#7c3a24',
  negro: '#1b1a1d', blanco: '#f3f0e8', rojo: '#b3322c', azul: '#3b66a6', verde: '#4c8a4f', amarillo: '#e2b93b', gris: '#85858a', dorado: '#d3a13a',
  plateado: '#c3c8cf', morado: '#6b3f8f', rosa: '#e79ab0', marron: '#6d4a2f', castano: '#5b3a24', rubio: '#e0c074', naranja: '#d9772f', celeste: '#5b9bd5',
};

export function parseColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  const long = /#([0-9a-f]{6})\b/.exec(text);
  if (long) return `#${long[1]}`;
  const short = /#([0-9a-f])([0-9a-f])([0-9a-f])\b/.exec(text);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const words = plain(text).split(/[^a-z]+/).reverse();
  for (const word of words) if (NAMED_COLORS[word]) return NAMED_COLORS[word];
  return null;
}

/* ------------------------------------------------------------------ */
/* Shapes                                                              */
/* ------------------------------------------------------------------ */

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export const str = (max = 200, fallback = '', doc = 'string'): Shape<string> => ({
  parse(value) {
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (typeof value !== 'string') return fallback;
    const text = value.replace(/\s+/g, ' ').trim();
    return text ? text.slice(0, max) : fallback;
  },
  json: () => ({ type: 'string' }),
  doc: () => doc,
});

/** An identifier that other parts of the data refer to. */
export const ref = (doc = 'id'): Shape<string> => ({
  parse: value => (typeof value === 'string' || typeof value === 'number' ? slugify(String(value)).slice(0, 48) : ''),
  json: () => ({ type: 'string' }),
  doc: () => doc,
});

export const num = (min: number, max: number, fallback: number): Shape<number> => ({
  parse(value) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? parseFloat(value) : NaN;
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  },
  json: () => ({ type: 'number' }),
  doc: () => `${min}..${max}`,
});

export const int = (fallback = 0): Shape<number> => ({
  parse(value) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? parseInt(value.replace(/[^\d-]/g, ''), 10) : NaN;
    return Number.isFinite(n) ? Math.round(n) : fallback;
  },
  json: () => ({ type: 'integer' }),
  doc: () => 'int',
});

export const bool = (fallback = false): Shape<boolean> => ({
  parse(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return /^(true|yes|si|sí|1)$/i.test(value.trim());
    return typeof value === 'number' ? value !== 0 : fallback;
  },
  json: () => ({ type: 'boolean' }),
  doc: () => 'boolean',
});

export const color = (fallback: string): Shape<string> => ({
  parse: value => parseColor(value) ?? fallback,
  json: () => ({ type: 'string' }),
  doc: () => '#hex',
});

/** One id of a catalog. `name` is how prompts refer to the list, which is printed once elsewhere. */
export const oneOf = <K extends string>(catalog: Record<K, Entry>, fallback: NoInfer<K>, name: string): Shape<K> => ({
  parse: value => resolveId(value, catalog) ?? fallback,
  json: () => ({ type: 'string', enum: ids(catalog) }),
  doc: () => name,
});

/**
 * Like `oneOf`, but an unknown or missing value stays undefined so the engine can decide.
 * Structured output makes every field required, so the empty string stands for "nothing".
 */
export const anyOf = <K extends string>(catalog: Record<K, Entry>, name: string): Shape<K | undefined> => ({
  parse: value => resolveId(value, catalog) ?? undefined,
  json: () => ({ type: 'string', enum: ['', ...ids(catalog)] }),
  doc: () => name,
});

export const list = <T>(item: Shape<T>, max = 50): Shape<Exclude<T, undefined>[]> => ({
  parse(value) {
    const source = Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value];
    const result: Exclude<T, undefined>[] = [];
    for (const entry of source) {
      if (result.length >= max) break;
      const parsed = item.parse(entry);
      if (parsed === undefined || parsed === '') continue;
      if (typeof parsed === 'string' && (result as unknown[]).includes(parsed)) continue;
      result.push(parsed as Exclude<T, undefined>);
    }
    return result;
  },
  json() {
    const items = item.json();
    if (Array.isArray(items.enum)) items.enum = items.enum.filter(value => value !== '');
    return { type: 'array', items };
  },
  doc: indent => `${item.doc(indent)}[]`,
});

type Fields = Record<string, Shape<unknown>>;
type ObjectOf<F extends Fields> = { [K in keyof F]: Infer<F[K]> };

export interface ObjectShape<F extends Fields> extends Shape<ObjectOf<F>> {
  fields: F;
}

/** `notes` adds a short comment after a field in the prompt description. */
export const obj = <F extends Fields>(fields: F, notes: Partial<Record<keyof F, string>> = {}): ObjectShape<F> => ({
  fields,
  parse(value) {
    const source = asRecord(value);
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(fields)) result[key] = fields[key].parse(source[key]);
    return result as ObjectOf<F>;
  },
  json: () => ({
    type: 'object',
    properties: Object.fromEntries(Object.entries(fields).map(([key, shape]) => [key, shape.json()])),
    required: Object.keys(fields),
    additionalProperties: false,
  }),
  doc(indent = '') {
    const inner = `${indent}  `;
    const lines = Object.entries(fields).map(([key, shape]) => {
      const note = notes[key as keyof F];
      return `${inner}${key}: ${shape.doc(inner)}${note ? `  // ${note}` : ''}`;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  },
});

/** Prints a catalog as one prompt line: `outfits: robe (flowing hanfu…), kimono, …`. */
export function describeCatalog(name: string, catalog: Record<string, Entry>, withHints = true): string {
  const entries = Object.entries(catalog).map(([id, entry]) => (withHints && entry.hint ? `${id} (${entry.hint})` : id));
  return `${name}: ${entries.join(', ')}`;
}
