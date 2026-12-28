/**
 * The understudy: plausible direction without a model.
 *
 * Used when no AI is configured, when a call fails for good, and to dress
 * people a model mentions but forgets to describe. It reads keywords instead
 * of meaning, so it is modest, but the book keeps playing and looks like
 * what the book says.
 */
import type { ArtId, CultureId, EmotionId, FloraId, HeldId, MarkId, PoseId, RoomId, TimeId } from './catalog.ts';
import {
  every, first, FEELING_CLUES, FLEETING, FX_CLUES, HELD_CLUES, hits, MOOD_CLUES, most, passage, POSE_CLUES, REGISTER_CLUES, spotted, STRUCTURE_CLUES, thingsIn, TIME_CLUES, WEATHER_CLUES, word, WORLD_CLUES, type Clues, type Passage,
} from './clues.ts';
import { takeTurns } from './direct.ts';
import { callings, CULTURE_STYLE, guessPeople, inFirstPerson, isNarrator, kindOf, saysTheirName, sentences } from './people.ts';
import { rng, type Rng } from './random.ts';
import { LocationDesign, SceneDirection, type Bible, type BookSurvey, type ChapterDirection, type CharacterDesign, type Line, type Scene } from './schema.ts';
import { plain } from './tolerant.ts';

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

interface Clue {
  words: RegExp;
  id: string;
  name: [es: string, en: string];
  design: Partial<LocationDesign>;
  /** Vague words count less than precise ones. */
  weight: number;
}

const room = (words: string, id: string, es: string, en: string, kind: RoomId, props: string[] = [], weight = 1): Clue => ({ words: word(words), id, name: [es, en], design: { inside: true, room: kind, props }, weight });
const land = (words: string, id: string, es: string, en: string, design: Partial<LocationDesign>, weight = 1): Clue => ({ words: word(words), id, name: [es, en], design: { layout: design.structures?.length ? 'lone' : 'none', ...design }, weight });

