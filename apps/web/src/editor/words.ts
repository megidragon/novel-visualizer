/** The same things the engine understands, said the way a person would say them. */
import {
  ALONE, EMOTIONS, FX, guessSpeakers, HELD, MARKS, MOVES, POSES, prop, SHOTS, standings, STRUCTURES, track, type Beat, type Bible, type CharacterDesign, type HeldId, type Line, type MarkId, type MoodId, type MoveId, type RegisterId, type Scene, type ShotId, type Standing,
} from '@nv/core';

export const SHOT_HELP: Record<ShotId, string> = {
  establishing: 'El lugar entero, con la gente muy pequeña. Para situar.',
  wide: 'El escenario con todos los que están.',
  full: 'Una persona de la cabeza a los pies.',
  medium: 'De la cintura para arriba. El más usado al hablar.',
  close: 'La cara llena la imagen. Para emociones.',
  'extreme-close': 'Solo los ojos. Para un momento muy intenso.',
  'over-shoulder': 'Se ve a una persona por encima del hombro de otra. Para conversaciones.',
  'two-shot': 'Dos personas juntas en la imagen.',
  'low-angle': 'Desde abajo: da poder a quien se ve.',
  'high-angle': 'Desde arriba: hace pequeño o débil.',
  'top-down': 'Desde el techo, mirando al suelo.',
  dutch: 'Con la cámara inclinada: algo va mal.',
  profile: 'De lado.',
  behind: 'De espaldas, mirando el paisaje.',
  detail: 'Un objeto de cerca, o las manos de alguien.',
};

export const MOVE_HELP: Record<MoveId, string> = {
  static: 'La cámara no se mueve.', 'push-in': 'Se acerca despacio.', 'pull-out': 'Se aleja despacio.', 'pan-left': 'Barre hacia la izquierda.', 'pan-right': 'Barre hacia la derecha.', orbit: 'Gira alrededor.', 'crane-up': 'Sube.', 'crane-down': 'Baja.',
  handheld: 'Tiembla como en la mano: nervios, acción.',
};

export const REGISTER_HELP: Record<RegisterId, string> = { now: 'Lo que está pasando en la historia.', memory: 'Algo que ya pasó. Usa el estilo de los recuerdos.', dream: 'Un sueño o una visión. Las voces suenan lejanas.', tale: 'Un cuento o una leyenda que alguien cuenta.' };

export const MOOD_HELP: Partial<Record<MoodId, string>> = { serene: 'Luz natural', joyful: 'Colores vivos', tense: 'Sombras duras', horror: 'Oscuro y frío', dreamlike: 'Suave e irreal', epic: 'Contraste grande' };

/** Where somebody goes to. */
const TOWARDS: Record<MarkId, string> = {
  center: 'al centro', left: 'a la izquierda', right: 'a la derecha', 'far-left': 'al extremo izquierdo', 'far-right': 'al extremo derecho', 'front-left': 'delante, a la izquierda', 'front-right': 'delante, a la derecha', 'back-left': 'atrás, a la izquierda',
  'back-right': 'atrás, a la derecha', back: 'atrás', seat: 'al asiento', door: 'a la puerta', height: 'a lo alto', air: 'al aire', offstage: 'fuera',
};

/** The catalog speaks of «el personaje»; whoever looks like a woman is «sentada». */
export const forWhom = (label: string, design: Pick<CharacterDesign, 'figure'> | undefined): string => (design?.figure === 'feminine' ? label.replace(/^(\p{L}+(?<!nd))o(?=$|\s)/u, '$1a') : label);
export const lower = (label: string): string => label.charAt(0).toLowerCase() + label.slice(1);

export const personOf = (bible: Bible, who: string | undefined): CharacterDesign | undefined => (who ? bible.characters.find(c => c.id === who) : undefined);
export const nameOf = (bible: Bible, who: string): string => personOf(bible, who)?.name ?? 'Alguien que ya no existe';
/** A person, an object of the book, one that everybody has or a building. */
export const thingOf = (bible: Bible, id: string): string => bible.builds.find(b => b.id === id)?.name ?? prop(id)?.label ?? (Object.hasOwn(STRUCTURES, id) ? STRUCTURES[id as keyof typeof STRUCTURES].label : 'Un objeto');
export const subjectOf = (bible: Bible, id: string): string => personOf(bible, id)?.name ?? thingOf(bible, id);

export const heldOf = (bible: Bible, { who, held }: Pick<Standing, 'who' | 'held'>): HeldId => held ?? personOf(bible, who)?.held ?? 'none';

/** «Primer plano de Ana», «Plano de dos: Ana y Bruno». */
export function cameraOf(bible: Bible, { shot, on, with: other }: Pick<Beat, 'shot' | 'on' | 'with'>): string {
  const { label } = SHOTS[shot];
  if (!on) return label;
  const name = subjectOf(bible, on);
  if (shot === 'two-shot') return other ? `${label}: ${name} y ${subjectOf(bible, other)}` : `${label}, con ${name}`;
  if (shot === 'over-shoulder') return other ? `Por encima del hombro de ${subjectOf(bible, other)}, a ${name}` : `${label}, a ${name}`;
  return shot === 'behind' ? `${name}, de espaldas` : ALONE.has(shot) ? `${label}, hacia ${name}` : `${label} de ${name}`;
}

export interface Happening { who?: string; kind: 'in' | 'out' | 'does' | 'fx'; text: string }

