/** What closes the horizon, from 30 to 130 metres away. The fog of the hour turns all of it into layers. */
import type { BackdropId, MaterialId, Rng } from '@nv/core';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, GLSL3, Mesh, NoBlending, RingGeometry, ShaderMaterial, SphereGeometry, type Object3D } from 'three';
import { COLOR, COLOR_OUT, HASH_NOISE, SKY } from '../gfx/glsl.ts';
import { Mesher, type P3, type Paint } from '../gfx/mesher.ts';
import { clamp, fbm2, mix, noise2, ridge2, smoothstep } from '../gfx/noise.ts';
import { glowMaterial, type Shape, type WorldUniforms } from '../gfx/world-material.ts';
import { columnAt } from './architecture.ts';
import { farTree, type Season } from './flora.ts';
import { STRUCTURE_KINDS, type Site } from './structures.ts';
import { SURFACE_LOOKS, type Land } from './terrain.ts';

export interface Placement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/** Everything a piece of scenery may write to. */
export interface Scenery {
  solid: Mesher;
  leafy: Mesher;
  shared: WorldUniforms;
  land: Land;
  site: Site;
  season: Season;
  random: Rng;
  seed: number;
  /** Many copies of a few shapes. */
  grove(variants: number, make: (m: Mesher, random: Rng) => void, places: Placement[], leafy?: boolean): void;
  add(object: Object3D): void;
}

const TAU = Math.PI * 2;
const WHITE = new Color('#eef3f8');

/** A belt of land all around the stage. `t` runs 0..1 from its inner to its outer edge. */
function belt(m: Mesher, r0: number, r1: number, around: number, across: number, height: (x: number, z: number, t: number) => number, skin: (y: number, steep: number, x: number, z: number, out: Color) => MaterialId): void {
  m.object();
  const base = m.count, c = new Color(), e = ((r1 - r0) / across) * 0.5;
  const at = (x: number, z: number): number => height(x, z, clamp((Math.hypot(x, z) - r0) / (r1 - r0), 0, 1));
  for (let j = 0; j <= across; j++) {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * TAU, r = mix(r0, r1, j / across), x = Math.sin(a) * r, z = Math.cos(a) * r, y = at(x, z);
      const dx = (at(x + e, z) - at(x - e, z)) / (2 * e), dz = (at(x, z + e) - at(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
      m.paint(skin(y, 1 - 1 / l, x, z, c), c);
      m.vert(x, y, z, -dx / l, 1 / l, -dz / l, a * r0, y + r);
    }
  }
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < around; i++) {
      const p = base + j * (around + 1) + i;
      m.tri(p, p + around + 1, p + 1);
      m.tri(p + 1, p + around + 1, p + around + 2);
    }
  }
}

function range(s: Scenery, options: { near: [number, number, number]; far: [number, number, number]; snow: number; green: string; rock: string }): void {
  const { seed } = s, green = new Color(options.green), rock = new Color(options.rock), deep = green.clone().multiplyScalar(0.7);
  for (const [index, [r0, r1, h]] of [options.near, options.far].entries()) {
    const f = index ? 0.021 : 0.034, line = h * (s.season.snow ? 0.12 : options.snow);
    belt(s.solid, r0, r1, 240, 18, (x, z, t) => {
      const a = Math.atan2(x, z), wide = 0.72 + 0.5 * noise2(Math.sin(a) * 1.7 + index * 9, Math.cos(a) * 1.7, seed);
      const up = smoothstep(0, 0.5, t) * (1 - smoothstep(0.62, 1, t));
      return -4 + up * h * wide * (0.3 + 0.92 * ridge2(x * f, z * f, 5, seed + index)) * (z > 0 ? 0.72 : 1);
    }, (y, steep, x, z, out) => {
      out.copy(green).lerp(deep, clamp(noise2(x * 0.09, z * 0.09, seed) + 0.5, 0, 1));
      const bare = clamp(smoothstep(0.12, 0.36, steep + noise2(x * 0.16, z * 0.16) * 0.12) + smoothstep(h * 0.42, h * 0.74, y), 0, 1);
      out.lerp(rock, bare);
      out.multiplyScalar(0.92 + 0.16 * noise2(x * 0.3, z * 0.3, 5));
      out.lerp(WHITE, smoothstep(line, line + h * 0.16, y + noise2(x * 0.22, z * 0.22) * h * 0.12) * (1 - smoothstep(0.52, 0.72, steep)));
      return bare > 0.5 ? 'rock' : 'grass';
    });
  }
}

/** Points in a ring, thinned near the water and the stage. */
function spots(s: Scenery, n: number, r0: number, r1: number, scale: [number, number], options: { sink?: number; back?: boolean; gap?: number } = {}): Placement[] {
  const { random, land } = s, places: Placement[] = [];
  for (let tries = 0; places.length < n && tries < n * 4; tries++) {
    const a = random() * TAU, r = Math.sqrt(mix(r0 * r0, r1 * r1, random())), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (options.back && z > 6) continue;
    if (land.underWater(x, z)) continue;
    if (options.gap && places.some(p => Math.hypot(p.x - x, p.z - z) < options.gap!)) continue;
    places.push({ x, y: land.height(x, z) - (options.sink ?? 0.2), z, yaw: random() * 360, scale: random.range(...scale) });
  }
  return places;
}

/** Colours of a wood seen from afar. */
export const woodDyes = (season: Season, kind: 'round' | 'conifer'): string[] => (season.snow ? (kind === 'conifer' ? ['#8fa6a2', '#c8d6da', '#6f8a84'] : ['#cfd9dd', '#e6edf0']) : season.autumn && kind === 'round' ? ['#c8702c', '#d99a35', '#a84a26', '#8f7a35'] : kind === 'conifer' ? ['#33553a', '#2b4a38', '#416645'] : ['#4f7a3c', '#5f8b45', '#3f6a38', '#6f9440']);