const CLUES: readonly Clue[] = [
  room('biblioteca|library|libraries', 'library', 'La biblioteca', 'The library', 'library'),
  room('taberna|posada|meson|cantina|tasca|tavern|inn|pub|bar', 'tavern', 'La taberna', 'The tavern', 'tavern'),
  room('cocina|kitchen', 'kitchen', 'La cocina', 'The kitchen', 'kitchen'),
  room('dormitorio|alcoba|habitacion|bedroom|bedchamber', 'bedroom', 'El dormitorio', 'The bedroom', 'bedroom'),
  room('sal(?:on|a) del trono|trono|throne room|throne', 'throne', 'El salón del trono', 'The throne room', 'throne-room'),
  room('mazmorra|calabozo|celda|carcel|prision|dungeon|prison|jail', 'dungeon', 'La mazmorra', 'The dungeon', 'dungeon'),
  room('laboratorio|laboratory|laboratories|lab', 'laboratory', 'El laboratorio', 'The laboratory', 'laboratory'),
  room('oficina|despacho|comisaria|office|police station', 'office', 'El despacho', 'The office', 'office'),
  room('aula|clase|instituto|colegio|escuela|classroom|school', 'classroom', 'El aula', 'The classroom', 'classroom'),
  room('capilla|iglesia|catedral|chapel|church|cathedral', 'chapel', 'La capilla', 'The chapel', 'chapel'),
  room('tren|vagon|compartimento|train|railway carriage', 'train', 'El vagón', 'The carriage', 'train-car'),
  room('hospital|enfermeria|clinica|infirmary|clinic', 'infirmary', 'La enfermería', 'The infirmary', 'infirmary'),
  room('taller|relojeria|carpinteria|workshop', 'workshop', 'El taller', 'The workshop', 'shop', ['workbench']),
  room('fragua|forja|herreria|forge|smithy', 'forge', 'La fragua', 'The forge', 'forge'),
  room('tienda(?! de campana)|botica|farmacia|shop|store|apothecary', 'shop', 'La tienda', 'The shop', 'shop'),
  room('desvan|buhardilla|atico|attic|garret|loft', 'attic', 'El desván', 'The attic', 'attic'),
  room('cripta|catacumba|mausoleo|crypt|catacomb|mausoleum', 'crypt', 'La cripta', 'The crypt', 'crypt'),
  room('pasillo|corredor|corridor|hallway', 'corridor', 'El pasillo', 'The corridor', 'corridor'),
  room('comedor|banquete|dining room|banquet', 'dining', 'El comedor', 'The dining hall', 'dining-hall'),
  room('teatro|theatre|theater', 'theatre', 'El teatro', 'The theatre', 'theater'),
  room('salon de baile|ballroom', 'ballroom', 'El salón de baile', 'The ballroom', 'ballroom'),
  room('termas|balneario|casa de banos|bathhouse', 'baths', 'Los baños', 'The baths', 'bathhouse'),
  room('almacen|hangar|warehouse', 'warehouse', 'El almacén', 'The warehouse', 'warehouse'),
  room('camarote|ship.?s cabin', 'cabin', 'El camarote', 'The cabin', 'ship-cabin'),
  room('estudio|gabinete|study|studio', 'study', 'El estudio', 'The study', 'study'),
  room('puente de mando|nave espacial|estacion espacial|spaceship|starship|space station', 'starship', 'La nave', 'The ship', 'command-deck'),
  room('casa|salon|sala|cuarto|house|home|room|parlou?r|living room', 'home', 'La casa', 'The house', 'living-room', [], 0.6),

  land('playa|orilla del mar|costa|beach|shore|seashore', 'shore', 'La orilla', 'The shore', { land: 'shore', ground: 'sand', water: 'sea', backdrop: 'ocean', flora: ['palm'], props: ['rowboat'] }),
  land('barco|navio|velero|fragata|goleta|en cubierta|cubierta del (?:barco|buque)|ship|on deck|schooner', 'ship', 'El barco', 'The ship', { land: 'shore', ground: 'planks', water: 'sea', backdrop: 'ocean', structures: ['ship'], props: ['barrel', 'crate'] }),
  land('puerto|muelle|embarcadero|harbou?r|dock|pier|wharf', 'harbour', 'El puerto', 'The harbour', { land: 'shore', ground: 'planks', water: 'sea', backdrop: 'ocean', structures: ['dock', 'ship'], props: ['anchor', 'barrels'] }),
  land('cueva|caverna|gruta|mina|tunel|cave|cavern|mineshaft|tunnel', 'cavern', 'La caverna', 'The cavern', { land: 'cavern', ground: 'rock', water: 'pond', backdrop: 'none', flora: ['crystals', 'mushrooms'] }),
  land('desierto|duna|desert|dune', 'desert', 'El desierto', 'The desert', { land: 'dunes', ground: 'sand', backdrop: 'mesas', flora: ['cactus'] }),
  land('pantano|cienaga|swamp|marsh|bog', 'swamp', 'El pantano', 'The swamp', { land: 'swamp', ground: 'mud', water: 'pond', backdrop: 'forest', flora: ['twisted', 'reeds'] }),
  land('templo|santuario|monasterio|temple|shrine|monastery', 'temple', 'El templo', 'The temple', { land: 'peaks', ground: 'flagstone', backdrop: 'mountains', structures: ['temple'], flora: ['pine'] }),
  land('castillo|fortaleza|castle|fortress', 'castle', 'El castillo', 'The castle', { land: 'hills', ground: 'grass', backdrop: 'mountains', structures: ['castle'], flora: ['oak'] }),
  land('palacio|palace', 'palace', 'El palacio', 'The palace', { land: 'terraces', ground: 'marble', water: 'pond', backdrop: 'hills', structures: ['palace'], flora: ['cypress', 'flowers'] }),
  land('mansion|caseron|manor', 'manor', 'La mansión', 'The manor', { land: 'hills', ground: 'grass', backdrop: 'forest', structures: ['hall'], flora: ['dead-tree', 'bush'], props: ['iron-fence'] }),
  land('montana|cumbre|sierra|mountain|summit', 'mountain', 'La montaña', 'The mountain', { land: 'peaks', ground: 'rock', backdrop: 'snow-peaks', flora: ['pine'] }),
  land('bosque|selva|arboleda|espesura|forest|woods|jungle|grove', 'forest', 'El bosque', 'The forest', { land: 'hills', ground: 'moss', backdrop: 'forest', flora: ['oak', 'fern', 'bush'] }),
  land('río|ribera|arroyo|river|stream|riverbank', 'river', 'La ribera', 'The riverbank', { land: 'riverbank', ground: 'grass', water: 'river', backdrop: 'hills', flora: ['willow', 'reeds'] }),
  land('lago|laguna|lake', 'lake', 'El lago', 'The lake', { land: 'valley', ground: 'grass', water: 'lake', backdrop: 'mountains', flora: ['pine', 'reeds'] }),
  land('cascada|catarata|waterfall', 'waterfall', 'La cascada', 'The waterfall', { land: 'valley', ground: 'moss', water: 'waterfall', backdrop: 'forest', flora: ['fern', 'bush'] }),
  land('jardin|huerto|invernadero|garden|orchard', 'garden', 'El jardín', 'The garden', { land: 'terraces', ground: 'meadow', water: 'pond', backdrop: 'forest', flora: ['cherry', 'flowers', 'bush'], structures: ['pavilion'] }),
  land('cementerio|camposanto|graveyard|cemetery|cemeteries', 'graveyard', 'El cementerio', 'The graveyard', { land: 'hills', ground: 'grass', backdrop: 'old-town', structures: ['tomb'], flora: ['dead-tree'], props: ['gravestones', 'iron-fence'] }),
  land('mercado|plaza|feria|market|marketplace|square', 'market', 'La plaza', 'The square', { ground: 'cobble', backdrop: 'old-town', layout: 'plaza', structures: ['stall', 'house'] }),
  land('calle|callejon|avenida|barrio|street|alley|avenue', 'street', 'La calle', 'The street', { ground: 'cobble', backdrop: 'old-town', layout: 'street', structures: ['house'] }),
  land('ciudad|city|cities|town', 'city', 'La ciudad', 'The city', { ground: 'cobble', backdrop: 'old-town', layout: 'street', structures: ['house', 'tower'] }, 0.6),
  land('aldea|pueblo|granja|village|farm|hamlet', 'village', 'La aldea', 'The village', { land: 'hills', ground: 'dirt', backdrop: 'hills', layout: 'scattered', structures: ['house', 'well'], flora: ['oak'] }),
  land('tejado|azotea|rascacielos|rooftop|skyscraper', 'rooftops', 'Los tejados', 'The rooftops', { ground: 'cobble', backdrop: 'old-town', layout: 'scattered', structures: ['house', 'tower'] }, 0.5),
  land('faro|lighthouse', 'lighthouse', 'El faro', 'The lighthouse', { land: 'cliff', ground: 'grass', water: 'sea', backdrop: 'ocean', structures: ['lighthouse'], flora: ['grass'] }),
  land('torre|torreon|tower', 'tower', 'La torre', 'The tower', { land: 'hills', ground: 'grass', backdrop: 'mountains', structures: ['tower'], flora: ['bush'] }),
  land('puente(?! de mando)|bridge', 'bridge', 'El puente', 'The bridge', { land: 'riverbank', ground: 'grass', water: 'river', backdrop: 'hills', structures: ['bridge'], flora: ['willow'] }),
  land('molino|windmill|mill', 'mill', 'El molino', 'The windmill', { land: 'hills', ground: 'meadow', backdrop: 'hills', structures: ['windmill'], flora: ['wheat'] }),
  land('fabrica|factory|factories', 'factory', 'La fábrica', 'The factory', { ground: 'asphalt', backdrop: 'skyline', structures: ['factory'], props: ['crates'] }),
  land('isla|islote|island|islet', 'island', 'La isla', 'The island', { land: 'island', ground: 'sand', water: 'sea', backdrop: 'ocean', flora: ['palm', 'fern'] }),
  land('acantilado|precipicio|cliff|precipice', 'cliff', 'El acantilado', 'The cliff', { land: 'cliff', ground: 'rock', water: 'sea', backdrop: 'ocean', flora: ['grass'] }),
  land('volcan|volcano', 'volcano', 'El volcán', 'The volcano', { land: 'crater', ground: 'ash', water: 'lava', backdrop: 'volcano', flora: ['dead-tree'] }),
  land('prado|pradera|llanura|trigal|meadow|prairie|field', 'meadow', 'El prado', 'The meadow', { ground: 'meadow', backdrop: 'hills', flora: ['flowers', 'grass'] }),
  land('glaciar|tundra|iceberg|glacier', 'ice', 'El hielo', 'The ice', { land: 'valley', ground: 'ice', backdrop: 'snow-peaks' }),
  land('ruina|ruin', 'ruins', 'Las ruinas', 'The ruins', { land: 'hills', ground: 'grass', backdrop: 'ruins', structures: ['ruin'], flora: ['bush'], ruined: true }),
  land('campamento|tienda de campana|encampment|campsite|tent', 'camp', 'El campamento', 'The camp', { land: 'hills', ground: 'grass', backdrop: 'forest', layout: 'scattered', structures: ['tent'], flora: ['pine'], props: ['campfire'] }),
  land('cabana|choza|hut|cabin', 'hut', 'La cabaña', 'The hut', { land: 'hills', ground: 'moss', backdrop: 'pines', structures: ['hut'], flora: ['pine', 'fern'], props: ['log'] }),
  land('camino|sendero|carretera|road|path|trail|highway', 'road', 'El camino', 'The road', { land: 'hills', ground: 'dirt', backdrop: 'hills', flora: ['oak', 'grass'], props: ['signpost'] }, 0.5),
  land('superficie lunar|planeta|asteroide|planet|asteroid', 'planet', 'Otro mundo', 'Another world', { land: 'crater', ground: 'rock', backdrop: 'planets', flora: ['crystals', 'alien'] }),
  land('isla flotante|entre las nubes|floating island|above the clouds', 'sky', 'Sobre las nubes', 'Above the clouds', { land: 'floating', ground: 'grass', backdrop: 'none', flora: ['cherry'] }),
];

