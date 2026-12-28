/**
 * Special effects: magic, blows and weather with intentions. Each one is a few
 * shapes made of light that know how to be born, live and fade.
 */
import { Color, Group, Vector3, type Mesh, type PerspectiveCamera, type ShaderMaterial } from 'three';
import { rng, type FxId } from '@nv/core';
import type { Actor } from '../actors/actor.ts';
import { clamp, noise2, smoothstep } from '../gfx/noise.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import type { World } from '../world/world.ts';
import { dropMesh, Ribbon, sheet, swarm, tubeOf } from './sprites.ts';

/** Where something happens. */
export interface Spot {
  /** On the ground. */
  at: Vector3;
  /** The middle of the body or of the object. */
  chest: Vector3;
  height: number;
  girth: number;
  yaw: number;
  actor: Actor | null;
}

export interface Show {
  world: World;
  on: Spot;
  /** Who it is aimed at. */
  towards: Spot | null;
  /** Colour of whoever casts it. */
  color: string;
  seed: string;
}

/** What effects do to the picture as a whole, added up every frame. */
export interface Impact {
  tremor: number;
  flash: number;
  flashColor: Color;
  /** Light drained from the scene, 0..1. */
  dim: number;
  light: { at: Vector3; color: Color; power: number; radius: number };
}

export const noImpact = (): Impact => ({ tremor: 0, flash: 0, flashColor: new Color('#ffffff'), dim: 0, light: { at: new Vector3(), color: new Color(), power: 0, radius: 6 } });

interface Playing { life: number; update(t: number, k: number, dt: number, out: Impact): void }
interface Tools {
  shared: WorldUniforms;
  camera: PerspectiveCamera;
  /** Adds a shape and remembers to throw it away. */
  keep<M extends Mesh>(mesh: M): M;
}
type Make = (s: Show, tools: Tools) => Playing;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Fades in during `a` seconds and out during the last `b`. */
const envelope = (t: number, life: number, a: number, b: number): number => smoothstep(0, a, t) * (1 - smoothstep(life - b, life, t));

const vivid = (hex: string, light = 0.58): Color => {
  const hsl = { h: 0, s: 0, l: 0 }, c = new Color(hex);
  c.getHSL(hsl);
  return hsl.s < 0.12 ? new Color('#7fd0ff') : c.setHSL(hsl.h, Math.max(hsl.s, 0.75), light);
};

const paint = (mesh: Mesh, a: Color | string, b: Color | string): void => {
  const u = (mesh.material as ShaderMaterial).uniforms;
  u.uColA.value.set(a);
  u.uColB.value.set(b);
};
const amount = (mesh: Mesh, value: number, life?: number): void => {
  const u = (mesh.material as ShaderMaterial).uniforms;
  u.uAmount.value = value;
  if (life !== undefined) u.uLife.value = life;
};
const put = (mesh: Mesh, at: Vector3): void => {
  ((mesh.material as ShaderMaterial).uniforms.uAt.value as Vector3).copy(at);
};
const lit = (out: Impact, at: Vector3, color: Color | string, power: number, radius: number, lift = 0): void => {
  if (power <= out.light.power) return;
  out.light.at.copy(at);
  out.light.at.y += lift;
  out.light.color.set(color);
  out.light.power = power;
  out.light.radius = radius;
};
/** A sheet that lies on the ground. */
const flat = <M extends Mesh>(mesh: M, at: Vector3, lift = 0.05): M => {
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(at);
  mesh.position.y += lift;
  return mesh;
};

/** Strange letters: a stem and a few strokes. `p` in -1..1; returns the distance to the ink. */
const GLYPH = /* glsl */ `
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; return length(pa-ba*clamp(dot(pa,ba)/max(dot(ba,ba), 1e-4), 0., 1.)); }
float glyph(vec2 p, float id){ float d = seg(p, vec2(0.,-.8), vec2(0.,.8)); for (int i = 0; i < 3; i++){ float k = id*7.31+float(i)*3.17; float y = floor(hash11(k)*4.)/3.*1.6-.8; vec2 b = vec2(sign(hash11(k+1.7)-.5)*.6, clamp(y+(floor(hash11(k+2.9)*3.)-1.)*.53, -.8, .8)); d = min(d, seg(p, vec2(0.,y), b)); } return d; }
`;

const SOFT = 'float d = length(vUv-.5)*2.;';
const spark = (extra = ''): string => `void main(){ ${SOFT} float g = soft(1.-d, 1.7); ${extra} oColor = vec4(mix(uColB, uColA, g)*(1.+3.*smoothstep(.6,1.,g)), g*vA*uAmount); }`;
const streak = 'void main(){ float e = 1.-abs(vUv.x*2.-1.); float t = smoothstep(0.,.25,vUv.y)*(1.-smoothstep(.75,1.,vUv.y)); oColor = vec4(mix(uColB, uColA, vSeed.z)*2.4, e*t*vA*uAmount); }';
/** Balls of cloud with frayed edges. Colour goes from `hot` through A to B as they age. */
const puff = (fire: boolean): string => `void main(){ vec2 q = (vUv-.5)*2.; float d = length(q); float n = fbm(q*1.5+vSeed.xy*31.+vec2(0., -uTime*.25)); float m = smoothstep(1., .45, d+(.55-n)*1.1); float up = q.y*.5+.5; float t = clamp(uLife*1.25+(1.-n)*.35-.1, 0., 1.);
  vec3 c = ${fire ? 'mix(mix(vec3(4.2,3.1,1.5), uColA*2.6, smoothstep(0.,.3,t)), uColB*(.35+.5*up), smoothstep(.28,.72,t))' : 'mix(uColB, uColA, clamp(up*.75+n*.45-.1, 0., 1.))'}; if (m*vA < .01) discard; oColor = vec4(c, clamp(m*1.5,0.,1.)*vA*uAmount); }`;

