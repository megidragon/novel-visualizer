/**
 * What falls, floats and blows. Everything lives in a box that travels with the camera, so a few hundred sprites fill any place.
 * What glows is painted over the picture instead of adding its light to it, or nobody would see it against a bright sky.
 */
import { Color, Mesh, Vector3, Vector4, type Camera, type Object3D } from 'three';
import type { WeatherId } from '@nv/core';
import type { ArtStyle } from '../gfx/styles.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import { dropMesh, swarm } from './sprites.ts';

interface Kind {
  count: number;
  /** Pixels that one of them takes at least: further away they would not be seen. */
  least?: number;
  /** Half size of the box: across, up, deep. */
  box: [number, number, number];
  /** Metres per second. */
  fall: number;
  drift: [number, number];
  size: [number, number];
  color: [string, string];
  /** Extra motion, on top of falling: may change p, s, a, spin, stretch, along. */
  motion?: string;
  shape: string;
  /** Too thin or too vague for the contours that paper styles draw around things in the air. */
  faint?: boolean;
  /** Can happen under a roof. */
  indoors?: boolean;
}

const SOFT = 'float d = length(vUv-.5)*2.; float m = smoothstep(1., .2, d);';
/** A little curved leaf seen from a changing angle. */
const FLAKE = (wide: number, notch = 0): string => `vec2 q = (vUv-.5)*2.; q.x /= ${wide.toFixed(2)}; q.x += q.y*q.y*.25; float w = sqrt(max(0., 1.-q.y*q.y))*(.65+.35*q.y); float m = 1.-smoothstep(w-.12, w, abs(q.x)); ${notch ? 'm *= smoothstep(.0,.14, length(q-vec2(0.,1.05))-.18);' : ''} float mid = smoothstep(.0,.12,abs(q.x));`;
const tumble = 'float w1 = seed.w*6.28, w2 = 1.2+seed.z*1.6; p.x += sin(uTime*w2+w1)*.45; p.z += cos(uTime*w2*.8+w1)*.35; spin = uTime*(seed.x-.5)*5.+w1; stretch = .35+.65*abs(cos(uTime*w2*1.3+w1));';

/** What is pale cannot be seen on pale paper, so there it takes some ink. At night the paper is dark. */
const INKED = (much: string): string => `c.rgb = mix(c.rgb, uPrint.rgb, uPrint.a*(1.-uNight)*${much});`;
const DROP = `float e = min(1., 1.7-abs(vUv.x*2.-1.)*1.7); c = vec4(mix(uColA,uColB,vSeed.x)*mix(1.2,uStreak.y,uNight), e*smoothstep(0.,.5,vUv.y)*vA); ${INKED('.85')} c.a *= 1.+uPrint.a*.35;`;
/** Drops drawn as strokes: x opacity, y brightness at night, z width, w how many of them. */
const STREAK = 'along = vec3(-uDrift.x, uFall, -uDrift.y); s *= uStreak.z; stretch = 1./uStreak.z; a *= uStreak.x*step(h1(seed.y*91.+seed.x), uStreak.w)*smoothstep(1., 2.8, distance(p, cameraPosition)/sqrt(uStreak.z));';