const EAST = new Set<CultureId>(['chinese', 'japanese']), CITY = new Set<CultureId>(['modern', 'industrial', 'scifi']);

/** The same street is not the same street everywhere. */
function local(design: Partial<LocationDesign>, culture: CultureId): Partial<LocationDesign> {
  const urban = design.backdrop === 'old-town', flora = design.flora ?? [];
  if (urban && CITY.has(culture)) return { ...design, ground: 'asphalt', backdrop: culture === 'scifi' ? 'megacity' : 'skyline', structures: design.structures?.map(s => (s === 'tower' ? 'skyscraper' : s)) };
  if (urban && EAST.has(culture)) return { ...design, backdrop: 'eastern-city' };
  if (EAST.has(culture) && flora.includes('oak')) return { ...design, backdrop: culture === 'chinese' ? 'karst' : design.backdrop, flora: flora.map(f => (f === 'oak' ? 'bamboo' : f === 'fern' ? 'maple' : f)) };
  if (culture === 'nordic' && flora.includes('oak')) return { ...design, backdrop: 'pines', flora: flora.map(f => (f === 'oak' ? 'pine' : f)) };
  if (culture === 'arabic' && flora.includes('oak')) return { ...design, ground: 'sand', backdrop: 'mesas', flora: flora.map(f => (f === 'oak' ? 'palm' : f)) };
  return design;
}

