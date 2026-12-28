/**
 * The visual vocabulary.
 *
 * Every word the AI director may use to describe a scene lives here, once. The
 * stage engine implements each id (`Record<Id, …>`, so TypeScript refuses to
 * compile if one is missing), the prompts are generated from these tables, and
 * the studio UI lists them. Adding an entry here is how the project grows.
 *
 * `label` is what people read (Spanish); `hint` is what the model reads, and is
 * only present when the id does not explain itself.
 */
export interface Entry {
  label: string;
  hint?: string;
}

const define = <K extends string>(entries: Record<K, Entry>): Record<K, Entry> => entries;

/* ------------------------------------------------------------------ */
/* Art direction: how everything is drawn                              */
/* ------------------------------------------------------------------ */

export const ARTS = define({
  ink: { label: 'Tinta china', hint: 'ink-wash and thin mineral colours on paper; legends, solitude, austere tales of masters' },
  watercolor: { label: 'Acuarela', hint: 'loose watercolour; nostalgia, travel, romance, nature' },
  engraving: { label: 'Grabado', hint: 'Doré-like hatching; gothic, horror, 19th century, expeditions' },
  anime: { label: 'Celuloide', hint: 'cel shading, vivid skies; adventure, isekai, youth, rivals' },
  papercut: { label: 'Papel recortado', hint: 'layered paper diorama; fables, folk tales' },
  clay: { label: 'Plastilina', hint: 'stop-motion clay; children, comedy, whimsy' },
  pixel: { label: 'Píxel', hint: '16-bit game; litRPG, game worlds, retro' },
  noir: { label: 'Cine negro', hint: 'black and white film; crime, detectives, paranoia' },
  pop: { label: 'Cómic', hint: 'halftone comic print; satire, action, superheroes' },
  stained: { label: 'Vitral', hint: 'stained glass; saints, medieval romance, myth' },
  neon: { label: 'Neón', hint: 'glowing edges in the dark; cyberpunk, virtual worlds' },
  oil: { label: 'Óleo', hint: 'romantic oil painting; epic fantasy, historical, tragedy' },
  ukiyoe: { label: 'Ukiyo-e', hint: 'Japanese woodblock; samurai, sea, folklore' },
  shadow: { label: 'Teatro de sombras', hint: 'silhouettes on glowing screens; flashbacks, prophecies, tales within tales' },
  pencil: { label: 'Lápices de color', hint: 'sketchbook; diaries, school life, intimate realism' },
  mosaic: { label: 'Mosaico', hint: 'gold tesserae; antiquity, gods, empires' },
});
export type ArtId = keyof typeof ARTS;

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

export const LANDFORMS = define({
  plain: { label: 'Llanura' },
  hills: { label: 'Colinas' },
  valley: { label: 'Valle' },
  peaks: { label: 'Cumbres', hint: 'a ledge high among jagged peaks' },
  karst: { label: 'Pilares de roca', hint: 'tall stone pillars above mist, xianxia style' },
  canyon: { label: 'Cañón' },
  dunes: { label: 'Dunas' },
  cliff: { label: 'Acantilado', hint: 'edge of a cliff over a void or sea' },
  island: { label: 'Isla' },
  shore: { label: 'Orilla del mar' },
  riverbank: { label: 'Ribera' },
  terraces: { label: 'Terrazas', hint: 'stepped fields or gardens' },
  crater: { label: 'Cráter' },
  floating: { label: 'Isla flotante' },
  swamp: { label: 'Pantano' },
  cavern: { label: 'Caverna', hint: 'inside a vast cave' },
});
export type LandformId = keyof typeof LANDFORMS;

export const SURFACES = define({
  grass: { label: 'Hierba' },
  meadow: { label: 'Pradera en flor' },
  moss: { label: 'Musgo' },
  autumn: { label: 'Hojas caídas' },
  dirt: { label: 'Tierra' },
  mud: { label: 'Barro' },
  sand: { label: 'Arena' },
  redsand: { label: 'Arena roja' },
  rock: { label: 'Roca' },
  snow: { label: 'Nieve' },
  ice: { label: 'Hielo' },
  ash: { label: 'Ceniza' },
  lava: { label: 'Roca con lava' },
  cobble: { label: 'Adoquín' },
  flagstone: { label: 'Losas' },
  marble: { label: 'Mármol' },
  planks: { label: 'Tablones' },
  tatami: { label: 'Tatami' },
  carpet: { label: 'Alfombra' },
  checker: { label: 'Damero' },
  metal: { label: 'Metal' },
  asphalt: { label: 'Asfalto' },
  crystal: { label: 'Cristal' },
});
export type SurfaceId = keyof typeof SURFACES;