const KINDS: Partial<Record<WeatherId, Kind>> = {
  rain: { count: 3600, least: 1.7, faint: true, box: [13, 7, 13], fall: 15, drift: [1.6, 0.4], size: [0.021, 0.016], color: ['#cfe2f2', '#a9c6de'], motion: `${STREAK} stretch *= 34.+seed.z*16.; a *= .7;`, shape: DROP },
  storm: { count: 5200, least: 1.8, faint: true, box: [13, 7, 13], fall: 19, drift: [6, 1], size: [0.023, 0.018], color: ['#c2d3e2', '#8fa8be'], motion: `${STREAK} stretch *= 40.+seed.z*20.; a *= .74;`, shape: DROP },
  snow: { count: 3200, least: 2.6, box: [11, 6, 11], fall: 0.95, drift: [0.35, 0.1], size: [0.045, 0.075], color: ['#ffffff', '#e4eefb'], motion: 'p.x += sin(uTime*(.6+seed.z)+seed.w*6.28)*.4; p.z += cos(uTime*(.5+seed.x)+seed.w*6.28)*.35;', shape: `${SOFT} c = vec4(mix(uColA,uColB,vSeed.x)*mix(1.25,.85,uNight), smoothstep(.1,.7,m)*vA); ${INKED('smoothstep(.75,.2,m)*.6')}` },
  blizzard: { count: 5200, least: 2.2, faint: true, box: [12, 6, 12], fall: 2.6, drift: [9, 1.6], size: [0.04, 0.075], color: ['#ffffff', '#dfeaf6'], motion: 'p.y += sin(uTime*2.+seed.w*6.28)*.35; along = vec3(-uDrift.x, uFall, -uDrift.y); stretch = 2.6;', shape: `${SOFT} c = vec4(mix(uColA,uColB,vSeed.x)*mix(1.2,.8,uNight), smoothstep(.1,.8,m)*vA*.9); ${INKED('.55')}` },
  petals: { count: 950, least: 4.2, box: [9, 5, 9], fall: 0.62, drift: [0.85, 0.2], size: [0.1, 0.08], color: ['#ffd3de', '#f49ab4'], motion: tumble, shape: `${FLAKE(0.72, 1)} c = vec4(mix(uColA,uColB,vSeed.x*.7+.3*vUv.y)*mix(1.1,.55,uNight), m*vA);`, indoors: true },
  leaves: { count: 620, least: 4.6, box: [9, 5, 9], fall: 0.8, drift: [1.2, 0.3], size: [0.145, 0.11], color: ['#d9822b', '#a8391e'], motion: tumble, shape: `${FLAKE(0.55)} c = vec4(mix(uColA,uColB,vSeed.x)*mix(.6,1.,mid)*mix(1.05,.45,uNight), m*vA);`, indoors: true },
  feathers: { count: 320, least: 5, box: [8, 5, 8], fall: 0.4, drift: [0.3, 0.1], size: [0.2, 0.15], color: ['#ffffff', '#dfe4ee'], motion: tumble, shape: `${FLAKE(0.34)} c = vec4(mix(uColA,uColB,vSeed.x)*mix(.72,1.,mid)*mix(1.1,.7,uNight), m*vA); ${INKED('.4')}`, indoors: true },
  embers: { count: 1000, least: 2.6, box: [8, 5, 8], fall: -0.9, drift: [0.3, 0], size: [0.036, 0.024], color: ['#ffb347', '#ff5a1f'], motion: 'p.x += sin(uTime*(1.+seed.z*2.)+seed.w*6.28)*.35; a *= .5+.5*sin(uTime*(5.+seed.x*9.)+seed.w*40.);', shape: `${SOFT} c = vec4(mix(uColA,uColB,vSeed.x)*(1.6+2.*m), m*vA);`, indoors: true },
  ash: { count: 1500, least: 2.8, box: [10, 6, 10], fall: 0.42, drift: [0.4, 0.1], size: [0.045, 0.032], color: ['#8f8a86', '#4c4846'], motion: tumble, shape: `${FLAKE(0.9)} c = vec4(mix(uColA,uColB,vSeed.x)*mix(1.,.6,uNight), m*vA*.9);`, indoors: true },
  fireflies: { count: 300, least: 5, box: [8, 1.8, 8], fall: 0, drift: [0, 0], size: [0.1, 0.06], color: ['#d8ff7a', '#8dff5a'], motion: 'float f = uTime*.35+seed.w*20.; p += vec3(sin(f+seed.x*9.)*.9, sin(f*1.7+seed.y*9.)*.45, cos(f*.9+seed.z*9.)*.9); a *= smoothstep(.1,.8,sin(uTime*(1.1+seed.x)+seed.w*30.)*.5+.5);', shape: 'float d = length(vUv-.5)*2.; float g = pow(clamp(1.-d,0.,1.), 2.2); c = vec4(mix(uColB,uColA,g)*(.7+3.*smoothstep(.72,.95,1.-d)), g*vA);' + INKED('.4*g'), indoors: true },
  dust: { count: 900, least: 1.6, faint: true, box: [7, 3.5, 7], fall: 0.03, drift: [0.05, 0.02], size: [0.02, 0.018], color: ['#fff1cf', '#e8d3a0'], motion: 'p += vec3(sin(uTime*.3+seed.w*20.), sin(uTime*.23+seed.x*20.), cos(uTime*.27+seed.y*20.))*.3; a *= .35+.35*sin(uTime*(.7+seed.z)+seed.w*30.);', shape: `${SOFT} c = vec4(uColA*1.2, m*vA*.8); ${INKED('.4')}`, indoors: true },
  sandstorm: { count: 4200, least: 2, faint: true, box: [12, 5, 12], fall: 0.5, drift: [13, 1.4], size: [0.038, 0.06], color: ['#e2b877', '#b98a4c'], motion: 'p.y += sin(uTime*2.4+seed.w*6.28)*.4; along = vec3(-uDrift.x, uFall, -uDrift.y); stretch = 5.; a *= .55;', shape: `${SOFT} c = vec4(mix(uColA,uColB,vSeed.x)*mix(1.,.5,uNight), m*vA);` },
  spores: { count: 800, least: 3.4, box: [8, 3.5, 8], fall: -0.12, drift: [0.1, 0.05], size: [0.06, 0.06], color: ['#a8ffe0', '#6ad0ff'], motion: 'p += vec3(sin(uTime*.4+seed.w*20.), sin(uTime*.5+seed.x*20.)*.6, cos(uTime*.35+seed.y*20.))*.4; a *= .55+.4*sin(uTime*(.8+seed.z)+seed.w*30.);', shape: 'float d = length(vUv-.5)*2.; float g = pow(clamp(1.-d,0.,1.), 1.8); c = vec4(mix(uColB,uColA,vSeed.x)*(.8+1.6*g), g*vA*.9);' + INKED('.4*g'), indoors: true },
  bubbles: { count: 240, least: 6, box: [8, 4, 8], fall: -0.45, drift: [0.1, 0.05], size: [0.1, 0.2], color: ['#d8f4ff', '#ffd6f4'], motion: 'p.x += sin(uTime*(.8+seed.z)+seed.w*6.28)*.25;', shape: 'vec2 q = (vUv-.5)*2.; float d = length(q); float rim = smoothstep(.72,.95,d)*(1.-smoothstep(.95,1.,d)); float hi = smoothstep(.2,.05,length(q-vec2(-.4,.42))); vec3 film = mix(uColA,uColB,.5+.5*sin(q.x*3.+q.y*4.+vSeed.x*9.)); c = vec4(film*(.6+hi*2.), (rim*.75+hi*.9+.07*(1.-smoothstep(.95,1.,d)))*vA);' + INKED('.7*rim'), indoors: true },
  sparkles: { count: 520, least: 6, box: [8, 4, 8], fall: 0.12, drift: [0.05, 0], size: [0.12, 0.15], color: ['#fff3c4', '#ffd0f0'], motion: 'a *= pow(max(0., sin(uTime*(1.2+seed.z*2.)+seed.w*30.)), 5.); spin = seed.x*.6-.3;', shape: 'vec2 q = abs(vUv-.5)*2.; float star = pow(clamp(1.-q.x,0.,1.), 9.)*pow(clamp(1.-q.y,0.,1.), 1.6)+pow(clamp(1.-q.y,0.,1.), 9.)*pow(clamp(1.-q.x,0.,1.), 1.6); c = vec4(mix(uColA,uColB,vSeed.x)*2.2, clamp(star,0.,1.)*vA);' + INKED('.75'), indoors: true },
  fog: { count: 34, faint: true, box: [15, 1.4, 12], fall: 0, drift: [0.35, 0.05], size: [5.5, 4], color: ['#ffffff', '#ffffff'], motion: 'p.y -= .9; stretch = .42; a *= .16;', shape: 'float d = length(vUv-.5)*2.; float n = fbm(vUv*3.+vSeed.xy*20.+uTime*.03); float m = smoothstep(1.,.1,d)*smoothstep(.25,.7,n); c = vec4(uMistCol, m*vA);' },
};
KINDS.mist = { ...KINDS.fog!, count: 22, motion: 'p.y -= 1.; stretch = .3; a *= .13;' };