const WOODS: FloraId[][] = [['oak', 'fern'], ['birch', 'grass'], ['maple', 'fern'], ['pine', 'mushrooms'], ['oak', 'mushrooms']];
/** Two books with a forest should not share the same forest. */
const varied = (design: Partial<LocationDesign>, random: Rng): Partial<LocationDesign> => {
  if (!design.flora?.includes('oak')) return design;
  const [tree, under] = random.pick(WOODS);
  return { ...design, flora: [...new Set(design.flora.map(f => (f === 'oak' ? tree : f === 'fern' ? under : f)))] };
};

/** Someone goes there, or the sentence starts there. A place merely mentioned is not where we are. */
const THERE = new RegExp(
  '(?:^|[.,;:!?…] |\\b(?:y|and) )(?:en|dentro de|al otro lado de|desde|bajo|ante|frente a|junto a|al pie de|a las puertas de|in|at|inside|on|upon|outside|before)(?: \\w+){0,3} $'
  + '|\\b(?:entr|lleg|sali|cay|volv|subi|baj|cruz|camin|corri|despert|aparec|regres|alcanz|atraves|aterriz|escond|sent|esper|viv|estab|habi|qued|medit|enter|arriv|reach|cross|walk|ran|went|came|fell|woke|return|climb|stood|sat|wait|liv|step|stumbl|was|were)\\w*(?: \\w+){0,4} $',
);
/** «The sign of the bar»: a detail that belongs to it, seen from who knows where. */
const PART_OF = /(?:^| )(?:de|del|of)(?: \w+)? $/;

function weigh(clue: Clue, text: Passage): number {
  let score = 0;
  const said = /[à-ÿ]/.test(clue.words.source) ? text.raw : text.flat;
  for (const m of said.matchAll(clue.words)) {
    const before = `${plain(said.slice(Math.max(0, m.index - 46), m.index))} `;
    score += THERE.test(before) ? 3 : PART_OF.test(before) ? 0.5 : 1;
  }
  return score * clue.weight;
}

