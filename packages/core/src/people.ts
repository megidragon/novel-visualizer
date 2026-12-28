/**
 * Who is in the text and what they look like, by keywords alone.
 *
 * The same name always gets the same look, and whatever the text does say
 * about someone (their age, hair, clothes, trade) wins over what is made up.
 */
import {
  AGES, BUILDS, HAIRS, ids, type AccessoryId, type CultureId, type HairId, type HeadwearId, type HeldId, type OutfitId, type SpeciesId, type TraitId,
} from './catalog.ts';
import { rng, type Rng } from './random.ts';
import { CharacterDesign, type Line } from './schema.ts';
import { plain, slugify } from './tolerant.ts';

type Looks = Partial<CharacterDesign>;

interface CultureStyle {
  outfits: OutfitId[];
  headwear: HeadwearId[];
  held: HeldId[];
  hair: HairId[];
  skins: string[];
  hairs: string[];
  dyes: string[];
}

const LIGHT = ['#f0cdb0', '#e8bd9b', '#d9a883', '#f4d7c0'];
const MEDIUM = ['#c98f66', '#b87d54', '#d9a883', '#a86d47'];
const DEEP = ['#8a5636', '#6e4229', '#a86d47', '#543220'];
const DARK_HAIR = ['#17120f', '#1f1714', '#2b1d14', '#30313a'];
const MIXED_HAIR = ['#2b1d14', '#5b3a24', '#7c3a24', '#c79a56', '#17120f', '#8c8478'];

export const CULTURE_STYLE: Record<CultureId, CultureStyle> = {
  chinese: {
    outfits: ['robe', 'battle-robe', 'robe', 'lamellar'], headwear: ['none', 'hair-crown', 'none', 'straw-hat'], held: ['none', 'jian', 'fan', 'scroll', 'flute'],
    hair: ['topknot', 'long', 'ponytail', 'bun'], skins: ['#f0cfae', '#e3b98f', '#d7a577'], hairs: DARK_HAIR, dyes: ['#e9e4d8', '#7b2230', '#2f5d62', '#28324e', '#6c8d74', '#b98a3a', '#5a4a7c'],
  },
  japanese: {
    outfits: ['kimono', 'hakama', 'kimono', 'lamellar'], headwear: ['none', 'none', 'straw-hat', 'headband'], held: ['none', 'katana', 'fan', 'umbrella'],
    hair: ['topknot', 'hime', 'ponytail', 'bun', 'short'], skins: ['#f1d3b5', '#e5bd96', '#d8a87e'], hairs: DARK_HAIR, dyes: ['#1f2c47', '#8c2f39', '#dcd2bd', '#4a5a4a', '#6d4c6f', '#c08a3e'],
  },
  medieval: {
    outfits: ['tunic', 'tabard', 'leather', 'gown', 'peasant', 'armor'], headwear: ['none', 'hood', 'none', 'crown', 'helmet'], held: ['none', 'sword', 'none', 'lantern', 'bow'],
    hair: ['long', 'short', 'braid', 'messy', 'wavy'], skins: LIGHT, hairs: MIXED_HAIR, dyes: ['#5e3b2b', '#365c4a', '#7d2a2a', '#2c3e61', '#8a7a4e', '#4b4b52'],
  },
  gothic: {
    outfits: ['coat', 'noble', 'gown', 'priest'], headwear: ['none', 'top-hat', 'veil', 'hood'], held: ['none', 'cane', 'lantern', 'book'],
    hair: ['long', 'slick', 'bun', 'wavy'], skins: ['#ead5c4', '#dfc3ad', '#f1e2d6'], hairs: ['#17120f', '#2b1d14', '#6d675f', '#3a2a35'], dyes: ['#1f1c24', '#4a1c2c', '#2c2d3f', '#3b3228', '#5d5a66'],
  },
  classical: {
    outfits: ['toga', 'toga', 'armor', 'dress'], headwear: ['none', 'flower-crown', 'tiara', 'helmet'], held: ['none', 'scroll', 'spear', 'cup'],
    hair: ['curly', 'short', 'bun', 'wavy'], skins: ['#e0b48e', '#cf9b72', '#bd8259'], hairs: ['#2b1d14', '#4a2f1e', '#6d4a2f'], dyes: ['#efe7d6', '#8c2f39', '#b98a3a', '#34597a', '#6d3f62'],
  },
  arabic: {
    outfits: ['desert', 'robe', 'desert', 'noble'], headwear: ['turban', 'none', 'veil', 'turban'], held: ['none', 'dagger', 'scroll', 'lantern'],
    hair: ['long', 'short', 'braid', 'curly'], skins: MEDIUM, hairs: DARK_HAIR, dyes: ['#e6dcc3', '#205a63', '#a5502e', '#3c2f5e', '#c69a45', '#7a2b35'],
  },
  nordic: {
    outfits: ['leather', 'tunic', 'armor', 'tribal'], headwear: ['none', 'horned-helmet', 'hood', 'headband'], held: ['axe', 'none', 'spear', 'shield'],
    hair: ['braid', 'long', 'twin-braids', 'messy'], skins: LIGHT, hairs: ['#d2a867', '#a7622f', '#e3cfa2', '#4a3222'], dyes: ['#4a5563', '#6b4a35', '#7a2f2c', '#2f4a45', '#8a8372'],
  },
  victorian: {
    outfits: ['suit', 'gown', 'coat', 'dress', 'noble'], headwear: ['top-hat', 'none', 'bowler', 'bonnet'], held: ['cane', 'none', 'umbrella', 'bag', 'letter'],
    hair: ['slick', 'bun', 'wavy', 'short'], skins: LIGHT, hairs: MIXED_HAIR, dyes: ['#2b2a33', '#5a2230', '#3a4c40', '#6b5a42', '#34405c', '#8d8374'],
  },
  rustic: {
    outfits: ['peasant', 'tunic', 'dress', 'casual'], headwear: ['none', 'straw-hat', 'bonnet', 'cap'], held: ['none', 'broom', 'none', 'lantern', 'flower'],
    hair: ['braid', 'messy', 'short', 'bun', 'twin-braids'], skins: [...LIGHT, ...MEDIUM], hairs: MIXED_HAIR, dyes: ['#8a6a43', '#5d7350', '#a5573a', '#c9b48a', '#4c5f7a'],
  },
  egyptian: {
    outfits: ['toga', 'priest', 'desert', 'tribal'], headwear: ['headband', 'crown', 'none', 'turban'], held: ['staff', 'none', 'scroll'],
    hair: ['hime', 'bald', 'bob', 'braid'], skins: ['#b87d54', '#9c6640', '#7d4e30'], hairs: DARK_HAIR, dyes: ['#efe4c6', '#1f6a72', '#c9973a', '#94392e', '#283a63'],
  },
  modern: {
    outfits: ['casual', 'hoodie', 'suit', 'coat', 'dress', 'school'], headwear: ['none', 'none', 'cap', 'headphones', 'beret'], held: ['none', 'phone', 'none', 'bag', 'cup'],
    hair: ['short', 'bob', 'messy', 'ponytail', 'long', 'curly'], skins: [...LIGHT, ...MEDIUM, ...DEEP], hairs: [...MIXED_HAIR, '#8a4f7d', '#3f6f8c'],
    dyes: ['#33475b', '#c94f3d', '#e2b93b', '#4f7f6a', '#26262b', '#8f9aa6', '#d9cbb3'],
  },
  industrial: {
    outfits: ['uniform', 'leather', 'coat', 'casual'], headwear: ['cap', 'none', 'helmet', 'bowler'], held: ['none', 'hammer', 'lantern', 'rifle'],
    hair: ['short', 'buzz', 'bun', 'messy'], skins: [...LIGHT, ...MEDIUM], hairs: MIXED_HAIR, dyes: ['#4a4238', '#5c3a2a', '#39424a', '#7a6a4a', '#2f2f33'],
  },
  scifi: {
    outfits: ['cyber', 'spacesuit', 'uniform', 'labcoat', 'hoodie'], headwear: ['none', 'headphones', 'mask', 'none'], held: ['none', 'pistol', 'orb', 'phone'],
    hair: ['mohawk', 'bob', 'buzz', 'slick', 'twin-buns'], skins: [...LIGHT, ...MEDIUM, ...DEEP], hairs: ['#17120f', '#e8e8ee', '#5de0e6', '#ff5fa2', '#7a55d8'],
    dyes: ['#1f2430', '#e8ecf1', '#ff4f6d', '#27c4c9', '#6a4cff', '#f2a93b'],
  },
  fairytale: {
    outfits: ['dress', 'wizard', 'tunic', 'noble', 'gown'], headwear: ['wizard-hat', 'flower-crown', 'none', 'crown', 'hood'], held: ['wand', 'none', 'staff', 'flower', 'lantern'],
    hair: ['twin-tails', 'curly', 'long', 'twin-braids', 'messy'], skins: [...LIGHT, ...DEEP], hairs: [...MIXED_HAIR, '#e79ab0', '#7fb7c9'],
    dyes: ['#b8475a', '#4f7f9e', '#e0a93f', '#5a8c5b', '#7a5aa0', '#e9dcc0'],
  },
  primitive: {
    outfits: ['tribal', 'rags', 'leather'], headwear: ['headband', 'none', 'flower-crown', 'mask'], held: ['spear', 'none', 'bow', 'torch'],
    hair: ['messy', 'long', 'braid', 'mohawk'], skins: [...MEDIUM, ...DEEP], hairs: DARK_HAIR, dyes: ['#7a4a2c', '#b5803f', '#8c2f23', '#4d5a3a', '#d8c79f'],
  },
};