export const WATERS = define({
  none: { label: 'Sin agua' },
  pond: { label: 'Estanque' },
  river: { label: 'Río' },
  lake: { label: 'Lago' },
  sea: { label: 'Mar' },
  waterfall: { label: 'Cascada' },
  canal: { label: 'Canal' },
  puddles: { label: 'Charcos' },
  lava: { label: 'Lava' },
  toxic: { label: 'Aguas tóxicas' },
});
export type WaterId = keyof typeof WATERS;

export const BACKDROPS = define({
  none: { label: 'Solo cielo' },
  mountains: { label: 'Montañas' },
  'snow-peaks': { label: 'Picos nevados' },
  karst: { label: 'Montañas de tinta', hint: 'Guilin-like towers in mist' },
  hills: { label: 'Lomas' },
  mesas: { label: 'Mesetas' },
  volcano: { label: 'Volcán' },
  forest: { label: 'Bosque' },
  pines: { label: 'Pinar' },
  ocean: { label: 'Océano' },
  'old-town': { label: 'Ciudad antigua', hint: 'European roofs and spires' },
  'eastern-city': { label: 'Ciudad oriental', hint: 'pagodas and curved roofs' },
  skyline: { label: 'Rascacielos' },
  megacity: { label: 'Megaciudad' },
  ruins: { label: 'Ruinas' },
  'world-tree': { label: 'Árbol del mundo' },
  planets: { label: 'Planetas' },
});
export type BackdropId = keyof typeof BACKDROPS;

export const FLORA = define({
  oak: { label: 'Roble' },
  birch: { label: 'Abedul' },
  pine: { label: 'Pino' },
  cypress: { label: 'Ciprés' },
  willow: { label: 'Sauce' },
  cherry: { label: 'Cerezo' },
  maple: { label: 'Arce rojo' },
  bamboo: { label: 'Bambú' },
  palm: { label: 'Palmera' },
  baobab: { label: 'Baobab' },
  'dead-tree': { label: 'Árbol muerto' },
  twisted: { label: 'Árbol retorcido', hint: 'gnarled haunted tree' },
  'giant-tree': { label: 'Árbol gigante' },
  'giant-mushroom': { label: 'Hongo gigante' },
  mushrooms: { label: 'Setas' },
  cactus: { label: 'Cactus' },
  fern: { label: 'Helecho' },
  bush: { label: 'Arbusto' },
  reeds: { label: 'Juncos' },
  grass: { label: 'Hierba alta' },
  flowers: { label: 'Flores' },
  wheat: { label: 'Trigo' },
  lotus: { label: 'Loto' },
  crystals: { label: 'Cristales' },
  coral: { label: 'Coral' },
  alien: { label: 'Flora alienígena' },
});
export type FloraId = keyof typeof FLORA;

export const CULTURES = define({
  chinese: { label: 'China imperial' },
  japanese: { label: 'Japón feudal' },
  medieval: { label: 'Medieval europea' },
  gothic: { label: 'Gótica' },
  classical: { label: 'Grecorromana' },
  arabic: { label: 'Árabe' },
  nordic: { label: 'Nórdica' },
  victorian: { label: 'Victoriana' },
  rustic: { label: 'Rural' },
  egyptian: { label: 'Egipcia' },
  modern: { label: 'Moderna' },
  industrial: { label: 'Industrial' },
  scifi: { label: 'Futurista' },
  fairytale: { label: 'Cuento de hadas' },
  primitive: { label: 'Tribal' },
});
export type CultureId = keyof typeof CULTURES;

export const LAYOUTS = define({
  none: { label: 'Sin edificios' },
  lone: { label: 'Aislado', hint: 'one main structure behind the action' },
  scattered: { label: 'Disperso' },
  street: { label: 'Calle' },
  plaza: { label: 'Plaza' },
  courtyard: { label: 'Patio' },
  ring: { label: 'Círculo' },
});
export type LayoutId = keyof typeof LAYOUTS;