/** Looping glow around someone: used by the effect and by characters whose nature it is. */
export function auraShapes(shared: WorldUniforms, keep: Tools['keep'], height: number, girth: number, color: Color, least = 0.42): { move(at: Vector3, k: number): void } {
  const h = height * 1.22, r = Math.max(least, girth * 1.3), deep = color.clone().offsetHSL(0.06, 0, -0.16);
  const shell = keep(tubeOf(shared, r, r * 0.6, h, `
    float a = vUv.x*6.2832; vec3 q = vec3(cos(a)*2.1, sin(a)*2.1, 0.); float n = fbm3(q+vec3(0., 0., vUv.y*2.2-uTime*1.7)); float n2 = vnoise3(q*2.6+vec3(3., 1., vUv.y*7.-uTime*4.6));
    float t = n*.95+n2*.42; float m = smoothstep(vUv.y*.9, vUv.y*.9+.26, t)*smoothstep(0., .06, vUv.y); vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))); float rim = soft(1.-abs(dot(N, normalize(cameraPosition-vWorld))), 1.4);
    c = vec4(mix(uColB, uColA, t*1.1)*(1.1+2.2*smoothstep(.75,1.05,t)), m*(1.-vUv.y*.55)*(.16+.95*rim)*uAmount);`));
  const pool = keep(flat(sheet(shared, r * 4.4, r * 4.4, `float d = length(vUv-.5)*2.; float a = atan(vUv.y-.5, vUv.x-.5); float ring = smoothstep(.09,.0,abs(d-.5-.03*sin(a*7.+uTime*3.)))*.7; c = vec4(uColA*1.3, (pow(clamp(1.-d,0.,1.), 2.)*.8+ring)*uAmount*.75);`), new Vector3()));
  const motes = keep(swarm(shared, 46, `float f = fract(uTime*(.32+.4*seed.z)+seed.w); float g = seed.x*6.2832+f*1.6; float k = uScale*(1.15-.35*f); p = uAt+vec3(cos(g)*k, f*uTall*1.1, sin(g)*k); s = .02+.035*seed.y; a = (1.-f)*smoothstep(0., .1, f);`, spark(), { seed: 'aura', uniforms: { uTall: { value: h } } }));
  motes.material.uniforms.uScale.value = r;
  for (const m of [shell, pool, motes]) paint(m, color, deep);
  return {
    move(at, k) {
      shell.position.copy(at);
      flat(pool, at, 0.06);
      put(motes, at);
      for (const m of [shell, pool, motes]) amount(m, k);
    },
  };
}

/** Fire, smoke and splinters. */
function blast(shared: WorldUniforms, keep: Tools['keep'], at: Vector3, r: number, seed: string): (t: number) => void {
  const smoke = keep(swarm(shared, 26, `float f = uLife; vec3 d = dirOf(seed); d.y = abs(d.y)*.8+.1; p = uAt+d*uScale*(1.-exp(-f*4.5))*(.45+.65*seed.w)+vec3(0., f*uScale*.55, 0.); s = uScale*(.5+.7*seed.z)*(.35+1.1*f); spin = seed.x*6.28+f*(seed.y-.5)*2.; a = smoothstep(0.,.05,f)*(1.-smoothstep(.45+.35*seed.w,1.,f));`, puff(true), { additive: false, seed: `${seed}a`, order: 21 }));
  const bits = keep(swarm(shared, 90, `float f = uLife*1.9; vec3 d = dirOf(seed); d.y = abs(d.y)+.25; float v = uScale*(1.6+2.2*seed.w); p = uAt+d*v*(1.-exp(-f*1.9))*.62-vec3(0., f*f*2.4, 0.); along = d*v*exp(-f*1.9)-vec3(0., f*3.4, 0.); s = .035+.03*seed.z; stretch = 6.; a = (1.-smoothstep(.35,1.,f))*step(uAt.y-.3, p.y);`, streak, { seed: `${seed}b` }));
  const ring = keep(flat(sheet(shared, 1, 1, 'float d = length(vUv-.5)*2.; c = vec4(uColA*1.8, smoothstep(.72,.9,d)*(1.-smoothstep(.93,1.,d))*uAmount);'), at, 0.08));
  for (const m of [smoke, bits]) { (m.material.uniforms.uScale.value as number) = r; put(m, at); }
  paint(smoke, '#ff8a2c', '#3a2c2a');
  paint(bits, '#ffe6a0', '#ff7a2a');
  paint(ring, '#ffd9a0', '#ff8a3a');
  return t => {
    const k = clamp(t, 0, 1);
    amount(smoke, 1, k);
    amount(bits, 1, k);
    ring.scale.setScalar(r * (1 + 7 * (1 - Math.exp(-k * 5))));
    amount(ring, (1 - smoothstep(0, 0.55, k)) * 0.8);
  };
}

/* ------------------------------------------------------------------ */
/* The effects                                                         */
/* ------------------------------------------------------------------ */

const hand = new Vector3(), tip = new Vector3(), a = new Vector3(), b = new Vector3();