/* ------------------------------------------------------------------ */
/* Making someone up                                                   */
/* ------------------------------------------------------------------ */

const FEMININE = /(?:a|ita|ia|ina|elle|lyn|ette|beth|een)$/i;
const MASCULINE = /(?:o|or|us|ard|ert|io|on|er|as|el|an)$/i;
/** What nobody wears unless the text says so. */
const SPECIAL = new Set<string>(['wizard', 'wizard-hat', 'armor', 'lamellar', 'battle-robe', 'tabard', 'spacesuit', 'helmet', 'horned-helmet', 'kabuto', 'mask', 'crown', 'tiara', 'hair-crown']);
const LADIES = new Set<string>(['gown', 'dress', 'bonnet', 'veil', 'tiara', 'flower-crown', 'hime', 'twin-braids', 'twin-tails', 'twin-buns', 'bun', 'braid']);
const GROWN = new Set<string>(['noble', 'priest', 'suit', 'gown', 'labcoat', 'cyber', 'top-hat', 'bowler', 'fedora', 'veil', 'turban', 'wizard']);
const YOUTHFUL = new Set<string>(['twin-tails', 'twin-buns', 'school', 'hoodie']);

/** Dresses someone we may only know by name. */
export function improviseCharacter(name: string, culture: CultureId, looks: Looks = {}): CharacterDesign {
  const random = rng(`${name}:${culture}`), style = CULTURE_STYLE[culture], first = name.split(' ')[0];
  const figure = looks.figure ?? (FEMININE.test(first) ? 'feminine' : MASCULINE.test(first) ? 'masculine' : random.pick(['feminine', 'masculine'] as const));
  const guess = random.pick(['adult', 'adult', 'teen', 'elder', 'adult'] as const), age = looks.age ?? (looks.species && looks.species !== 'human' ? 'adult' : guess);
  const young = age === 'child' || age === 'teen';
  const suits = (id: string): boolean => !SPECIAL.has(id) && !(figure === 'masculine' && LADIES.has(id)) && !(age === 'child' && GROWN.has(id)) && (young || !YOUTHFUL.has(id));
  const choose = <T extends string>(from: readonly T[], fallback: T): T => { const fit = from.filter(suits); return fit.length ? random.pick(fit) : fallback; };
  const dyes = random.shuffle(style.dyes);
  const human = CharacterDesign.parse({
    id: slugify(name), name, figure, age,
    build: age === 'child' ? 'average' : random.pick(['slim', 'average', 'athletic', 'average', 'broad', 'stout'] as const),
    height: random.range(0.94, 1.07),
    skin: random.pick(style.skins),
    eyes: random.pick(['#4a3426', '#2f3b2c', '#33526b', '#1d1713', '#6b4a24']),
    hair: choose(style.hair, figure === 'masculine' ? 'short' : 'long'),
    hairColor: age === 'elder' ? random.pick(['#c9c4ba', '#8c8880', '#e6e2d8']) : random.pick(style.hairs),
    beard: figure === 'masculine' && (age === 'adult' || age === 'elder') && random.chance(0.4) ? random.pick(['stubble', 'short', 'full', 'mustache', 'goatee'] as const) : 'none',
    outfit: choose(style.outfits, figure === 'masculine' ? 'casual' : 'dress'), colors: dyes.slice(0, 3), headwear: choose(style.headwear, 'none'), held: 'none',
    pitch: random.range(-0.6, 0.6), pace: random.range(-0.3, 0.3),
  });
  if (looks.species && looks.species !== 'human') Object.assign(human, { colors: [], headwear: 'none', eyes: '#d8a63c' } satisfies Looks);
  const colors = looks.colors?.length ? human.colors.map((c, i) => looks.colors![i] || c) : human.colors;
  return CharacterDesign.parse({ ...human, ...looks, colors: human.colors.length ? colors : (looks.colors ?? []).filter(Boolean) });
}

/** What people measure on average, in metres. */
const TALL: Record<CharacterDesign['age'], Record<CharacterDesign['figure'], number>> = {
  child: { masculine: 1.16, feminine: 1.14, neutral: 1.15 }, teen: { masculine: 1.64, feminine: 1.56, neutral: 1.6 },
  adult: { masculine: 1.78, feminine: 1.66, neutral: 1.72 }, elder: { masculine: 1.68, feminine: 1.56, neutral: 1.62 },
};

/**
 * Height is asked for as a proportion, but many models answer in metres, and somebody of 1.75 would be a giant three metres tall.
 * One among many may well be a giant; when several are, they are ordinary people measured in metres. Children, in turn, are
 * often compared to the adults instead of to other children: 0.62 is a girl of five next to a man, and 0.8 only a small one.
 */
export function rightHeights(people: readonly CharacterDesign[]): void {
  const bodies = people.filter(p => ['human', 'ghost', 'skeleton'].includes(p.species)), grown = bodies.filter(p => p.age !== 'child'), metres = grown.filter(p => p.height >= 1.4 && p.height <= 2.15);
  const round = (n: number): number => Math.round(n * 100) / 100, measured = metres.length > 1 || (metres.length === 1 && grown.length < 3);
  if (measured) for (const p of metres) p.height = round(p.height / TALL[p.age][p.figure]);
  for (const p of bodies) if (p.age === 'child') {
    const own = TALL.child[p.figure];
    p.height = round(p.height < 0.7 ? (p.height * TALL.adult.neutral) / own : p.height > (measured ? 1 : 1.3) ? p.height / own : Math.max(p.height, 0.9));
  }
}

const SCREENS = '(?:sistema|system|interfaz|interface|panel|pantalla|screen|ordenador|computadora?|computer|inteligencia artificial|artificial intelligence|ia|ai|hud)';
const NAMED = new RegExp(`\\b${SCREENS}\\b`), DESCRIBED = new RegExp(`^(?:(?:el|la|un|una|the|an?|voz|voice|del?|of) )*${SCREENS}\\b`);
/** A system or a computer has no body, but its words are seen: it is a window of light. */
export const isWindow = (c: Pick<CharacterDesign, 'species' | 'id' | 'name' | 'role'>): boolean => c.species === 'wisp' && (NAMED.test(plain(`${c.name} ${c.id}`)) || DESCRIBED.test(plain(c.role)));