export const STRUCTURES = define({
  house: { label: 'Casa' },
  inn: { label: 'Posada' },
  hall: { label: 'Salón' },
  palace: { label: 'Palacio' },
  castle: { label: 'Castillo' },
  tower: { label: 'Torre' },
  temple: { label: 'Templo' },
  shrine: { label: 'Santuario' },
  pagoda: { label: 'Pagoda' },
  church: { label: 'Iglesia' },
  gate: { label: 'Puerta' },
  wall: { label: 'Muralla' },
  bridge: { label: 'Puente' },
  pavilion: { label: 'Pabellón' },
  tent: { label: 'Tienda' },
  hut: { label: 'Choza' },
  stall: { label: 'Puesto de mercado' },
  lighthouse: { label: 'Faro' },
  windmill: { label: 'Molino' },
  well: { label: 'Pozo' },
  statue: { label: 'Estatua' },
  monolith: { label: 'Monolito' },
  tomb: { label: 'Tumba' },
  ruin: { label: 'Ruina' },
  skyscraper: { label: 'Rascacielos' },
  factory: { label: 'Fábrica' },
  ship: { label: 'Barco' },
  dock: { label: 'Muelle' },
  spaceship: { label: 'Nave espacial' },
  portal: { label: 'Portal' },
  stairway: { label: 'Escalinata' },
  treehouse: { label: 'Casa del árbol' },
});
export type StructureId = keyof typeof STRUCTURES;

export const ROOMS = define({
  bedroom: { label: 'Dormitorio' },
  'living-room': { label: 'Sala de estar' },
  kitchen: { label: 'Cocina' },
  'dining-hall': { label: 'Comedor' },
  tavern: { label: 'Taberna' },
  library: { label: 'Biblioteca' },
  study: { label: 'Estudio' },
  office: { label: 'Oficina' },
  'throne-room': { label: 'Salón del trono' },
  'temple-hall': { label: 'Sala de templo' },
  chapel: { label: 'Capilla' },
  dungeon: { label: 'Mazmorra' },
  corridor: { label: 'Pasillo' },
  forge: { label: 'Forja' },
  laboratory: { label: 'Laboratorio' },
  shop: { label: 'Tienda' },
  attic: { label: 'Desván' },
  crypt: { label: 'Cripta' },
  classroom: { label: 'Aula' },
  infirmary: { label: 'Enfermería' },
  'train-car': { label: 'Vagón de tren' },
  'ship-cabin': { label: 'Camarote' },
  'command-deck': { label: 'Puente de mando' },
  theater: { label: 'Teatro' },
  bathhouse: { label: 'Baños' },
  ballroom: { label: 'Salón de baile' },
  warehouse: { label: 'Almacén' },
});
export type RoomId = keyof typeof ROOMS;

/* ------------------------------------------------------------------ */
/* Light, weather, mood                                                */
/* ------------------------------------------------------------------ */

export const TIMES = define({
  dawn: { label: 'Alba' },
  morning: { label: 'Mañana' },
  noon: { label: 'Mediodía' },
  afternoon: { label: 'Tarde' },
  golden: { label: 'Hora dorada' },
  sunset: { label: 'Atardecer' },
  dusk: { label: 'Crepúsculo' },
  night: { label: 'Noche' },
  moonlit: { label: 'Luna llena' },
  overcast: { label: 'Nublado' },
  stormy: { label: 'Tormenta' },
  eclipse: { label: 'Eclipse' },
  'blood-moon': { label: 'Luna de sangre' },
  aurora: { label: 'Aurora boreal' },
  cosmos: { label: 'Cosmos', hint: 'open space, nebulae' },
  dream: { label: 'Sueño', hint: 'impossible pastel light' },
  inferno: { label: 'Infierno' },
});
export type TimeId = keyof typeof TIMES;

export const WEATHERS = define({
  clear: { label: 'Despejado' },
  rain: { label: 'Lluvia' },
  storm: { label: 'Tormenta', hint: 'heavy rain with lightning' },
  snow: { label: 'Nieve' },
  blizzard: { label: 'Ventisca' },
  fog: { label: 'Niebla densa' },
  mist: { label: 'Bruma' },
  petals: { label: 'Pétalos' },
  leaves: { label: 'Hojas' },
  embers: { label: 'Brasas' },
  ash: { label: 'Ceniza' },
  fireflies: { label: 'Luciérnagas' },
  dust: { label: 'Polvo en la luz' },
  sandstorm: { label: 'Tormenta de arena' },
  spores: { label: 'Esporas' },
  bubbles: { label: 'Burbujas' },
  sparkles: { label: 'Destellos' },
  feathers: { label: 'Plumas' },
});
export type WeatherId = keyof typeof WEATHERS;

