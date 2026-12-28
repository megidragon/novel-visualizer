/** Places and people that nobody has thought of. */
import {
  BACKDROPS, CULTURE_STYLE, FLORA, ids, LANDFORMS, LAYOUTS, LocationDesign, PROPS, randomCharacter, ROOMS, SPECIES, STRUCTURES, SURFACES, WATERS, type CharacterDesign, type CultureId, type Rng,
} from '@nv/core';

const some = <T,>(random: Rng, list: readonly T[], most: number): T[] => {
  const left = [...list], n = Math.floor(random.range(0, most + 0.99));
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
};

export function randomPlace(random: Rng, culture: CultureId): LocationDesign {
  const { dyes } = CULTURE_STYLE[culture];
  return LocationDesign.parse({
    id: 'lugar', name: 'Un lugar', inside: random.chance(0.3), room: random.pick(ids(ROOMS)), culture, land: random.pick(ids(LANDFORMS)), ground: random.chance(0.7) ? random.pick(ids(SURFACES)) : undefined,
    water: random.chance(0.55) ? random.pick(ids(WATERS)) : 'none', backdrop: random.pick(ids(BACKDROPS)), flora: some(random, ids(FLORA), 3), layout: random.pick(ids(LAYOUTS)), structures: some(random, ids(STRUCTURES), 2), ruined: random.chance(0.12),
    props: some(random, Object.keys(PROPS), 4), colors: [random.pick(dyes), random.pick(dyes), random.pick(dyes)],
  });
}

export function randomSomeone(random: Rng, culture: CultureId): CharacterDesign {
  const person = randomCharacter(random, culture);
  return { ...person, id: 'alguien', name: 'Alguien', species: random.chance(0.3) ? random.pick(ids(SPECIES)) : 'human', height: Math.round(random.range(0.85, 1.2) * 50) / 50 };
}