/** The place that a passage talks about most; what its opening says counts twice. */
function bestPlace(text: Passage, opening?: Passage): { clue: Clue; score: number } | null {
  let best: { clue: Clue; score: number } | null = null;
  for (const clue of CLUES) {
    const score = weigh(clue, text) + (opening ? weigh(clue, opening) : 0);
    if (score > (best?.score ?? 0)) best = { clue, score };
  }
  return best;
}

function build(clue: Clue, text: Passage, culture: CultureId, spanish: boolean): LocationDesign {
  const design = local(varied(clue.design, rng(text.flat.slice(0, 400))), culture), extra = design.inside ? [] : every(STRUCTURE_CLUES, text).filter(s => !design.structures?.includes(s)), structures = [...(design.structures ?? []), ...extra].slice(0, 3);
  return LocationDesign.parse({
    ...design, id: clue.id, name: clue.name[spanish ? 0 : 1], culture, structures, layout: structures.length && (!design.layout || design.layout === 'none') ? 'lone' : design.layout, colors: CULTURE_STYLE[culture].dyes.slice(0, 3),
  });
}

export function improvisePlace(text: string, culture: CultureId, spanish = true): LocationDesign {
  const said = passage(text), best = bestPlace(said)?.clue ?? CLUES.find(c => c.id === 'village')!;
  return build(best, said, culture, spanish);
}

/** The places that a text talks about and the book does not have yet, the likeliest first. */
export function guessPlaces(text: string, culture: CultureId, spanish = true, known: readonly Pick<LocationDesign, 'id' | 'name'>[] = [], most = 4): LocationDesign[] {
  const said = passage(text), names = new Set(known.map(p => plain(p.name))), there = (clue: Clue): boolean => known.some(p => p.id === clue.id) || clue.name.some(n => names.has(plain(n)));
  return CLUES.map(clue => ({ clue, score: there(clue) ? 0 : weigh(clue, said) })).filter(c => c.score > 0).sort((a, b) => b.score - a.score).slice(0, most).map(({ clue }) => build(clue, said, culture, spanish));
}

/* ------------------------------------------------------------------ */
/* The book                                                            */
/* ------------------------------------------------------------------ */

export function guessWorld(text: string, seed = ''): { culture: CultureId; art: ArtId } {
  const said = passage(text);
  let culture: CultureId = 'rustic', arts: ArtId[] = ['watercolor', 'pencil', 'oil', 'clay'], top = 0;
  for (const [words, where, looks, weight] of WORLD_CLUES) {
    const score = hits(words, said) * weight;
    if (score > top) [top, culture, arts] = [score, where, looks];
  }
  return { culture, art: seed ? rng(seed).pick(arts) : arts[0] };
}

/** The culture most of the book happens in, for whatever has to be improvised. */
export function mainCulture(bible: Pick<Bible, 'places'>, sample = ''): CultureId {
  const votes = new Map<CultureId, number>();
  for (const place of bible.places) votes.set(place.culture, (votes.get(place.culture) ?? 0) + 1);
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : guessWorld(sample).culture;
}

export function improviseSurvey(sample: readonly Line[], title: string, spanish = true): BookSurvey {
  const text = sample.map(l => l.text).join(' '), { culture, art } = guessWorld(`${title} ${text}`, title), other = (wanted: ArtId, spare: ArtId): ArtId => (art === wanted ? spare : wanted);
  return {
    logline: '', genre: '', era: '',
    arts: { now: art, memory: other('pencil', 'watercolor'), dream: other('papercut', 'stained'), tale: other('shadow', 'ink'), why: '' },
    characters: guessPeople(sample, culture, spanish, [], 8),
    places: [improvisePlace(`${title}. ${text}`, culture, spanish)],
    builds: [],
  };
}

/* ------------------------------------------------------------------ */
/* A chapter                                                           */
/* ------------------------------------------------------------------ */

