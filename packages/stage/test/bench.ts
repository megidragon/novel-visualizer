/** Builds things without a graphics card and looks for holes in them. */
import assert from 'node:assert/strict';
import { InstancedMesh, Mesh, type Object3D } from 'three';
import { BuildDesign, LocationDesign, type MarkId, type WeatherId } from '@nv/core';
import { createWorldUniforms } from '../src/gfx/world-material.ts';
import { buildWorld, createMaterials, type World } from '../src/world/world.ts';

// Faces are painted on a canvas: here nobody looks at them.
const pen: object = new Proxy({}, { get: (own: Record<PropertyKey, unknown>, key) => own[key] ?? ((): object => ({ addColorStop: (): void => undefined })), set: (own, key, value) => Reflect.set(own, key, value) });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) } });

export const shared = createWorldUniforms();
const materials = createMaterials(shared);

const finite = (values: ArrayLike<number>, what: string): void => {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i])) assert.fail(`${what}: ${values[i]} at ${i}`);
};

/** Every vertex is somewhere. Returns how many triangles there are to draw. */
export function inspect(root: Object3D, what: string): number {
  let triangles = 0;
  root.updateWorldMatrix(true, true);
  root.traverse(o => {
    if (!(o instanceof Mesh)) return;
    for (const name of ['position', 'normal']) if (o.geometry.hasAttribute(name)) finite(o.geometry.getAttribute(name).array, `${what} ${name}`);
    const count = (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
    if (o instanceof InstancedMesh) {
      finite(o.instanceMatrix.array.subarray(0, o.count * 16), `${what} instances`);
      triangles += count * o.count;
    } else triangles += count;
    finite(o.matrixWorld.elements, `${what} matrix`);
  });
  return triangles;
}

export function place(design: object, options: { weather?: WeatherId[]; marks?: MarkId[]; props?: { item: string; at: MarkId }[]; builds?: object[] } = {}): { world: World; triangles: number } {
  const { weather = [], marks = [], props = [], builds = [] } = options, spot = LocationDesign.parse({ id: 'there', name: 'There', ...design });
  const world = buildWorld({ place: spot, time: 'afternoon', mood: 'serene', weather, props, builds: builds.map(b => BuildDesign.parse(b)), marks: new Set(marks) }, shared, materials), what = JSON.stringify(design);
  for (const [name, mark] of Object.entries(world.marks)) finite([...mark.at.toArray(), mark.yaw], `${what} mark ${name}`);
  return { world, triangles: inspect(world.group, what) };
}

/** Builds a place and lets it go: it has to be there, and it has to be light enough for a modest computer. */
export function build(design: object, options?: Parameters<typeof place>[1]): void {
  const { world, triangles } = place(design, options);
  assert.ok(triangles > 200 && triangles < 420_000, `${JSON.stringify(design)}: ${triangles} triangles`);
  world.dispose();
}
