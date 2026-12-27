/**
 * The 27 kinds of room: proportions, openings and furniture.
 *
 * Furniture is written as `id@x,z` in room units, where -1 and 1 touch the
 * walls (objects there turn to face inwards) and (0, 0) is where people act.
 * Options: `^y` height above the floor, `/yaw` degrees, `*scale`.
 */
import type { CultureId, RoomId, SurfaceId } from '@nv/core';

export type Taste = 'old' | 'east' | 'south' | 'modern' | 'future' | 'wild';
export type Side = 'back' | 'front' | 'left' | 'right';
export type Ceiling = 'flat' | 'beams' | 'coffers' | 'rafters' | 'vault' | 'dome' | 'pipes' | 'lights';
export type Feature = 'dais' | 'stage' | 'pool' | 'carriage' | 'stern' | 'bridge' | 'pans' | 'bars' | 'trusses' | 'gallery' | 'nave' | 'statue' | 'colonnade';

export const TASTES: Record<CultureId, Taste> = {
  chinese: 'east', japanese: 'east', medieval: 'old', gothic: 'old', classical: 'old', arabic: 'south', nordic: 'old', victorian: 'old', rustic: 'old', egyptian: 'south',
  modern: 'modern', industrial: 'modern', scifi: 'future', fairytale: 'old', primitive: 'wild',
};

type By<T> = Partial<Record<Taste | CultureId, T>>;

export interface RoomKind {
  size: [w: number, d: number, h: number];
  /** Windows on the left wall: the sun comes from there. */
  left: number;
  back: number[];
  right?: number[];
  /** [width, height, sill] of the windows. */
  pane?: [number, number, number];
  door: [Side, number] | null;
  ceiling: Ceiling | By<Ceiling>;
  /** Bare stone, bricks or planks instead of the finish of the culture. */
  rough?: boolean;
  floor?: By<SurfaceId | 'parquet'>;
  /** The back wall opens onto the world outside: [x0, x1, y0, y1], x in room units. */
  view?: By<[number, number, number, number]>;
  features?: Feature[];
  dress: By<string> & { old: string };
  /** Share of light from lamps rather than from windows. */
  dim?: number;
}

/** Looks for the culture first, then its family, then the default. */
export const pickBy = <T>(by: By<T> | undefined, culture: CultureId): T | undefined => by?.[culture] ?? by?.[TASTES[culture]] ?? by?.old;