/** A fully random but coherent person. `who`: what is already known about them. */
export function randomCharacter(random: Rng, culture: CultureId, who: Looks = {}): CharacterDesign {
  const style = CULTURE_STYLE[culture];
  return improviseCharacter(`x${random()}`, culture, {
    name: '', figure: random.pick(['feminine', 'masculine'] as const), age: random.pick(ids(AGES)), build: random.pick(ids(BUILDS)),
    hair: random.chance(0.4) ? random.pick(ids(HAIRS)) : random.pick(style.hair), outfit: random.pick(style.outfits), headwear: random.pick(style.headwear), held: random.pick(style.held), ...who,
  });
}

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

/** The verbs that follow what somebody has just said. */
export const SAID = '(?:dijo|decía|preguntó|preguntaba|respondió|contestó|replicó|exclamó|susurró|susurraba|murmuró|murmuraba|gritó|gritaba|chilló|gruñó|ordenó|añadió|explicó|insistió|insistía|protestó|repitió|repetía|suspiró|sonrió|asintió|admitió|pensó|pensaba|bostezó|rugió|comentó|advirtió|prometió|anunció|propuso|continuó|interrumpió|bramó|sollozó|balbuceó|tartamudeó|musitó|aseguró|confesó|aclaró|sentenció|cantó|cantaba|rió|rio|said|asked|replied|answered|whispered|shouted|muttered|cried|growled|added|explained|insisted|repeated|sighed|nodded|thought|exclaimed|smiled|announced|warned|promised|continued|interrupted|sobbed|stammered|confessed|mumbled|laughed|agreed|yelled|screamed|hissed|sang)';
const TITLE = '(?:[Dd]on|[Dd]oña|[Ss]eñora?|[Ss]eñorita|[Mm]aese|[Mm]aestr[oa]|[Cc]apitán|[Rr]ey|[Rr]eina|[Pp]ríncipe|[Pp]rincesa|[Cc]onde|[Cc]ondesa|[Dd]uque|[Dd]uquesa|[Dd]octora?|[Pp]rofesora?|[Ss]or|[Ff]ray|[Pp]adre|[Mm]adre|[Hh]erman[oa]|[Tt]í[oa]|[Aa]buel[oa]|[Dd]etective|[Ii]nspector|[Ss]ir|[Ll]ord|[Ll]ady|[Kk]ing|[Qq]ueen|[Pp]rince|[Pp]rincess|[Cc]aptain|[Mm]ister|[Mm]rs?\\.?|[Mm]iss|[Mm]s\\.?|[Dd]r\\.?|[Pp]rofessor|[Aa]unt|[Uu]ncle|[Bb]rother|[Ss]ister|[Ff]ather|[Mm]other)';
const NAME = '(\\p{Lu}\\p{L}{2,}(?: (?:de |del |de la |van |von )?\\p{Lu}\\p{L}{2,}){0,2}|\\p{Lu}{1,3}-?\\p{N}{1,4})';
const INSIDE = '(?:[Ee]n|[Hh]acia|[Dd]esde|[Ii]n|[Ii]nto|[Nn]ear|[Aa]t)';
const NOT_NAMES = new Set((
  'dios diosa senor senora senorita don dona god lord lady sir mister miss mrs los las una uno the and but sus con por para '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december '
  + 'lunes martes miercoles jueves viernes sabado domingo navidad christmas english french spanish german capitulo chapter internet'
).split(' '));