export const EFFECTS: Record<FxId, Make> = {
  aura(s, { shared, keep }) {
    const color = vivid(s.color), shapes = auraShapes(shared, keep, s.on.height, s.on.girth, color, s.on.actor ? undefined : 0.14), life = 5;
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.35, 0.9), at = s.on.actor?.group.position ?? s.on.at;
      shapes.move(at, k * (1.15 + 0.12 * Math.sin(t * 9)));
      out.tremor += 0.08 * k * (1 - smoothstep(0, 1.4, t));
      lit(out, at, color, 1.5 * k, 4.5, s.on.height * 0.6);
    } };
  },

  lightning(s, { shared, keep }) {
    const far = !s.on.actor && s.on.height < 0.1, r = rng(s.seed), room = s.world.room;
    const end = far ? new Vector3(r.range(-14, 14), 0, r.range(-26, -16)) : s.on.at.clone();
    if (far) end.y = s.world.ground(end.x, end.z);
    else end.y += s.on.height * 0.75;
    const start = new Vector3(end.x + r.range(-2.5, 2.5), room ? room.over(end.x, end.z) - 0.05 : end.y + (far ? 26 : 13), end.z - r.range(0, 3)), wide = far ? 0.9 : 0.3;
    const bolts = [0, 1, 2, 3].map(() => new Ribbon(shared, 22, 'float e = abs(vUv.x*2.-1.); float core = smoothstep(.2,.05,e); c = vec4(mix(uColB, uColA, core)*(1.2+5.*core), (core+soft(1.-e,2.6)*.55)*uAmount);'));
    for (const l of bolts) { keep(l.mesh); paint(l.mesh, '#ffffff', '#7da8ff'); }
    const sparks = keep(swarm(shared, 60, 'float f = clamp(uLife*2.2, 0., 1.); vec3 d = dirOf(seed); d.y = abs(d.y)*.9; p = uAt+d*(.3+2.2*seed.w)*(1.-exp(-f*4.))-vec3(0., f*f*1.1, 0.); along = d-vec3(0., f*1.6, 0.); s = .03; stretch = 7.; a = 1.-f;', streak, { seed: s.seed }));
    paint(sparks, '#ffffff', '#8fb8ff');
    put(sparks, end);
    const glow = keep(flat(sheet(shared, 5, 5, 'float d = length(vUv-.5)*2.; c = vec4(uColB*1.6, pow(clamp(1.-d,0.,1.),2.2)*uAmount);'), s.on.at, 0.06));
    paint(glow, '#ffffff', '#9dc0ff');
    let shape = -1;
    const strike = (n: number): void => {
      const main: Vector3[] = [], luck = rng(`${s.seed}:${n}`);
      bolts[0].set((t, p) => { const w = Math.sin(t * Math.PI) * (far ? 3.4 : 1.3); p.lerpVectors(start, end, t); p.x += (noise2(t * 5 + n * 9, 1) * 0.7 + (luck() - 0.5) * 0.6) * w; p.z += noise2(t * 5 + n * 9, 7) * w * 0.4; main.push(p.clone()); }, t => wide * (1.15 - t * 0.55));
      for (let i = 1; i < 4; i++) {
        const from = main[luck.int(3, 15)], dx = luck.range(-1, 1) * (far ? 7 : 2.6), dy = -luck.range(1, 2.6) * (far ? 3 : 1);
        bolts[i].set((t, p) => { p.copy(from); p.x += dx * t + (luck() - 0.5) * 0.5 * t; p.y += dy * t; p.z += (luck() - 0.5) * 0.4 * t; }, t => wide * 0.55 * (1 - t) + 0.01);
      }
    };
    s.on.actor?.flash('#dfeaff', 1, 0.6);
    return { life: 1.3, update(t, k, _dt, out) {
      const beat = Math.floor(t / 0.075);
      if (beat !== shape && t < 0.55) { shape = beat; strike(beat); }
      const on = t < 0.55 ? (beat === 2 || beat === 5 ? 0.12 : 1 - t * 0.9) : 0;
      for (const l of bolts) amount(l.mesh, on);
      amount(sparks, far ? 0 : 1, k);
      amount(glow, far ? 0 : on * 0.9);
      out.flash = Math.max(out.flash, on * (far ? 0.3 : 0.42) * (beat % 3 ? 0.6 : 1));
      out.flashColor.set('#e4eeff');
      out.tremor += (far ? 0.15 : 0.5) * (1 - smoothstep(0, 0.7, t));
      lit(out, far ? start : end, '#c8dcff', on * (far ? 0 : 5), 10, 0.4);
    } };
  },

  explosion(s, { shared, keep }) {
    const r = clamp(s.on.height * 0.7, 0.8, 2.4), at = s.on.at.clone().setY(s.on.at.y + r * 0.35);
    // In front of whoever it would otherwise hide.
    if (s.on.actor) at.z -= s.on.girth + 0.5;
    const go = blast(shared, keep, at, r, s.seed);
    s.on.actor?.flash('#ffd9a0', 0.7, 0.7);
    return { life: 2.3, update(t, k, _dt, out) {
      go(k);
      out.flash = Math.max(out.flash, 0.65 * (1 - smoothstep(0, 0.3, t)));
      out.flashColor.set('#fff2d8');
      out.tremor += 1 - smoothstep(0, 1.1, t);
      lit(out, at, '#ff9a4a', 8 * (1 - smoothstep(0.05, 1.1, t)), 13, 0.8);
    } };
  },

  slash(s, { shared, camera, keep }) {
    const size = clamp(s.on.height * 1.7, 1.4, 4), r = rng(s.seed), first = r.range(20, 40) * (r.chance(0.5) ? 1 : -1), color = vivid(s.color, 0.66);
    const cuts = [0, 1].map(i => {
      const m = keep(sheet(shared, size, size, `vec2 q = (vUv-.5)*2.; q.y += .55; float r = length(q), g = atan(q.x, q.y)/1.25*.5+.5; float head = uLife*1.5; float along = clamp(g, 0., 1.); float w = .15*sin(along*3.1416)*(1.-smoothstep(.55,1.,uLife)); float body = smoothstep(w, w*.35, abs(r-.98+w*.6)); float on = step(0., g)*step(g, 1.)*smoothstep(head+.02, head-.03, g)*smoothstep(head-1.05, head-.35, g); float core = smoothstep(w*.55, 0., abs(r-.98+w*.45)); c = vec4(mix(uColA, vec3(1.), core)*(1.4+4.*core), body*on*uAmount);`, { depthTest: false, order: 24 }));
      paint(m, color, color);
      return { m, wait: i * 0.2, roll: ((i ? 180 - first : first) * Math.PI) / 180 };
    });
    const sparks = keep(swarm(shared, 46, 'float f = clamp(uLife*2.4-.1, 0., 1.); vec3 d = dirOf(seed); p = uAt+d*(.2+1.5*seed.w)*(1.-exp(-f*4.))-vec3(0., f*f*.8, 0.); along = d-vec3(0., f, 0.); s = .024; stretch = 8.; a = (1.-f)*step(.001, f);', streak, { seed: s.seed }));
    paint(sparks, '#ffffff', color);
    put(sparks, s.on.chest);
    let hit = false;
    return { life: 1, update(t, k, _dt, out) {
      for (const { m, wait, roll } of cuts) {
        const p = clamp((t - wait) / 0.42, 0, 1);
        m.position.copy(s.on.chest).lerp(camera.position, 0.06);
        m.quaternion.copy(camera.quaternion);
        m.rotateZ(roll);
        amount(m, p > 0 && p < 1 ? 1 : 0, p);
      }
      if (t > 0.08 && !hit) { hit = true; s.on.actor?.flash('#ffffff', 0.9, 0.35); }
      amount(sparks, 1, k);
      out.flash = Math.max(out.flash, 0.3 * (1 - smoothstep(0.04, 0.2, t)) * smoothstep(0, 0.04, t));
      out.flashColor.set('#ffffff');
      out.tremor += 0.6 * (1 - smoothstep(0.05, 0.6, t));
      lit(out, s.on.chest, color, 2.5 * (1 - smoothstep(0.1, 0.5, t)), 4);
    } };
  },

  beam(s, { shared, keep }) {
    const color = vivid(s.color), life = 2.4;
    const make = (body: string): Ribbon => { const l = new Ribbon(shared, 26, body); keep(l.mesh); paint(l.mesh, color, color.clone().offsetHSL(-0.05, 0, -0.12)); return l; };
    const main = make('float e = abs(vUv.x*2.-1.); float n = fbm(vec2(vUv.y*16.-uTime*13., vUv.x*3.)); float core = smoothstep(.42, .1, e+(n-.5)*.25); c = vec4(mix(mix(uColB, uColA, 1.-e), vec3(1.), core)*(1.1+3.4*core), (core+soft(1.-e,1.5)*(.35+.6*n))*uAmount);');
    const twists = [0, 1].map(() => make('float e = abs(vUv.x*2.-1.); c = vec4(uColA*2.2, smoothstep(1.,.2,e)*uAmount*.8);'));
    const flare = keep(swarm(shared, 70, 'float f = fract(uTime*(1.4+seed.z)+seed.w); vec3 d = dirOf(seed); p = uAt+d*f*(.4+1.1*seed.y); along = d; s = .03+.02*seed.x; stretch = 6.; a = 1.-f;', streak, { seed: s.seed }));
    const ball = keep(swarm(shared, 2, 's = uScale*(1.+.12*sin(uTime*31.+id*5.)); a = 1.;', spark(), { seed: 'ball' }));
    for (const m of [flare, ball]) paint(m, '#ffffff', color);
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.18, 0.4), grow = smoothstep(0.1, 0.32, t), from = s.on.actor ? s.on.actor.anchor('hand', hand) : hand.copy(s.on.chest);
      const f = (s.on.yaw * Math.PI) / 180;
      if (s.towards) tip.copy(s.towards.chest); else tip.set(from.x + Math.sin(f) * 9, from.y + 0.2, from.z + Math.cos(f) * 9);
      a.subVectors(tip, from); const length = a.length(); b.set(-a.z, 0, a.x).normalize();
      main.set((u, p) => { p.lerpVectors(from, tip, u * grow); }, u => 0.42 * k * (0.35 + 0.65 * smoothstep(0, 0.12, u)) * (1 + 0.1 * Math.sin(t * 40)));
      twists.forEach((l, i) => l.set((u, p) => { const g = u * length * 2.4 - t * 15 + i * Math.PI, w = 0.24 * k * smoothstep(0, 0.1, u); p.lerpVectors(from, tip, u * grow); p.x += b.x * Math.cos(g) * w; p.z += b.z * Math.cos(g) * w; p.y += Math.sin(g) * w; }, () => 0.05));
      for (const l of [main, ...twists]) amount(l.mesh, k);
      put(flare, tip); amount(flare, grow >= 1 ? k : 0);
      put(ball, from); ball.material.uniforms.uScale.value = 0.75 * k; amount(ball, k);
      if (grow >= 1 && s.towards?.actor && Math.floor(t * 8) !== Math.floor((t - 0.02) * 8)) s.towards.actor.flash(`#${color.getHexString()}`, 0.6, 0.2);
      out.tremor += 0.35 * k;
      lit(out, a.lerpVectors(from, tip, 0.5), color, 4 * k, 8);
    } };
  },

  portal(s, { shared, camera, keep }) {
    const color = vivid(s.color), life = 6, h = clamp(s.on.height * 1.5, 2.1, 4.2), at = s.on.at.clone();
    if (s.on.actor) { at.z -= s.on.girth + 1; at.x += 0.35; }
    at.y = s.world.ground(at.x, at.z) + h * 0.53;
    const door = keep(sheet(shared, h * 0.86, h, `vec2 q = (vUv-.5)*2.2; float r = length(q); float ang = (1.-r)*5.+uTime*1.5; mat2 m = mat2(cos(ang),-sin(ang),sin(ang),cos(ang)); vec2 w = m*q; float n = fbm(w*2.6+3.), n2 = fbm(w*6.-uTime*.4); float edge = .84+.05*(n2-.5)*2.; float inside = 1.-smoothstep(edge-.03, edge, r); float rim = exp(-abs(r-edge)*13.);
      vec3 deep = mix(uColB*.12, uColB*.95, smoothstep(.35,.75,n)); deep += uColA*pow(n2, 3.)*2.4*smoothstep(0.,.8,r); deep += vec3(1.)*smoothstep(.0,1.,pow(clamp(1.-r*2.2,0.,1.), 2.))*1.6; float star = step(.985, hash12(floor(w*24.)))*(1.-smoothstep(.2,.8,r)); c = vec4(deep+star*1.5+mix(uColA, vec3(1.), .4)*rim*3.2, clamp(max(inside, rim*1.2), 0., 1.)*uAmount);`, { additive: false, order: 17 }));
    paint(door, color, color.clone().offsetHSL(0.09, 0, -0.2));
    const halo = keep(sheet(shared, h * 2, h * 2.2, 'float d = length(vUv-.5)*2.; c = vec4(uColA, pow(clamp(1.-d,0.,1.), 2.)*.6*uAmount);', { order: 16 }));
    paint(halo, color, color);
    const pull = keep(swarm(shared, 90, 'float f = fract(uTime*(.3+.35*seed.z)+seed.w); float g = seed.x*6.2832+f*5.; float k = uScale*(1.5-1.4*f); p = uAt+vec3(cos(g)*k*.86, sin(g)*k, .1+.5*(1.-f)*seed.y); s = .025+.03*seed.y; a = smoothstep(0.,.2,f)*(1.-smoothstep(.85,1.,f));', spark(), { seed: s.seed }));
    paint(pull, '#ffffff', color);
    pull.material.uniforms.uScale.value = h * 0.5;
    put(pull, at);
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.8, 0.6), back = 1 + 0.12 * Math.sin(clamp(t / 0.8, 0, 1) * Math.PI);
      for (const m of [door, halo]) { m.position.copy(at); m.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z) * 0.6; }
      halo.position.z -= 0.06;
      door.scale.set(k * back, Math.max(0.02, Math.min(1, k * 1.6)) * back, 1);
      amount(door, smoothstep(0, 0.2, k)); amount(halo, k * (0.85 + 0.15 * Math.sin(t * 5))); amount(pull, k);
      out.tremor += 0.18 * (1 - smoothstep(0, 1.2, t));
      lit(out, a.copy(at).setZ(at.z + 0.7), color, 3.2 * k, 7);
    } };
  },

  'magic-circle'(s, { shared, keep }) {
    const color = vivid(s.color), life = 5.5, r = clamp(s.on.girth * 2.6 + 0.6, 1.5, 4), at = s.on.at.clone();
    const disc = keep(flat(sheet(shared, r * 2, r * 2, `vec2 q = (vUv-.5)*2.; float d = length(q); float g = atan(q.y, q.x); float w = .012; float ink = 0.;
      ink += smoothstep(w,0.,abs(d-.96)-.004)+smoothstep(w,0.,abs(d-.76)-.002)+smoothstep(w,0.,abs(d-.9)-.0015)+smoothstep(w,0.,abs(d-.36)-.002);
      float t = uTime*.35; for (int i = 0; i < 2; i++){ float o = float(i)*1.0472; for (int j = 0; j < 3; j++){ float p0 = o+t+float(j)*2.0944, p1 = p0+2.0944; ink += smoothstep(w, 0., seg(q, vec2(cos(p0),sin(p0))*.76, vec2(cos(p1),sin(p1))*.76)-.003); } }
      float n = 18.; float s1 = (g-uTime*.22)/6.2832*n; float cell = floor(s1); vec2 u = vec2((fract(s1)-.5)*2.*1.25, (d-.83)/.062); if (abs(d-.83) < .066) ink += smoothstep(.2,.02,glyph(u*vec2(.9,1.), mod(cell+n*8., n)));
      float n3 = 6.; float s3 = (g+uTime*.5)/6.2832*n3; vec2 u3 = vec2((fract(s3)-.5)*2.*1.9, (d-.5)/.1); if (abs(d-.5) < .11) ink += smoothstep(.17,.02,glyph(u3, floor(mod(s3+60., n3))+31.));
      float draw = smoothstep(uLife*1.3, uLife*1.3-.15, fract(g/6.2832+.5)); float glow = pow(clamp(1.-d,0.,1.), 1.3)*.3+exp(-abs(d-.96)*18.)*.35; c = vec4(mix(uColA, vec3(1.), clamp(ink,0.,1.)*.45)*(1.+1.6*ink), clamp(ink*draw+glow*draw, 0., 1.)*uAmount);`), at, 0.055));
    disc.material.fragmentShader = disc.material.fragmentShader.replace('void main(){', `${GLYPH}void main(){`);
    const wall = keep(tubeOf(shared, r * 0.96, r * 1.02, s.on.height * 0.85, 'float a = vUv.x*6.2832; float n = fbm3(vec3(cos(a)*3., sin(a)*3., uTime*.5)); float ray = smoothstep(.35,.8,n); vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))); float face = smoothstep(0., .75, abs(dot(N, normalize(cameraPosition-vWorld)))); c = vec4(uColA*1.2, soft(1.-vUv.y, 2.2)*(.12+.5*ray)*face*uAmount);'));
    const motes = keep(swarm(shared, 70, 'float f = fract(uTime*(.22+.3*seed.z)+seed.w); float g = seed.x*6.2832; float k = uScale*sqrt(seed.y); p = uAt+vec3(cos(g)*k, f*2.6, sin(g)*k); s = .02+.03*seed.y; a = (1.-f)*smoothstep(0.,.1,f);', spark(), { seed: s.seed }));
    motes.material.uniforms.uScale.value = r;
    put(motes, at);
    wall.position.copy(at);
    for (const m of [disc, wall, motes]) paint(m, color, color.clone().offsetHSL(0.05, 0, -0.1));
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.5, 0.8);
      amount(disc, k * (1 + 0.12 * Math.sin(t * 6)), clamp(t / 1.1, 0, 1)); amount(wall, k * smoothstep(0.7, 1.5, t)); amount(motes, k * smoothstep(0.5, 1.2, t));
      lit(out, at, color, 2.6 * k, 5.5, 0.35);
    } };
  },

  fire(s, { shared, keep }) {
    const life = 5, r = Math.max(0.55, s.on.girth * 1.5), at = s.on.at.clone();
    const flames = keep(swarm(shared, 64, `float f = fract(uTime*(.75+.5*seed.z)+seed.w); float g = seed.x*6.2832+sin(uTime*.6+seed.w*9.)*.25; float k = uScale*(.72+.45*seed.y)*(1.-f*.28); p = uAt+vec3(cos(g)*k, .12+f*(.7+.9*seed.z), sin(g)*k); s = (.5+.35*seed.y)*(1.-f*.62); stretch = 1.7; spin = (seed.x-.5)*.3; a = smoothstep(0.,.12,f)*(1.-smoothstep(.55,1.,f));`,
      'void main(){ vec2 q = (vUv-.5)*2.; float n = fbm(vec2(q.x*1.6+vSeed.x*30., q.y*1.3-uTime*2.4+vSeed.y*30.)); q.x += (n-.5)*.8*(q.y*.5+.6); float w = (.62-.42*q.y)*smoothstep(1.,.5,q.y)*smoothstep(-1.,-.55,q.y); float m = smoothstep(w, w*.25, abs(q.x)); float hot = smoothstep(w*.6, 0., abs(q.x))*(1.-vUv.y); oColor = vec4(mix(uColB, uColA, clamp(1.15-vUv.y+hot*.5,0.,1.))*(1.1+2.2*hot), m*vA*uAmount*.8); }', { seed: s.seed }));
    const embers = keep(swarm(shared, 60, 'float f = fract(uTime*(.35+.4*seed.z)+seed.w); float g = seed.x*6.2832+f*2.; p = uAt+vec3(cos(g)*uScale, f*3.2, sin(g)*uScale)+vec3(sin(uTime*2.+seed.y*20.)*.2*f, 0., 0.); s = .02+.02*seed.y; a = 1.-f;', spark(), { seed: `${s.seed}e` }));
    const pool = keep(flat(sheet(shared, r * 5, r * 5, 'float d = length(vUv-.5)*2.; c = vec4(uColA, pow(clamp(1.-d,0.,1.),1.8)*.6*uAmount);'), at, 0.05));
    paint(flames, '#ffc04a', '#ff4a12'); paint(embers, '#ffd27a', '#ff5a1a'); paint(pool, '#ff7a2a', '#ff4a12');
    for (const m of [flames, embers]) { m.material.uniforms.uScale.value = r; put(m, at); }
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.35, 0.9);
      amount(flames, k); amount(embers, k); amount(pool, k * (0.85 + 0.15 * Math.sin(t * 13)));
      lit(out, at, '#ff9440', (3 + 0.6 * Math.sin(t * 17) * Math.sin(t * 7)) * k, 7, 0.8);
    } };
  },

  shockwave(s, { shared, camera, keep }) {
    const at = s.on.at.clone(), color = vivid(s.color, 0.75);
    const ring = keep(flat(sheet(shared, 1, 1, 'vec2 q = vUv-.5; float d = length(q)*2.; float n = fbm(q*9.); c = vec4(mix(uColB, uColA, d)*1.7, smoothstep(.55,.93,d+.1*(n-.5))*(1.-smoothstep(.95,1.,d))*uAmount);'), at, 0.1));
    const air = keep(sheet(shared, 1, 1, 'float d = length(vUv-.5)*2.; c = vec4(uColA*1.3, (smoothstep(.86,.97,d)*(1.-smoothstep(.97,1.,d))+.1*smoothstep(.5,1.,d)*(1.-smoothstep(.97,1.,d)))*uAmount);', { order: 23 }));
    const dust = keep(swarm(shared, 40, 'float f = uLife; float g = seed.x*6.2832; float k = (1.-exp(-f*4.))*(3.+2.2*seed.y); p = uAt+vec3(cos(g)*k, .12+f*.7*seed.z, sin(g)*k); s = .35+f*1.5*seed.w; spin = seed.y*6.; a = smoothstep(0.,.08,f)*(1.-f)*.5;', puff(false), { additive: false, seed: s.seed }));
    paint(ring, '#ffffff', color); paint(air, '#ffffff', color); paint(dust, '#d9cdb8', '#8f8474');
    put(dust, at);
    return { life: 1.5, update(t, k, _dt, out) {
      const grow = 1 - Math.exp(-k * 4.2);
      ring.scale.setScalar(1 + grow * 12); amount(ring, 1 - smoothstep(0.1, 0.75, k));
      air.position.copy(s.on.chest); air.quaternion.copy(camera.quaternion); air.scale.setScalar(0.5 + grow * 7); amount(air, (1 - smoothstep(0, 0.45, k)) * 0.8);
      amount(dust, 1, k);
      out.tremor += 0.95 * (1 - smoothstep(0, 1, t));
      out.flash = Math.max(out.flash, 0.22 * (1 - smoothstep(0, 0.2, t)));
      out.flashColor.set('#ffffff');
      lit(out, s.on.chest, color, 3 * (1 - smoothstep(0, 0.5, t)), 8);
    } };
  },

  'light-rays'(s, { shared, keep }) {
    const life = 7, room = s.world.room, at = s.on.at.clone(), h = room ? room.over(at.x, at.z) - at.y : 9, r = Math.max(1, s.on.girth * 2.2);
    const cone = (k: number, power: number): Mesh => {
      const m = keep(tubeOf(shared, r * k, r * k * 0.42, h, `float a = vUv.x*6.2832; float n = fbm3(vec3(cos(a)*1.8+${k.toFixed(1)}, sin(a)*1.8, uTime*.12)); float ray = smoothstep(.3,.75,n); vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))); float face = smoothstep(0., .8, abs(dot(N, normalize(cameraPosition-vWorld)))); c = vec4(mix(uColA, uColB, vUv.y), smoothstep(0.,.18,vUv.y)*(1.-smoothstep(.72,1.,vUv.y)*.7)*(.1+.42*ray)*face*uAmount*${power.toFixed(2)});`));
      m.position.copy(at);
      paint(m, '#ffe9b0', '#fff8e4');
      return m;
    };
    const cones = [cone(1, 0.8), cone(0.6, 0.9), cone(1.5, 0.4)];
    const pool = keep(flat(sheet(shared, r * 3.4, r * 3.4, 'float d = length(vUv-.5)*2.; c = vec4(uColA, smoothstep(1.,.1,d)*.55*uAmount);'), at, 0.05));
    const motes = keep(swarm(shared, 90, 'float f = fract(uTime*(.05+.06*seed.z)+seed.w); float g = seed.x*6.2832+uTime*.1; float k = uScale*sqrt(seed.y)*.9; p = uAt+vec3(cos(g)*k, (1.-f)*5., sin(g)*k); s = .015+.025*seed.z; a = smoothstep(0.,.2,f)*(1.-smoothstep(.8,1.,f))*(.6+.4*sin(uTime*2.+seed.w*40.));', spark(), { seed: s.seed }));
    paint(pool, '#ffe6a8', '#ffe6a8'); paint(motes, '#fffbe8', '#ffdf9a');
    motes.material.uniforms.uScale.value = r;
    put(motes, at);
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 1.2, 1.4);
      for (const m of cones) amount(m, k);
      amount(pool, k); amount(motes, k);
      lit(out, at, '#ffe2a0', 3 * k, 6, Math.min(h - 0.3, s.on.height + 1.3));
    } };
  },

  // Thick behind whoever stands in it, thin in front: they are still the picture.
  smoke(s, { shared, keep }) {
    const life = 4, at = s.on.at.clone();
    const cloud = keep(swarm(shared, 38, 'float f = clamp(uLife*1.15-seed.w*.15, 0., 1.); float g = seed.x*6.2832; float k = (1.-exp(-f*3.))*uScale*(.4+.9*seed.y); p = uAt+vec3(cos(g)*k, .25+seed.z*uScale*1.1+f*.9, sin(g)*k*.8); s = uScale*(.7+.6*seed.y)*(.35+.9*f); spin = seed.x*6.28+f*(seed.y-.5); vec2 out1 = cameraPosition.xz-uAt.xz; float near1 = dot(p.xz-uAt.xz, out1/max(.01, length(out1)))/uScale; a = smoothstep(0.,.07,f)*(1.-smoothstep(.45,1.,f))*mix(.9, .16, smoothstep(-.12, .3, near1));', puff(false), { additive: false, seed: s.seed, order: 21 }));
    const sky = shared.uSkyCol.value as Color;
    paint(cloud, new Color('#e8e4de').lerp(sky, 0.35), new Color('#8d8a90').lerp(sky, 0.45));
    cloud.material.uniforms.uScale.value = Math.max(0.9, s.on.height * 0.75);
    put(cloud, at);
    return { life, update(_t, k) { amount(cloud, 1, k); } };
  },

  sparkle(s, { shared, keep }) {
    const life = 3, color = vivid(s.color, 0.75);
    const stars = keep(swarm(shared, 60, `float t0 = seed.w*.7; float f = clamp((uLife-t0)/.3, 0., 1.); vec3 d = dirOf(vec4(seed.x, seed.y, 0., 0.)); p = uAt+d*vec3(uScale*.8, uScale*1.15, uScale*.6)*(.6+.55*seed.z)+vec3(0., f*.25, 0.); s = (.09+.2*seed.z)*sin(f*3.1416); a = step(.001,f)*step(f,.999);`,
      'void main(){ vec2 q = abs(vUv-.5)*2.; float star = pow(clamp(1.-q.x,0.,1.), 10.)*pow(clamp(1.-q.y,0.,1.), 1.4)+pow(clamp(1.-q.y,0.,1.), 10.)*pow(clamp(1.-q.x,0.,1.), 1.4); float g = pow(clamp(1.-length(q),0.,1.), 3.); oColor = vec4(mix(uColB, uColA, star)*(1.6+2.*g), clamp(star+g*.6,0.,1.)*vA*uAmount); }', { seed: s.seed }));
    paint(stars, '#ffffff', color.lerp(new Color('#ffe08a'), 0.5));
    stars.material.uniforms.uScale.value = Math.max(0.35, s.on.height * 0.55);
    return { life, update(t, k, _dt, out) {
      put(stars, a.copy(s.on.actor?.anchor('chest', a) ?? s.on.chest)); amount(stars, 1, k);
      lit(out, s.on.chest, '#ffe8b0', 1.2 * envelope(t, life, 0.3, 1), 4);
    } };
  },

  runes(s, { shared, keep }) {
    const color = vivid(s.color), life = 6;
    const letters = keep(swarm(shared, 30, `float n = floor(id*30.+.5); float lane = mod(n, 2.); float g = floor(n/2.)/15.*6.2832+uTime*(lane < .5 ? .55 : -.4); float k = uScale*(lane < .5 ? 1. : 1.32); p = uAt+vec3(cos(g)*k, (lane < .5 ? .52 : .86)*uScale*1.5+.09*sin(uTime*1.7+n), sin(g)*k); s = .2+.07*seed.x; a = .75+.25*sin(uTime*3.+n*2.);`,
      `${GLYPH}void main(){ vec2 q = (vUv-.5)*2.4; float d = glyph(q, floor(vSeed.x*97.)); float ink = smoothstep(.13,.05,d); oColor = vec4(mix(uColA, vec3(1.), ink*.5)*(1.+2.*ink), clamp(ink+exp(-d*6.)*.45, 0., 1.)*vA*uAmount*smoothstep(1.2,.95,length(q))); }`, { seed: s.seed }));
    paint(letters, color, color);
    letters.material.uniforms.uScale.value = Math.max(0.75, s.on.girth * 1.5 + 0.3, s.on.height * 0.45);
    return { life, update(t, _k, _dt, out) {
      const k = envelope(t, life, 0.7, 0.9), at = s.on.actor?.group.position ?? s.on.at;
      put(letters, at); amount(letters, k);
      lit(out, at, color, 1.8 * k, 5, s.on.height * 0.6);
    } };
  },

  'sword-rain'(s, { shared, keep }) {
    const life = 4, color = vivid(s.color, 0.7), at = s.on.at.clone();
    const swords = keep(swarm(shared, 34, `float t0 = seed.w*1.3; float t = uLife*${life.toFixed(1)}-t0; float f = clamp(t/.24, 0., 1.); float g = seed.x*6.2832; float k = .85+3.1*seed.y; p = uAt+vec3(cos(g)*k, mix(9., .82, f*f), sin(g)*k*.75-.4); along = vec3((seed.x-.5)*.3, -1., (seed.z-.5)*.2); p -= along*(1.-f)*1.; s = .3; stretch = 6.; a = step(0., t)*(1.-smoothstep(${(life - 1.3).toFixed(1)}, ${life.toFixed(1)}, uLife*${life.toFixed(1)}+seed.z*.4));`,
      'void main(){ float x = abs(vUv.x-.5)*2., y = vUv.y; float blade = smoothstep(.24*(1.-smoothstep(.86,1.,y)), .1*(1.-smoothstep(.86,1.,y)), x)*step(.24,y); float guard = smoothstep(.8,.7,x)*smoothstep(.022,.012,abs(y-.235)); float grip = smoothstep(.16,.09,x)*step(.05,y)*step(y,.24); float body = max(blade, max(guard, grip)); float ridge = smoothstep(.05,0.,x)*step(.24,y); float glow = exp(-x*3.2)*.35*smoothstep(0.,.2,y); oColor = vec4(mix(uColA, vec3(1.), body*.5)*(1.+1.4*body+1.5*ridge), clamp(body+glow,0.,1.)*vA*uAmount); }', { seed: s.seed }));
    paint(swords, color, color);
    put(swords, at);
    return { life, update(t, k, _dt, out) {
      amount(swords, 1, k);
      const hits = t > 0.24 && t < 1.7 ? 1 : 0;
      out.tremor += hits * 0.35 * (0.6 + 0.4 * Math.sin(t * 31));
      lit(out, at, color, 2.2 * envelope(t, life, 0.3, 1.2), 7, 0.6);
    } };
  },

  meteor(s, { shared, keep }) {
    const life = 3.4, flight = 1.15, r = rng(s.seed), side = r.chance(0.5) ? 1 : -1, near = s.on.actor !== null;
    const end = near ? s.on.at.clone().add(new Vector3(-side * 1.6, 0, -4.5)) : new Vector3(-side * 5, 0, -17);
    end.y = s.world.ground(end.x, end.z) + 0.4;
    const start = new Vector3(end.x + side * 16, end.y + 19, end.z - 9);
    const trail = new Ribbon(shared, 30, 'float e = abs(vUv.x*2.-1.); float n = fbm(vec2(vUv.x*4., vUv.y*7.+uTime*7.)); float k = 1.-vUv.y; float m = smoothstep(1., .1, e+n*.7*vUv.y)*pow(k, 1.3); c = vec4(mix(uColB, mix(uColA, vec3(1.), .5*k), k*(1.2-e))*(1.+3.*k*k), m*uAmount);');
    keep(trail.mesh);
    paint(trail.mesh, '#ffc45a', '#ff4a14');
    const head = keep(swarm(shared, 1, 's = uScale; a = 1.;', spark(), { seed: 'h' }));
    paint(head, '#fff6d8', '#ff8a30');
    let go: ((k: number) => void) | null = null;
    return { life, update(t, _k, _dt, out) {
      const f = clamp(t / flight, 0, 1), fall = (u: number, p: Vector3): Vector3 => p.lerpVectors(start, end, u * u * 0.4 + u * 0.6);
      if (f < 1) {
        trail.set((u, p) => { fall(Math.max(0, f - u * 0.42), p); }, u => (near ? 1.3 : 2.2) * (1 - u * 0.75));
        put(head, fall(f, a)); head.material.uniforms.uScale.value = near ? 2.4 : 4.2;
        lit(out, a, '#ffb060', near ? 3 * f : 0, 14);
      } else if (!go) go = blast(shared, keep, end, near ? 2 : 3.6, s.seed);
      amount(trail.mesh, f < 1 ? 1 : 0); amount(head, f < 1 ? 1 : 0);
      if (go) {
        const k = (t - flight) / (life - flight);
        go(k);
        out.flash = Math.max(out.flash, 0.6 * (1 - smoothstep(0, 0.16, k))); out.flashColor.set('#fff0d0');
        out.tremor += 1.1 * (1 - smoothstep(0, 0.65, k));
        lit(out, end, '#ff9a4a', 9 * (1 - smoothstep(0, 0.5, k)), 16, 1.5);
      } else out.tremor += f * f * 0.3;
    } };
  },

  shake(s, { shared, keep }) {
    const life = 1.9, room = s.world.room;
    const grit = keep(swarm(shared, 60, `float t = uLife*${life.toFixed(1)}-seed.w*.7; p = vec3((seed.x-.5)*8., uTop > .5 ? uTop-t*t*2.6 : uTop+sin(clamp(t*2.,0.,3.14))*.35*seed.z, (seed.y-.5)*6.); s = .02+.03*seed.z; spin = seed.x*6.+t*4.; a = step(0., t)*(1.-smoothstep(.9,1.4,t));`, 'void main(){ vec2 q = abs(vUv-.5)*2.; float m = 1.-smoothstep(.6,.9,max(q.x*1.2,q.y)); if (m < .02) discard; oColor = vec4(mix(uColA, uColB, vSeed.x), m*vA); }', { additive: false, seed: s.seed, uniforms: { uTop: { value: room ? Math.min(room.h, 4.5) : 0.1 } } }));
    paint(grit, '#b8aa92', '#6f6455');
    return { life, update(t, k, _dt, out) { amount(grit, 1, k); out.tremor += envelope(t, life, 0.08, 1); } };
  },

  flash() {
    return { life: 1, update(t, _k, _dt, out) { out.flash = Math.max(out.flash, 0.95 * (1 - smoothstep(0.03, 0.95, t))); out.flashColor.set('#ffffff'); } };
  },

  darkness(s, { shared, keep }) {
    const life = 7, at = s.on.at.clone();
    const tendrils = keep(swarm(shared, 54, 'float f = fract(uTime*(.1+.12*seed.z)+seed.w); float g = seed.x*6.2832; float k = uScale*(.8+1.6*seed.y); p = uAt+vec3(cos(g)*k, .1+f*1.9, sin(g)*k*.8-.3); s = .9+1.1*seed.z; spin = seed.x*6.+f*1.4; a = smoothstep(0.,.25,f)*(1.-smoothstep(.5,1.,f))*.7;', puff(false), { faint: true, additive: false, seed: s.seed, order: 21 }));
    paint(tendrils, '#2c2140', '#07050d');
    tendrils.material.uniforms.uScale.value = Math.max(1, s.on.girth * 2);
    put(tendrils, at);
    return { life, update(t, _k, _dt, out) { const k = envelope(t, life, 1.3, 1.4); amount(tendrils, k); out.dim = Math.max(out.dim, 0.74 * k); } };
  },
};