export const MOODS = define({
  serene: { label: 'Sereno' },
  joyful: { label: 'Alegre' },
  playful: { label: 'Juguetón' },
  romantic: { label: 'Romántico' },
  melancholic: { label: 'Melancólico' },
  mysterious: { label: 'Misterioso' },
  tense: { label: 'Tenso' },
  horror: { label: 'Terrorífico' },
  desolate: { label: 'Desolado' },
  sacred: { label: 'Sagrado' },
  dreamlike: { label: 'Onírico' },
  epic: { label: 'Épico' },
  furious: { label: 'Furioso' },
  triumphant: { label: 'Triunfal' },
});
export type MoodId = keyof typeof MOODS;

/* ------------------------------------------------------------------ */
/* Characters                                                          */
/* ------------------------------------------------------------------ */

export const SPECIES = define({
  human: { label: 'Humano', hint: 'any human-shaped person, elf, demon or god; add traits' },
  robot: { label: 'Robot' },
  golem: { label: 'Gólem' },
  skeleton: { label: 'Esqueleto' },
  ghost: { label: 'Fantasma' },
  shade: { label: 'Sombra', hint: 'living darkness with claws: nightmare, faceless demon, ink monster' },
  wisp: { label: 'Fuego fatuo', hint: 'floating light, disembodied voice, fairy; a system, computer or AI, named so, is seen as its floating window of writing' },
  slime: { label: 'Limo' },
  wolf: { label: 'Lobo' },
  dog: { label: 'Perro' },
  cat: { label: 'Gato' },
  fox: { label: 'Zorro' },
  tiger: { label: 'Tigre' },
  bear: { label: 'Oso' },
  deer: { label: 'Ciervo' },
  horse: { label: 'Caballo' },
  ox: { label: 'Buey' },
  rabbit: { label: 'Conejo' },
  bird: { label: 'Pájaro' },
  crane: { label: 'Grulla' },
  owl: { label: 'Búho' },
  serpent: { label: 'Serpiente' },
  dragon: { label: 'Dragón', hint: 'four legs and bat wings, of any size' },
  'eastern-dragon': { label: 'Dragón oriental', hint: 'long, wingless, rides the clouds; Chinese or Japanese' },
});
export type SpeciesId = keyof typeof SPECIES;
/** Those that rarely speak. */
export const ANIMALS: readonly SpeciesId[] = ['wolf', 'dog', 'cat', 'fox', 'tiger', 'bear', 'deer', 'horse', 'ox', 'rabbit', 'bird', 'crane', 'owl', 'serpent'];

export const AGES = define({
  child: { label: 'Niñez' },
  teen: { label: 'Adolescencia' },
  adult: { label: 'Adultez' },
  elder: { label: 'Vejez' },
});
export type AgeId = keyof typeof AGES;

export const FIGURES = define({
  masculine: { label: 'Masculina' },
  feminine: { label: 'Femenina' },
  neutral: { label: 'Neutra' },
});
export type FigureId = keyof typeof FIGURES;

export const BUILDS = define({
  slim: { label: 'Delgada' },
  average: { label: 'Media' },
  athletic: { label: 'Atlética' },
  broad: { label: 'Ancha' },
  stout: { label: 'Robusta' },
});
export type BuildId = keyof typeof BUILDS;

export const HAIRS = define({
  bald: { label: 'Calvo' },
  buzz: { label: 'Rapado' },
  short: { label: 'Corto' },
  messy: { label: 'Revuelto' },
  spiky: { label: 'De punta' },
  slick: { label: 'Hacia atrás' },
  bob: { label: 'Melena corta' },
  hime: { label: 'Hime', hint: 'long straight with blunt fringe' },
  long: { label: 'Largo' },
  wavy: { label: 'Ondulado largo' },
  curly: { label: 'Rizado' },
  ponytail: { label: 'Coleta' },
  topknot: { label: 'Moño alto', hint: 'long hair with tied topknot, xianxia or samurai' },
  bun: { label: 'Moño' },
  'twin-buns': { label: 'Dos moños' },
  'twin-tails': { label: 'Dos coletas' },
  braid: { label: 'Trenza' },
  'twin-braids': { label: 'Dos trenzas' },
  mohawk: { label: 'Cresta' },
  tonsure: { label: 'Tonsura' },
});
export type HairId = keyof typeof HAIRS;