const LONG = 34, SETTLED = 6;
/** Where a stretch changes scene: at printed breaks, when someone arrives somewhere else, or because it has gone on for too long. */
function cut(lines: readonly Line[], start: number, end: number): [from: number, to: number][] {
  const blocks: [number, number][] = [];
  let from = start, here: string | undefined;
  for (let i = start; i < end; i++) {
    const { kind, text } = lines[i], place = kind === 'n' ? bestPlace(passage(text)) : null, there = place && place.score >= 2 ? place.clue.id : undefined;
    const moved = there !== undefined && here !== undefined && there !== here && i - from >= SETTLED;
    if ((kind === 'b' && i > from) || moved || (i - from >= LONG && kind === 'n')) {
      blocks.push([from, i]);
      from = i;
      here = undefined;
    }
    here = there ?? here;
  }
  if (from < end) blocks.push([from, end]);
  return blocks;
}

/** Marks for those on stage from the start; everyone else walks in when the text first names them. */
const MARKS_FOR: Record<number, MarkId[]> = { 1: ['center'], 2: ['left', 'right'], 3: ['left', 'right', 'back'], 4: ['left', 'right', 'back-left', 'back-right'], 5: ['center', 'left', 'right', 'back-left', 'back-right'] };
const CORNERS: MarkId[] = ['back-left', 'back-right', 'far-left', 'far-right', 'back', 'front-left'];

/** Right after one of these, a name is not the one who acts: «miró a Ilena». */
const OBJECT = /(?:^|\s)(?:a|al|de|del|con|para|por|contra|sobre|hacia|sin|entre|tras|como|to|of|with|at|from|for|by|about|against|behind|like|than)(?: (?:el|la|los|las|su|un|una|don|dona|senora?|the|his|her|old|viej[oa]|capitan\w*|maestr[oa]))*\s$/;
/** «Las luces temblaban»: a thing does it, not whoever we were talking about. */
const A_THING = /^(?:el|la|los|las|un|una|unos|unas|the|an?|this|that|these|those|est[ea]s?|aquell?[oa]?s?|todos?|todas?|all) /;
/** A feeling lasts this many lines unless the text brings another. */
const FEELS_FOR = 5;

type Cue = SceneDirection['cues'][number];
type Doing = { pose?: PoseId; feel?: EmotionId; held?: HeldId };
interface Person { design: CharacterDesign; named: RegExp | null; kind: RegExp | null }

const person = (design: CharacterDesign): Person => {
  const names = callings(design), kind = kindOf(design);
  return { design, named: names ? new RegExp(`\\b(?:${names})\\b`, 'g') : null, kind: kind ? new RegExp(`\\b${kind}\\b`, 'g') : null };
};

type Doers = (flat: string) => { p: Person; at: number }[];
/** Who does things in a sentence, and where it says so. Whoever is only called by what they are («el viejo») has to be the only one. */
function doersAmong(present: readonly Person[]): Doers {
  const unlike = present.filter(p => p.kind && present.filter(q => q.kind?.source === p.kind!.source).length === 1), known = [...present.map(p => [p, p.named] as const), ...unlike.map(p => [p, p.kind] as const)];
  return flat => known.flatMap(([p, words]) => (words ? [...flat.matchAll(words)].filter(m => !/^(?:al|del) /.test(m[0]) && !OBJECT.test(flat.slice(0, m.index))).map(m => ({ p, at: m.index })) : [])).sort((x, y) => x.at - y.at);
}

/** Who speaks at each line: the narrator says so in the same paragraph, or announced it, or they give their name. */
function speakersIn(own: readonly Line[], said: readonly Passage[], present: readonly Person[], doers: Doers): Map<number, Person> {
  const speaking = new Map<number, Person>();
  for (let i = 0, next = 0; i < own.length; i = next) {
    next = i + 1;
    while (next < own.length && own[next].same) next++;
    const paragraph = Array.from({ length: next - i }, (_, k) => i + k), talk = paragraph.filter(k => own[k].kind === 'd' || own[k].kind === 't');
    if (!talk.length) continue;
    const narrated = paragraph.filter(k => own[k].kind === 'n'), before = i > 0 && own[i - 1].kind === 'n' && /:$/.test(own[i - 1].text) ? [i - 1] : [];
    const speaker = present.find(p => talk.some(k => own[k].kind === 'd' && saysTheirName(p.design, said[k].flat))) ?? [...narrated.filter(k => k > talk[0]), ...narrated.filter(k => k < talk[0]), ...before].map(k => doers(said[k].flat)[0]?.p).find(Boolean);
    if (speaker) for (const k of talk) speaking.set(k, speaker);
  }
  return speaking;
}

/**
 * Who would say each dialogue of a scene that has no name: whoever the text says, and the rest by turns.
 * By their position in the scene.
 */