export const ROOM_KINDS: Record<RoomId, RoomKind> = {
  bedroom: {
    size: [9.4, 8.4, 3.2], left: 2, back: [0.2], door: ['back', 0.7], ceiling: { old: 'beams', modern: 'flat', future: 'lights', victorian: 'coffers' },
    dress: {
      old: 'armchair@.46,-.3/-34 canopy-bed@-.54,-1 rug@-.06,.1 chest@-.54,.14 cabinet@1,-.42 candelabra@-.14,-.92 wardrobe@1,.2 portrait@-.14,-1 round-table@.76,-.12*.7',
      rustic: 'chair@.4,-.24/-30 bed@-.54,-1 rug@-.06,.1 chest@-.54,.1 cabinet@1,-.42 candle@.93,-.42^.98 wardrobe@1,.24 spinning-wheel@-.88,.24/70 basket@.1,-.86',
      east: 'cushion@.34,-.2/-20 canopy-bed@-.56,-1 screen@-.02,-.76/14 low-table@.38,-.48 tea-set@.38,-.48^.36 cabinet@1,-.3 vase@.42,-.93 incense-burner@-.93,.24 scroll-rack@1,.36 round-rug@0,.12',
      japanese: 'cushion@.42,-.14/-30 futon@-.42,-.34 low-table@.5,-.44 tea-set@.5,-.44^.36 screen@-.5,-.9 bonsai@-.06,-.93^.02 chest@1,-.34 painting@-.1,-1 armor-stand@1,.32 floor-lamp@-.92,-.8',
      south: 'cushion@.4,-.2/-30 bed@-.54,-1 rug@-.02,.08 cushion@.62,-.38/-60 low-table@.58,-.14 oil-lamp@.58,-.14^.36 chest@1,-.36 jar@.44,-.92 curtain@-.98,-1 brazier@-.93,.3',
      modern: 'armchair@.46,-.34/-36 bed@-.54,-1 rug@0,.12 desk@1,-.3 laptop@.93,-.3^.79/-90 floor-lamp@-.14,-.9 bookshelf@1,.4 plant@-.93,.34 painting@-.54,-1 suitcase@-.2,.3/20',
      future: 'cryopod@-.52,-.5/0 console@1,-.24 hologram@.16,-.62 locker@-1,.34 plant@-.12,-.92 floor-lamp@.42,-.92 rug@0,.16',
    },
  },
  'living-room': {
    size: [10.6, 8.8, 3.5], left: 2, back: [-0.72, 0.3], door: ['back', 0.76], ceiling: { old: 'beams', victorian: 'coffers', modern: 'flat', future: 'lights', south: 'coffers' },
    view: { modern: [-0.9, 0.5, 0.3, 2.9], future: [-0.9, 0.5, 0.4, 3] },
    dress: {
      old: 'armchair@.36,-.3/-32 fireplace@-.22,-1 sofa@-.52,-.28/40 rug@-.06,-.06 clock@.06,-1 bookshelf@1,-.34 cabinet@1,.3 plant@-.93,.5 portrait@.52,-1 round-table@.66,.06*.75',
      victorian: 'armchair@.36,-.3/-32 fireplace@-.22,-1 sofa@-.52,-.28/40 rug@-.06,-.06 clock@.06,-1 piano@.8,-.5/-60 cabinet@1,.42 plant@-.93,.5 portrait@.5,-1 chandelier@0,-.15 globe@-.9,-.86 phonograph@.5,-.92',
      rustic: 'chair@.34,-.26/-30 fireplace@-.22,-1 table@-.52,-.3/12 stool@-.5,.02 rug@-.02,-.04 cabinet@1,-.34 cooking-pot@-.22,-.6 basket@.06,-.9 barrel@.94,.4 spinning-wheel@.6,-.6/-40',
      east: 'chair@.34,-.4/-24 table@-.4,-.62 tea-set@-.4,-.62^.76 vase@-.05,-.92 screen@-.62,-.86 cabinet@1,-.3 bonsai@.93,-.3^.98 round-rug@0,0 paper-lantern@-.4,-.2 paper-lantern@.4,-.2 scroll-rack@1,.34 painting@.05,-1',
      japanese: 'cushion@.24,-.3/-20 low-table@-.04,-.34 tea-set@-.04,-.34^.36 cushion@-.34,-.34/60 screen@-.6,-.88 bonsai@.06,-.93^.02 brazier@.52,-.5*.7 painting@.06,-1 floor-lamp@-.92,-.5 chest@1,-.3',
      south: 'cushion@.3,-.3/-30 low-table@0,-.42 tea-set@0,-.42^.36 cushion@-.3,-.38/40 cushion@-.44,-.1/70 rug@0,-.1 jar@-.94,-.9 jars@.5,-.9 chest@1,-.3 curtain@-.98,-1 paper-lantern@-.36,-.3 paper-lantern@.36,-.3 brazier@.9,.34',
      modern: 'sofa@-.44,-.3/32 armchair@.4,-.34/-34 rug@-.02,-.04 low-table@-.02,-.36 books@-.02,-.36^.36 tv@1,-.2 floor-lamp@-.9,-.5 plant@.58,-.9 bookshelf@1,.36 plant@-.93,.42',
      future: 'sofa@-.44,-.3/32 armchair@.4,-.34/-34 hologram@-.02,-.42 rug@0,0 plant@.6,-.9 console@1,-.2 drone@.7,.2 plant@-.93,.4',
    },
  },
  kitchen: {
    size: [9.2, 7.8, 3.2], left: 2, back: [0.32], door: ['right', 0.1], ceiling: { old: 'beams', modern: 'flat', future: 'lights' }, floor: { old: 'flagstone', modern: 'checker', future: 'metal', wild: 'dirt' }, features: ['pans'],
    dress: {
      old: 'stool@.32,-.16/-20 fireplace@-.4,-1 cooking-pot@-.4,-.62 table@.4,-.4 basket@.5,-.42^.76*.7 wine@.3,-.4^.76 shelf@.74,-1 barrels@-.9,-.86 sack@-.92,.12 sink@.32,-1 jars@1,.5 crate@-.9,.42',
      modern: 'chair@.3,-.1/-20 stove@-.5,-1 sink@.32,-1 fridge@-.86,-1 cabinet@-.12,-1 round-table@.42,-.34 basket@.42,-.34^.76*.6 cabinet@1,-.5 plant@.92,-.93 trash-can@-.92,.3',
      east: 'stool@.3,-.18/-20 stove@-.5,-1 cauldron@-.02,-.74 table@.42,-.42 tea-set@.42,-.42^.76 shelf@.76,-1 jars@-.9,-.8 sack@-.92,.1 basket@.9,.5 barrel@-.92,.4 paper-lantern@0,-.3',
      future: 'stool@.3,-.18/-20 counter@-.3,-1 sink@.36,-1 fridge@-.88,-1 console@1,-.3 hologram@.5,-.4 round-table@-.4,-.36',
    },
  },
  'dining-hall': {
    size: [13, 9.6, 4.6], left: 3, back: [-0.7, 0.7], door: ['right', -0.3], ceiling: { old: 'beams', victorian: 'coffers', gothic: 'vault', nordic: 'rafters', south: 'coffers', modern: 'lights', future: 'lights' }, pane: [1, 2.3, 1.2],
    dress: {
      old: 'chair@.02,-.24/180 feast@-.2,-.44 feast@.22,-.44 chair@-.3,-.68 chair@-.06,-.68 chair@.18,-.68 chair@-.28,-.22/180 chair@.34,-.22/180 throne@0,-.98*.8 fireplace@-1,.1 banner@-.36,-1 banner@.36,-1 cabinet@1,.3 chandelier@-.24,-.4 chandelier@.24,-.4 candelabra@-.5,-.44 candelabra@.52,-.44',
      nordic: 'bench@0,-.2/180 feast@-.2,-.44 feast@.22,-.44 bench@-.22,-.68 bench@.22,-.68 campfire@0,.02 throne@0,-.98*.8 banner@-.36,-1 banner@.36,-1 weapon-rack@-1,-.4 barrels@.92,-.88 armor-stand@.94,.2 bones@-.4,.4',
      east: 'cushion@0,-.2/180 low-table@-.36,-.4*1.2 low-table@0,-.42*1.2 low-table@.36,-.4*1.2 tea-set@0,-.42^.42 wine@-.36,-.4^.42 tea-set@.36,-.4^.42 cushion@-.36,-.2/180 cushion@.36,-.2/180 screen@-.5,-.9 screen@.5,-.9 painting@0,-1 vase@-.93,-.9 vase@.93,-.9 paper-lantern@-.4,-.3 paper-lantern@0,-.3 paper-lantern@.4,-.3 gong@1,.3',
      modern: 'chair@0,-.2/180 table@-.24,-.42 table@.02,-.42 table@.28,-.42 chair@-.26,-.2/180 chair@.3,-.2/180 chair@-.2,-.66 chair@.08,-.66 chair@.34,-.66 plant@-.94,-.9 plant@.94,-.9 cabinet@1,.3 painting@0,-1 wine@0,-.42^.76',
    },
  },
  tavern: {
    size: [12, 9.4, 3.6], left: 2, back: [0.42], door: ['back', 0.72], ceiling: { old: 'beams', modern: 'pipes', future: 'pipes' }, floor: { old: 'planks', modern: 'planks', future: 'metal' }, dim: 0.4,
    dress: {
      old: 'stool@.3,-.3/-30 bar@-.5,-.86 round-table@.44,-.42 stool@.62,-.38/-90 stool@.44,-.68 stool@-.5,-.3 stool@-.36,-.3 barrels@-.92,-.2/90 fireplace@1,-.1 round-table@-.72,.36*.9 stool@-.56,.3/-60 barrels@.02,-.9 wine@.4,-.42^.76 lantern-string@.1,-.96 table@.76,.44/80 bench@.62,.44/80 target@-1,.62',
      east: 'bench@.3,-.24/180 bar@-.5,-.86 table@.34,-.46 bench@.34,-.68 tea-set@.34,-.46^.76 wine@.24,-.46^.76 jars@-.92,-.1/90 jars@.02,-.9 table@-.68,.3/80 bench@-.54,.3/80 paper-lantern@-.6,-.5 paper-lantern@0,-.3 paper-lantern@.5,-.3 screen@.94,-.5/-70 barrels@.94,.4/-90',
      modern: 'stool@-.36,-.34 bar@-.42,-.86 stool@-.54,-.34 stool@-.2,-.34 round-table@.46,-.36 stool@.64,-.34/-90 stool@.3,-.3/60 neon-sign@.12,-1^.6 vending-machine@1,-.3 vinyl-seat@1,.4 lantern-string@.1,-.96 plant@-.94,.4 piano@-.9,.1/90',
      future: 'stool@-.36,-.34 bar@-.42,-.86 stool@-.54,-.34 stool@-.2,-.34 hologram@.44,-.44 round-table@.7,-.06 stool@.54,.06/60 neon-sign@.12,-1^.6 neon-sign@1,-.3^.6 vending-machine@1,.4 server-rack@-1,.3 drone@.4,.3',
      wild: 'log@.3,-.26/-20 campfire@-.1,-.5 cauldron@-.5,-.6 jars@-.9,-.6 stump@-.4,-.16 totem@.5,-.86 basket@.9,-.3 bones@.8,.3',
    },
  },
  library: {
    size: [12, 9.6, 5.2], left: 3, back: [], door: ['right', 0.35], ceiling: { old: 'coffers', gothic: 'vault', east: 'beams', modern: 'lights', future: 'lights' }, pane: [1, 3, 1.1], features: ['gallery'],
    dress: {
      old: 'armchair@.4,-.26/-34 bookshelf@-.78,-1 bookshelf@-.52,-1 bookshelf@-.26,-1 bookshelf@0,-1 bookshelf@.26,-1 bookshelf@.52,-1 bookshelf@.78,-1 table@-.4,-.36/6 books@-.46,-.36^.76 oil-lamp@-.32,-.34^.76 chair@-.42,-.6 globe@.66,-.5 lectern@.06,-.6 rug@0,.02 bookshelf@1,-.5 bookshelf@1,-.1 bust@-.92,-.1/90 books@.2,-.3/40 chandelier@0,-.2',
      east: 'cushion@.3,-.24/-24 scroll-rack@-.78,-1 scroll-rack@-.52,-1 bookshelf@-.26,-1 scroll-rack@0,-1 bookshelf@.26,-1 scroll-rack@.52,-1 bookshelf@.78,-1 low-table@.02,-.36 books@.02,-.36^.36 candle@.14,-.36^.36 scroll-rack@1,-.5 scroll-rack@1,-.1 incense-burner@-.5,-.5 screen@-.72,-.1/50 paper-lantern@-.3,-.2 paper-lantern@.3,-.2 books@-.24,-.24/30',
      modern: 'chair@.26,-.2/200 bookshelf@-.78,-1 bookshelf@-.52,-1 bookshelf@-.26,-1 bookshelf@0,-1 bookshelf@.26,-1 bookshelf@.52,-1 bookshelf@.78,-1 table@.24,-.4 laptop@.24,-.4^.76 books@.1,-.4^.76 table@-.36,-.4 chair@-.36,-.2/180 floor-lamp@-.62,-.5 bookshelf@1,-.5 bookshelf@1,-.1 plant@.92,.6 whiteboard@-1,.7',
      future: 'chair@.26,-.2/200 server-rack@-.8,-1 server-rack@-.45,-1 server-rack@-.1,-1 server-rack@.25,-1 server-rack@.6,-1 hologram@-.3,-.4 console@.3,-.46 hologram@.7,-.2 bookshelf@1,-.5 drone@-.6,.1',
    },
  },
  study: {
    size: [9, 7.8, 3.3], left: 2, back: [0.36], door: ['right', 0.2], ceiling: { old: 'beams', victorian: 'coffers', modern: 'flat', future: 'lights' }, dim: 0.2,
    dress: {
      old: 'chair@-.2,-.72 desk@-.2,-.44/180 oil-lamp@-.02,-.42^.79 books@-.4,-.42^.79 bookshelf@-.8,-1 bookshelf@-.46,-1 bookshelf@.0,-1 globe@.72,-.7 armchair@.52,-.2/-46 telescope@-.86,.1/60 fireplace@1,-.42 rug@.04,.12 clock@.72,-1 portrait@1,.62 hourglass@-.1,-.4^.79 chest@-.9,.5/90',
      east: 'cushion@-.12,-.6 low-table@-.12,-.4*1.2 books@-.26,-.4^.4 candle@.06,-.4^.4 scroll-rack@-.72,-1 bookshelf@-.3,-1 vase@.06,-.93 screen@.76,-.6/-40 incense-burner@.4,-.5 bonsai@1,-.1^.9 pedestal@1,-.1 weapon-rack@-1,.3 paper-lantern@0,-.2 painting@.7,-1',
      modern: 'chair@-.2,-.72 desk@-.2,-.44/180 computer@-.2,-.46/180*.9 bookshelf@-.8,-1 bookshelf@-.46,-1 whiteboard@.02,-1 floor-lamp@.72,-.8 armchair@.52,-.2/-46 plant@-.9,.3 bookshelf@1,-.5 rug@.04,.12 painting@1,.5',
      future: 'chair@-.2,-.72 console@-.2,-.44/180 hologram@.44,-.5 server-rack@-.8,-1 server-rack@-.36,-1 plant@.72,-.9 robot-arm@-.86,.1/90 floor-lamp@.9,-.3 telescope@.86,.4/-60',
    },
  },
  office: {
    size: [11.4, 8.6, 3.2], left: 2, back: [-0.5, 0.2], door: ['right', 0.3], ceiling: { old: 'beams', victorian: 'coffers', modern: 'lights', future: 'lights' }, view: { modern: [-0.94, 0.94, 0.5, 2.7], future: [-0.94, 0.94, 0.5, 2.8] }, floor: { old: 'planks', modern: 'carpet', future: 'metal' },
    dress: {
      old: 'chair@.2,-.66 desk@.2,-.42/180 typewriter@.14,-.42^.79 books@.34,-.42^.79 cabinet@-.86,-1 bookshelf@-.12,-1 clock@.56,-1 chair@-.2,-.2/150 desk@-.52,-.42/180 chair@-.52,-.66 oil-lamp@-.4,-.42^.79 cabinet@1,-.5 plant@-.93,.3 portrait@1,-.1 bookshelf@1,.62',
      modern: 'chair@.24,-.68 desk@.24,-.44/180 computer@.24,-.46/180*.9 chair@-.4,-.68 desk@-.4,-.44/180 computer@-.4,-.46/180*.9 chair@.02,-.14/160 plant@-.93,-.6 plant@.93,-.7 cabinet@1,-.2 whiteboard@1,.66 desk@-.8,.1/90 trash-can@.5,-.36 vending-machine@-1,.6',
      future: 'chair@.24,-.68 console@.24,-.44/180 chair@-.4,-.68 console@-.4,-.44/180 hologram@.66,-.3 plant@-.93,-.6 server-rack@1,-.3 drone@-.7,.1 plant@.93,.5',
    },
  },
  'throne-room': {
    size: [15, 14, 7.6], left: 4, back: [-0.62, 0.62], door: ['front', 0], ceiling: { old: 'coffers', gothic: 'vault', medieval: 'vault', nordic: 'rafters', arabic: 'dome', east: 'coffers', future: 'lights' }, pane: [1.2, 4, 1.7], features: ['dais', 'colonnade'],
    floor: { old: 'marble', medieval: 'flagstone', gothic: 'checker', nordic: 'planks', east: 'marble', future: 'metal', wild: 'dirt' },
    dress: {
      old: 'throne@0,-.84 banner@-.34,-1^1.6*1.5 banner@.34,-1^1.6*1.5 candelabra@-.28,-.62 candelabra@.28,-.62 armor-stand@-.93,-.5/90 armor-stand@.93,-.5/-90 armor-stand@-.93,.1/90 armor-stand@.93,.1/-90 chandelier@0,-.1*1.5 brazier@-.4,.2 brazier@.4,.2 treasure@.5,-.86*.8',
      east: 'dragon-throne@0,-.84 screen@0,-.96*1.6 incense-burner@-.2,-.52*1.2 incense-burner@.2,-.52*1.2 lion-statue@-.34,-.5 lion-statue@.34,-.5 vase@-.5,-.9 vase@.5,-.9 paper-lantern@-.3,-.3*1.4 paper-lantern@.3,-.3*1.4 gong@.8,-.7/-30 drum@-.8,-.7/30 brazier@-.44,.2 brazier@.44,.2',
      south: 'throne@0,-.84 brazier@-.26,-.56 brazier@.26,-.56 lion-statue@-.4,-.6 lion-statue@.4,-.6 jar@-.6,-.9*1.4 jar@.6,-.9*1.4 banner@-.34,-1^1.6*1.5 banner@.34,-1^1.6*1.5 plant@-.9,-.6*1.5 plant@.9,-.6*1.5 treasure@.56,-.8 rug@0,-.1*1.3',
      future: 'throne@0,-.84 hologram@-.3,-.5*1.4 hologram@.3,-.5*1.4 turret@-.6,-.6/30 turret@.6,-.6/-30 console@-1,-.2 console@1,-.2 tank@-.8,-.9 tank@.8,-.9',
      wild: 'throne@0,-.84 totem@-.34,-.7*1.4 totem@.34,-.7*1.4 bones@-.5,-.4 campfire@0,.1 brazier@-.5,.1 brazier@.5,.1 skull@.2,-.7^.5 drum@.7,-.4',
    },
  },
  'temple-hall': {
    size: [14, 12, 6.8], left: 3, back: [], door: ['front', 0], ceiling: { old: 'coffers', gothic: 'vault', east: 'coffers', south: 'flat', arabic: 'dome', nordic: 'rafters', future: 'dome' }, pane: [1, 3.4, 1.6], features: ['statue', 'colonnade'], dim: 0.5,
    floor: { old: 'marble', chinese: 'flagstone', japanese: 'planks', south: 'flagstone', future: 'metal', wild: 'rock' },
    dress: {
      old: 'cushion@0,-.2/180 altar@0,-.5 brazier@-.32,-.52 brazier@.32,-.52 candelabra@-.2,-.6 candelabra@.2,-.6 jar@-.7,-.9 jar@.7,-.9 bust@-.93,-.2/90 bust@.93,-.2/-90',
      east: 'cushion@0,-.16/180 altar@0,-.52 incense-burner@0,-.36*1.2 cushion@-.24,-.12/180 cushion@.24,-.12/180 candelabra@-.26,-.56 candelabra@.26,-.56 bell@-.72,-.6 drum@.72,-.6/-20 banner@-.5,-1^1.2*1.4 banner@.5,-1^1.2*1.4 paper-lantern@-.36,-.2*1.3 paper-lantern@.36,-.2*1.3 idol@-.62,-.88*1.2 idol@.62,-.88*1.2 vase@-.14,-.52^1.02*.5 vase@.14,-.52^1.02*.5',
      future: 'hologram@0,-.4*1.6 floating-crystal@-.4,-.6 floating-crystal@.4,-.6 console@-1,-.2 console@1,-.2 magic-crystal@-.7,-.8*1.4 magic-crystal@.7,-.8*1.4',
      wild: 'campfire@0,-.3 totem@-.4,-.7*1.4 totem@.4,-.7*1.4 altar@0,-.56 skull@.1,-.56^1.02 bones@.3,-.3 drum@-.6,-.2 jars@.7,-.4 rune-stone@-.8,-.8 rune-stone@.8,-.8',
    },
  },
  chapel: {
    size: [10.4, 13, 5.4], left: 4, back: [], door: ['front', 0], ceiling: { old: 'vault', rustic: 'rafters', nordic: 'rafters', modern: 'rafters', south: 'dome' }, pane: [0.9, 2.8, 1.5], features: ['nave'], floor: { old: 'flagstone', gothic: 'checker', modern: 'planks', rustic: 'planks', nordic: 'planks' },
    dress: { old: 'pew@-.52,.2/180 altar@0,-.72 candelabra@-.24,-.72 candelabra@.24,-.72 pew@.52,.2/180 pew@-.52,-.06/180 pew@.52,-.06/180 pew@-.52,.46/180 pew@.52,.46/180 lectern@.42,-.56/-20 vase@-.42,-.8 rug@0,-.44 piano@-.86,-.6/70 bust@.9,-.8/-40' },
  },
  dungeon: {
    size: [9.4, 8.6, 3.3], left: 1, back: [], door: ['back', 0.66], ceiling: 'vault', rough: true, pane: [0.6, 0.7, 2.1], features: ['bars'], floor: { old: 'flagstone', modern: 'metal', future: 'metal', wild: 'rock' }, dim: 0.75,
    dress: {
      old: 'stool@.34,-.3/-30 chains@-.6,-1 chains@-.2,-1 cage@.78,-.24/-20 bones@-.5,-.62 bucket@-.84,-.5 stocks@.2,-.72/-10 barrel@.92,.4 torch-stand@.32,-.9 skull@-.36,-.5 spiderweb@-.98,-1 chains@-1,.1 haystack@-.8,.2*.6',
      modern: 'stool@.34,-.3/-30 bed@-.66,-.6/90 bucket@-.84,.1 sink@-.1,-1 toxic-barrels@.86,.3/-60 chains@-.4,-1 cage@.76,-.3/-20',
      future: 'stool@.34,-.3/-30 cryopod@-.6,-.4/70 console@1,-.2 turret@.1,-.86 server-rack@-.4,-1 hologram@.5,-.6',
    },
  },
  corridor: {
    size: [4.8, 18, 3.6], left: 5, back: [], door: ['back', 0], ceiling: { old: 'beams', gothic: 'vault', medieval: 'vault', victorian: 'coffers', modern: 'pipes', future: 'lights' }, dim: 0.3,
    dress: {
      old: 'armor-stand@.86,-.3/-90 rug@0,-.1/90 rug@0,-.42/90 rug@0,.24/90 portrait@1,-.46 portrait@1,-.12 cabinet@1,-.64 bust@-.86,-.62/90 armor-stand@.86,-.86/-90 candelabra@-.8,-.9 vase@.86,.06*1.1',
      east: 'vase@.86,-.3 rug@0,-.1/90 rug@0,-.42/90 painting@1,-.44 painting@1,-.14 screen@.8,-.72/-80 paper-lantern@0,-.1 paper-lantern@0,-.4 paper-lantern@0,-.7 bonsai@.86,.04^.9 pedestal@.86,.04',
      modern: 'bench@.84,-.24/-90 locker@1,-.52 locker@1,-.74 trash-can@.8,0 vending-machine@1,-.94 plant@-.8,-.9 whiteboard@1,.12',
      future: 'server-rack@1,-.4 console@1,-.12 server-rack@1,-.7 drone@0,-.6 cryopod@-.7,-.8/90 turret@.7,-.94/-20',
      wild: 'torch-stand@.8,-.3 bones@-.7,-.3 totem@.7,-.7/-60 rocks@-.7,-.7',
    },
  },
  forge: {
    size: [11, 9, 4.4], left: 2, back: [0.5], door: ['right', 0.35], ceiling: { old: 'rafters', modern: 'pipes', future: 'pipes' }, rough: true, floor: { old: 'dirt', modern: 'flagstone', future: 'metal' }, dim: 0.6,
    dress: { old: 'anvil@.24,-.36/-20 forge@-.34,-1 stool@.52,-.3/-40 weapon-rack@.2,-1 grindstone@.62,-.5/-40 workbench@-1,-.1 armor-stand@.86,-.8 bucket@-.06,-.5 barrel@-.86,-.8 crates@.9,.44/-40 weapon-rack@1,-.3 cannon@-.84,.5/60*.8 wheelbarrow@.6,.44/40', future: 'anvil@.24,-.36/-20 forge@-.34,-1 stool@.52,-.3/-40 robot-arm@.2,-.84 robot-arm@-.72,-.4/50 console@1,-.2 generator@-1,.1 server-rack@.72,-1 crates@.9,.44/-40' },
  },
  laboratory: {
    size: [11, 8.8, 3.8], left: 2, back: [0.34], door: ['back', 0.76], ceiling: { old: 'vault', victorian: 'beams', east: 'beams', modern: 'lights', future: 'lights' }, floor: { old: 'flagstone', modern: 'checker', future: 'metal' }, dim: 0.4,
    dress: {
      old: 'stool@.24,-.24/180 alchemy-table@-.2,-.52 shelf@-.76,-1 shelf@-.42,-1 cauldron@.5,-.44 bookshelf@-.04,-1 table@-.72,-.1/78 crystal-ball@-.72,-.1^.76 skull@-.7,.04^.76 books@.94,-.6 globe@.9,-.86 orrery@.8,.3 magic-crystal@-.9,.44 cage@.92,-.2/-60*.7 candelabra@.18,-.86 spiderweb@-.98,-1',
      modern: 'stool@.2,-.22/180 workbench@-.1,-.5 computer@-.6,-.52*.9 desk@-.6,-.52 shelf@-.76,-1 shelf@-.42,-1 fridge@0,-1 tank@.6,-.5 whiteboard@1,-.2 locker@-1,.1 robot-arm@-.9,.5/70 generator@1,.5 toxic-barrels@.86,-.86/-20',
      future: 'stool@.2,-.22/180 console@-.1,-.5 tank@-.8,-.84 tank@-.5,-.84 tank@.1,-.84 hologram@.42,-.42 cryopod@-.78,.02/80 robot-arm@.66,-.7/-20 server-rack@1,-.2 generator@1,.5 drone@.3,.2 toxic-barrels@-.9,.5/60',
    },
  },
  shop: {
    size: [9.6, 7.8, 3.3], left: 2, back: [], door: ['right', 0.3], ceiling: { old: 'beams', modern: 'lights', future: 'pipes' }, dim: 0.2,
    dress: {
      old: 'counter@.1,-.5 shelf@-.78,-1 shelf@-.46,-1 shelf@-.12,-1 cabinet@.32,-1 shelf@.78,-1 candle@.4,-.5^1.02 books@-.1,-.5^1.02 crates@-.86,-.3/60 barrel@-.9,.2 basket@-.66,.02 sack@.9,-.3 jars@1,-.06 globe@.86,.6 painting@.3,-1 stool@.62,-.14/-60 hourglass@.2,-.5^1.02',
      east: 'counter@.1,-.5 shelf@-.78,-1 shelf@-.46,-1 scroll-rack@-.08,-1 shelf@.34,-1 shelf@.76,-1 jars@-.86,-.3 vase@-.9,.2 vase@-.72,.06*.8 sack@.9,-.3 paper-lantern@-.4,-.2 paper-lantern@.4,-.2 tea-set@-.1,-.5^1.02 screen@.88,.5/-60 stool@.62,-.14/-60',
      modern: 'counter@.1,-.5 fridge@-.86,-1 fridge@-.62,-1 shelf@-.3,-1 shelf@.04,-1 shelf@.4,-1 vending-machine@.8,-1 neon-sign@.2,-1^.8 crates@-.86,-.2/60 mirror@1,.0 plant@.9,-.6 radio@-.2,-.5^1.02 stool@.62,-.14/-60 trash-can@-.9,.4',
      future: 'console@.1,-.5 server-rack@-.84,-1 shelf@-.36,-1 shelf@0,-1 vending-machine@.44,-1 vending-machine@.72,-1 neon-sign@0,-1^1 hologram@.5,-.4 drone@-.5,0 crates@-.86,-.2/60 robot-arm@.88,.3/-80 stool@.62,-.14/-60',
    },
  },
  attic: {
    size: [9.6, 9, 1.9], left: 0, back: [0], door: null, ceiling: 'rafters', pane: [1.2, 1.2, 1.5], dim: 0.2, floor: { old: 'planks', modern: 'planks' },
    dress: { old: 'chair@.34,-.3/-34 chest@-.44,-.54/20 crates@.62,-.6/-20 wardrobe@-.2,-.96*.8 spiderweb@-.96,-.98 suitcase@-.7,-.2/30 mirror@.36,-.86/-14 cradle@.74,-.1/-40 painting@-.68,-.94^-.9/10 books@-.3,-.2/30 globe@-.76,.2 barrel@.86,.3 bust@.16,-.9*.8 spinning-wheel@-.6,.5/60 rug@0,.1 candle@-.36,-.54^.72' },
  },
  crypt: {
    size: [10.4, 11, 3.7], left: 1, back: [], door: ['back', 0], ceiling: 'vault', rough: true, pane: [0.5, 0.8, 2.3], features: ['colonnade'], floor: { old: 'flagstone', wild: 'rock', future: 'metal' }, dim: 0.75,
    dress: { old: 'sarcophagus@-.44,-.36/12 sarcophagus@.52,-.44/-8 candelabra@-.2,-.66 candelabra@.24,-.7 bones@.1,-.4 coffin@-.84,-.1/90 coffin@.86,.2/90 skull@-.4,-.3^1.06 skull@.2,-.56 bust@-.6,-.9 bust@.6,-.9 spiderweb@.55,-1 spiderweb@-.98,-1 grave-cross@-.8,-.7 brazier@-.6,.3 idol@.86,-.8/-30', south: 'sarcophagus@0,-.52/90 idol@-.44,-.8*1.4 idol@.44,-.8*1.4 treasure@-.6,-.4 treasure@.62,-.3 jars@-.8,-.1 jars@.8,-.7 brazier@-.3,-.66 brazier@.3,-.66 lion-statue@-.76,.2/50 lion-statue@.76,.2/-50 bones@.24,-.2' },
  },
  classroom: {
    size: [11.4, 8.8, 3.4], left: 3, back: [], door: ['right', -0.62], ceiling: { old: 'beams', modern: 'lights', future: 'lights' }, floor: { old: 'planks', modern: 'planks', future: 'metal' }, pane: [1.7, 1.7, 1],
    dress: {
      old: 'school-desk@-.44,-.1/180 blackboard@0,-1*1.25 desk@.44,-.68 chair@.44,-.86 school-desk@-.72,-.1/180 school-desk@.46,-.04/180 school-desk@.72,-.04/180 school-desk@-.44,.28/180 school-desk@-.72,.28/180 school-desk@.46,.34/180 school-desk@.74,.34/180 bookshelf@-.8,-1 globe@.5,-.68^.79*.7 clock@.76,-1 cabinet@1,-.2 plant@-.93,-.62',
      east: 'cushion@-.4,-.08/180 painting@0,-1*1.4 low-table@0,-.66 books@0,-.66^.36 cushion@0,-.84 low-table@-.4,-.26 low-table@.4,-.26 cushion@.4,-.08/180 low-table@-.72,-.26 cushion@-.72,-.08/180 low-table@.72,-.26 cushion@.72,-.08/180 low-table@-.5,.24 cushion@-.5,.42/180 low-table@.5,.24 cushion@.5,.42/180 scroll-rack@-.72,-1 scroll-rack@.72,-1 paper-lantern@-.4,0 paper-lantern@.4,0 bonsai@.2,-.66^.36',
      future: 'school-desk@-.44,-.1/180 hologram@0,-.7*1.3 console@.5,-.76 school-desk@-.72,-.1/180 school-desk@.46,-.04/180 school-desk@.72,-.04/180 school-desk@-.44,.3/180 school-desk@.46,.34/180 server-rack@-.9,-1 plant@.92,-.8 drone@.4,.1',
    },
  },
  infirmary: {
    size: [11.4, 8.8, 3.5], left: 3, back: [0.1], door: ['back', 0.62], ceiling: { old: 'beams', modern: 'lights', future: 'lights' }, floor: { old: 'planks', modern: 'checker', future: 'metal' }, pane: [1.2, 2, 1],
    dress: {
      old: 'bed@-.48,-1 stool@-.16,-.5/-60 bed@-.84,-1 screen@-.24,-.8/70 cabinet@.32,-1 bed@1,-.2 candle@.34,-.94^.98 bucket@-.62,-.24 table@.48,-.5 books@.46,-.5^.76 shelf@1,.44 jars@.92,-.84',
      east: 'futon@-.46,-.5 cushion@-.2,-.4/-70 futon@-.8,-.5 screen@-.14,-.86/30 shelf@.34,-1 low-table@.2,-.5 tea-set@.2,-.5^.36 shelf@1,-.5 incense-burner@.5,-.4 jars@.9,.3 paper-lantern@0,-.2',
      modern: 'hospital-bed@-.46,-.74 stool@-.16,-.4/-60 hospital-bed@-.82,-.74 screen@-.64,-.6/90*.9 cabinet@.32,-1 hospital-bed@.8,-.3/-90 wheelchair@.42,-.3/-30 sink@.9,-1 plant@-.95,.3 computer@.4,-.74*.9 desk@.4,-.74 clock@.08,-1*.5',
      future: 'cryopod@-.46,-.6 stool@-.16,-.4/-60 cryopod@-.8,-.6 tank@.3,-.84 console@1,-.2 hologram@.4,-.4 robot-arm@-.1,-.86/-10 server-rack@.8,-1 drone@0,.1',
    },
  },
  'train-car': {
    size: [14, 3.9, 2.8], left: 0, back: [], door: ['right', 0], ceiling: 'flat', features: ['carriage'], view: { old: [-0.96, 0.96, 1, 2.15] }, floor: { old: 'carpet', modern: 'metal', future: 'metal', rustic: 'planks', industrial: 'planks' },
    dress: { old: '' },
  },
  'ship-cabin': {
    size: [9.4, 7.2, 2.9], left: 0, back: [], door: ['right', 0.2], ceiling: { old: 'beams', future: 'lights', modern: 'pipes' }, features: ['stern'], view: { old: [-0.86, 0.86, 1.05, 2.45] }, floor: { old: 'planks', future: 'metal', modern: 'metal' }, dim: 0.3,
    dress: {
      old: 'chair@0,-.74 desk@0,-.44/180 globe@.44,-.6 books@.16,-.44^.79 hourglass@-.12,-.44^.79 chest@-.72,-.72/20 bed@-1,.06 cabinet@1,-.42 telescope@.7,-.66/200 barrel@.9,.62 oil-lamp@-.26,-.44^.79 rug@0,.16 treasure@-.44,-.8*.7 flag@.94,-.86*.6',
      future: 'chair@0,-.74 console@0,-.44/180 hologram@.5,-.6 cryopod@-.8,-.1/90 locker@1,-.4 plant@-.8,-.8 drone@.5,.2',
    },
  },
  'command-deck': {
    size: [14, 11, 4.6], left: 0, back: [], door: ['front', 0.5], ceiling: { old: 'beams', modern: 'lights', future: 'lights' }, features: ['bridge'], view: { old: [-0.94, 0.94, 0.7, 4], future: [-0.94, 0.94, 0.7, 4] }, floor: { old: 'planks', modern: 'metal', future: 'metal' }, dim: 0.5,
    dress: { old: 'throne@0,-.24*.8 table@-.4,-.4 globe@.4,-.4 telescope@.7,-.7/180 chest@-.8,-.5', modern: 'chair@0,-.3 console@-.36,-.72 console@.36,-.72 console@-.78,-.4/50 console@.78,-.4/-50 hologram@0,-.62*1.3 server-rack@-1,.3 server-rack@1,.3 chair@-.36,-.54/180 chair@.36,-.54/180', future: 'armchair@0,-.26/0 console@-.36,-.74 console@.36,-.74 console@-.78,-.42/50 console@.78,-.42/-50 hologram@0,-.6*1.5 server-rack@-1,.3 server-rack@1,.3 chair@-.36,-.54/180 chair@.36,-.54/180 drone@.6,.1' },
  },
  theater: {
    size: [14.6, 12.6, 7], left: 0, back: [], door: ['right', 0.62], ceiling: { old: 'coffers', modern: 'pipes', future: 'lights' }, features: ['stage'], floor: { old: 'carpet', modern: 'carpet', future: 'metal' }, dim: 0.8,
    dress: { old: 'chair@-.5,.5/180 chair@-.64,.5/180 chair@-.36,.5/180 chair@.36,.5/180 chair@.5,.5/180 chair@.64,.5/180 chair@-.57,.72/180 chair@-.43,.72/180 chair@.43,.72/180 chair@.57,.72/180 chandelier@0,.3*1.7' },
  },
  bathhouse: {
    size: [12, 10, 4.4], left: 2, back: [-0.5, 0.5], door: ['right', 0.3], ceiling: { old: 'vault', arabic: 'dome', classical: 'dome', japanese: 'beams', chinese: 'beams', modern: 'lights', future: 'lights' }, floor: { old: 'marble', japanese: 'planks', east: 'flagstone', modern: 'checker' }, features: ['pool'], pane: [1, 1.6, 2],
    dress: { old: 'bench@.78,-.1/-90 plant@-.92,-.92 plant@.92,-.92 brazier@-.86,-.2 jar@.88,-.66 bucket@.5,.02 cushion@-.8,.4 bust@-.92,.2/90', japanese: 'stool@.6,.0/-60 bucket@.44,-.02 bucket@.7,-.16 screen@-.7,.1/40 bonsai@-.9,-.9^.02*1.6 rocks@.84,-.84 rocks@-.62,-.86 paper-lantern@-.6,-.1 paper-lantern@.6,-.1 stone-lantern@.7,-.84' },
  },
  ballroom: {
    size: [16, 13, 6.8], left: 4, back: [-0.75, -0.38, 0.38, 0.75], door: ['back', 0], ceiling: 'coffers', pane: [1.5, 4, 0.7], features: ['colonnade'], floor: { old: 'checker', victorian: 'parquet', fairytale: 'marble', modern: 'parquet', east: 'marble', future: 'metal' },
    dress: { old: 'chair@-.74,-.4/60 piano@.7,-.6/-50 chandelier@0,-.1*1.8 chandelier@-.5,-.1*1.3 chandelier@.5,-.1*1.3 harp@.5,-.76/-20 vase@-.2,-.92*1.4 vase@.2,-.92*1.4 mirror@1,-.2*1.4 mirror@1,.3*1.4 sofa@-.86,-.7/40 candelabra@-.56,-.9*1.2 candelabra@.56,-.9*1.2 plant@-.93,.3*1.4 plant@.93,.5*1.4' },
  },
  warehouse: {
    size: [15, 12, 6.4], left: 2, back: [-0.3, 0.3], door: ['right', 0.2], ceiling: { old: 'rafters', modern: 'pipes', future: 'pipes' }, rough: true, pane: [2, 1.3, 3.6], features: ['trusses'], floor: { old: 'planks', modern: 'asphalt', future: 'metal' }, dim: 0.4,
    dress: {
      old: 'crate@.24,-.3/-20 crates@-.5,-.6/10*1.3 crates@-.72,-.8*1.5 crates@.6,-.72/-14*1.4 barrels@.36,-.84 barrels@-.86,-.3/70 sack@.1,-.7 sack@-.24,-.84*1.3 cart@.8,-.2/200 crates@-.84,.3/80*1.2 anchor@.1,-.94 jars@.9,-.8 crate@-.34,-.3/30 barrel@.84,.4 haystack@-.1,-.9',
      modern: 'crate@.24,-.3/-20 crates@-.5,-.6/10*1.4 crates@-.72,-.8*1.7 crates@.6,-.72/-14*1.5 toxic-barrels@.36,-.84 toxic-barrels@-.86,-.3/70 car@.74,-.2/206 generator@.1,-.84 locker@-1,.3 motorbike@-.4,-.14/40 crates@.86,.44/-80*1.2 shelf@0,-1*1.3',
      future: 'crate@.24,-.3/-20 crates@-.5,-.6/10*1.4 crates@.6,-.72/-14*1.5 robot-arm@-.1,-.74*1.6 robot-arm@.3,-.84*1.4 hover-car@.72,-.16/210 toxic-barrels@-.86,-.3/70 server-rack@-.4,-1*1.4 generator@.86,.4/-60 tank@-.8,-.8 drone@0,-.2',
    },
  },
};

/** Any room of a people that builds with hides and bones. */
export const WILD_DRESS = 'log@.34,-.24/-24 campfire@-.04,-.44 totem@-.56,-.82 jars@.6,-.8 basket@.86,-.4 rug@-.5,-.2/40 bones@.36,-.6 drum@-.86,-.3/40 weapon-rack@.2,-.92 skull@-.2,-.86 stump@-.38,-.1/40';