export const BEARDS = define({
  none: { label: 'Sin barba' },
  stubble: { label: 'Barba de días' },
  mustache: { label: 'Bigote' },
  goatee: { label: 'Perilla' },
  short: { label: 'Barba corta' },
  full: { label: 'Barba espesa' },
  long: { label: 'Barba larga', hint: 'sage or wizard' },
});
export type BeardId = keyof typeof BEARDS;

export const OUTFITS = define({
  robe: { label: 'Túnica oriental', hint: 'flowing hanfu with wide sleeves' },
  'battle-robe': { label: 'Túnica de combate', hint: 'fitted martial robe with sash and boots' },
  kimono: { label: 'Kimono' },
  hakama: { label: 'Hakama', hint: 'samurai or shrine keeper' },
  tunic: { label: 'Túnica medieval' },
  peasant: { label: 'Ropa campesina' },
  leather: { label: 'Cuero', hint: 'ranger, thief, adventurer' },
  armor: { label: 'Armadura de placas' },
  lamellar: { label: 'Armadura oriental' },
  tabard: { label: 'Tabardo', hint: 'knight or guard surcoat' },
  wizard: { label: 'Hábito de mago' },
  priest: { label: 'Hábito religioso' },
  gown: { label: 'Vestido de gala' },
  dress: { label: 'Vestido' },
  noble: { label: 'Casaca noble' },
  coat: { label: 'Abrigo largo', hint: 'trench coat, detective, wanderer' },
  suit: { label: 'Traje' },
  uniform: { label: 'Uniforme' },
  school: { label: 'Uniforme escolar' },
  casual: { label: 'Informal' },
  hoodie: { label: 'Sudadera' },
  labcoat: { label: 'Bata' },
  cyber: { label: 'Ciberpunk' },
  spacesuit: { label: 'Traje espacial' },
  toga: { label: 'Toga' },
  desert: { label: 'Ropas del desierto' },
  rags: { label: 'Harapos' },
  tribal: { label: 'Tribal' },
});
export type OutfitId = keyof typeof OUTFITS;

export const HEADWEARS = define({
  none: { label: 'Nada' },
  hood: { label: 'Capucha' },
  crown: { label: 'Corona' },
  tiara: { label: 'Tiara' },
  'hair-crown': { label: 'Guan', hint: 'small Chinese hair crown on a topknot' },
  helmet: { label: 'Yelmo' },
  'horned-helmet': { label: 'Casco con cuernos' },
  kabuto: { label: 'Kabuto' },
  'straw-hat': { label: 'Sombrero cónico' },
  'wizard-hat': { label: 'Sombrero de mago' },
  'top-hat': { label: 'Chistera' },
  fedora: { label: 'Fedora' },
  bowler: { label: 'Bombín' },
  cap: { label: 'Gorra' },
  beret: { label: 'Boina' },
  bonnet: { label: 'Cofia' },
  turban: { label: 'Turbante' },
  headband: { label: 'Cinta' },
  'flower-crown': { label: 'Corona de flores' },
  veil: { label: 'Velo' },
  mask: { label: 'Máscara' },
  headphones: { label: 'Auriculares' },
});
export type HeadwearId = keyof typeof HEADWEARS;

export const ACCESSORIES = define({
  cape: { label: 'Capa' },
  scarf: { label: 'Bufanda' },
  glasses: { label: 'Gafas' },
  monocle: { label: 'Monóculo' },
  eyepatch: { label: 'Parche' },
  goggles: { label: 'Gafas de aviador' },
  necklace: { label: 'Collar' },
  earrings: { label: 'Pendientes' },
  sash: { label: 'Fajín' },
  satchel: { label: 'Bandolera' },
  backpack: { label: 'Mochila' },
  quiver: { label: 'Carcaj' },
  'sword-back': { label: 'Espada a la espalda' },
  'sword-hip': { label: 'Espada al cinto' },
  pauldrons: { label: 'Hombreras' },
  gloves: { label: 'Guantes' },
  bandages: { label: 'Vendas' },
});
export type AccessoryId = keyof typeof ACCESSORIES;