function woods(s: Scenery, kind: 'round' | 'conifer'): void {
  const dyes = woodDyes(s.season, kind);
  s.grove(6, (m, random) => farTree(m, random, kind, dyes), spots(s, 300, 25, 76, [1.25, 2.3]));
  const a = new Color(dyes[0]), b = new Color(dyes[1]).multiplyScalar(0.8);
  belt(s.leafy, 72, 104, 260, 10, (x, z, t) => -4 + Math.sin(Math.min(1, t * 1.6) * 1.57) * (11 + noise2(x * 0.028, z * 0.028, s.seed) * 7) + Math.abs(noise2(x * 0.24, z * 0.24, 3)) * (kind === 'conifer' ? 6 : 3.4), (_y, _steep, x, z, out) => {
    out.copy(a).lerp(b, clamp(noise2(x * 0.2, z * 0.2, 7) * 1.4 + 0.5, 0, 1));
    return 'leaf';
  });
}

/* ------------------------------------------------------------------ */
/* Cities                                                              */
/* ------------------------------------------------------------------ */

const WALLS_OLD = ['#d9c7a4', '#c9ae88', '#b98d6a', '#e2d6bf', '#a99c8a'];
const ROOFS_OLD = ['#8c4a36', '#a35a40', '#5a4a48', '#74584a'];

/** Buildings seen from afar: the wall is one pattern full of small windows. */
function farBlock(m: Mesher, w: number, h: number, d: number, wall: string, k = 1.6): void {
  m.object().paint('plain', wall).pattern_('windows');
  m.at(0, 0, 0, () => void m.box(w / k, h / k, d / k), 0, k);
}

const tent = (m: Mesher, w: number, d: number, h: number, bend = true): void => void m.at(0, 0, 0, () => void m.at(0, 0, 0, () => void m.lathe(bend ? [[1.46, 0], [0.94, 0.24], [0.46, 0.6], [0.05, 1]] : [[1.42, 0], [0.04, 1]], 4), 45), 0, [w * 0.5, h, d * 0.5]);

function oldTown(s: Scenery): void {
  const { solid: m, random, site } = s;
  for (const [r0, r1, n, lift] of [[33, 42, 26, 0], [46, 56, 34, 2.5], [60, 74, 44, 6]]) {
    for (let i = 0; i < n; i++) {
      const a = ((i + random()) / n) * TAU, r = random.range(r0, r1), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (s.land.underWater(x, z)) continue;
      const w = random.range(5, 9), d = random.range(5, 8), h = random.range(5, 10) + lift;
      m.at(x, s.land.height(x, z) - 0.5, z, () => {
        farBlock(m, w, h, d, random.pick(WALLS_OLD));
        m.object().paint('rooftile', random.pick(ROOFS_OLD)).at(0, h - 0.05, 0, () => void m.roof(w + 0.8, random.range(2.6, 5), d + 0.8));
        if (random.chance(0.5)) m.paint('brick').at(w * 0.24, h + 1, d * 0.2, () => void m.box(0.8, 3, 0.8));
      }, (a * 180) / Math.PI + 180 + random.range(-24, 24));
    }
  }
  for (const [az, r, h] of [[-152, 50, 22], [168, 66, 34], [-116, 58, 20], [122, 62, 24]]) {
    const a = (az * Math.PI) / 180, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (s.land.underWater(x, z)) continue;
    m.at(x, s.land.height(x, z) - 0.5, z, () => {
      m.object().paint('stone', '#b3a78f').box(5, h, 5);
      m.paint('plain', '#1c1a1e').at(0, h * 0.78, 0, () => void m.box(1.4, h * 0.12, 5.1)).at(0, h * 0.78, 0, () => void m.box(5.1, h * 0.12, 1.4));
      m.object().paint('shingle', '#4b5560').at(0, h, 0, () => void m.lathe([[3.9, 0], [1.6, h * 0.24], [0.05, h * 0.62]], 8));
      if (h > 30) m.object().paint('stone', '#b3a78f').at(0, 0, -9, () => { m.box(9, h * 0.44, 16); m.paint('shingle', '#4b5560').at(0, h * 0.44, 0, () => void m.roof(10, 8, 17)); });
    }, az + 180);
  }
  if (['medieval', 'gothic', 'fairytale', 'nordic'].includes(site.culture)) {
    m.object().paint('rock', '#7c7f74').at(26, -3, -92, () => void m.ball(30, 15, 24, { lump: 0.3, seg: 26 }));
    m.at(26, 10.5, -90, () => STRUCTURE_KINDS.castle.build(m, { ...site, light: () => undefined }), -14, 1.25);
  }
}