export function guessSpeakers({ beats, cast }: Pick<Scene, 'beats' | 'cast'>, lines: readonly Line[], bible: Bible): Map<number, string> {
  const nameless = (at: number): boolean => beats[at].kind === 'd' && !beats[at].who;
  if (!beats.some((_, at) => nameless(at))) return new Map();
  const from = Math.floor(beats[0].line), own = lines.slice(from, Math.floor(beats[beats.length - 1].line) + 1), said = own.map(l => passage(l.text)), here = new Set(cast.map(c => c.who));
  const people = bible.characters.map(person).filter(p => here.has(p.design.id) || (p.named && said.some(({ flat }) => flat.search(p.named!) >= 0))), told = speakersIn(own, said, people, doersAmong(people));
  const known = beats.map((b, at) => (nameless(at) ? { ...b, who: told.get(Math.floor(b.line) - from)?.design.id } : b));
  for (const { who } of known) if (who && bible.characters.some(c => c.id === who)) here.add(who);
  const turns = takeTurns({ beats: known, cast: [...here].map(who => ({ who, at: 'offstage', pose: 'stand', feel: 'neutral', held: undefined })) }, lines, bible);
  return new Map(beats.flatMap((_, at) => { const who = nameless(at) ? (known[at].who ?? turns.get(at)) : undefined; return who ? [[at, who] as const] : []; }));
}

