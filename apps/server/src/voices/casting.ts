/** Decides how each character sounds, starting from the few speakers installed. */
import { isWindow, type CharacterDesign, type NarratorVoice } from '@nv/core';
import { fraction, type Effect } from './sound.ts';

export interface Speaker {
  /** Path of the voice model. */
  model: string;
  /** Speaker number inside the model, when it has several. */
  sid: number | null;
  /** Measured pitch in hertz. */
  pitch: number;
}

export interface Voice {
  speaker: Speaker;
  /** How much to move the pitch: 1 leaves the speaker as it is. */
  ratio: number;
  /** Speed of speech: 1.1 talks a little faster. */
  pace: number;
  effect?: Effect;
}

const PITCH: Record<CharacterDesign['figure'], Record<CharacterDesign['age'], number>> = {
  masculine: { child: 238, teen: 142, adult: 112, elder: 103 },
  feminine: { child: 262, teen: 216, adult: 194, elder: 170 },
  neutral: { child: 248, teen: 178, adult: 150, elder: 136 },
};

/** Creatures: how much deeper or higher than a person, and what their body does to the voice. */
const CREATURES: Partial<Record<CharacterDesign['species'], [factor: number, effect?: Effect]>> = {
  robot: [0.95, 'metal'], golem: [0.62, 'huge'], skeleton: [0.88, 'bone'], ghost: [1, 'ghost'], shade: [0.66, 'ghost'], wisp: [1.4, 'tiny'], slime: [1.3, 'tiny'],
  wolf: [0.76], dog: [0.95], cat: [1.35], fox: [1.2], tiger: [0.68, 'huge'], bear: [0.62, 'huge'], deer: [1.1], horse: [0.8], ox: [0.65, 'huge'],
  rabbit: [1.45], bird: [1.45], crane: [1.2], owl: [0.85], serpent: [0.85, 'bone'], dragon: [0.64, 'huge'], 'eastern-dragon': [0.6, 'huge'],
};

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
const octaves = (a: number, b: number): number => Math.log2(a / b);

export function castNarrator(speakers: readonly Speaker[], narrator: NarratorVoice): Voice {
  const sorted = [...speakers].sort((a, b) => a.pitch - b.pitch);
  return { speaker: narrator === 'low' ? sorted[0] : sorted[sorted.length - 1], ratio: 1, pace: 1 };
}

export function castCharacter(character: CharacterDesign, speakers: readonly Speaker[], narrator: Voice): Voice {
  const own = fraction(character.id);
  const [factor, effect] = CREATURES[isWindow(character) ? 'robot' : character.species] ?? [1];
  const target = PITCH[character.figure][character.age] * factor * 2 ** (character.pitch * 0.3 + (own - 0.5) * 0.16 - (character.height - 1) * 0.3);
  // Among the speakers that are about as close, a name always picks the same one.
  const ranked = speakers.map(speaker => ({ speaker, distance: Math.abs(octaves(target, speaker.pitch)) })).sort((a, b) => a.distance - b.distance);
  const near = ranked.filter(r => r.distance < ranked[0].distance + 0.2);
  const { speaker } = near[Math.floor(own * near.length)];
  let ratio = effect || factor !== 1 ? clamp(target / speaker.pitch, 0.6, 1.5) : clamp(target / speaker.pitch, 0.78, 1.3);
  // Nobody may be mistaken for the narrator.
  if (speaker === narrator.speaker && Math.abs(octaves(ratio, 1)) < 0.1) ratio = own < 0.5 ? 0.92 : 1.08;
  return { speaker, ratio, pace: clamp(1 + character.pace * 0.14 + (character.age === 'elder' ? -0.05 : 0), 0.82, 1.2), effect };
}