/** People named after a speech verb, by a title or again and again in the middle of a sentence; the most present first. */
export function guessNames(lines: readonly Line[]): string[] {
  const score = new Map<string, number>(), starts = new Map<string, number>();
  const add = (name: string, amount: number, where = score): void => {
    const own = name.split(' ').filter((w, i) => !(i === 0 && NOT_NAMES.has(plain(w)))).join(' ');
    if (own && !NOT_NAMES.has(plain(own))) where.set(own, (where.get(own) ?? 0) + amount);
  };
  const beings = BEINGS.map(([words]) => words).join('|');
  const signs: [RegExp, number][] = [
    [new RegExp(`${SAID}\\s+(?:la |el |the )?(?:${TITLE} )?${NAME}`, 'gu'), 3],
    [new RegExp(`${NAME}\\s+${SAID}(?!\\p{L})`, 'gu'), 3],
    [new RegExp(`(?<!\\p{L})(?:${TITLE}|${beings}) ${NAME}`, 'gu'), 3],
    // «El viejo Harún», but not «en la vieja Europa».
    [new RegExp(`(?<!(?<!\\p{L})(?:${INSIDE}|de|por|sobre|toda) )(?<!\\p{L})(?:[Ee]l|[Ll]a) (?:viej[oa]|joven|ancian[oa]|pobre|pequeñ[oa]) ${NAME}`, 'gu'), 3],
    [new RegExp(`(?<=[\\p{Ll},;] )(?<!(?<!\\p{L})${INSIDE} )${NAME}`, 'gu'), 1],
    // Towns have names too: «en Madrid», «volvió a Madrid».
    [new RegExp(`(?<=(?<!\\p{L})${INSIDE} )${NAME}`, 'gu'), -1],
    [new RegExp(`(?<=(?:[Vv]iaj|[Ll]leg|[Vv]olv|[Rr]egres|[Mm]arch|[Mm]ud|[Tt]ravel|[Aa]rriv|[Rr]eturn|[Mm]ov)\\p{L}* (?:a|de|hasta|to|from|in) )${NAME}`, 'gu'), -2],
  ];
  const introduced = new RegExp(`(?:[Mm]e llamo|[Mm]i nombre es|[Ll]lámame|[Mm]y name is|[Cc]all me|[Ss]oy|I am|I’m|I'm) (?:${TITLE} )?${NAME}`, 'gu'), opening = new RegExp(`(?:^|[.!?…»”] )${NAME}`, 'gu');
  for (const { text, kind } of lines) {
    for (const m of text.matchAll(introduced)) add(m[1], 4);
    if (kind !== 'n') continue;
    for (const [pattern, amount] of signs) for (const m of text.matchAll(pattern)) add(m[1], amount);
    for (const m of text.matchAll(opening)) add(m[1], 0.5, starts);
  }
  // Any sentence starts with a capital letter; that only counts for words already known to be names.
  for (const [name, n] of starts) if ((score.get(name) ?? 0) > 0) add(name, n);
  // «Marta Ruiz», «Marta» and «Ruiz» are one person.
  for (const full of [...score.keys()].filter(n => n.includes(' ')).sort((a, b) => score.get(b)! - score.get(a)!)) {
    const parts = full.split(' ').filter(p => score.has(p));
    if ((score.get(full) ?? 0) < 1) continue;
    for (const part of parts) { add(full, score.get(part)!); score.delete(part); }
  }
  return [...score.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/* ------------------------------------------------------------------ */
/* Looks                                                               */
/* ------------------------------------------------------------------ */

type Tones = readonly (readonly [words: string, color: string])[];

const DYES: Tones = [
  ['roj[oa]s?|red', '#a5302c'], ['escarlatas?|carmesi|granates?|scarlet|crimson', '#8a1f2c'], ['azul(?:es)?|blue|navy', '#2f4f86'], ['verdes?|green', '#3f6f4a'], ['negr[oa]s?|black', '#23222a'],
  ['blanc[oa]s?|white', '#ece7dc'], ['gris(?:es)?|gr[ae]y', '#7f838a'], ['amarill[oa]s?|yellow', '#e0b02e'], ['naranjas?|orange', '#d3702f'], ['morad[oa]s?|violetas?|purpuras?|lilas?|purple|violet', '#6a4a8a'],
  ['rosas?|rosad[oa]s?|pink', '#d98aa5'], ['marron(?:es)?|pard[oa]s?|brown', '#6b4a32'], ['dorad[oa]s?|gold(?:en)?', '#c99a3a'], ['platead[oa]s?|silver', '#b9bec6'], ['turquesas?|turquoise|teal', '#2f8f8f'],
];
const HAIR_TONES: Tones = [
  ['negr[oa]s?|azabache|black|raven', '#17120f'], ['oscur[oa]s?|moren[oa]s?|dark', '#2b1d14'], ['castan[oa]s?|marron(?:es)?|brown|chestnut', '#5b3a24'], ['rubi[oa]s?|dorad[oa]s?|blond[e]?|golden|fair', '#c79a56'],
  ['roj[oa]s?|cobriz[oa]s?|pelirroj[oa]s?|red|ginger|auburn', '#a8431f'], ['blanc[oa]s?|canos[oa]s?|platead[oa]s?|white|silver', '#e6e2d8'], ['gris(?:es)?|gr[ae]y', '#a7a49d'], ['azul(?:es)?|blue', '#3f6f9f'],
  ['verdes?|green', '#4f8a5b'], ['rosas?|pink', '#e79ab0'], ['morad[oa]s?|violetas?|purple|violet', '#7a55a8'],
];
const EYE_TONES: Tones = [
  ['azul(?:es)?|celestes?|blue', '#3d6f9e'], ['verdes?|green', '#3f7a5a'], ['negr[oa]s?|oscur[oa]s?|black|dark', '#1d1713'], ['gris(?:es)?|gr[ae]y', '#6f7c86'], ['marron(?:es)?|castan[oa]s?|pard[oa]s?|brown|hazel', '#5a3a24'],
  ['dorad[oa]s?|ambar|amarill[oa]s?|miel|golden|amber|yellow', '#d8a63c'], ['roj[oa]s?|red', '#b3302c'], ['violetas?|violet|purple', '#7a55a8'],
];
const SKIN_TONES: Tones = [
  ['negr[oa]|oscur[oa]|black|dark', '#5e3a26'], ['moren[oa]|cobriz[oa]|tostad[oa]|brown|tanned|bronzed?', '#a86d47'], ['oliv[ao]cea|aceitunad[oa]|olive', '#c98f66'], ['palid[oa]|blanc[oa]|pale|white|fair', '#f1e2d6'],
];

/** The colour written next to a thing: after it in Spanish, before it in English. */
function tone(text: string, things: string, tones: Tones, spanish: boolean): string | undefined {
  const all = tones.map(([w]) => w).join('|');
  const said = new RegExp(spanish ? `\\b(?:${things})(?: \\w+){0,3}? (${all})\\b` : `\\b(${all})(?:,? \\w+){0,2}? (?:${things})\\b`).exec(text)?.[1];
  return said && tones.find(([w]) => new RegExp(`^(?:${w})$`).test(said))?.[1];
}

const GARMENTS: readonly [string, OutfitId][] = [
  ['traje espacial|space ?suit', 'spacesuit'], ['kimono', 'kimono'], ['hakama', 'hakama'], ['toga', 'toga'], ['armadura|coraza|cota de malla|armou?r|breastplate', 'armor'], ['uniforme escolar|school uniform', 'school'],
  ['uniforme|uniform', 'uniform'], ['bata|lab ?coat', 'labcoat'], ['habito|sotana|cassock', 'priest'], ['tunica|robes?', 'tunic'], ['abrigo|gabardina|impermeable|sobretodo|gaban|coat|raincoat|trench ?coat|overcoat', 'coat'],
  ['vestido de (?:gala|noche|novia|baile)|ball ?gown|gown', 'gown'], ['(?<=(?:un|su|el) (?:\\w+ )?)vestido|vestidito|falda|dress|skirt', 'dress'], ['casaca|levita|jubon|doublet|frock coat', 'noble'],
  ['traje|esmoquin|frac|chaleco|suit|tuxedo|waistcoat', 'suit'], ['sudadera|hoodie', 'hoodie'], ['vaqueros|camiseta|jersey|jeans|t-?shirt|sweater|jumper|cardigan', 'casual'], ['harapos|andrajos|rags', 'rags'],
  ['cuero|leather', 'leather'], ['pieles|furs', 'tribal'], ['delantal|apron', 'peasant'],
];
const HATS: readonly [string, HeadwearId][] = [
  ['sombrero de copa|chistera|top hat', 'top-hat'], ['bombin|bowler', 'bowler'], ['sombrero de paja|straw hat', 'straw-hat'], ['sombrero (?:puntiagudo|de brujo?a?|de mago)|pointed hat|(?:wizard|witch)[’\']?s? hat', 'wizard-hat'],
  ['sombrero|fedora|hat', 'fedora'], ['gorra|cap', 'cap'], ['boina|beret', 'beret'], ['capucha|encapuchad[oa]|hood|hooded', 'hood'], ['corona de flores|flower crown', 'flower-crown'], ['corona|crown', 'crown'], ['tiara|diadema', 'tiara'],
  ['yelmo|casco|helmet', 'helmet'], ['turbante|turban', 'turban'], ['velo|veil', 'veil'], ['mascara|antifaz|mask', 'mask'], ['auriculares|headphones', 'headphones'], ['cofia|bonnet', 'bonnet'], ['headband|headscarf|cinta (?:en|sobre) la (?:frente|cabeza)', 'headband'],
];
const EXTRAS: readonly [string, AccessoryId][] = [
  ['capa|capote|manto|cloak|cape|mantle', 'cape'], ['bufanda|scarf', 'scarf'], ['gafas de (?:aviador|piloto)|goggles', 'goggles'], ['gafas|lentes|anteojos|glasses|spectacles', 'glasses'], ['monoculo|monocle', 'monocle'],
  ['parche|eye ?patch', 'eyepatch'], ['collar|colgante|amuleto|medallon|necklace|pendant|amulet|locket', 'necklace'], ['pendientes|aretes|earrings?', 'earrings'], ['mochila|backpack|rucksack', 'backpack'], ['zurron|bandolera|morral|satchel', 'satchel'],
  ['guantes|gloves', 'gloves'], ['vendas?|vendad[oa]|bandages?|bandaged', 'bandages'], ['carcaj|aljaba|quiver', 'quiver'], ['fajin|faja|sash', 'sash'],
  ['espada(?: \\w+){0,4} (?:a|en|sobre) la espalda|sword(?: \\w+){0,3} (?:on|across) (?:his|her|the) back', 'sword-back'], ['espada(?: \\w+){0,4} (?:al|en el) cinto|espada(?: \\w+){0,4} a la cintura|sword(?: \\w+){0,3} (?:at|on|by) (?:his|her|the) (?:side|hip|belt)', 'sword-hip'],
];
const MARKINGS: readonly [string, TraitId][] = [
  ['cicatriz|cicatrices|scar|scarred', 'scar'], ['pecas|pecos[oa]|freckles?|freckled', 'freckles'], ['tatuajes?|tatuad[oa]|tattoos?|tattooed', 'tattoo'], ['orejas puntiagudas|pointed ears', 'elf-ears'], ['cuernos|horns', 'demon-horns'],
  ['alas de murcielago|bat wings', 'bat-wings'], ['alas de (?:mariposa|hada|libelula)|fairy wings', 'fairy-wings'], ['alas|wings', 'feather-wings'], ['ojos (?:brillantes|luminosos|encendidos)|glowing eyes', 'glowing-eyes'], ['aureola|halo', 'halo'],
];
const CUTS: readonly [string, HairId][] = [
  ['rizad[oa]|ensortijad[oa]|curly', 'curly'], ['ondulad[oa]|wavy', 'wavy'], ['revuelt[oa]|despeinad[oa]|alborotad[oa]|messy|tousled|unruly', 'messy'], ['rapad[oa]|shaved|cropped', 'buzz'], ['mono|bun', 'bun'], ['larg[oa]|long', 'long'], ['cort[oa]|short', 'short'],
];
const STYLED: readonly [string, HairId][] = [
  ['dos coletas|twin ?tails', 'twin-tails'], ['trenzas|braids|pigtails', 'twin-braids'], ['trenza|braid', 'braid'], ['coleta|cola de caballo|ponytail', 'ponytail'], ['mono alto|topknot', 'topknot'], ['flequillo|bangs', 'hime'], ['cresta|mohawk', 'mohawk'],
  ['calv[oa]|bald', 'bald'], ['rizos|curls', 'curly'], ['melena', 'long'],
];
const HAIR = 'pelo|cabello|cabellera|melena|trenzas?|coletas?|rizos|hair|braids?|curls|ponytail';

/** A trade says how people dress, and not in the same way everywhere. */
const TRADES: readonly [words: string, looks: Looks, only?: CultureId[]][] = [
  ['maestr[oa]|patriarca|master|sage', { age: 'elder', outfit: 'robe', beard: 'long', hair: 'topknot' }, ['chinese', 'japanese']],
  ['caballero|gentleman', { figure: 'masculine', outfit: 'suit', headwear: 'top-hat' }, ['victorian', 'modern', 'industrial']],
  ['reina|queen', { figure: 'feminine', outfit: 'gown', headwear: 'crown' }], ['rey|king', { figure: 'masculine', outfit: 'noble', headwear: 'crown', accessories: ['cape'], beard: 'full' }],
  ['princesa|princess', { figure: 'feminine', outfit: 'gown', headwear: 'tiara' }], ['principe|prince', { figure: 'masculine', outfit: 'noble', accessories: ['cape'] }],
  ['bruja|hechicera|witch|sorceress', { figure: 'feminine', outfit: 'wizard', headwear: 'wizard-hat' }], ['mago|hechicero|brujo|wizard|sorcerer|warlock', { figure: 'masculine', outfit: 'wizard', headwear: 'wizard-hat', beard: 'long', held: 'staff' }],
  ['caballero|paladin|knight', { outfit: 'armor', accessories: ['cape', 'sword-hip'] }], ['samurai|ronin', { outfit: 'hakama', hair: 'topknot', accessories: ['sword-hip'] }], ['ninja', { outfit: 'battle-robe', headwear: 'mask', accessories: ['sword-back'] }],
  ['soldado|(?<!en )guardia|centinela|soldier|(?<!on )guard|sentry', { outfit: 'tabard', headwear: 'helmet', held: 'spear' }], ['capitan|capitana|almirante|captain|admiral', { outfit: 'uniform', headwear: 'cap' }],
  ['pirata|bucanero|pirate', { outfit: 'leather', headwear: 'headband', accessories: ['eyepatch', 'sword-hip'] }], ['marinero|pescador|farero|sailor|fisherman|lighthouse keeper', { outfit: 'coat', headwear: 'cap' }],
  ['monja|sacerdotisa|nun|priestess', { figure: 'feminine', outfit: 'priest', headwear: 'veil' }], ['monje|fraile|sacerdote|parroco|obispo|monk|friar|priest|bishop', { figure: 'masculine', outfit: 'priest', hair: 'tonsure' }],
  ['doctora?|medic[oa]|cientific[oa]|enfermer[oa]|doctor|physician|scientist|nurse', { outfit: 'labcoat', accessories: ['glasses'] }], ['detective|inspectora?|comisari[oa]|investigadora?', { outfit: 'coat', headwear: 'fedora' }],
  ['campesin[oa]|granjer[oa]|pastora?|peasant|farmer|shepherd', { outfit: 'peasant', headwear: 'straw-hat' }], ['herrero|blacksmith', { outfit: 'leather', build: 'broad' }], ['cociner[oa]|panader[oa]|cook|baker', { outfit: 'peasant', headwear: 'bonnet' }],
  ['ladron|ladrona|asesin[oa]|thief|assassin', { outfit: 'leather', headwear: 'hood' }], ['mendig[oa]|vagabund[oa]|beggar|tramp', { outfit: 'rags', hair: 'messy' }], ['mayordomo|butler', { figure: 'masculine', outfit: 'suit', hair: 'slick' }],
  ['condesa|duquesa|baronesa|countess|duchess|baroness', { figure: 'feminine', outfit: 'gown', accessories: ['necklace'] }], ['conde|duque|baron|count|duke', { figure: 'masculine', outfit: 'noble' }],
  ['vampir[oa]|vampire', { outfit: 'noble', skin: '#e6e0dd', eyes: '#a3202a', hair: 'slick', accessories: ['cape'] }], ['elf[oa]|elf', { traits: ['elf-ears'], hair: 'long' }], ['hada|fairy', { figure: 'feminine', traits: ['fairy-wings'], outfit: 'dress' }],
  ['demonio|diablo|demon|devil', { traits: ['demon-horns', 'demon-tail'], skin: '#a5403a' }], ['angel', { traits: ['feather-wings', 'halo'], outfit: 'robe', colors: ['#f3efe4'] }], ['astronauta|cosmonauta|astronaut', { outfit: 'spacesuit' }],
  ['aviadora?|piloto|pilot|aviator', { outfit: 'leather', accessories: ['goggles', 'scarf'] }], ['estudiante|alumn[oa]|student|pupil', { outfit: 'school' }], ['profesora?|maestr[oa]|teacher|professor', { outfit: 'suit', accessories: ['glasses'] }],
  ['relojer[oa]|joyer[oa]|watchmaker|clockmaker|jeweller', { outfit: 'suit', accessories: ['monocle'] }], ['carpinter[oa]|zapater[oa]|sastre|artesan[oa]|carpenter|cobbler|tailor|craftsman', { outfit: 'peasant' }],
  ['poeta|escritora?|pintora?|artista|poet|writer|painter|artist', { outfit: 'coat', headwear: 'beret', accessories: ['scarf'] }], ['cazadora?|arquer[oa]|hunter|huntress|archer', { outfit: 'leather', headwear: 'hood', accessories: ['quiver'], held: 'bow' }],
  ['vestida de novia|bride', { figure: 'feminine', outfit: 'gown', headwear: 'veil', colors: ['#f3efe4', '#f3efe4'] }], ['viuda|widow', { figure: 'feminine', outfit: 'dress', headwear: 'veil', colors: ['#1c1a20', '#2a2730'] }],
];

export const BEINGS: readonly [words: string, species: SpeciesId][] = [
  ['lob[oa]|wolf', 'wolf'], ['perr[oa]|sabueso|dog|hound', 'dog'], ['gat[oa]|cat', 'cat'], ['zorro|fox', 'fox'], ['tigre|tigresa|tiger', 'tiger'], ['os[oa]|bear', 'bear'], ['cierv[oa]|deer|stag', 'deer'], ['caballo|yegua|potro|horse|mare|pony', 'horse'],
  ['buey|toro|vaca|ox|bull|cow', 'ox'], ['conejo|liebre|rabbit|hare', 'rabbit'], ['grulla|garza|crane|heron', 'crane'], ['buho|lechuza|owl', 'owl'], ['cuervo|pajaro|halcon|aguila|loro|raven|crow|bird|hawk|eagle|parrot', 'bird'],
  ['serpiente|culebra|snake|serpent', 'serpent'], ['dragon', 'dragon'], ['robot|androide|android', 'robot'], ['golem', 'golem'], ['esqueleto|skeleton', 'skeleton'], ['fantasma|espectro|ghost|spectre', 'ghost'], ['fuego fatuo|will-o.-the-wisp|wisp', 'wisp'],
];

const NUMBERS: Record<string, number> = Object.fromEntries((
  'cinco:5 seis:6 siete:7 ocho:8 nueve:9 diez:10 once:11 doce:12 trece:13 catorce:14 quince:15 dieciseis:16 diecisiete:17 dieciocho:18 diecinueve:19 veinte:20 veinti:25 treinta:30 cuarenta:40 cincuenta:50 sesenta:60 setenta:70 ochenta:80 noventa:90 '
  + 'five:5 six:6 seven:7 eight:8 nine:9 ten:10 eleven:11 twelve:12 thirteen:13 fourteen:14 fifteen:15 sixteen:16 seventeen:17 eighteen:18 nineteen:19 twenty:20 thirty:30 forty:40 fifty:50 sixty:60 seventy:70 eighty:80 ninety:90'
).split(' ').map(pair => { const [k, n] = pair.split(':'); return [k, Number(n)]; }));
const YEARS = /\b(?:tengo|tenia|cumplio|cumplido|cumplia|de|con sus|apenas|unos) (\d{1,3}|[a-z]+)(?: y \w+)? anos\b|\b(\d{1,3}|[a-z]+)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?[- ]years?[- ]old\b/g;

const count = (text: string, words: string): number => text.match(new RegExp(`\\b(?:${words})\\b`, 'g'))?.length ?? 0;
const says = (text: string, words: string): boolean => new RegExp(`\\b(?:${words})\\b`).test(text);
const told = <T>(text: string, clues: readonly (readonly [string, T])[]): (readonly [string, T])[] => clues.filter(([words]) => says(text, words));

/** What a text without accents says about the looks of the person it is about. */
export function readLooks(text: string, culture: CultureId, spanish = true): Looks {
  const looks: Looks = {};
  let years = 0;
  const flat = text.replace(YEARS, (_, a?: string, b?: string) => { const said = a ?? b ?? '', n = Number(said) || NUMBERS[said] || (said.startsWith('veinti') ? 25 : 0); years ||= n; return ' '; });
  const old = count(flat, 'ancian[oa]|abuel[oa]|canos[oa]|arrugad[oa]|arrugas|(?:barba|melena) (?:blanca|cana)|(?:pelo|cabello) (?:blanco|cano)|white (?:beard|hair)|(?:el|la|un|una|mas|muy|del|al) viej[oa](?! (?:abrigo|sombrero|vestido|traje|libro|reloj))|elderly|(?:the|an|very) old|oldest|grand(?:father|mother|pa|ma)|wrinkled?');
  const small = count(flat, 'nin[oa]|cri[oa]|chiquill[oa]|mocos[oa]|(?:el|la) pequen[oa]|little (?:boy|girl)|child|boy|girl|kid'), young = count(flat, 'adolescente|muchach[oa]|chic[oa]|jovencit[oa]|aprendiza?|joven|teenager|youth|lad|lass|apprentice|young (?:man|woman)');
  if (years) looks.age = years < 13 ? 'child' : years < 20 ? 'teen' : years < 60 ? 'adult' : 'elder';
  else if (old || small || young) looks.age = old >= small && old >= young ? 'elder' : small >= young ? 'child' : 'teen';
  else if (says(flat, 'mujer|hombre|senora|senor|caballero|dama|woman|man|lady|gentleman')) looks.age = 'adult';

  const she = count(flat, 'mujer|nina|chica|muchacha|anciana|vieja|senora|dona|abuela|madre|hermana|hija|tia|viuda|aprendiza|ella|she|her|hers|woman|girl|mother|sister|daughter|aunt|mrs|miss|lady'), he = count(flat, 'hombre|nino|chico|muchacho|anciano|viejo|senor|don|abuelo|padre|hermano|hijo|tio|he|his|him|man|boy|father|brother|son|uncle|mr|sir');
  if (she !== he) looks.figure = she > he ? 'feminine' : 'masculine';

  // Hair, eyes and skin.
  const hair = tone(flat, HAIR, HAIR_TONES, spanish) ?? tone(flat, 'barba|bigote|beard|mustache|moustache', HAIR_TONES, spanish);
  if (hair) looks.hairColor = hair;
  else for (const [words, color] of [['rubi[oa]|blonde?', '#c79a56'], ['pelirroj[oa]|redhead(?:ed)?', '#a8431f'], ['canos[oa]|gr[ae]y-haired|white-haired', '#e6e2d8'], ['moren[oa]', '#2b1d14']] as const) if (says(flat, words)) looks.hairColor = color;
  const cut = CUTS.find(([words]) => new RegExp(spanish ? `\\b(?:pelo|cabello|cabellera|melena|recogid[oa])(?: \\w+){0,4}? (?:${words})\\b` : `\\b(?:${words})(?:,? \\w+){0,3}? hair\\b|\\bhair(?: \\w+){0,3}? (?:${words})\\b`).test(flat))?.[1] ?? told(flat, STYLED)[0]?.[1];
  if (cut) looks.hair = cut === 'short' && looks.figure === 'feminine' ? 'bob' : cut;
  if (says(flat, 'larga barba|barba(?: \\w+)? larga|long(?: \\w+)? beard')) looks.beard = 'long';
  else if (says(flat, 'barba de (?:\\w+) dias|sin afeitar|stubble|unshaven')) looks.beard = 'stubble';
  else if (says(flat, 'barba|barbud[oa]|beard|bearded')) looks.beard = 'full';
  else if (says(flat, 'bigotes?|m(?:o)?ustache')) looks.beard = 'mustache';
  else if (says(flat, 'perilla|goatee')) looks.beard = 'goatee';
  const eyes = tone(flat, 'ojos|mirada|eyes', EYE_TONES, spanish), skin = tone(flat, 'piel|tez|rostro|cara|skin|skinned|face', SKIN_TONES, spanish);
  if (eyes) looks.eyes = eyes;
  if (skin) looks.skin = skin;

  // Body.
  if (says(flat, 'gord[oa]|corpulent[oa]|barrig\\w+|rechonch[oa]|fat|plump|stout|portly')) looks.build = 'stout';
  else if (says(flat, 'delgad[oa]|flac[oa]|esbelt[oa]|enjut[oa]|thin|slender|skinny|slim|lanky|gaunt')) looks.build = 'slim';
  else if (says(flat, 'musculos[oa]|fornid[oa]|robust[oa]|muscular|burly|broad-shouldered')) looks.build = 'broad';
  else if (says(flat, 'atletic[oa]|athletic|lithe')) looks.build = 'athletic';
  if (says(flat, 'gigant\\w*|giant|towering')) looks.height = 1.3;
  else if (says(flat, '(?<!(?:lo|voz|mas) )alt[oa]|altisim[oa]|tall')) looks.height = 1.1;
  else if (says(flat, 'bajit[oa]|menud[oa]|diminut[oa]|tiny|petite')) looks.height = 0.88;

  // Trade first, and then whatever the text says that they are wearing.
  const trade = TRADES.find(([words, , only]) => (!only || only.includes(culture)) && says(flat, words))?.[1];
  Object.assign(looks, { ...trade, ...looks });
  if (looks.figure === 'feminine' && trade?.beard) delete looks.beard;
  const colors: string[] = [...(looks.colors ?? [])], garment = told(flat, GARMENTS)[0];
  if (garment) {
    looks.outfit = garment[1] === 'tunic' ? ({ chinese: 'robe', japanese: 'kimono', classical: 'toga', fairytale: 'wizard', arabic: 'desert' } as Partial<Record<CultureId, OutfitId>>)[culture] ?? 'tunic' : garment[1] === 'armor' && (culture === 'chinese' || culture === 'japanese') ? 'lamellar' : garment[1];
    colors[0] = tone(flat, garment[0], DYES, spanish) ?? colors[0] ?? '';
  }
  if (looks.figure === 'masculine' && looks.outfit && LADIES.has(looks.outfit)) delete looks.outfit;
  const hat = told(flat, HATS)[0];
  if (hat) looks.headwear = hat[1];
  const extras = told(flat, EXTRAS);
  if (extras.length) {
    looks.accessories = [...new Set([...extras.map(([, id]) => id), ...(looks.accessories ?? [])])].slice(0, 3);
    for (const [words, id] of extras.toReversed()) {
      const dyed = tone(flat, words, DYES, spanish);
      if (dyed) colors[id === 'cape' ? 1 : 2] = dyed;
    }
  }
  const marks = told(flat, MARKINGS).map(([, id]) => id);
  if (marks.length) looks.traits = [...new Set([...marks, ...(looks.traits ?? [])])].slice(0, 4);
  if (colors.length) looks.colors = Array.from({ length: Math.max(...Object.keys(colors).map(Number)) + 1 }, (_, i) => colors[i] ?? '');
  return looks;
}

/* ------------------------------------------------------------------ */
/* Everyone in a passage                                               */
/* ------------------------------------------------------------------ */

const DESCRIBES = /^(?:llevaba|vestia|tenia|era|lucia|iba|parecia|acababa de cumplir|su |sus |el pelo|los ojos|la barba|he |she |his |her |they |wore )/;
export const sentences = (text: string): string[] => text.split(/(?<=[.!?…])\s+/);
const parts = (name: string): string[] => plain(name).split(/[^a-z0-9]+/).filter(w => (w.length > 2 || /\d/.test(w)) && !NOT_NAMES.has(w));
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** «Su abuela» is somebody else. */
const RELATIVES = /\b(?:su|sus|mi|mis|tu|his|her|my|your|their) (?:\w+ )?(?:abuel[oa]|padre|madre|herman[oa]|hij[oa]|ti[oa]|prim[oa]|niet[oa]|espos[oa]|marido|mujer|novi[oa]|amig[oa]|maestr[oa]|jef[ea]|grandmother|grandfather|mother|father|brother|sister|son|daughter|aunt|uncle|cousin|wife|husband|friend|teacher|master|boss)s?\b/g;
/** The words that introduce the next person: «… al viejo Eusebio». */
const LEADING = /\b(?:el|la|al|del|los|las|un|una|the|an?)(?: \w+){0,2} ?$/;

/** The words about one person: those around their name and the sentences that go on describing them. */
function wordsAbout(mine: string, others: readonly string[], texts: readonly string[]): string {
  const own = new RegExp(`\\b(?:${mine})\\b`), theirs = others.length ? new RegExp(`\\b(?:${others.join('|')})\\b`) : null, out: string[] = [];
  for (const text of texts) {
    let going = 0;
    for (const sentence of sentences(text)) {
      const at = own.exec(sentence);
      if (at) {
        const from = at.index + at[0].length, tail = sentence.slice(from), rival = theirs?.exec(tail)?.index;
        out.push(sentence.slice(Math.max(0, at.index - 24), from) + (rival === undefined ? tail : tail.slice(0, rival).replace(LEADING, '')).replace(RELATIVES, (said, where: number) => (where <= 2 ? said : ' ')));
        going = 2;
      } else if (going > 0 && DESCRIBES.test(sentence) && !theirs?.test(sentence)) {
        out.push(sentence);
        going--;
      } else going = 0;
    }
  }
  return out.join(' · ');
}

const TRADE = TRADES.map(([words]) => words).join('|');
/** What a person is called when nobody says their name. */
const FOLK = ['nina|girl', 'nino|boy|child', 'anciana|vieja|old woman', 'anciano|viejo|old man', 'muchacha|chica|young woman', 'muchacho|chico|young man', 'abuela|grandmother', 'abuelo|grandfather', 'madre|mother', 'padre|father', 'mujer|woman', 'hombre|man', 'desconocido|desconocida|stranger'];
const NOUNS: readonly [words: string, looks: Looks][] = [...BEINGS.map(([words, species]): [string, Looks] => [words, { species }]), ...TRADES.map(([words, looks]): [string, Looks] => [words, looks]), ...FOLK.map((words): [string, Looks] => [words, {}])];

const AGED = 'viej[oa]|joven|ancian[oa]|pequeñ[oa]|pobre|buen[oa]?|gran|old|young|little|poor|good';
/** What can follow a speech verb and is nobody: «repitió la pregunta», «dijo una voz», «susurró el otro». */
const NOBODY = 'otr[oa]|mism[oa]|primer[oa]?|segund[oa]|tercer[oa]?|últim[oa]|voz|eco|coro|grupo|gente|multitud|radio|altavoz|megáfono|teléfono|televisor|pantalla|letrero|cartel|carta|nota|verdad|palabras?|pregunta|respuesta|nombre|frase|hora|cosa|oración|maldición|insulto|orden|plan|motivo|razón|historia|cuento|secreto|mentira|grito|suspiro|con|sin|que|por|para|mientras|desde|entre|muy|más|del|other|same|first|second|last|voice|echo|crowd|radio|truth|words?|question|answer|name|with|who|that|and|from|while';
const SOMEBODY = `(un|una|el|la|su|mi|tu|the|an?|his|her|my) (?:(?:${AGED}) )?(?!(?:${NOBODY})(?!\\p{L}))(\\p{Ll}{3,})(?!\\p{L}| \\p{Lu})`;
const SPEAKING = [new RegExp(`^(?:(?:le|les|me|te|nos|se) )?${SAID} ${SOMEBODY}`, 'u'), new RegExp(`^${SOMEBODY} ${SAID}(?!\\p{L})`, 'u')];

/** «—¡Lámparas! —gritaba un vendedor.»: whoever speaks is somebody, even if they have no name and it is only once. */
function nameless(lines: readonly Line[]): { noun: string; she: boolean }[] {
  const found = new Map<string, { noun: string; she: boolean }>();
  for (const [i, { kind, same, text }] of lines.entries()) {
    const said = kind === 'n' && same && lines[i - 1]?.kind !== 'n' ? SPEAKING.map(way => way.exec(text)).find(Boolean) : null;
    if (said) found.set(plain(said[2]), { noun: said[2], she: /^(?:una|la)$/.test(said[1]) || (!/^(?:un|el)$/.test(said[1]) && /(?:a|madre|mujer|mother|sister|wife|queen|witch|girl|woman|lady|aunt|daughter)$/.test(plain(said[2]))) });
  }
  return [...found.values()];
}

/** Some novels are told by one of their own: «Abrí la puerta y la vi.» */
export const FIRST_PERSON = 'yo|dije|pregunte|conteste|respondi|grite|susurre|murmure|pense|me dije|exclame|i|myself';
const MINE = /\b(?:yo|me|mi|mis|conmigo|i|my|myself)\b/g;
export const isNarrator = (c: CharacterDesign): boolean => c.aliases.some(a => a === 'yo' || a === 'I');
export const inFirstPerson = (texts: readonly string[]): boolean => {
  const all = texts.join(' ');
  return (all.match(MINE)?.length ?? 0) > Math.max(2, all.length / 420);
};

/** How the text may call someone: by name, by kind or by trade. */
export function callings(c: CharacterDesign): string {
  const role = plain(c.role), species = c.species === 'eastern-dragon' ? 'dragon' : c.species, kinds = species === 'human' ? [] : BEINGS.filter(([, s]) => s === species).map(([w]) => w);
  return [...[c.name, ...c.aliases].flatMap(parts), ...kinds, ...TRADES.map(([w]) => w).filter(w => role && says(role, w)), ...(isNarrator(c) ? [FIRST_PERSON] : [])].join('|');
}

/** «El anciano», “the girl”: what someone is called when there is only one like that. */
export function kindOf(c: CharacterDesign): string {
  if (c.species !== 'human' || isNarrator(c)) return '';
  const she = c.figure === 'feminine';
  const words = c.age === 'child' ? (she ? 'nina|chiquilla|pequena|girl' : 'nino|chiquillo|pequeno|boy') : c.age === 'teen' ? (she ? 'chica|muchacha|joven|aprendiza|girl' : 'chico|muchacho|joven|aprendiz|boy|lad')
    : c.age === 'elder' ? (she ? 'anciana|vieja|abuela|mujer|old woman|woman' : 'anciano|viejo|abuelo|hombre|old man|man') : she ? 'mujer|senora|woman|lady' : 'hombre|senor|man';
  return `(?:el|la|al|del|aquel|aquella|the) (?:\\w+ )?(?:${words})`;
}

const INTRODUCED = '(?:me llamo|mi nombre es|llamame|soy|my name is|call me|i am|i.m) (?:\\w+ )?';
/** Whether they are the one who says «me llamo Ilena». */
export const saysTheirName = (c: CharacterDesign, said: string): boolean => { const own = parts(c.name).join('|'); return Boolean(own) && new RegExp(`\\b${INTRODUCED}(?:${own})\\b`).test(said); };

const beast = (species: SpeciesId, culture: CultureId, coat: string | undefined): Looks => ({ species: species === 'dragon' && (culture === 'chinese' || culture === 'japanese') ? 'eastern-dragon' : species, colors: coat ? [coat] : [] });

/** Everyone a passage talks about, except those already known, dressed as the text says. */
export function guessPeople(lines: readonly Line[], culture: CultureId, spanish = true, known: readonly CharacterDesign[] = [], most = 10): CharacterDesign[] {
  const narrated = lines.filter(l => l.kind === 'n').map(l => l.text.normalize('NFC').trim()), flat = narrated.map(plain), taken = new Set(known.flatMap(c => [c.name, ...c.aliases].flatMap(parts)));
  const names = guessNames(lines), fresh = names.filter(name => !parts(name).some(p => taken.has(p))), all = [...taken, ...names.flatMap(parts)], people: CharacterDesign[] = [];

  if (inFirstPerson(flat) && !known.some(isNarrator)) {
    const own = names.find(name => flat.some(text => new RegExp(`\\b(?:me llamo|mi nombre es|my name is) (?:${parts(name).join('|')})\\b`).test(text)));
    const about = flat.flatMap(sentences).filter(s => /\b(?:me llamo|mi nombre es|my name is|(?:yo )?(?:tengo|tenia|cumpli) \w+(?: y \w+)? anos|i (?:was|am) \w+(?:-\w+)? years old)\b/.test(s)).join(' ');
    people.push(improviseCharacter(own ?? (spanish ? 'Protagonista' : 'Narrator'), culture, { ...readLooks(about, culture, spanish), aliases: [spanish ? 'yo' : 'I'] }));
  }

  for (const name of fresh) {
    if (people.length >= most) break;
    if (people.some(c => c.name === name)) continue;
    const own = parts(name), mine = own.join('|');
    if (!mine) continue;
    let text = wordsAbout(mine, all.filter(p => !own.includes(p)), flat);
    // «Una mujer alta la esperaba. […] —Me llamo Ilena.»
    const at = lines.findIndex(l => l.kind === 'd' && new RegExp(`\\b${INTRODUCED}(?:${mine})\\b`).test(plain(l.text)));
    if (at > 0) text += ` · ${stranger(lines.slice(Math.max(0, at - 7), at), all)} · ${[lines[at - 1], lines[at + 1]].filter(l => l?.kind === 'n' && l.same).map(l => plain(l.text)).join(' ')}`;
    const being = BEINGS.find(([words]) => new RegExp(`\\b(?:${words}) (?:${mine})\\b|\\b(?:${mine}), (?:el|la|un|una|su|the|an?|his|her) (?:\\w+ )?(?:${words})\\b`).test(text));
    const looks: Looks = being ? beast(being[1], culture, tone(text, being[0], DYES, spanish)) : readLooks(text.replace(new RegExp(`\\b(?:${mine})\\b`, 'g'), '·'), culture, spanish), role = roleOf(name, narrated, flat, mine);
    // «El maestro Shen», «la vieja Inés».
    const article = being ? undefined : new RegExp(`\\b(el|la|al|del) (?:${TRADE}|senora?|viej[oa]|pequen[oa]|joven|ancian[oa]|gran|buen[oa]?|pobre) (?:${mine})\\b`).exec(text)?.[1];
    if (article) looks.figure = article === 'la' ? 'feminine' : 'masculine';
    people.push(improviseCharacter(name, culture, role ? { ...looks, role } : looks));
  }

  // Some never get a name: the wolf, the witch, the girl who sells matches.
  const heard = nameless(lines), whole = flat.join(' '), written = narrated.join(' '), around = known.filter(c => { const names = callings(c); return names && says(whole, names); });
  const same = (words: string, noun: string): boolean => new RegExp(`^(?:${words})$`).test(plain(noun));
  for (const [words, looks] of [...NOUNS, ...heard.filter(({ noun }) => !NOUNS.some(([words]) => same(words, noun))).map(({ noun }): [string, Looks] => [plain(noun), {}])]) {
    if (people.length >= most) break;
    const said = [...whole.matchAll(new RegExp(`\\b(?:el|la|al|del|the) (${words})\\b(?! (?:de|of) )`, 'g'))], voice = heard.find(({ noun }) => same(words, noun));
    if (said.length < 3 && !voice) continue;
    const as = voice ? `${spanish ? (voice.she ? 'la' : 'el') : 'the'} ${plain(voice.noun)}` : said[0][0].replace(/^(?:al|del) /, 'el ');
    if ([...known, ...people].some(c => says(callings(c), words)) || [...around, ...people].some(c => (looks.species && c.species === looks.species) || (kindOf(c) && new RegExp(`^${kindOf(c)}$`).test(as)))) continue;
    const at = voice ? 0 : said[0].index + said[0][0].length - said[0][1].length, noun = voice?.noun ?? (written.length === whole.length ? written.slice(at, at + said[0][1].length).toLowerCase() : said[0][1]), name = capital(`${as.split(' ')[0]} ${noun}`);
    const text = wordsAbout(words, all, flat), read = looks.species ? {} : readLooks(`${text} ${as}`, culture, spanish);
    if (!looks.species && !looks.figure && (spanish || voice?.she)) read.figure = voice?.she || as.startsWith('la ') ? 'feminine' : 'masculine';
    people.push(improviseCharacter(name, culture, looks.species ? beast(looks.species, culture, tone(text, words, DYES, spanish)) : { ...looks, ...read }));
  }
  return people;
}

/** The last stranger described before somebody says their name. */
function stranger(lines: readonly Line[], names: readonly string[]): string {
  const known = names.length ? new RegExp(`\\b(?:${names.join('|')})\\b`) : null;
  for (const line of [...lines].reverse()) {
    if (line.kind !== 'n') continue;
    const all = sentences(plain(line.text)), at = all.findIndex(s => /^(?:un|una|an?) (?:\w+ ){0,2}?(?:mujer|hombre|nin[oa]|chic[oa]|ancian[oa]|muchach[oa]|joven|senora?|viej[oa]|figura|man|woman|boy|girl|stranger|figure)\b/.test(s));
    if (at < 0) continue;
    const rest = all.slice(at + 1), end = rest.findIndex(s => !DESCRIBES.test(s) || known?.test(s));
    return [all[at].slice(0, known?.exec(all[at])?.index), ...rest.slice(0, end < 0 ? rest.length : end)].join(' · ');
  }
  return '';
}

/** «Marta, su aprendiza, barría» or «la capitana Vera Solano»: who they are, in the words of the book. */
function roleOf(name: string, texts: readonly string[], flat: readonly string[], mine: string): string {
  const said = new RegExp(`${name.replace(/[^\p{L}\p{N} ]/gu, '.')}, ((?:el|la|un|una|su|the|an?|his|her) [^,.;:!?()«»“”—]{3,56})[,.;]`, 'u'), titled = new RegExp(`\\b(${TRADE}) (?:${mine})\\b`);
  for (const [i, text] of texts.entries()) {
    const role = said.exec(text)?.[1];
    if (role && !/(?:^| )(?:que|who|which|and|y) /.test(role)) return capital(role.replace(/^(?:una?|su|an?|his|her) /, ''));
    const title = titled.exec(flat[i]);
    if (title) return capital(text.slice(title.index, title.index + title[1].length).toLowerCase());
  }
  return '';
}
