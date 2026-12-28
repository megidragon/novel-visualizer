/** What the stage asks of anything alive, whatever it is made of. */
import { Group, Mesh, type BufferGeometry, type Object3D, type ShaderMaterial, type Vector3 } from 'three';
import type { EmotionId, HeldId, PoseId } from '@nv/core';
import { CASTS } from '../gfx/composer.ts';
import { worldMaterial, type WorldMaterialOptions, type WorldUniforms } from '../gfx/world-material.ts';

/** `held` is whatever the hands are busy with. */
/** `nose` is the tip of a muzzle or a beak; in a human face, the face itself. */
export type AnchorId = 'top' | 'head' | 'eyes' | 'nose' | 'chest' | 'hand' | 'offhand' | 'held' | 'feet';

/** Whoever is calm in one of these has their eyes closed. */
export const RESTING = new Set<PoseId>(['lie', 'meditate', 'pray']);

export interface PuppetInput {
  dt: number;
  time: number;
  /** Where to look, in degrees from straight ahead: [down, to their left]. */
  look: [pitch: number, yaw: number];
  /** 0..1, how open the mouth is right now. */
  talk: number;
  /** Speaking: hands and head join in. */
  speaking: boolean;
  wind: number;
  /** Between two shots: the head is already where it was going. */
  cut?: boolean;
  /** The picture is about their face, which cannot be looking at the floor. */
  near?: boolean;
  /** Pixels that a metre takes where they are: small faces are drawn with bolder features. */
  grain?: number;
  /** A picture and not a moment: nobody blinks. */
  still?: boolean;
}

export interface Lamp {
  at: Vector3;
  color: string;
  power: number;
}

/** Something that sticks out of a body and may cover somebody's face. */
export interface Limb {
  from: Vector3;
  to: Vector3;
  /** A sword, a staff: it bothers its own bearer too. */
  held: boolean;
  /** Its radius in metres, when it is no arm but the neck or the head of a beast: those only bother others. */
  thick?: number;
}

export interface Puppet {
  /** Everything visible, feet at the origin, facing +Z. */
  readonly group: Group;
  readonly height: number;
  /** Radius of the footprint. */
  readonly girth: number;
  /** How far ahead of its feet the tip of its nose is, in metres, for those on all fours. */
  readonly reach: number;
  /** Degrees from straight ahead at which the face reads best: a muzzle or a beak hides the eyes from the front. */
  readonly side: number;
  /** Height of the face in metres, for those who are little more than a face. */
  readonly visage: number;
  /** Metres per second at which the feet do not slide. */
  readonly pace: { walk: number; run: number };
  /** Height of the seat under this body in metres, or null when there is none. */
  seat: number | null;
  readonly materials: ShaderMaterial[];
  pose(id: PoseId, instant?: boolean): void;
  feel(id: EmotionId, instant?: boolean): void;
  hold(id: HeldId): void;
  /** Is there something in its hands? */
  readonly laden: boolean;
  update(input: PuppetInput): void;
  /** A point of the body in world space, valid after `update`. */
  anchor(id: AnchorId, out: Vector3): Vector3;
  /** Arms and long objects, in world space, valid after `update`. */
  limbs(): Limb[];
  /** Light carried in the hand. */
  lamp(): Lamp | null;
  dispose(): void;
}

/** Meshes and materials owned by one actor, so that it can fade or flash alone. */
export class Wardrobe {
  readonly materials: ShaderMaterial[] = [];
  private readonly shared: WorldUniforms;
  private readonly geometries: BufferGeometry[] = [];

  constructor(shared: WorldUniforms) {
    this.shared = shared;
  }

  material(options: WorldMaterialOptions = {}): ShaderMaterial {
    const m = worldMaterial(this.shared, { local: true, ...options });
    this.materials.push(m);
    return m;
  }

  geometry(g: BufferGeometry): BufferGeometry {
    this.geometries.push(g);
    return g;
  }

  mesh(parent: Object3D, geometry: BufferGeometry, material: ShaderMaterial, casts = true): Mesh {
    const mesh = new Mesh(this.geometry(geometry), material);
    mesh.frustumCulled = false;
    if (casts) mesh.layers.enable(CASTS);
    parent.add(mesh);
    return mesh;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

/** Goes to 0 for an instant now and then. */
export class Blink {
  private next = 1.5;
  private readonly luck: number;
  constructor(luck: number) {
    this.luck = luck;
  }
  /** 0 open, 1 closed. */
  at(time: number): number {
    if (time > this.next + 0.16 || time < this.next - 9) this.next = time + 1.4 + ((Math.sin(time * 91.7 + this.luck * 37) + 1) / 2) * 3.6;
    const t = time - this.next;
    return t > 0 && t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0;
  }
}