/** Whatever brushes the lens would steal the scene. */
const NEAR = 'a *= 1.-smoothstep(.03, .07, s/max(.05, distance(p, cameraPosition)));';

/** Rings that the rain draws on the ground. */
const SPLASH = 'float cell = floor(uTime*1.7+seed.w); float age = fract(uTime*1.7+seed.w); vec2 r = vec2(h1(seed.x*91.+cell), h1(seed.y*57.+cell*1.3))*2.-1.; p = vec3(uAt.x+r.x*9., uAt.y+.05, uAt.z+r.y*8.); s = .05+age*.2; stretch = .34; a = (1.-age)*.55;';

export class Weather {
  private readonly shared: WorldUniforms;
  private readonly parent: Object3D;
  private readonly center = new Vector3();
  private readonly dir = new Vector3();
  private readonly mist = new Color('#dfe6ea');
  private meshes: { mesh: Mesh; kind: Kind; splash?: boolean }[] = [];
  /** Sky lights up by itself during storms: 0..1. */
  flash = 0;
  private storm = false;
  private nextBolt = 2;
  private readonly streak = { value: new Vector4(1, 0.55, 1, 1) };
  /** The ink of the style, and how much of it the air takes. */
  private readonly print = { value: new Vector4(0, 0, 0, 0) };
  wind = 0.25;

  constructor(shared: WorldUniforms, parent: Object3D) {
    this.shared = shared;
    this.parent = parent;
  }