export const TRAITS = define({
  'elf-ears': { label: 'Orejas de elfo' },
  'cat-ears': { label: 'Orejas de gato' },
  'fox-tail': { label: 'Cola de zorro' },
  'demon-horns': { label: 'Cuernos' },
  antlers: { label: 'Astas' },
  'demon-tail': { label: 'Cola de demonio' },
  'feather-wings': { label: 'Alas de plumas' },
  'bat-wings': { label: 'Alas de murciélago' },
  'fairy-wings': { label: 'Alas de hada' },
  halo: { label: 'Halo' },
  'glowing-eyes': { label: 'Ojos brillantes' },
  'forehead-mark': { label: 'Marca en la frente' },
  scar: { label: 'Cicatriz' },
  freckles: { label: 'Pecas' },
  tattoo: { label: 'Tatuaje facial' },
  aura: { label: 'Aura', hint: 'constant energy around the body' },
});
export type TraitId = keyof typeof TRAITS;

export const HELD = define({
  none: { label: 'Nada' },
  sword: { label: 'Espada' },
  jian: { label: 'Jian', hint: 'slim Chinese sword' },
  katana: { label: 'Katana' },
  greatsword: { label: 'Mandoble' },
  dagger: { label: 'Daga' },
  spear: { label: 'Lanza' },
  axe: { label: 'Hacha' },
  hammer: { label: 'Martillo' },
  bow: { label: 'Arco' },
  shield: { label: 'Escudo' },
  pistol: { label: 'Pistola' },
  rifle: { label: 'Rifle' },
  staff: { label: 'Bastón mágico' },
  wand: { label: 'Varita' },
  cane: { label: 'Bastón' },
  orb: { label: 'Orbe' },
  book: { label: 'Libro' },
  scroll: { label: 'Pergamino' },
  letter: { label: 'Carta' },
  lantern: { label: 'Farol' },
  torch: { label: 'Antorcha' },
  candle: { label: 'Vela' },
  cup: { label: 'Copa', hint: 'golden goblet' },
  bowl: { label: 'Cuenco', hint: 'porcelain: tea, soup, rice' },
  bottle: { label: 'Botella' },
  brush: { label: 'Pincel', hint: 'or pen, to write' },
  fan: { label: 'Abanico' },
  umbrella: { label: 'Paraguas' },
  flower: { label: 'Flor' },
  flute: { label: 'Flauta' },
  broom: { label: 'Escoba' },
  phone: { label: 'Teléfono' },
  bag: { label: 'Maletín' },
});
export type HeldId = keyof typeof HELD;

export const POSES = define({
  stand: { label: 'De pie' },
  proud: { label: 'Brazos cruzados' },
  'hands-on-hips': { label: 'Manos en jarras' },
  relaxed: { label: 'Relajado', hint: 'weight on one leg' },
  'hands-behind': { label: 'Manos a la espalda' },
  sit: { label: 'Sentado', hint: 'on a chair, throne or ledge' },
  'sit-floor': { label: 'Sentado en el suelo' },
  meditate: { label: 'Meditando' },
  kneel: { label: 'De rodillas' },
  crouch: { label: 'Agachado' },
  lie: { label: 'Tumbado' },
  walk: { label: 'Caminando' },
  run: { label: 'Corriendo' },
  guard: { label: 'En guardia' },
  attack: { label: 'Atacando' },
  cast: { label: 'Lanzando un hechizo' },
  aim: { label: 'Apuntando' },
  point: { label: 'Señalando' },
  reach: { label: 'Tendiendo la mano' },
  raise: { label: 'Alzando un objeto' },
  cheer: { label: 'Celebrando' },
  bow: { label: 'Reverencia' },
  pray: { label: 'Rezando' },
  think: { label: 'Pensando' },
  read: { label: 'Leyendo' },
  weep: { label: 'Llorando' },
  recoil: { label: 'Retrocediendo' },
  wounded: { label: 'Herido' },
  fly: { label: 'Volando', hint: 'hovering or riding a sword' },
  dance: { label: 'Bailando' },
});
export type PoseId = keyof typeof POSES;