/** Directs a stretch of text by keywords alone. */
export function improviseDirection(
  lines: readonly Line[], start: number, end: number, known: { characters: CharacterDesign[]; places: LocationDesign[] }, culture: CultureId, spanish = true,
): ChapterDirection {
  const newCharacters = guessPeople(lines.slice(start, end), culture, spanish, known.characters), newPlaces: LocationDesign[] = [], people = [...known.characters, ...newCharacters].map(person);
  let clock: TimeId | undefined;
  const scenes = cut(lines, start, end).map(([a, b]): SceneDirection => {
    const own = lines.slice(a, b), said = own.map(l => passage(l.text)), text = passage(own.map(l => l.text).join(' ')), narrated = passage(own.filter(l => l.kind === 'n').map(l => l.text).join(' ')), opening = passage(own.slice(0, 2).map(l => l.text).join(' ').slice(0, 260)), random = rng(`${a}:${own[0].text}`);
    const clue = bestPlace(text, opening)?.clue, all = [...known.places, ...newPlaces];
    const place = clue ? (all.find(p => p.id === clue.id) ?? build(clue, text, culture, spanish)) : (all[all.length - 1] ?? improvisePlace(text.flat, culture, spanish));
    if (!all.includes(place)) newPlaces.push(place);
    clock = most(TIME_CLUES, narrated) ?? clock ?? random.pick<TimeId>(['morning', 'afternoon', 'golden', 'overcast']);

    // Who is here, and since when.
    const arrives = new Map<Person, number>(), told = inFirstPerson(own.filter(l => l.kind === 'n').map(l => plain(l.text)));
    for (const p of people) {
      // Being talked about is not being there, unless it is them we talk to: «—Don Eusebio —dijo Marta—, …».
      const at = told && isNarrator(p.design) ? 0 : p.named ? said.findIndex(({ flat }, i) => { const where = flat.search(p.named!); return where >= 0 && (own[i].kind === 'n' || where < 6 || /^\S*[.!?…]*$/.test(flat.slice(where))); }) : -1;
      if (at >= 0) arrives.set(p, at);
    }
    // «Una mujer alta la esperaba. […] —Me llamo Ilena.»: she was there before we knew her name.
    for (const p of arrives.keys()) {
      const known = p.kind ? said.findIndex(({ flat }, i) => own[i].kind === 'd' && saysTheirName(p.design, flat)) : -1, stranger = new RegExp(p.kind?.source.replace('(?:el|', '(?:un|una|an?|el|') ?? '$^');
      const seen = known > 0 ? said.slice(0, known).findIndex(({ flat }) => stranger.test(flat)) : -1;
      if (seen >= 0) arrives.set(p, Math.min(seen, arrives.get(p)!));
    }
    const present = [...arrives.keys()].sort((x, y) => arrives.get(x)! - arrives.get(y)!).slice(0, 5), doers = doersAmong(present), speaking = speakersIn(own, said, present, doers);
    const voices = [...speaking].map(([k, p]) => ({ line: a + k, who: p.design.id })), cues: Cue[] = [];
    // Whoever speaks was already there, although the text says who it was afterwards.
    for (const [k, p] of speaking) arrives.set(p, Math.min(k, arrives.get(p)!));

    // What they do, how they feel, what they take and what happens around them.
    const act = (i: number, change: Partial<Cue>, on?: Person): void => { cues.push({ line: a + i, on: on?.design.id ?? '', acts: [], shot: undefined, move: undefined, fx: undefined, ...change }); };
    const still = { pose: undefined, feel: undefined, held: undefined, at: undefined };
    const feeling = new Map<Person, number>(), recent: Person[] = [];
    let when = -9, lastFx = -9;
    own.forEach((line, i) => {
      for (const [p, since] of feeling) if (i - since >= FEELS_FOR) { feeling.delete(p); act(i, { acts: [{ ...still, who: p.design.id, feel: 'neutral' }] }); }
      const speaker = speaking.get(i);
      if (speaker) { recent.unshift(speaker); when = i; }
      if (line.kind !== 'n') return;
      const doing = new Map<Person, Doing>();
      for (const sentence of sentences(line.text)) {
        const words = passage(sentence), named = doers(words.flat), she = /^(?:she|her|ella) /.test(words.flat), he = /^(?:he|his) |^él /.test(words.raw);
        const running = i - when > 4 || A_THING.test(words.flat) ? undefined : she || he ? recent.find(p => p.design.figure === (she ? 'feminine' : 'masculine')) : recent[0];
        const owner = (at: number): Person | undefined => named.findLast(d => d.at <= at)?.p ?? (named[0] && named[0].at - at < 20 ? named[0].p : (running ?? named[0]?.p));
        const note = <K extends keyof Doing>(key: K, clues: Clues<NonNullable<Doing[K]>>): void => {
          for (const { at, value } of spotted(clues, words)) {
            const p = owner(at);
            if (p) doing.set(p, { [key]: value, ...doing.get(p) });
          }
        };
        note('feel', FEELING_CLUES); note('pose', POSE_CLUES); note('held', HELD_CLUES);
        if (named.length) { recent.unshift(named[0].p); when = i; }
      }
      // What the narrator says about a speech is already true when it starts.
      const at = line.same && speaking.has(i - 1) ? i - 1 : i, who = [...doing.keys()];
      if (who.length) act(at, { acts: who.map(p => ({ ...still, who: p.design.id, ...doing.get(p) })) }, who[0]);
      for (const p of who) {
        const { pose, feel } = doing.get(p)!;
        if (feel) feeling.set(p, i);
        if (pose && FLEETING.has(pose) && i + 1 < own.length) act(i + 1, { acts: [{ ...still, who: p.design.id, pose: 'stand' }] });
      }
      const fx = first(FX_CLUES, said[i]);
      if (fx && i - lastFx > 3) { act(i, { fx }, who[0] ?? doers(said[i].flat)[0]?.p); lastFx = i; }
    });

    const early = present.filter(p => arrives.get(p)! <= Math.max(3, own.length * 0.3)), here = early.length ? early : present.slice(0, 1), marks = MARKS_FOR[here.length] ?? MARKS_FOR[5];
    for (const p of present) {
      const at = arrives.get(p)!;
      if (!here.includes(p)) act(at, { acts: [{ ...still, who: p.design.id }] }, p);
      // The first time the narrator looks at someone, so does the camera.
      else if (at > 0 && own[at].kind === 'n' && !cues.some(c => c.line === a + at && c.on)) act(at, {}, p);
    }
    const weather = most(WEATHER_CLUES, narrated), corners = random.shuffle(CORNERS.filter(m => !marks.slice(0, here.length).includes(m)));
    return SceneDirection.parse({
      from: a, title: place.name, place: place.id, time: clock, weather: weather ? [weather] : [], mood: most(MOOD_CLUES, text) ?? 'serene', register: first(REGISTER_CLUES, opening) ?? 'now',
      cast: present.map(p => ({ who: p.design.id, at: here.includes(p) ? marks[here.indexOf(p)] : 'offstage', pose: 'stand', feel: 'neutral' })),
      props: thingsIn(text, place.inside).filter(item => !place.props.includes(item)).slice(0, 3).map((item, i) => ({ item, at: corners[i] })),
      voices, cues: cues.sort((x, y) => x.line - y.line),
    });
  });
  return { newCharacters, newPlaces, newBuilds: [], voices: [], scenes, synopsis: '' };
}
