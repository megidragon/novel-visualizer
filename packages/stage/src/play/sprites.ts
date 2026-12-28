/** Building blocks of everything made of light: swarms of sprites, flat shapes and ribbons. */
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Vector3, type IUniform, type ShaderMaterial } from 'three';
import { rng } from '@nv/core';
import { glowMaterial, type WorldUniforms } from '../gfx/world-material.ts';

const QUAD = new PlaneGeometry(1, 1);

/**
 * Sprites that move by themselves in the vertex shader. `motion` sets p (world), s (size), a (alpha), spin and stretch from `seed` (four random numbers) and `id`.
 * `least`: how many pixels wide they are at least, so that they are not lost in a small picture.
 */
export function swarm(shared: WorldUniforms, count: number, motion: string, shape: string, options: { additive?: boolean; faint?: boolean; uniforms?: Record<string, IUniform>; seed?: string; order?: number; least?: number } = {}): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const g = new InstancedBufferGeometry(), r = rng(options.seed ?? 'swarm'), seeds = new Float32Array(count * 4), ids = new Float32Array(count);
  g.setAttribute('position', QUAD.getAttribute('position'));
  g.setAttribute('uv', QUAD.getAttribute('uv'));
  g.setIndex(QUAD.getIndex());
  for (let i = 0; i < count * 4; i++) seeds[i] = r();
  for (let i = 0; i < count; i++) ids[i] = i / count;
  g.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  g.setAttribute('aId', new InstancedBufferAttribute(ids, 1));
  g.instanceCount = count;
  const names = Object.entries(options.uniforms ?? {}).map(([name, u]) => `uniform ${typeof u.value === 'number' ? 'float' : (u.value as Vector3).isVector3 ? 'vec3' : (u.value as Color).isColor ? 'vec3' : (u.value as { isVector2?: boolean }).isVector2 ? 'vec2' : 'vec4'} ${name};`).join(' ');
  const material = glowMaterial(shared, `in vec2 vUv; in vec3 vWorld; in float vA; in vec4 vSeed; ${names}\n${shape}`, {
    additive: options.additive ?? true,
    faint: options.faint,
    uniforms: { uAt: { value: new Vector3() }, uScale: { value: 1 }, ...options.uniforms },
    vertex: /* glsl */ `
      in vec4 aSeed; in float aId; out vec2 vUv; out vec3 vWorld; out float vA; out vec4 vSeed;
      uniform float uTime, uLife, uScale, uFine; uniform vec3 uAt; ${names}
      float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
      vec3 dirOf(vec4 r){ float z = r.x*2.-1., g = r.y*6.2832, k = sqrt(max(0., 1.-z*z)); return vec3(k*cos(g), z, k*sin(g)); }
      void main(){
        vUv = uv; vSeed = aSeed; vec4 seed = aSeed; float id = aId; vec3 p = uAt; float s = .1, a = 1., spin = 0., stretch = 1.; vec3 along = vec3(0.);
        ${motion}
        vec4 eye_ = viewMatrix*vec4(p, 1.);
        ${options.least ? `float grow_ = max(1., ${options.least.toFixed(2)}*uFine*max(0., -eye_.z)/projectionMatrix[1][1]/max(s, 1e-5)); s *= grow_; if (dot(along, along) > 0.) stretch /= grow_;` : ''}
        vec2 q_ = position.xy*s;
        if (dot(along, along) > 0.){ vec2 d_ = (viewMatrix*vec4(along, 0.)).xy; float l_ = length(d_); d_ = l_ > 1e-4 ? d_/l_ : vec2(0., 1.); q_.y *= stretch*max(.15, min(1., l_)); q_ = vec2(d_.y, -d_.x)*q_.x+d_*q_.y; }
        else { q_.y *= stretch; float c_ = cos(spin), k_ = sin(spin); q_ = mat2(c_, k_, -k_, c_)*q_; }
        eye_.xy += q_; gl_Position = projectionMatrix*eye_; vA = a; vWorld = p;
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = options.order ?? 20;
  return mesh;
}

/** A flat rectangle with its own shader: `body` writes vec4 c from vUv. */
export function sheet(shared: WorldUniforms, w: number, h: number, body: string, options: { additive?: boolean; uniforms?: Record<string, IUniform>; depthTest?: boolean; order?: number } = {}): Mesh<PlaneGeometry, ShaderMaterial> {
  const names = Object.entries(options.uniforms ?? {}).map(([name, u]) => `uniform ${typeof u.value === 'number' ? 'float' : 'vec3'} ${name};`).join(' ');
  const mesh = new Mesh(new PlaneGeometry(w, h), glowMaterial(shared, `${names} void main(){ vec4 c = vec4(0.); ${body} oColor = c; }`, options));
  mesh.frustumCulled = false;
  mesh.renderOrder = options.order ?? 18;
  return mesh;
}

/** The wall of an open cylinder: vUv.x goes around, vUv.y goes up. */
export function tubeOf(shared: WorldUniforms, bottom: number, top: number, h: number, body: string, options: { additive?: boolean; order?: number } = {}): Mesh<CylinderGeometry, ShaderMaterial> {
  const g = new CylinderGeometry(top, bottom, h, 40, 1, true);
  g.translate(0, h / 2, 0);
  const mesh = new Mesh(g, glowMaterial(shared, `void main(){ vec4 c = vec4(0.); ${body} oColor = c; }`, options));
  mesh.frustumCulled = false;
  mesh.renderOrder = options.order ?? 18;
  return mesh;
}

/** A glowing line that always shows its width to the camera. */
export class Ribbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly n: number;
  private readonly at: Float32Array;
  private readonly next: Float32Array;
  private readonly wide: Float32Array;

  constructor(shared: WorldUniforms, points: number, body = 'float e = abs(vUv.x*2.-1.); c = vec4(mix(uColA, uColB, smoothstep(.0,.5,e))*(1.+3.*smoothstep(.45,.0,e)), smoothstep(1.,.1,e)*uAmount);') {
    this.n = points;
    this.at = new Float32Array(points * 6);
    this.next = new Float32Array(points * 6);
    this.wide = new Float32Array(points * 2);
    const uv = new Float32Array(points * 4), index: number[] = [];
    for (let i = 0; i < points; i++) {
      uv.set([0, i / (points - 1), 1, i / (points - 1)], i * 4);
      if (i < points - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.at, 3));
    g.setAttribute('aNext', new BufferAttribute(this.next, 3));
    g.setAttribute('aWide', new BufferAttribute(this.wide, 1));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new Mesh(g, glowMaterial(shared, `in vec2 vUv; in vec3 vWorld; void main(){ vec4 c = vec4(0.); ${body} oColor = c; }`, {
      vertex: /* glsl */ `in vec3 aNext; in float aWide; out vec2 vUv; out vec3 vWorld; void main(){ vUv = uv; vWorld = position; vec4 a = viewMatrix*vec4(position, 1.), b = viewMatrix*vec4(aNext, 1.); vec2 d = b.xy-a.xy; float l = length(d); d = l > 1e-5 ? d/l : vec2(0., 1.); a.xy += vec2(-d.y, d.x)*(uv.x-.5)*aWide; gl_Position = projectionMatrix*a; }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 22;
  }

  set(point: (t: number, out: Vector3) => void, width: (t: number) => number): void {
    const p = new Vector3(), { n, at, next, wide } = this;
    for (let i = 0; i < n; i++) {
      point(i / (n - 1), p);
      for (const k of [0, 1]) { at.set([p.x, p.y, p.z], (i * 2 + k) * 3); wide[i * 2 + k] = width(i / (n - 1)); }
      if (i) for (const k of [0, 1]) next.set([p.x, p.y, p.z], ((i - 1) * 2 + k) * 3);
    }
    const l = (n - 1) * 6, m = (n - 2) * 6;
    for (let k = 0; k < 6; k++) next[l + k] = at[l + k] * 2 - at[m + k];
    for (const name of ['position', 'aNext', 'aWide']) this.mesh.geometry.getAttribute(name).needsUpdate = true;
  }
}

export const dropMesh = (mesh: Mesh): void => {
  mesh.removeFromParent();
  if (mesh.geometry !== QUAD) mesh.geometry.dispose();
  (mesh.material as ShaderMaterial).dispose();
};