export const EMOTIONS = define({
  neutral: { label: 'Neutro' },
  happy: { label: 'Feliz' },
  laughing: { label: 'Riendo' },
  tender: { label: 'Ternura' },
  sad: { label: 'Triste' },
  crying: { label: 'Llorando' },
  angry: { label: 'Enfadado' },
  furious: { label: 'Furioso' },
  afraid: { label: 'Asustado' },
  surprised: { label: 'Sorprendido' },
  determined: { label: 'Decidido' },
  smug: { label: 'Altivo' },
  suspicious: { label: 'Receloso' },
  tired: { label: 'Cansado' },
  pained: { label: 'Dolorido' },
  calm: { label: 'Sereno', hint: 'serene; asleep with lie, eyes closed with meditate or pray' },
});
export type EmotionId = keyof typeof EMOTIONS;

/* ------------------------------------------------------------------ */
/* Direction                                                           */
/* ------------------------------------------------------------------ */

/** Where someone or something stands. The engine turns these into positions and keeps things from overlapping. */
export const MARKS = define({
  center: { label: 'Centro' },
  left: { label: 'Izquierda' },
  right: { label: 'Derecha' },
  'far-left': { label: 'Extremo izquierdo' },
  'far-right': { label: 'Extremo derecho' },
  'front-left': { label: 'Delante, izquierda' },
  'front-right': { label: 'Delante, derecha' },
  'back-left': { label: 'Atrás, izquierda' },
  'back-right': { label: 'Atrás, derecha' },
  back: { label: 'Atrás' },
  seat: { label: 'En el asiento', hint: 'throne, chair or bed of the place' },
  door: { label: 'En la puerta' },
  height: { label: 'En lo alto', hint: 'on a rock, roof, step or balcony' },
  air: { label: 'En el aire' },
  offstage: { label: 'Fuera de escena', hint: 'not there yet, or already gone' },
});
export type MarkId = keyof typeof MARKS;
/** The marks that are a place to stand. */
export type StageMarkId = Exclude<MarkId, 'offstage'>;

export const SHOTS = define({
  establishing: { label: 'Plano de situación', hint: 'the whole place, people small' },
  wide: { label: 'Plano general' },
  full: { label: 'Plano entero' },
  medium: { label: 'Plano medio' },
  close: { label: 'Primer plano' },
  'extreme-close': { label: 'Primerísimo plano', hint: 'eyes only' },
  'over-shoulder': { label: 'Sobre el hombro' },
  'two-shot': { label: 'Plano de dos' },
  'low-angle': { label: 'Contrapicado', hint: 'power, awe' },
  'high-angle': { label: 'Picado', hint: 'weakness, danger' },
  'top-down': { label: 'Cenital' },
  dutch: { label: 'Plano holandés', hint: 'tilted; madness, unease' },
  profile: { label: 'Perfil' },
  behind: { label: 'De espaldas', hint: 'figure facing the landscape' },
  detail: { label: 'Detalle', hint: 'an object of the set' },
});
export type ShotId = keyof typeof SHOTS;

export const MOVES = define({
  static: { label: 'Fija' },
  'push-in': { label: 'Acercamiento' },
  'pull-out': { label: 'Alejamiento' },
  'pan-left': { label: 'Paneo a la izquierda' },
  'pan-right': { label: 'Paneo a la derecha' },
  orbit: { label: 'Órbita' },
  'crane-up': { label: 'Grúa hacia arriba' },
  'crane-down': { label: 'Grúa hacia abajo' },
  handheld: { label: 'Cámara en mano' },
});
export type MoveId = keyof typeof MOVES;

export const FX = define({
  aura: { label: 'Aura de energía' },
  lightning: { label: 'Relámpago' },
  explosion: { label: 'Explosión' },
  slash: { label: 'Tajo' },
  beam: { label: 'Rayo de energía' },
  portal: { label: 'Portal' },
  'magic-circle': { label: 'Círculo mágico' },
  fire: { label: 'Llamarada' },
  shockwave: { label: 'Onda expansiva' },
  'light-rays': { label: 'Haz de luz' },
  smoke: { label: 'Humo' },
  sparkle: { label: 'Destello' },
  runes: { label: 'Runas flotantes' },
  'sword-rain': { label: 'Lluvia de espadas' },
  meteor: { label: 'Meteoro' },
  shake: { label: 'Temblor' },
  flash: { label: 'Fogonazo' },
  darkness: { label: 'Oscuridad', hint: 'light drains from the scene' },
});
export type FxId = keyof typeof FX;

export type Catalog = Record<string, Entry>;

export const ids = <K extends string>(catalog: Record<K, Entry>): K[] => Object.keys(catalog) as K[];