  /** On paper, whatever falls is made of ink. */
  paint({ pigment = 0, ink, rain: [wide, share] = [1, 1] }: Pick<ArtStyle, 'pigment' | 'ink' | 'rain'>): void {
    const { r, g, b } = new Color(ink);
    this.print.value.set(r, g, b, Math.min(1, Math.max(0, (pigment - 0.45) * 2.5)));
    this.streak.value.set(1 - pigment * 0.2, 0.55 + pigment * 0.6, wide, share);
  }

  set(kinds: readonly WeatherId[], inside: boolean, ground = 0): void {
    this.clear();
    this.storm = kinds.includes('storm');
    this.wind = Math.max(0.22, ...kinds.map(k => ({ storm: 1, blizzard: 1.2, sandstorm: 1.2, leaves: 0.6, petals: 0.45, rain: 0.4 } as Partial<Record<WeatherId, number>>)[k] ?? 0));
    if (inside) this.wind *= 0.25;
    for (const id of kinds) {
      const kind = KINDS[id];
      if (!kind || (inside && !kind.indoors)) continue;
      const box = inside ? kind.box.map((b, i) => Math.min(b, [4.5, 1.7, 4][i])) : kind.box;
      const mesh = swarm(this.shared, Math.round(kind.count * (inside ? 0.45 : 1)), `
        vec3 b = uBox*2.; vec3 q = vec3(seed.x, seed.y, h1(seed.z*17.+seed.x*3.))*b; q += vec3(uDrift.x, -uFall, uDrift.y)*uTime*(.75+.5*seed.z); p = uAt+mod(q-uAt+b*.5+1000.*b, b)-b*.5;
        s = uSize.x+(uSize.y-uSize.x)*seed.w; vec3 e = abs(p-uAt)/uBox; a = 1.-smoothstep(.72, 1., max(e.x, max(e.y, e.z)));
        ${kind.motion ?? ''} a *= smoothstep(uFloor-.02, uFloor+.12, p.y); ${kind.faint ? '' : NEAR}`,
      `uniform float uNight; void main(){ vec4 c = vec4(0.); ${kind.shape} if (c.a < .004) discard; oColor = c; }`, {
        additive: false, faint: kind.faint, seed: id, least: kind.least,
        uniforms: { uBox: { value: new Vector3(...box) }, uDrift: { value: { isVector2: true, x: kind.drift[0] * (inside ? 0.2 : 1), y: kind.drift[1] * (inside ? 0.2 : 1) } }, uFall: { value: kind.fall }, uSize: { value: { isVector2: true, x: kind.size[0], y: kind.size[1] } }, uFloor: { value: ground }, uMistCol: { value: this.mist }, uStreak: this.streak, uPrint: this.print },
      });
      mesh.material.uniforms.uColA.value.set(kind.color[0]);
      mesh.material.uniforms.uColB.value.set(kind.color[1]);
      this.meshes.push({ mesh, kind });
      this.parent.add(mesh);
      if (id === 'rain' || id === 'storm') {
        const rings = swarm(this.shared, id === 'storm' ? 620 : 420, SPLASH, 'uniform float uNight; void main(){ float d = length(vUv-.5)*2.; float r = smoothstep(.62,.8,d)*(1.-smoothstep(.85,1.,d)); if (r < .01) discard; oColor = vec4(vec3(.82,.9,.96)*mix(1.,.5,uNight), r*vA); }', { additive: false, faint: true, seed: 'splash', order: 19 });
        this.meshes.push({ mesh: rings, kind, splash: true });
        this.parent.add(rings);
      }
    }
  }

  update(dt: number, camera: Camera, ground: number, inside: boolean): void {
    camera.getWorldDirection(this.dir);
    this.mist.copy(this.shared.uSkyLow.value as Color).lerp(this.shared.uSkyCol.value as Color, 0.3);
    for (const { mesh, kind, splash } of this.meshes) {
      const at = (mesh.material as unknown as { uniforms: { uAt: { value: Vector3 } } }).uniforms.uAt.value;
      if (inside) this.center.set(0, 1.6, 0);
      else this.center.copy(camera.position).addScaledVector(this.dir, kind.box[2] * 0.62);
      if (splash) at.set(this.center.x, ground, this.center.z);
      else { at.copy(this.center); at.y = Math.max(this.center.y, ground + kind.box[1] * 0.55); }
    }
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (this.storm) { this.nextBolt -= dt; if (this.nextBolt <= 0) { this.flash = 0.55 + Math.random() * 0.45; this.nextBolt = Math.random() < 0.35 ? 0.16 : 3 + Math.random() * 7; } }
  }

  clear(): void {
    for (const { mesh } of this.meshes) dropMesh(mesh);
    this.meshes = [];
    this.flash = 0;
  }
}