function easternCity(s: Scenery): void {
  const { solid: m, random } = s;
  const roofs = ['#3f5a5c', '#4a5560', '#5c6b52', '#6b4a3a'], walls = ['#e4d6bd', '#a8483a', '#c9b08a', '#8c5a40'];
  const hall = (w: number, d: number, tiers: number): void => {
    let y = 0, k = 1;
    m.object().paint('stone', '#a39e94').box(w + 2.5, 1.4, d + 2.5);
    y = 1.4;
    for (let i = 0; i < tiers; i++) {
      m.at(0, y, 0, () => farBlock(m, w * k, 3.6, d * k, random.pick(walls), 1.3));
      y += 3.5;
      const h = i === tiers - 1 ? d * 0.42 : 1.5;
      m.object().paint('rooftile', random.pick(roofs)).at(0, y, 0, () => void tent(m, w * k + 2.6, d * k + 2.6, h));
      y += h * (i === tiers - 1 ? 1 : 0.62);
      k *= 0.78;
    }
  };
  for (const [r0, r1, n] of [[34, 44, 24], [48, 60, 30], [64, 80, 36]]) {
    for (let i = 0; i < n; i++) {
      const a = ((i + random()) / n) * TAU, r = random.range(r0, r1), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (s.land.underWater(x, z)) continue;
      m.at(x, s.land.height(x, z) - 0.4 + (r > 48 ? 1.5 : 0) + (r > 64 ? 3 : 0), z, () => hall(random.range(6, 11), random.range(5, 8), random.chance(0.36) ? 2 : 1), (a * 180) / Math.PI + 180 + random.range(-10, 10));
    }
  }
  for (const [az, r, n, w] of [[-158, 56, 9, 7], [142, 48, 7, 6], [-108, 66, 8, 7], [70, 60, 7, 6]]) {
    const a = (az * Math.PI) / 180, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (s.land.underWater(x, z)) continue;
    m.at(x, s.land.height(x, z), z, () => {
      let y = 0, k = w;
      for (let i = 0; i < n; i++) {
        m.at(0, y, 0, () => farBlock(m, k, 3, k, i % 2 ? '#d9c39a' : '#a8483a', 1.2));
        y += 2.9;
        m.object().paint('rooftile', '#3f5a5c').at(0, y, 0, () => void tent(m, k + 2.6, k + 2.6, i === n - 1 ? 3.6 : 1.4));
        y += i === n - 1 ? 3.4 : 0.8;
        k *= 0.9;
      }
      m.object().paint('gold').at(0, y, 0, () => void m.cyl(0.24, 0.05, 4.5, 6));
    }, az);
  }
  m.at(8, s.land.height(8, -98) + 7, -98, () => hall(38, 18, 2), 180);
}

function skyline(s: Scenery, mega: boolean): void {
  const { solid: m, random, site } = s;
  const hues = mega ? ['#262b38', '#2f3444', '#3a3346', '#22303a'] : ['#6a7682', '#7f7a74', '#55626f', '#8d9398', '#a08d7a', '#4b5866'];
  const signs = site.colors.length > 1 ? [...site.colors, '#38e0ff', '#ff3fa4'] : ['#ff3fa4', '#38e0ff', '#ffb42e', '#8f5bff', '#52ffa8'];
  for (let i = 0; i < (mega ? 86 : 74); i++) {
    const a = random() * TAU, r = random.range(mega ? 40 : 44, 128), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (s.land.underWater(x, z)) continue;
    // Taller towards one centre, as real cities are.
    const centre = Math.exp(-(((x - 18) / 46) ** 2) - ((z + 82) / 44) ** 2);
    let w = random.range(9, 16) * (mega ? 1.3 : 1), d = random.range(9, 16) * (mega ? 1.2 : 1), h = (random.range(12, 26) + centre * random.range(18, 48)) * (mega ? 1.7 : 1), y = s.land.height(x, z) - 1;
    const turn = random.pick([0, 0, 90, 12, -20]), hue = random.pick(hues);
    m.at(x, 0, z, () => {
      const steps = random.int(1, 3);
      for (let k = 0; k < steps; k++) {
        const part = h / steps;
        m.at(0, y, 0, () => farBlock(m, w, part, d, hue, 2.3));
        if (mega && random.chance(0.7)) m.object().paint({ mat: 'neon', color: random.pick(signs), glow: 1.2 }).at(random.chance(0.5) ? w / 2 : -w / 2, y + part * 0.3, d / 2 + 0.3, () => void m.box(random.range(0.4, 1.4), part * random.range(0.3, 0.6), 0.4));
        if (mega && random.chance(0.4)) m.object().paint({ mat: 'neon', color: random.pick(signs), glow: 0.9 }).at(0, y + part - 1.2, 0, () => void m.box(w + 0.3, 0.35, d + 0.3));
        y += part;
        w *= random.range(0.62, 0.86);
        d *= random.range(0.62, 0.86);
      }
      if (random.chance(0.4)) { m.object().paint('steel').at(0, y, 0, () => void m.cyl(0.4, 0.08, random.range(6, 16), 6)); }
    }, turn);
  }
  if (!mega) return;
  for (let i = 0; i < 9; i++) {
    const a = random() * TAU, r = random.range(48, 90);
    m.object().paint('panel', '#3a4252').at(Math.sin(a) * r, random.range(18, 42), Math.cos(a) * r, () => { m.box(34, 1.6, 2.6); m.paint({ mat: 'neon', color: '#ffd27a', glow: 0.9 }).at(0, 0.6, 1.35, () => void m.box(33, 0.3, 0.1)); }, random.range(-40, 40));
  }
  // Traffic: strings of lights that circle forever.
  for (const [r, y, speed, n] of [[52, 26, 0.02, 60], [66, 36, -0.014, 70], [40, 17, -0.03, 44]]) {
    const t = new Mesher({ ids: m.ids });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + random.range(-0.03, 0.03);
      t.object().paint({ mat: 'neon', color: speed > 0 ? '#ff5a4a' : '#dff0ff', glow: 2 }).at(Math.sin(a) * r, y + random.range(-0.7, 0.7), Math.cos(a) * r, () => void t.box(1.3, 0.22, 0.4), (a * 180) / Math.PI);
    }
    s.add(Object.assign(new Mesh(t.build()), { userData: { spin: speed } }));
  }
}

/* ------------------------------------------------------------------ */
/* Sky bodies                                                          */
/* ------------------------------------------------------------------ */