/** What a line changes in the scene. The first one tells what happens in it, not how the scene opens. */
export function happenings(scene: Scene, i: number, bible: Bible): Happening[] {
  const all = track(scene), before = all[i], now = all[i + 1], list: Happening[] = [], beat = scene.beats[i];
  if (beat.acts.length) for (const [k, is] of now.entries()) {
    const was = before[k], { who } = is, design = personOf(bible, who), name = nameOf(bible, who), here = is.at !== 'offstage';
    if (was === is) continue;
    if (!here) {
      if (was.at !== 'offstage') list.push({ who, kind: 'out', text: `${name} sale` });
      continue;
    }
    const entering = was.at === 'offstage';
    const said = [
      !entering && is.at !== was.at && TOWARDS[is.at], (entering ? is.pose !== 'stand' : is.pose !== was.pose) && lower(forWhom(POSES[is.pose].label, design)), (entering ? is.feel !== 'neutral' : is.feel !== was.feel) && lower(forWhom(EMOTIONS[is.feel].label, design)),
      heldOf(bible, is) !== heldOf(bible, was) && (heldOf(bible, is) === 'none' ? 'con las manos vacías' : `con ${lower(HELD[heldOf(bible, is)].label)}`),
    ].filter(Boolean).join(', ');
    if (entering) list.push({ who, kind: 'in', text: `Entra ${name}${said ? `, ${said}` : ''}` });
    else if (said) list.push({ who, kind: 'does', text: `${name}: ${said}` });
  }
  if (beat.fx) list.push({ kind: 'fx', text: `${FX[beat.fx.kind].label}${beat.fx.on ? ` en ${subjectOf(bible, beat.fx.on)}` : ''}` });
  return list;
}

export const markLabel = (id: MarkId): string => MARKS[id].label;
export const moveLabel = (id: MoveId): string => MOVES[id].label;

/** Shots of two people. */
export const PAIRS: ReadonlySet<ShotId> = new Set<ShotId>(['two-shot', 'over-shoulder']);
export const isPerson = (bible: Bible, id: string | undefined): boolean => personOf(bible, id) !== undefined;
export const present = (scene: Scene, i: number): Standing[] => standings(scene, i).filter(s => s.at !== 'offstage');

/** A camera with everything that kind of shot needs: a close-up is of somebody, whoever speaks if nobody says otherwise. */
export function aim(scene: Scene, i: number, shot: ShotId, bible: Bible): Partial<Beat> {
  const { on, who, with: other } = scene.beats[i], here = present(scene, i).map(s => s.who), first = who && here.includes(who) ? who : here[0];
  if (ALONE.has(shot)) return { shot, on: undefined, with: undefined };
  return { shot, on: on && (shot === 'detail' || isPerson(bible, on)) ? on : first ?? on, with: PAIRS.has(shot) ? other : undefined };
}

const guessed = new WeakMap<Scene, { people: Bible['characters']; found: Map<number, string> }>();
/** Who would say each dialogue without a name. Several parts of the editor ask about the same scene. */
export function guesses(scene: Scene, lines: readonly Line[], bible: Bible): Map<number, string> {
  const known = guessed.get(scene);
  if (known?.people === bible.characters) return known.found;
  const found = guessSpeakers(scene, lines, bible);
  guessed.set(scene, { people: bible.characters, found });
  return found;
}
/** Those who are at hand to say something: the people of the scene, and whoever the text gives to understand. */
export const voicesOf = (scene: Scene, lines: readonly Line[], bible: Bible): string[] => [...new Set([...scene.cast.map(c => c.who), ...guesses(scene, lines, bible).values()])].slice(0, 8);

/** Something worth a look. The chapter works all the same. */
export interface Trouble { kind: 'voiceless' | 'unseen' | 'blind' | 'alone'; who?: string; text: string }

export function troubles(scene: Scene, i: number, bible: Bible): Trouble[] {
  const { kind, who, on, shot, with: other } = scene.beats[i], list: Trouble[] = [], here = standings(scene, i).filter(s => s.at !== 'offstage'), isHere = (id: string): boolean => here.some(s => s.who === id);
  if (kind === 'd' && !who) list.push({ kind: 'voiceless', text: 'No se sabe quién dice esta línea: la leerá el narrador.' });
  if (kind === 'd' && who && !isHere(who)) list.push({ kind: 'unseen', who, text: `Habla ${nameOf(bible, who)}, que no está en escena: solo se oirá su voz.` });
  const lost = [on, other].find(id => id && personOf(bible, id) && !isHere(id));
  if (lost) list.push({ kind: 'blind', who: lost, text: `La cámara busca a ${nameOf(bible, lost)}, que no está en escena.` });
  else if ((shot === 'two-shot' || shot === 'over-shoulder') && here.length < 2) list.push({ kind: 'alone', text: here.length ? `«${SHOTS[shot].label}» necesita a dos personas y solo está ${nameOf(bible, here[0].who)}.` : `«${SHOTS[shot].label}» necesita a dos personas y no hay nadie en escena.` });
  else if (!on && !ALONE.has(shot)) list.push({ kind: 'alone', text: `«${SHOTS[shot].label}» necesita a alguien, o algo, a quien mirar. Se verá el escenario entero.` });
  return list;
}

/** Time as it is said. */
export const seconds = (n: number): string => `${n.toLocaleString('es', { maximumFractionDigits: 1 })} s`;
export const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
