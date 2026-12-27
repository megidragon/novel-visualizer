/** From a sheet in the book's bible to a body on stage. */
import type { CharacterDesign, SpeciesId } from '@nv/core';
import type { Ids } from '../gfx/mesher.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import { Creature, type Anatomy } from './creature.ts';
import { fowl } from './fowl.ts';
import { ODDITIES } from './oddities.ts';
import { Person } from './person.ts';
import type { Puppet } from './puppet.ts';
import { quadruped } from './quadruped.ts';
import { serpent } from './serpent.ts';

const ANATOMIES: Partial<Record<SpeciesId, (d: CharacterDesign) => Anatomy>> = {
  wolf: quadruped, dog: quadruped, cat: quadruped, fox: quadruped, tiger: quadruped, bear: quadruped, deer: quadruped, horse: quadruped, ox: quadruped, rabbit: quadruped, dragon: quadruped,
  bird: fowl, crane: fowl, owl: fowl,
  serpent, 'eastern-dragon': serpent,
  ...ODDITIES,
};

export function summon(design: CharacterDesign, shared: WorldUniforms, ids: Ids): Puppet {
  const anatomy = ANATOMIES[design.species];
  return anatomy ? new Creature(design, anatomy(design), shared, ids) : new Person(design, shared, ids);
}