/** Plays any number of effects at once and adds up what they do to the picture. */
export class Effects {
  readonly group = new Group();
  readonly impact = noImpact();
  private readonly shared: WorldUniforms;
  private readonly camera: PerspectiveCamera;
  private running: { act: Playing; t: number; meshes: Mesh[] }[] = [];
  private readonly warmed = new Map<FxId, Group>();

  constructor(shared: WorldUniforms, camera: PerspectiveCamera) {
    this.shared = shared;
    this.camera = camera;
  }

  get busy(): boolean {
    return this.running.length > 0;
  }

  play(kind: FxId, show: Show): void {
    const meshes: Mesh[] = [];
    const act = EFFECTS[kind](show, { shared: this.shared, camera: this.camera, keep: mesh => { meshes.push(mesh); this.group.add(mesh); return mesh; } });
    // Nothing shows before its first frame.
    for (const m of meshes) (m.material as ShaderMaterial).uniforms.uAmount.value = 0;
    this.running.push({ act, t: 0, meshes });
    if (this.running.length > 5) this.end(0);
  }

  /** Builds the programs of some effects ahead of time, so that they do not make the picture stutter. */
  warm(kinds: Iterable<FxId>, show: Show, compile: (group: Group) => void): void {
    for (const kind of kinds) {
      if (this.warmed.has(kind)) continue;
      // Kept alive on purpose: throwing the materials away would free the programs too.
      const group = new Group();
      this.warmed.set(kind, group);
      EFFECTS[kind]({ ...show, on: { ...show.on, actor: null } }, { shared: this.shared, camera: this.camera, keep: mesh => { group.add(mesh); return mesh; } });
      compile(group);
    }
  }

  update(dt: number): Impact {
    const out = this.impact;
    out.tremor = out.flash = out.dim = out.light.power = 0;
    for (let i = this.running.length - 1; i >= 0; i--) {
      const r = this.running[i];
      r.t += dt;
      if (r.t >= r.act.life) this.end(i);
      else r.act.update(r.t, r.t / r.act.life, dt, out);
    }
    out.tremor = Math.min(1.2, out.tremor);
    return out;
  }

  private end(i: number): void {
    for (const m of this.running[i].meshes) dropMesh(m);
    this.running.splice(i, 1);
  }

  clear(): void {
    while (this.running.length) this.end(0);
  }
}