/** Planets hang in front of the sky and behind the air. */
function planetMaterial(shared: WorldUniforms, a: string, b: string, kind: number, ring: boolean): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    side: DoubleSide,
    blending: NoBlending,
    uniforms: { ...shared, uA: { value: new Color(a) }, uB: { value: new Color(b) }, uKind: { value: kind } },
    vertexShader: /* glsl */ `out vec3 vN; out vec3 vL; out vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vL = position; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `precision highp float; in vec3 vN; in vec3 vL; in vec3 vW; uniform vec3 uA, uB, uKeyDir, uKeyCol; uniform float uKind, uNight, uTime;
      ${COLOR_OUT}${HASH_NOISE}${COLOR}${SKY}
      void main(){
        vec3 V = normalize(cameraPosition-vW); vec3 sky = skyGradient(-V);
        ${ring ? /* glsl */ `
        float r = length(vL.xy); float t = clamp((r-1.32)/.98, 0., 1.); float band = vnoise(vec2(t*26., 1.))*.7+vnoise(vec2(t*70., 4.))*.3; if (band < .34 || abs(t-.62) < .025) discard;
        vec3 c = mix(uA, uB, band)*(.5+.5*dot(uKeyCol, vec3(.33))); vec3 n = vec3(0., 1., 0.); float line = 0.;` : /* glsl */ `
        vec3 n = normalize(vN); vec3 q = normalize(vL); float f = uKind < .5 ? fbm(vec2(q.y*7.+fbm3(q*3.)*1.3, 2.)) : fbm3(q*(uKind < 1.5 ? 2.6 : 5.)); vec3 c = mix(uA, uB, smoothstep(.3, .7, f));
        if (uKind > 1.5){ vec4 k = cells(q.xy*4.+q.z*3., .9); c *= .8+.3*smoothstep(.0, .25, length(k.zw)-.12); }
        float l = smoothstep(-.12, .5, dot(n, normalize(uKeyDir+vec3(0., .15, .25)))); c *= .04+l*1.05; float edge = pow(1.-max(dot(n, V), 0.), 3.); c += uA*edge*l*.6; float line = 0.;`}
        c = mix(c+sky*(1.-uNight)*.55, sky, .1+.3*(1.-uNight)+.35*smoothstep(.16, -.02, -V.y));
        oColor = vec4(c, SOLID+line);
      }`,
  });
}

function planet(s: Scenery, at: P3, r: number, a: string, b: string, kind: number, ring?: [string, string]): void {
  const body = new Mesh(new SphereGeometry(r, 48, 32), planetMaterial(s.shared, a, b, kind, false));
  body.material.userData.shape = { foliage: false, fine: false, double: false, id: 717 } satisfies Shape;
  body.position.set(...at);
  body.userData.turn = 0.006;
  s.add(body);
  if (!ring) return;
  const disc = new Mesh(new RingGeometry(1.32, 2.3, 96, 1), planetMaterial(s.shared, ring[0], ring[1], 0, true));
  disc.position.set(...at);
  disc.scale.setScalar(r);
  disc.rotation.set(1.28, 0.34, 0);
  s.add(disc);
}

/* ------------------------------------------------------------------ */
/* The catalogue                                                       */
/* ------------------------------------------------------------------ */

function pillar(s: Scenery, x: number, z: number, y: number, r: number, h: number, seed: number): void {
  const { solid: m, leafy, random } = s, rock = new Color(random.pick(['#8a8f86', '#7c857c', '#969388'])), moss = new Color(s.season.snow ? '#dfe7ea' : '#5f7d4e'), c = new Color();
  const at = (u: number, v: number): P3 => {
    const a = u * TAU, sx = Math.sin(a), cz = Math.cos(a);
    const crown = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) : 1;
    const k = r * (1.22 - 0.4 * v + 0.16 * Math.sin(v * 9 + seed)) * crown * (0.78 + 0.5 * noise2(sx * 1.3 + seed, cz * 1.3 + v * 2.4, seed) + 0.16 * noise2(sx * 4, cz * 4 + v * 9, seed));
    return [x + sx * k + Math.sin(v * 2.6 + seed) * r * 0.3, y + v * h, z + cz * k];
  };
  m.object().grid(22, 20, at, {
    closed: true,
    before: (p, _u, v) => {
      const green = clamp(smoothstep(0.76, 0.95, v) + smoothstep(0.2, 0.42, noise2(p[0] * 0.3, p[1] * 0.17 + p[2] * 0.3, seed)), 0, 1);
      m.paint(green > 0.5 ? 'grass' : 'rock', c.copy(rock).multiplyScalar(0.8 + 0.3 * v).lerp(moss, green));
    },
  });
  if (s.season.snow) return;
  leafy.object();
  const dyes = s.season.autumn ? ['#b5702f', '#8c5a2b'] : ['#4d6e3d', '#5d7f45', '#3f5f38'];
  for (let i = 0; i < 9; i++) {
    const v = i < 5 ? 0.97 : random.range(0.3, 0.8), p = at(random(), v), k = r * random.range(0.2, 0.4);
    leafy.paint({ mat: 'leaf', color: random.pick(dyes) }).at(p[0], p[1] + k * 0.3, p[2], () => void leafy.ball(k, k * 0.7, k, { lump: 0.5, seg: 9, seed: i }));
  }
}

const draw: Record<BackdropId, (s: Scenery) => void> = {
  none: () => undefined,
  mountains: s => range(s, { near: [58, 88, 20], far: [90, 136, 44], snow: 0.72, green: '#66814f', rock: '#83857f' }),
  'snow-peaks': s => range(s, { near: [60, 92, 27], far: [92, 140, 66], snow: 0.24, green: '#6d8070', rock: '#717c8a' }),
  karst: s => {
    const { random } = s;
    for (let i = 0; i < 34; i++) {
      const a = ((i + random.range(0.1, 0.9)) / 34) * TAU, r = 38 + (i % 3) * 26 + random.range(0, 18);
      pillar(s, Math.sin(a) * r, Math.cos(a) * r, -30, random.range(4, 8) * (1 + r * 0.004), random.range(38, 62) + r * 0.16, i);
    }
  },
  hills: s => {
    const look = SURFACE_LOOKS[s.land.wild], a = new Color(look.color), b = new Color(look.alt), farmed = ['rustic', 'medieval', 'fairytale', 'chinese', 'japanese', 'victorian'].includes(s.site.culture) && look.mat === 'grass' && !s.season.snow;
    const fields = ['#c9b25a', '#8fa653', '#6f9448', '#b99a4e', '#7f8f4a', '#a9b65e'].map(c => new Color(c));
    for (const [index, [r0, r1, h]] of [[36, 76, 10], [72, 124, 23]].entries()) {
      belt(s.solid, r0, r1, 200, 16, (x, z, t) => -3 + Math.sin(Math.min(1, t * 1.3) * 2.2) * h * (0.55 + 0.75 * noise2(x * 0.021 + index * 5, z * 0.021, s.seed)) * (z > 0 ? 0.8 : 1), (_y, _steep, x, z, out) => {
        out.copy(a).lerp(b, clamp(fbm2(x * 0.05, z * 0.05, 3, s.seed) + 0.5, 0, 1));
        if (farmed) {
          const qx = x * 0.8 + z * 0.6 + noise2(x * 0.03, z * 0.03) * 12, qz = z * 0.8 - x * 0.6, id = Math.floor(qx / 13) * 7 + Math.floor(qz / 10) * 13;
          out.lerp(fields[((id % 6) + 6) % 6], 0.62);
        }
        return look.mat;
      });
    }
    if (look.mat === 'grass') s.grove(4, (m, random) => farTree(m, random, 'round', s.season.snow ? ['#dfe7ea'] : s.season.autumn ? ['#c8702c', '#d99a35'] : ['#4f7a3c', '#5f8b45']), spots(s, 46, 26, 48, [1, 1.7]));
  },
  mesas: s => {
    const { solid: m, random } = s, strata = ['#b9623a', '#d18a55', '#a34f30', '#dba070', '#8e4530', '#c87446'].map(c => new Color(c)), c = new Color();
    for (let i = 0; i < 20; i++) {
      const a = ((i + random.range(0.15, 0.85)) / 20) * TAU, r = 46 + (i % 2) * 34 + random.range(0, 18), w = random.range(5, 15), h = random.range(12, 30), seed = i * 3;
      m.object().at(Math.sin(a) * r, -2, Math.cos(a) * r, () => void m.grid(30, 18, (u, v) => {
        const q = u * TAU, k = v < 0.3 ? mix(1.75, 1.04, (v / 0.3) ** 0.7) : v > 0.985 ? 0 : 1.04 - (v - 0.3) * 0.08;
        const n = 0.8 + 0.45 * noise2(Math.sin(q) * 1.4 + seed, Math.cos(q) * 1.4, seed) + 0.07 * noise2(Math.sin(q) * 7, Math.cos(q) * 7, seed);
        return [Math.sin(q) * w * k * n, Math.min(v / 0.985, 1) * h, Math.cos(q) * w * k * n * 0.8];
      }, { closed: true, before: p => { const k = p[1] * 0.42 + noise2(p[0] * 0.08, p[2] * 0.08) * 1.2, j = Math.floor(k); m.paint('rock', c.copy(strata[((j % 6) + 6) % 6]).lerp(strata[(((j + 1) % 6) + 6) % 6], smoothstep(0.7, 1, k - j))); } }));
    }
    const sand = new Color('#c9824f');
    belt(s.solid, 92, 134, 160, 8, (x, z, t) => -3 + smoothstep(0, 0.3, t) * (10 + Math.floor(noise2(x * 0.02, z * 0.02, s.seed) * 5) * 3.4), (_y, steep, _x, _z, out) => { out.copy(sand).lerp(strata[2], steep); return 'rock'; });
  },
  volcano: s => {
    const { solid: m, random } = s, dark = new Color('#4d4346'), ash = new Color('#6f6468'), hot = new Color('#ff7a2a'), c = new Color();
    range(s, { near: [64, 86, 9], far: [96, 136, 20], snow: 2, green: '#5c5a52', rock: '#565052' });
    const h = 54, R = 62;
    m.object().at(-20, -4, -116, () => void m.grid(120, 30, (u, v) => {
      const a = u * TAU, k = v < 0.94 ? 7 + (R - 7) * (1 - v / 0.94) ** 1.8 : 7 * (1 - (v - 0.94) / 0.06);
      const n = 1 + 0.2 * noise2(Math.sin(a) * 5, Math.cos(a) * 5 + v, s.seed) * (1 - v) + 0.05 * noise2(Math.sin(a) * 16, Math.cos(a) * 16, 3);
      return [Math.sin(a) * k * n, (v < 0.94 ? v / 0.94 : 1 - (v - 0.94) * 2.4) * h + noise2(Math.sin(a) * 4, Math.cos(a) * 4) * 2 * v, Math.cos(a) * k * n];
    }, { closed: true, before: (_p, u, v) => {
      const a = u * TAU, stream = Math.abs(noise2(Math.sin(a) * 3.4 + Math.sin(v * 9) * 0.12, Math.cos(a) * 3.4, 21)) < 0.035 + (v > 0.9 ? 1 : 0) + v * 0.02 && v > 0.16;
      if (stream) m.paint({ mat: 'plain', color: hot, glow: 1.3 }); else m.paint('rock', c.copy(dark).lerp(ash, clamp(1 - v + noise2(u * 40, v * 6) * 0.4, 0, 1)));
    } }));
    m.object();
    for (let i = 0; i < 22; i++) {
      const t = i / 22, r = 7 + t * 21;
      m.paint({ mat: 'plain', color: new Color('#3f363a').lerp(new Color('#9a8f92'), t), glow: Math.max(0, 0.7 - t * 6), sway: 0.6 }).at(-20 - t * t * 62 + random.range(-4, 4), h - 1 + t * 62, -116 + random.range(-5, 5), () => void m.ball(r, r * 0.82, r, { lump: 0.5, seg: 14, seed: i }));
    }
  },
  forest: s => woods(s, 'round'),
  pines: s => {
    woods(s, 'conifer');
    range(s, { near: [96, 112, 18], far: [104, 140, 40], snow: 0.62, green: '#4f6a52', rock: '#7b8288' });
  },
  ocean: s => {
    const { solid: m, leafy, random } = s, level = s.land.water?.level ?? -0.5;
    for (const [az, r, k] of [[-166, 84, 1.2], [150, 112, 1.9], [-128, 70, 0.7], [100, 90, 1.3]]) {
      const a = (az * Math.PI) / 180, x = Math.sin(a) * r, z = Math.cos(a) * r;
      m.object().paint('rock', '#8a8578').at(x, level - 1.5, z, () => void m.ball(11 * k, 9 * k, 8 * k, { lump: 0.55, seg: 22, seed: az }));
      leafy.object();
      for (let i = 0; i < 9; i++) leafy.paint({ mat: 'leaf', color: random.pick(['#4f7a3c', '#5f8b45']) }).at(x + random.range(-5, 5) * k, level + 5.6 * k + random.range(-1, 1), z + random.range(-3, 3) * k, () => void leafy.ball(2.4 * k, 1.8 * k, 2.4 * k, { lump: 0.5, seg: 9, seed: i }));
    }
    for (const [x, z, k] of [[-34, -78, 1.2], [44, -98, 1], [12, -124, 0.9]]) {
      m.object().paint('darkwood').at(x, level - 0.3, z, () => {
        m.at(0, 0, 0, () => void m.slab([[-4, 0], [3.4, 0], [4.8, 1.9], [-5, 1.6]], 2));
        m.at(0.2, 1.4, 0, () => void m.box(0.2, 9, 0.2));
        m.object().paint({ mat: 'cloth', color: '#f1e8d4' }).at(0.3, 2.4, 0.2, () => void m.slab([[0, 0], [4, 0.4], [0.2, 7.6]], 0.1)).at(-0.2, 2.4, 0.2, () => void m.slab([[0, 0], [-3.4, 0.6], [-0.1, 6.4]], 0.1));
      }, random.range(-20, 20), k);
    }
  },
  'old-town': oldTown,
  'eastern-city': s => {
    easternCity(s);
    range(s, { near: [96, 112, 14], far: [104, 142, 34], snow: 1.2, green: '#6d8468', rock: '#87908c' });
  },
  skyline: s => skyline(s, false),
  megacity: s => skyline(s, true),
  ruins: s => {
    const { solid: m, random, site } = s, stone: Paint = { mat: 'stone', color: '#a39a86' }, style = { ...site.style, column: { mat: 'marble' as const, color: '#b8ae98' }, base: { mat: 'stone' as const, color: '#9a917e' } };
    for (let i = 0; i < 26; i++) {
      const a = ((i + random()) / 26) * TAU, r = random.range(28, 78), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (s.land.underWater(x, z)) continue;
      m.at(x, s.land.height(x, z) - 0.8, z, () => {
        const kind = random.int(0, 3);
        if (kind === 0) { for (let k = 0; k < 3; k++) m.at(k * 4 - 4, 0, 0, () => columnAt(m, style, 0.95, random.range(4, 14))); }
        else if (kind === 1) { const h = random.range(9, 15); m.object().paint(stone).slab([[-6, 0], [-3.4, 0], [-3.4, h * 0.5], [-2.2, h * 0.68], [0, h * 0.76], [2.2, h * 0.68], [3.4, h * 0.5], [3.4, 0], [6, 0], [6, h * 0.7], [4.2, h * 0.74], [3.6, h], [-1.4, h * 1.06], [-2, h * 0.94], [-5, h], [-6, h * 0.86]], 2.4); }
        else if (kind === 2) m.object().paint(stone).grid(22, 8, (u, v) => { const q = u * TAU, top = 12 + 6 * noise2(Math.sin(q) * 1.6 + i, Math.cos(q) * 1.6, i); return [Math.sin(q) * (4 - v * 0.5), v * Math.max(4, top), Math.cos(q) * (4 - v * 0.5)]; }, { closed: true, double: true });
        else m.object().paint(stone).box(random.range(4, 9), random.range(3, 8), random.range(3, 6), { taper: 0.94 });
      }, random() * 360, random.range(0.9, 1.7));
    }
    draw.hills(s);
  },
  'world-tree': s => {
    const { solid: m, leafy, random } = s, cx = 6, cz = -88;
    const bark = new Color('#6b5240'), pale = new Color('#8c7258'), c = new Color();
    m.object().grid(64, 26, (u, v) => {
      const a = u * TAU, root = Math.exp(-v * 7), k = (6.4 - 2.6 * v) * (1 + root * (1.9 + 1.3 * Math.max(0, Math.sin(a * 7 + 1)))) * (1 + 0.1 * Math.sin(a * 11 + v * 7));
      return [cx + Math.sin(a) * k + Math.sin(v * 3) * 2, -3 + v * 38, cz + Math.cos(a) * k];
    }, { closed: true, before: (_p, u, v) => void m.paint('bark', c.copy(bark).lerp(pale, clamp(0.5 + 0.5 * Math.sin(u * TAU * 11 + v * 7), 0, 1))) });
    for (let i = 0; i < 11; i++) {
      const a = i * 0.571 * 1.02, reach = 15 + (i % 3) * 6;
      m.paint('bark', bark).tube([[cx + 2, 24 + (i % 4) * 3, cz], [cx + Math.sin(a) * reach * 0.5, 32 + (i % 3) * 3, cz + Math.cos(a) * reach * 0.5], [cx + Math.sin(a) * reach, 37 + (i % 4) * 3, cz + Math.cos(a) * reach]], t => 1.8 - 1.3 * t, { sides: 8 });
    }
    const dyes = s.season.snow ? ['#dfe7ea', '#c9d6dc'] : s.season.autumn ? ['#c8702c', '#d99a35', '#b5852f'] : s.site.colors.length ? ['#5f9a55', '#7fb464', s.site.colors[0]] : ['#5f9a55', '#4c8450', '#7fb464'];
    leafy.object();
    for (let i = 0; i < 84; i++) {
      const a = i * 2.39996, q = Math.sqrt((i + 0.5) / 84), r = q * 31, k = random.range(5, 8.4);
      const y = 45 + (1 - q * q) * 15 + random.range(-3, 3) - (q > 0.8 ? 5 : 0);
      leafy.paint({ mat: 'leaf', color: new Color(random.pick(dyes)).multiplyScalar(0.72 + ((y - 36) / 28) * 0.5), glow: s.season.night * 0.08, sway: 0.4 }).at(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r * 0.86, () => void leafy.ball(k, k * 0.66, k, { lump: 0.55, seg: 12, seed: i }));
    }
    for (let i = 0; i < 46; i++) { const a = random() * TAU, r = random.range(4, 30); m.object().paint({ mat: 'neon', color: random.pick(['#ffe9a0', '#b8ffd8']), glow: 0.5 + s.season.night * 1.6, sway: 0.8 }).at(cx + Math.sin(a) * r, random.range(28, 42), cz + Math.cos(a) * r, () => void m.ball(0.34, 0.34, 0.34, { seg: 7 })); }
    range(s, { near: [98, 114, 9], far: [106, 140, 20], snow: 1.4, green: '#6a8a5c', rock: '#7f8a80' });
  },
  planets: s => {
    heavens(s);
    range(s, { near: [66, 90, 9], far: [94, 134, 22], snow: 3, green: '#6a6470', rock: '#6e6a78' });
  },
};

/** Worlds hanging in the sky, for alien horizons and the windows of a starship. */
export function heavens(s: Scenery, low = false): void {
  const dye = s.site.colors, hue = (i: number, or: string): string => dye[i] ?? or, k = low ? 0.42 : 1;
  planet(s, [-96, 74 * k, -210], 46, hue(0, '#d99a6a'), '#7a4a5e', 0, ['#e6cfa8', '#8a6a70']);
  planet(s, [104, 96 * k, -190], 13, '#cfd4da', '#878c98', 2);
  planet(s, [34, 132 * k, -200], 6.5, hue(1, '#6fb0a8'), '#2f5a72', 1);
}

export function buildBackdrop(kind: BackdropId, scenery: Scenery): void {
  draw[kind](scenery);
}

/* ------------------------------------------------------------------ */
/* Landforms that need more than a height field                        */
/* ------------------------------------------------------------------ */

/** Clouds seen from above, for cliffs, pillars and islands in the sky. */
export function cloudSea(s: Scenery, level: number): void {
  const { solid: m, seed } = s, n = 96, size = 230, white = new Color('#f4f6fa'), dim = new Color('#c3cfdf'), c = new Color();
  const puff = (x: number, z: number): number => (1 - Math.abs(noise2(x * 0.055, z * 0.055, seed)) * 2) * 3.4 + (1 - Math.abs(noise2(x * 0.15, z * 0.15, seed + 3)) * 2) * 1.2 - Math.exp(-((x * x + z * z) / 340)) * 5;
  const edge = (t: number): number => Math.sign(t) * Math.abs(t) ** 1.4 * size;
  m.object();
  const base = m.count;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = edge((i / n) * 2 - 1), z = -edge((j / n) * 2 - 1), y = puff(x, z), e = 1.2;
      const dx = (puff(x + e, z) - puff(x - e, z)) / (2 * e), dz = (puff(x, z + e) - puff(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
      m.paint({ mat: 'plain', color: c.copy(dim).lerp(white, clamp(y / 5 + 0.4, 0, 1)), glow: 0.12 });
      m.vert(x, level + y, z, -dx / l, 1 / l, -dz / l, x * 0.2, z * 0.2);
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = base + j * (n + 1) + i; m.tri(p, p + 1, p + n + 2); m.tri(p, p + n + 2, p + n + 1); }
}

/** More pieces of broken land hanging around the main one. */
export function floatingIslets(s: Scenery): void {
  const { solid: m, leafy, random } = s, look = SURFACE_LOOKS[s.land.wild];
  for (let i = 0; i < 11; i++) {
    const a = ((i + random.range(0.2, 0.8)) / 11) * TAU, r = random.range(24, 78), k = random.range(2.4, 7) * (1 + r / 90), y = random.range(-13, 17), x = Math.sin(a) * r, z = Math.cos(a) * r;
    m.object().paint(look.mat, look.color).at(x, y, z, () => {
      m.grid(26, 4, (u, v) => { const q = u * TAU, n = 0.8 + 0.4 * noise2(Math.sin(q) * 1.6 + i, Math.cos(q) * 1.6, i); return [Math.sin(q) * k * n * (1 - v), v * k * 0.16, Math.cos(q) * k * n * (1 - v)]; }, { closed: true });
      m.object().paint('rock', '#8a8076').grid(26, 8, (u, v) => { const q = u * TAU, n = (0.8 + 0.4 * noise2(Math.sin(q) * 1.6 + i, Math.cos(q) * 1.6, i)) * (1 - v) ** 0.8 * (1 + (v > 0 ? 0.3 * noise2(Math.sin(q) * 4, Math.cos(q) * 4 + v * 3, i) : 0)); return [Math.sin(q) * k * n, -v * k * 1.5, Math.cos(q) * k * n]; }, { closed: true, invert: true });
    });
    leafy.object();
    for (let t = 0; t < 4; t++) leafy.paint({ mat: 'leaf', color: random.pick(['#5f8b45', '#4f7a3c', '#7a9a4c']) }).at(x + random.range(-0.5, 0.5) * k, y + k * 0.34, z + random.range(-0.5, 0.5) * k, () => void leafy.ball(k * 0.26, k * 0.24, k * 0.26, { lump: 0.5, seg: 9, seed: t }));
    if (i % 4 === 0) { m.object().paint({ mat: 'water', color: '#cfeaf0', glow: 0.25 }).at(x + k * 0.5, y, z + k * 0.62, () => void m.grid(3, 10, (u, v) => [(u - 0.5) * k * 0.26 * (1 + v * 0.7), 0.05 - v * k * 2.6, v * 0.5], { double: true })); }
  }
}

/** Rock of a cave, in the hollows and where the light touches it, and the tint of the air. */
export interface CaveRock { dark: Color; pale: Color; air: Color }

/** No two caves are of the same stone: slate, rust, jade, amethyst or clay, or the main colour of the place. */
export function caveRock(random: Rng, color: string | undefined): CaveRock {
  const pale = new Color(random.pick(['#7d88a8', '#a86d4e', '#66988e', '#8f74ac', '#9c8968'])), hsl = { h: 0, s: 0, l: 0 };
  if (color) pale.lerp(new Color(color), 0.72);
  pale.getHSL(hsl);
  return { pale: pale.setHSL(hsl.h, Math.min(hsl.s, 0.42), clamp(hsl.l, 0.38, 0.6)), dark: new Color().setHSL(hsl.h, Math.min(hsl.s * 1.1, 0.4), 0.2), air: new Color().setHSL(hsl.h, clamp(hsl.s * 1.6, 0.25, 0.7), 0.62) };
}

/** The roof and walls of a cave, with a hole that lets the light in. */
export function caveShell(s: Scenery, { dark, pale: warm }: CaveRock): void {
  const { solid: m, random, seed } = s, c = new Color();
  m.object().grid(72, 26, (u, v) => {
    const a = u * TAU, e = 0.02 + v * 1.36, n = 1 + 0.26 * noise2(Math.sin(a) * 2.6 + v * 2, Math.cos(a) * 2.6 - v * 2, seed) + 0.09 * noise2(Math.sin(a) * 9, Math.cos(a) * 9 + v * 11, seed + 1);
    return [Math.sin(a) * Math.cos(e) * 25 * n, -2.6 + Math.sin(e) * 18 * n, Math.cos(a) * Math.cos(e) * 25 * n];
  }, { closed: true, invert: true, before: p => void m.paint('rock', c.copy(dark).lerp(warm, clamp(noise2(p[0] * 0.16, p[1] * 0.2 + p[2] * 0.16, 5) + 0.45, 0, 1))) });
  for (let i = 0; i < 70; i++) {
    const a = random() * TAU, r = random.range(6, 22), hang = random.chance(0.62), k = random.range(0.25, 0.95), h = random.range(1.2, 5.4) * (hang ? 1 : 0.62), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (!hang && (r < 9.5 || (z > 0 && Math.abs(x) < 4 + z * 0.4))) continue;
    const top = -2.6 + Math.sqrt(Math.max(0, 1 - (r / 25) ** 2)) * 17.4;
    m.object().paint('rock', c.copy(dark).lerp(warm, random())).at(x, hang ? top + 0.6 : s.land.height(x, z) - 0.3, z, () => void m.lathe([[k, 0], [k * 0.56, h * 0.3], [k * 0.3, h * 0.66], [0.03, h]], 8), hang ? [180, random() * 360, 0] : random() * 360);
  }
  // The light that falls through the hole.
  if (s.land.water?.kind !== 'waterfall') for (const [x, z, w, lean] of [[2.2, -8.6, 1.3, -3.4], [-3.4, -10.6, 0.8, -2.6]]) {
    const top = 14.5, low = s.land.height(x + lean * 0.4, z) - 0.2, g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([x - w - lean, top, z - 1, x + w - lean, top, z - 1, x - w * 2.1, low, z, x + w * 2.1, low, z]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    const shaft = glowMaterial(s.shared, `void main(){ float e = smoothstep(0., .42, vUv.x)*smoothstep(1., .58, vUv.x); float d = .5+.5*vnoise3(vWorld*vec3(.9, .22, .9)+vec3(uTime*.06, uTime*-.05, 0.)); oColor = vec4(uColA, e*d*(.35+.65*vUv.y)*smoothstep(0., .12, vUv.y)*uAmount); }`, { faint: true });
    shaft.uniforms.uAmount.value = 0.34;
    shaft.uniforms.uColA = s.shared.uKeyCol;
    const mesh = new Mesh(g, shaft);
    mesh.renderOrder = 5;
    s.add(mesh);
  }
}

/** A curtain of falling water at the back of its pool. */
export function waterfall(s: Scenery): void {
  const { solid: m, land } = s;
  if (land.water?.kind !== 'waterfall') return;
  const top = Math.max(land.height(0, -14.5), 6), level = land.water.level, c = new Color(), deep = new Color('#7fc0cf'), foam = new Color('#f3fafa');
  for (const [w, z, seed] of [[3.8, -11.4, 1], [2.4, -11.1, 5], [1.2, -10.8, 9]]) {
    m.object().grid(14, 26, (u, v) => {
      const y = mix(top + 0.2, level, v), x = (u - 0.5) * w * (1 + v * 0.35) + noise2(u * 3 + seed, v * 1.2) * 0.5;
      return [x, y, z - 1.7 * (1 - v) ** 3 + 0.25 * Math.sin(u * 9 + seed)];
    }, { double: true, uv: (u, v) => [u * w, v * 9], before: (_p, u, v) => void m.paint({ mat: 'water', color: c.copy(deep).lerp(foam, clamp(0.35 + 0.6 * Math.abs(noise2(u * 9 + seed, v * 1.6)) * 2 + smoothstep(0.86, 1, v), 0, 1)), glow: 0.12 }) });
  }
  m.object();
  for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; m.paint({ mat: 'plain', color: '#f4fbfb', glow: 0.1 }).at(Math.sin(a) * 2.4, level + 0.04, -10.6 + Math.cos(a) * 0.9, () => void m.ball(0.42 + (i % 4) * 0.12, 0.24, 0.42, { lump: 0.4, seg: 8, seed: i })); }
}
