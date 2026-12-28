/**
 * What the words themselves say about the sky, the feelings and the things of
 * a passage, by keywords alone, in Spanish and in English.
 */
import type { ArtId, CultureId, EmotionId, FxId, HeldId, MoodId, PoseId, StructureId, TimeId, WeatherId } from './catalog.ts';
import type { RegisterId } from './schema.ts';
import { plain } from './tolerant.ts';

/** A passage in lower case, with its accents and without them: some words differ only in that, like «río» and «rió». */
export interface Passage {
  flat: string;
  raw: string;
}

/** Both have the same length, so a position in one is the same place in the other. */
export const passage = (text: string): Passage => { const clean = text.normalize('NFC').trim(); return { flat: plain(clean), raw: clean.toLowerCase() }; };

/**
 * Whole words, singular or plural, separated by `|`; `~` stands for any ending.
 * A list with accents is compared with the text as it was written.
 */
export const word = (list: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.replaceAll('~', '\\p{L}*')})(?:e?s)?(?![\\p{L}\\p{N}])`, 'gu');

/** `sacos?(?!ó)` has an accent only so that «sacó» is not a sack. */
const side = (words: RegExp, text: Passage): string => (/[à-ÿ]/.test(words.source) ? text.raw : text.flat);

export const hits = (words: RegExp, text: Passage): number => side(words, text).match(words)?.length ?? 0;
/** Where it is first said, or -1. */
export const found = (words: RegExp, text: Passage): number => side(words, text).search(words);

export type Clues<T> = readonly (readonly [RegExp, T])[];

/** What is said most often; the first of the list when there is a tie. */
export function most<T>(clues: Clues<T>, text: Passage): T | undefined {
  let best: T | undefined;
  let top = 0;
  for (const [words, value] of clues) {
    const n = hits(words, text);
    if (n > top) [top, best] = [n, value];
  }
  return best;
}

/** The first thing on the list that is said at all. */
export const first = <T>(clues: Clues<T>, text: Passage): T | undefined => clues.find(([words]) => found(words, text) >= 0)?.[1];

/** Everything that is said and where, the most telling first. */
export const spotted = <T>(clues: Clues<T>, text: Passage): { at: number; value: T }[] => clues.map(([words, value]) => ({ at: found(words, text), value })).filter(c => c.at >= 0);
/** Everything that is said, in the order in which the text says it. */
export const every = <T>(clues: Clues<T>, text: Passage): T[] => spotted(clues, text).sort((a, b) => a.at - b.at).map(c => c.value);

/* ------------------------------------------------------------------ */
/* Sky and mood                                                        */
/* ------------------------------------------------------------------ */

export const TIME_CLUES: Clues<TimeId> = [
  [word('eclipse'), 'eclipse'],
  [word('luna roja|luna de sangre|blood moon'), 'blood-moon'],
  [word('aurora boreal|northern light'), 'aurora'],
  [word('(?:el|del|al) infierno|fuego del infierno|inferno|hellfire'), 'inferno'],
  [word('espacio exterior|galaxia|outer space|galax(?:y|ies)'), 'cosmos'],
  [word('alba|amanec~|primera luz|dawn|sunrise|daybreak'), 'dawn'],
  [word('atardec~|ocaso|puesta de sol|sunset|sundown'), 'sunset'],
  [word('crepusculo|anochec~|dusk|twilight|nightfall'), 'dusk'],
  [word('noche|medianoche|night|midnight|estrella|star'), 'night'],
  [word('(?:la|una) luna|luna (?:llena|creciente|menguante)|(?:claro|luz) de luna|moon|moonlight|moonlit'), 'moonlit'],
  [word('mediodia|noon|midday'), 'noon'],
  [word('(?:la|una|esa|esta|aquella|cada|de) manana|buenos dias|morning'), 'morning'],
  [word('(?:la|una|esa|esta|aquella|cada|de) tarde|buenas tardes|afternoon|evening'), 'golden'],
  [word('tormenta|tempestad|storm|thunderstorm'), 'stormy'],
  [word('nublad~|encapotad~|cielo gris|overcast|cloudy|gr[ae]y sk(?:y|ies)'), 'overcast'],
];

export const WEATHER_CLUES: Clues<WeatherId> = [
  [word('lluvia de estrellas|estrellas? fugac|polvo de hadas|shooting star|stardust|fairy dust'), 'sparkles'],
  [word('tormenta de arena|sandstorm'), 'sandstorm'],
  [word('ventisca|blizzard'), 'blizzard'],
  [word('relampago|trueno|tormenta|tempestad|lightning|thunder~|storm'), 'storm'],
  [word('lluvia(?! de )|llov~|llueve|aguacero|chaparron|rain|raining|rained|rainy|drizzle'), 'rain'],
  [word('nieve|nevaba|nevando|nevada?|nevado|copos?|snow|snowing|snowy|snowflake'), 'snow'],
  [word('niebla|fog|foggy'), 'fog'],
  [word('bruma|neblina|mist|misty'), 'mist'],
  [word('petalo|cerezos? en flor|petal|cherry blossom'), 'petals'],
  [word('brasa|pavesa|incendio|ember|blaze'), 'embers'],
  [word('ceniza|ash'), 'ash'],
  [word('luciernaga|firefly|fireflies'), 'fireflies'],
  [word('hojas secas|hojarasca|hojas caidas|otono|autumn|dead leaves|fallen leaves'), 'leaves'],
  [word('burbuja|bubble'), 'bubbles'],
  [word('espora|spore'), 'spores'],
  [word('polvo|polvorient~|dust|dusty'), 'dust'],
];

export const MOOD_CLUES: Clues<MoodId> = [
  [word('sangre|cadaver|horror|terror|monstruo|blood|bloody|corpse|monster'), 'horror'],
  [word('peligro|miedo|hui[ro]~|huy~|persegu~|persigu~|alarma|cuidado|explosi~|exploto|danger~|fear|afraid|fled|chase|chased|careful|exploded'), 'tense'],
  [word('furia|furios~|rabia|odio|rage|fury|furious~|hatred'), 'furious'],
  [word('batalla|ejercito|guerra|heroe|espada|battle|army|armies|war|hero|sword'), 'epic'],
  [word('lagrima|llor~|tristeza|triste|adios|despedi~|nostalgia|tear|wept|cried|sad|sadness|grief|sorrow|farewell|goodbye'), 'melancholic'],
  [word('beso|besar~|amor|enamorad~|kiss|kissed|love|lover'), 'romantic'],
  [word('fiesta|alegr~|feliz|felices|carcajada|party|joy|happy|happily|laughter'), 'joyful'],
  [word('broma|juego|jugar|jugaba~|travesura|joke|game|playful~|prank|mischief'), 'playful'],
  [word('secreto|sombra|misterio~|susurr~|enigma~|extran~|secret|shadow|mystery|mysterious~|whisper~|strange'), 'mysterious'],
  [word('dios|diosa|sagrad~|oracion|bendi~|holy|sacred|prayer|god|goddess|blessing'), 'sacred'],
  [word('sueños?|soñ~|magia|mágic~|dream|dreaming|magic|magical'), 'dreamlike'],
  [word('desolad~|abandonad~|ruina|soledad|desolate|abandoned|loneliness|lonely'), 'desolate'],
  [word('victoria|triunf~|vencio|vencieron|victory|triumph~'), 'triumphant'],
  [word('calma|paz|tranquil~|silencio|calm|peace|peaceful~|quiet~|silence'), 'serene'],
];

/** How a passage is told when it does not happen here and now. Only its first words count. */
export const REGISTER_CLUES: Clues<RegisterId> = [
  [word('érase una vez|había una vez|cuenta la leyenda|cuentan que|dice la leyenda|once upon a time|legend has it|the legend (?:says|tells)'), 'tale'],
  [word('soñó|soñaba|soñé|en (?:el|su|mi|aquel) sueño|en sueños|dreamt|dreamed|in (?:the|his|her|my) dream'), 'dream'],
  [word('años atrás|años antes|hacía (?:muchos |unos )?años|recordó|recordaba|recordé|cuando era (?:un |una )?(?:niñ|pequeñ|jov)~|cuando tenía \\p{L}+ años|years (?:ago|before|earlier)|remembered|when (?:he|she|i) was (?:a |little|young|small|\\p{L}+ years)'), 'memory'],
];

/* ------------------------------------------------------------------ */
/* What people do and feel                                             */
/* ------------------------------------------------------------------ */

export const FEELING_CLUES: Clues<EmotionId> = [
  [word('carcajad~|risas?|rieron|riendo|se rio|rió|reía~|laugh~|giggl~|chuckl~'), 'laughing'],
  [word('llor~|lágrimas?|sollo~|se secó los ojos|tears|wept|weeping|crying|sobb~'), 'crying'],
  [word('furi~|enfad~|enfurec~|rabia|gruñ~|rugi~|rugió|apretó los (?:puños|dientes)|ceño|gritó|angr~|growl~|snarl~|glar~|shouted|yelled|clenched'), 'angry'],
  [word('miedo|asustad~|tembl~|palideci~|aterr~|afraid|trembl~|scared|terrified|frighten~|shiver~'), 'afraid'],
  [word('sorprend~|sorpres~|asombr~|atónit~|boquiabiert~|surpris~|gasp~|astonish~|startled|amazed'), 'surprised'],
  [word('triste~|apenad~|cabizbaj~|melanc~|sad|sadly|sorrow~|gloomy'), 'sad'],
  [word('ternura|abraz~|acarici~|cariñ~|dulcemente|tender~|hug|hugged|embrac~|caress~|gently'), 'tender'],
  [word('sonri~|sonre~|alegr~|content[oa]|smil~|grinn~|grin|happy|happily'), 'happy'],
  [word('burl~|sorna|presumid~|orgullos~|smirk~|mock~|proud~|sneer~'), 'smug'],
  [word('decidid~|con firmeza|resuelt~|ordenó|determin~|firmly|resolute~|commanded'), 'determined'],
  [word('susurr~|murmur~|sospech~|desconfi~|recel~|whisper~|mutter~|suspicious~|frown~|warily'), 'suspicious'],
  [word('suspir~|cansad~|bostez~|agotad~|sigh~|tired|yawn~|exhausted|weary|wearily'), 'tired'],
  [word('herid[oa]s?|dolor|sangraba~|gimi~|quejido~|wounded|pain|groan~|hurt|bleeding|moan~'), 'pained'],
  [word('tranquil~|serenidad|en calma|calm|calmly|peacefully|serene~'), 'calm'],
];

export const POSE_CLUES: Clues<PoseId> = [
  [word('arrodill~|de rodillas|knelt|kneel~'), 'kneel'],
  [word('agach~|en cuclillas|acurruc~|crouch~|ducked'), 'crouch'],
  [word('se sentó|se sentaron|sentad~|sat|sitting|seated'), 'sit'],
  [word('corrió|corría~|corrieron|corriendo|echó a correr|ran|running|sprint~|raced'), 'run'],
  [word('caminó|caminaba~|caminando|anduvo|walk~|strode|wander~'), 'walk'],
  [word('desenvain~|en guardia|se puso delante|on guard|drew (?:his|her|the|a) (?:sword|blade)'), 'guard'],
  [word('atacó|atacaba|golpeó|embistió|lanzó un tajo|struck|attacked|slashed|lunged|swung'), 'attack'],
  [word('conjur~|hechizo|invocó|alzó la varita|spell|incantation|summoned|chanted'), 'cast'],
  [word('dormid~|dormía~|durmió|tumbad~|acostad~|se tumbó|yacía~|sleeping|slept|asleep|lying|lay down'), 'lie'],
  [word('sollo~|lloraba~|sobbed|sobbing|weeping|wept'), 'weep'],
  [word('leyó|leía~|leyendo|reading'), 'read'],
  [word('señaló|señalaba|señalando|pointed|pointing'), 'point'],
  [word('retrocedi~|un paso atrás|se apartó|recoiled|stepped back|flinched'), 'recoil'],
  [word('se desplomó|cayó al suelo|malherid~|collapsed|fell to the ground'), 'wounded'],
  [word('extendió|tendió|alargó|atrapó|empujó|reached out|stretched out|pushed|caught'), 'reach'],
  [word('levantó|alzó|raised|lifted|held up'), 'raise'],
  [word('reverencia|se inclinó|bowed|curtsied'), 'bow'],
  [word('celebr~|brindaron|vitore~|levantó los brazos|cheered|celebrated'), 'cheer'],
  [word('bail~|danz~|danced|dancing'), 'dance'],
  [word('rezó|rezaba~|oraba~|prayed|praying'), 'pray'],
  [word('voló|volaba~|volando|flew|flying'), 'fly'],
  [word('pensó|pensaba~|meditaba~|pensativ~|wondered|pondered|thoughtful~'), 'think'],
];

/** Things done in an instant: nobody goes on running through a whole conversation. */
export const FLEETING = new Set<PoseId>(['run', 'walk', 'attack', 'cast', 'point', 'recoil', 'reach', 'raise', 'bow', 'cheer', 'fly']);

const TAKES = '(?:sacó|empuñó|cogió|tomó|agarró|levantó|alzó|encendió|abrió|recogió|sostenía|llevaba|apretaba|blandió|bebió de|drew|took|grabbed|raised|lifted|lit|opened|picked up|held|holding|carried|clutched)(?: up)? (?:el|la|su|un|una|los|las|his|her|the|a|an|their)(?: \\p{L}+)? ';
const holding = (list: string): RegExp => word(`${TAKES}(?:${list})`);

const DRINK = word('taza|tazon|cuenco|copa|vaso|jarra|tetera|te|cafe|vino|licor|sake|cerveza|sopa|caldo|gachas|arroz|cup|bowl|glass|mug|teapot|tea|coffee|wine|liquor|beer|soup|broth|porridge|rice');
/** What is in somebody's hands for a while, and nobody carries through a whole book. */
export const PASSING: Partial<Record<HeldId, RegExp>> = {
  cup: DRINK, bowl: DRINK, bottle: word('botella|frasco|cantimplora|calabaza|vino|licor|bottle|flask|vial|gourd|wine|liquor'), letter: word('carta|sobre|nota|papel|letter|envelope|note|paper'), candle: word('vela|candle'), torch: word('antorcha|torch'),
  phone: word('telefono|movil|pantalla|phone|screen'), flower: word('flor|rosa|ramo|flower|rose|bouquet'),
};

export const HELD_CLUES: Clues<HeldId> = [
  [word('desenvain~|desenfundó la espada'), 'sword'],
  [holding('espada|sable|sword|blade'), 'sword'],
  [holding('daga|cuchillo|puñal|navaja|dagger|knife'), 'dagger'],
  [holding('hacha|axe'), 'axe'],
  [holding('martillo|hammer'), 'hammer'],
  [holding('lanza|spear'), 'spear'],
  [holding('arco|bow'), 'bow'],
  [holding('escudo|shield'), 'shield'],
  [holding('pistola|revólver|pistol|revolver|gun'), 'pistol'],
  [holding('rifle|fusil|escopeta|shotgun|musket'), 'rifle'],
  [holding('varita|wand'), 'wand'],
  [holding('báculo|vara|staff'), 'staff'],
  [holding('lámpara|linterna|farol|candil|lantern|lamp'), 'lantern'],
  [holding('antorcha|torch'), 'torch'],
  [holding('carta|sobre|nota|letter|note|envelope'), 'letter'],
  [holding('libro|cuaderno|diario|book|notebook|diary|journal'), 'book'],
  [holding('pergamino|mapa|plano|scroll|map'), 'scroll'],
  [holding('vela|candle'), 'candle'],
  [holding('cuenco|tazón|taza|bowl|teacup'), 'bowl'],
  [holding('copa|vaso|jarra|cup|glass|mug'), 'cup'],
  [holding('botella|frasco|cantimplora|bottle|flask|vial'), 'bottle'],
  [holding('pincel|pluma|bolígrafo|brush|quill|pen'), 'brush'],
  [holding('paraguas|umbrella'), 'umbrella'],
  [holding('flor|rosa|ramo|flower|rose|bouquet'), 'flower'],
  [holding('escoba|broom'), 'broom'],
  [holding('flauta|flute'), 'flute'],
  [holding('teléfono|móvil|phone'), 'phone'],
  [holding('maleta|maletín|bolsa|suitcase|bag|briefcase'), 'bag'],
  [holding('esfera|orbe|bola de cristal|orb|crystal ball'), 'orb'],
];

/* ------------------------------------------------------------------ */
/* What happens around them                                            */
/* ------------------------------------------------------------------ */

const BURSTS = '(?:llenó|inundó|cegó|envolvió|brotó|estalló|iluminó|filled|flooded|burst|blinded|poured|lit up)';

/** What of somebody a line looks at from very near. */
export type DetailId = 'eyes' | 'head' | 'chest' | 'held' | 'feet';
const DETAIL_CLUES: Clues<DetailId> = [
  [word('colgante|collar|medallon|medalla|amuleto|talisman|relicario|broche|insignia|solapa|cuello|garganta|pecho|corazon|corazones|pendant|necklace|locket|medallion|amulet|brooch|badge|lapel|neck|throat|chest|heart'), 'chest'],
  [word('ojo|mirada|pupila|parpado|pestaña|ceja|lagrima|eye|gaze|pupil|eyelid|eyelash|eyebrow|tear'), 'eyes'],
  [word('labio|boca|sonrisa|mejilla|diente|rostro|cara|cicatriz|cicatrices|lip|mouth|smile|cheek|tooth|teeth|face|scar'), 'head'],
  [word('mano|dedo|puño|palma|muñeca|anillo|guante|hand|finger|fist|palm|wrist|ring|glove'), 'held'],
  [word('pie|bota|zapato|sandalia|tobillo|huella|foot|feet|boot|shoe|sandal|ankle|footprint'), 'feet'],
];
export const detailOf = (text: string): DetailId | undefined => most(DETAIL_CLUES, passage(text));

export const FX_CLUES: Clues<FxId> = [
  [word('lluvia de espadas|rain of swords'), 'sword-rain'],
  [word('relámpagos?|cayó un rayo|un rayo (?:cayó|partió|iluminó)|lightning|thunderbolt'), 'lightning'],
  [word('explosi[oó]n~|explotó|estalló en|saltó por los aires|explosion|exploded|blew up'), 'explosion'],
  [word('meteorito|cometa|meteor|comet'), 'meteor'],
  [word('círculo mágico|conjuro|hechizo|invocó|magic circle|spell|incantation'), 'magic-circle'],
  [word('runas?|runes?|símbolos brillantes'), 'runes'],
  [word('se abrió (?:un|el) portal|portal|vórtice|vortex'), 'portal'],
  [word('onda expansiva|shockwave'), 'shockwave'],
  [word('rayo de energía|haz de energía|láser|laser|beam of energy'), 'beam'],
  [word(`luz(?: \\p{L}+){0,3} ${BURSTS}|light(?: \\p{L}+){0,3} ${BURSTS}`), 'light-rays'],
  [word('destellos?|fogonazo|resplandor|flash|flashed|glare'), 'flash'],
  [word('llamaradas?|en llamas|se incendió|prendió fuego|burst into flames|flames'), 'fire'],
  [word('humo|humareda|smoke'), 'smoke'],
  [word('tembló (?:el suelo|la tierra|la casa|la torre)|(?:el suelo|la tierra) tembló|terremoto|earthquake|the (?:ground|earth) shook'), 'shake'],
  [word('se apagó|se apagaron|quedó a oscuras|tinieblas|went dark|went out|darkness fell'), 'darkness'],
  [word('chispas?|centelle~|sparks?|glitter~|sparkl~'), 'sparkle'],
  [word('aura|aureola'), 'aura'],
];

/** Objects worth showing: what they are, how texts call them and where they make sense. */
const THINGS: readonly [words: string, item: string, where?: 'in' | 'out'][] = [
  ['reloj de arena|hourglass', 'hourglass', 'in'], ['reloj(?! de (?:arena|pulsera|bolsillo))|clock', 'clock', 'in'], ['chimenea|fireplace|hearth', 'fireplace', 'in'],
  ['mesa|table', 'table', 'in'], ['escritorio|desk', 'desk', 'in'], ['mostrador|counter', 'counter', 'in'], ['silla|chair', 'chair', 'in'], ['sillon|butaca|armchair', 'armchair', 'in'],
  ['sofa|couch', 'sofa', 'in'], ['cama|lecho|bed', 'bed', 'in'], ['trono|throne', 'throne', 'in'], ['altar', 'altar', 'in'], ['ataud|feretro|coffin', 'coffin', 'in'],
  ['cuna|cradle', 'cradle', 'in'], ['estanteria|librero|bookshelf|bookshelves|bookcase', 'bookshelf', 'in'], ['estante|repisa|shelf|shelves', 'shelf', 'in'], ['armario|ropero|wardrobe|closet', 'wardrobe', 'in'],
  ['cofre|arcon|baul|chest|trunk', 'chest'], ['cofre del tesoro|montones? de (?:oro|monedas)|monedas de oro|treasure chest|gold coins|pile of gold', 'treasure'], ['caja(?! fuerte)|cajon de madera|crate|wooden box', 'crate'], ['barril|tonel|barrel|cask', 'barrel'], ['sacos?(?!ó)|sack', 'sack'], ['cesta|cesto|canasta|basket', 'basket'],
  ['maleta|equipaje|suitcase|luggage', 'suitcase'], ['vela|candle', 'candle', 'in'], ['candelabro|candelabra', 'candelabra', 'in'], ['quinque|lampara de aceite|oil lamp', 'oil-lamp', 'in'],
  ['hoguera|fogata|campfire|bonfire', 'campfire', 'out'], ['farola|street ?lamp|lamppost', 'street-lamp', 'out'], ['brasero|brazier', 'brazier'], ['caldero|cauldron', 'cauldron'], ['yunque|anvil', 'anvil'],
  ['espejo|mirror', 'mirror', 'in'], ['retrato|portrait', 'portrait', 'in'], ['cuadro|lienzo|painting', 'painting', 'in'], ['caballete|easel', 'easel'], ['alfombra|rug|carpet', 'rug', 'in'], ['cortina|curtain', 'curtain', 'in'],
  ['jarron|florero|vase', 'vase', 'in'], ['globo terraqueo|globe', 'globe', 'in'], ['telescopio|catalejo|telescope', 'telescope'], ['bola de cristal|crystal ball', 'crystal-ball', 'in'],
  ['libros|montones? de libros|books', 'books', 'in'], ['pergaminos|scrolls', 'scroll-rack', 'in'], ['campana|bell', 'bell'], ['tambor|drum', 'drum'], ['piano', 'piano', 'in'], ['arpa|harp', 'harp', 'in'],
  ['gramofono|tocadiscos|gramophone|phonograph', 'phonograph', 'in'], ['maquina de escribir|typewriter', 'typewriter', 'in'], ['ajedrez|chess', 'chessboard', 'in'], ['estatua|statue', 'statue'], ['busto(?: de (?:marmol|bronce|piedra))|marble bust', 'bust', 'in'], ['balanza|weighing scale', 'scales'], ['abaco|abacus', 'abacus', 'in'],
  ['cuenco|tazon|bowl', 'bowl', 'in'], ['taza(?! de te)|teacup|mug|cup of (?:coffee|milk)', 'cup', 'in'], ['hogaza|barra de pan|loaf|bread', 'bread', 'in'], ['pergamino(?!s)|scroll(?!s)', 'scroll', 'in'], ['carta(?!s de)|sobre lacrado|letter|envelope', 'papers', 'in'],
  ['gotero|suero|monitor (?:cardiaco|medico)|heart monitor|iv drip', 'monitor', 'in'],
  ['calavera|craneo|skull', 'skull'], ['montones? de huesos|huesos (?:blancos|humanos|esparcidos)|pile of bones|skeletons', 'bones'], ['jaula|cage', 'cage'], ['cadenas|chains', 'chains', 'in'], ['telarana|cobweb|spiderweb', 'spiderweb', 'in'], ['lapida|tumba|gravestone|tombstone|grave', 'gravestone', 'out'],
  ['horca|gallows', 'gallows', 'out'], ['carruaje|carroza|coche de caballos|carriage', 'carriage', 'out'], ['carro|carreta|cart', 'cart', 'out'], ['carromato|caravana|wagon', 'wagon', 'out'], ['barca|bote|rowboat', 'rowboat', 'out'], ['ancla|anchor', 'anchor', 'out'],
  ['fuente(?! de )|fountain', 'fountain', 'out'], ['pozo|the well|a well', 'well-bucket', 'out'], ['valla|cerca de madera|fence', 'fence', 'out'], ['espantapajaros|scarecrow', 'scarecrow', 'out'], ['calabaza|pumpkin', 'pumpkins'], ['tronco|fallen log', 'log', 'out'],
  ['muneco de nieve|snowman|snowmen', 'snowman', 'out'], ['columpio|swing', 'swing', 'out'], ['canon|canones|cannon', 'cannon'], ['bandera|estandarte|flag|banner', 'banner'], ['coche(?! de caballos)|automovil|taxi|car', 'car', 'out'],
  ['moto|motocicleta|motorbike|motorcycle', 'motorbike', 'out'], ['bicicleta|bici|bicycle|bike', 'bicycle', 'out'], ['cabina telefonica|phone booth', 'phone-booth', 'out'], ['buzon|mailbox', 'mailbox', 'out'], ['semaforo|traffic light', 'traffic-light', 'out'],
  ['parada del? (?:autobus|bus)|bus stop', 'bus-stop', 'out'], ['televisor|television|tv', 'tv', 'in'], ['ordenador|computadora|computer', 'computer', 'in'], ['portatil|laptop', 'laptop', 'in'], ['radio', 'radio', 'in'], ['pizarra|blackboard', 'blackboard', 'in'],
  ['bañera|bathtub', 'bathtub', 'in'], ['holograma|hologram', 'hologram'], ['(?:panel|ventana|pantalla|interfaz|cuadricula) (?:de(?:l)? (?:luz|estado|sistema|atributos|habilidades|misiones|destino)|azul|flotante)|(?:status|system|quest) (?:window|screen|panel)', 'system-panel'], ['armadura|suit of armou?r', 'armor-stand', 'in'], ['huevo de dragon|dragon egg', 'dragon-egg'], ['muleta|silla de ruedas|wheelchair', 'wheelchair'],
  ['taza de te|tetera|teapot|tea', 'tea-set', 'in'], ['botella|(?:copa|jarra|vaso) de vino|bottle|wine', 'wine', 'in'], ['banquete|festin|feast|banquet', 'feast', 'in'], ['cristal magico|magic crystal', 'magic-crystal'],
];

const things = (inside: boolean): Clues<string> => THINGS.filter(([, , where]) => !where || (where === 'in') === inside).map(([words, item]) => [word(words), item]);
const INDOORS = things(true), OUTDOORS = things(false);

/** The objects a passage names, in order. */
export const thingsIn = (text: Passage, inside: boolean): string[] => [...new Set(every(inside ? INDOORS : OUTDOORS, text))];

/** People who are there without a part of their own. Only the words that say that they are present: an army may also be a memory or a threat. */
const MANY = '(?:(?:decenas|docenas|centenares|cientos|miles) de|(?:dos|tres|cuatro|seis|sete|ocho|nove)?cient[oa]s(?: de)?|quinient[oa]s|mil|dozens of|hundreds of|thousands of|(?:two|three|four|five|six|seven|eight|nine|a) (?:hundred|thousand))';
const HERE = '(?:con|vestid[oa]s|formad[oa]s|sentad[oa]s|apretad[oa]s|arrodillad[oa]s|en silencio|(?:que |l[oa] |l[oa]s |se )*(?:esperab|mirab|observab|gritab|llenab|rodeab|aplaud|aclamab|murmurab|apart)~|(?:who |had |were )*(?:gathered|watch~|wait~|cheer~|kneeling|standing|seated|fill~))';
const AROUND: Clues<'crowd' | 'troops'> = [
  [word(`${MANY} (?:soldados|guardias|guerreros|lanceros|arqueros|jinetes|soldiers|guards|warriors|archers|knights|riders) ${HERE}`), 'troops'],
  [word(`${MANY} (?:personas|hombres|mujeres|discipulos|cultivadores|aldeanos|invitados|testigos|almas|people|men|women|disciples|villagers|guests|witnesses|souls) ${HERE}|la (?:primera|ultima) fila (?:retrocedi|grit|ri|murmur|se)~|(?:recorrio|cruzo) (?:entre )?las filas|las filas se (?:abrieron|cerraron|apartaron)|the front row (?:step|shout|laugh)~|ran through the ranks`), 'crowd'],
  [word('(?:filas|hileras|columnas) de (?:soldados|guardias|guerreros|lanceros|arqueros)|(?:los soldados|las tropas|el ejercito) (?:marchab|avanzab|rodeab|formab|esperab)~|(?:rows|ranks|columns) of (?:soldiers|guards|warriors|archers)|the (?:soldiers|troops|army) (?:march|advanc|surround|wait|stood)~'), 'troops'],
  [word('multitud(?! de (?!gente|personas|curios|discipul))|muchedumbre|gentio|espectadores|transeuntes|curiosos|todos los presentes|(?:gente|personas|discipulos|cultivadores|aldeanos|vecinos|invitados) (?:(?:de |a su |que l[oa]s? )?(?:alrededor|rodeaban?)|reunid[oa]s)|(?:las )?gradas (?:estaban )?(?:llenas|repletas|abarrotadas)|crowd(?! of (?!people|onlookers|disciples))|onlookers?|spectators?|bystanders?|everyone present|the audience'), 'crowd'],
];
export const peopleAround = (text: Passage): 'crowd' | 'troops' | undefined => first(AROUND, text);

/** Buildings that can stand next to whatever the place already has. */
export const STRUCTURE_CLUES: Clues<StructureId> = [
  [word('escalera|escalinata|stairway|staircase|stairs'), 'stairway'], [word('torre|torreon|tower'), 'tower'], [word('puente(?! de mando)|bridge'), 'bridge'], [word('estatua|statue'), 'statue'],
  [word('portal'), 'portal'], [word('faro|lighthouse'), 'lighthouse'], [word('molino|windmill'), 'windmill'], [word('castillo|castle'), 'castle'], [word('iglesia|church'), 'church'], [word('templo|temple'), 'temple'],
  [word('obelisco|monolito|obelisk|monolith'), 'monolith'], [word('casa del arbol|tree ?house'), 'treehouse'], [word('choza|cabana|hut'), 'hut'], [word('puertas? de la (?:ciudad|muralla)|city gate|town gate'), 'gate'],
];

/* ------------------------------------------------------------------ */
/* What kind of book it is                                             */
/* ------------------------------------------------------------------ */

/** Words of a world, the culture that builds it, the arts that suit it and how telling the words are. */
export const WORLD_CLUES: readonly [RegExp, CultureId, ArtId[], number][] = [
  [word('qi|dao|tao|secta|sect|cultivador~|cultivat~|jade|dantian|wuxia|maestro celestial|pagoda|discipul[oa]|disciple|artes marciales|martial art|taoista|taoist|dinastia|dynasty|tael|kung fu'), 'chinese', ['ink', 'watercolor', 'papercut'], 4],
  [word('samurai|katana|kimono|shogun|geisha|tokio|tokyo|kioto|kyoto|ninja|ronin|yokai|tatami'), 'japanese', ['ukiyoe', 'anime', 'ink'], 4],
  [word('nave espacial|androide|robot|holograma?|galactic~|galax~|spaceship|starship|cyber~|ciber~|implante|replicante|planeta|planet|asteroide|orbita|orbit'), 'scifi', ['neon', 'anime', 'pop'], 2.5],
  [word('sultan|califa|visir|oasis|caravana|camello|bazar|genio de la|caliph|vizier|camel|bazaar|djinn|genie'), 'arabic', ['mosaic', 'shadow', 'oil'], 2.5],
  [word('faraon|piramide|nilo|pharaoh|pyramid|nile'), 'egyptian', ['mosaic', 'papercut', 'oil'], 4],
  [word('vikingo|viking|fiordo|fjord|odin|thor|jarl|drakkar|valhalla'), 'nordic', ['oil', 'engraving', 'stained'], 4],
  [word('senador|gladiador|legionario|olimpo|zeus|atenea|oraculo|senator|gladiator|olympus|athena|oracle'), 'classical', ['mosaic', 'oil', 'engraving'], 3],
  [word('vampiro|cripta|mansion|condesa|sepulcro|espectro|vampire|crypt|manor|countess|ghost|fantasma'), 'gothic', ['engraving', 'noir', 'shadow'], 1.5],
  [word('caballero|reino|rey|reina|espada|dragon|escudero|castillo|knight|kingdom|king|queen|sword|castle'), 'medieval', ['oil', 'stained', 'engraving'], 1],
  [word('monje|convento|abadia|monasterio|milagro|obispo|monk|abbey|convent|miracle|bishop'), 'medieval', ['stained', 'engraving', 'oil'], 1.5],
  [word('carruaje|lord|lady|mayordomo|telegrama|institutriz|carriage|butler|telegram|governess|parlou?r'), 'victorian', ['engraving', 'watercolor', 'oil'], 1.5],
  [word('detective|asesinato|crimen|cadaver|cigarrillo|revolver|comisario|comisaria|sospechos~|murder|crime|cigarette|corpse|suspect|police'), 'modern', ['noir', 'pop', 'pencil'], 1.5],
  [word('instituto|uniforme escolar|companer[oa]s? de clase|recreo|high school|classmate|senpai|school uniform'), 'modern', ['anime', 'pencil', 'pop'], 2],
  [word('superheroe|supervillano|superpoder|superhero|superheroes|supervillain|superpower'), 'modern', ['pop', 'anime', 'neon'], 4],
  [word('movil|telefono|internet|coche|autobus|metro|portatil|ascensor|hospital|phone|car|bus|laptop|email|subway|elevator'), 'modern', ['pencil', 'clay', 'watercolor'], 1],
  [word('fabrica|obrero|engranaje|locomotora|factory|worker|steam engine|gear|locomotive'), 'industrial', ['engraving', 'oil', 'clay'], 1],
  [word('hada|bruja|duende|encantad~|luna|magia|magic~|hechizo|fairy|fairies|witch|witches|goblin|enchanted|moon|spell'), 'fairytale', ['papercut', 'watercolor', 'clay', 'stained'], 1.2],
  [word('subio de nivel|estadisticas|mazmorra|jugador|leveled up|quest|stats|dungeon|player'), 'medieval', ['pixel', 'anime'], 1.5],
  [word('tribu|chaman|mamut|tribe|shaman|mammoth'), 'primitive', ['papercut', 'mosaic', 'oil'], 3],
  [word('mar|barco|marinero|puerto|ballena|playa|sea|ship|sailor|harbou?r|whale|beach'), 'rustic', ['watercolor', 'ukiyoe', 'engraving'], 1],
  [word('granja|aldea|cosecha|trigo|molino|farm|village|harvest|wheat|mill'), 'rustic', ['watercolor', 'pencil', 'clay'], 1],
];
