/** Time of day and mood: every light, sky and fog value of a scene. */
import { Color, type ShaderMaterial, Vector3, Vector4 } from 'three';
import type { MoodId, TimeId, WeatherId } from '@nv/core';
import type { WorldUniforms } from '../gfx/world-material.ts';

export interface LightRig {
  sky: [top: string, mid: string, low: string, ground: string];
  key: [color: string, power: number];
  /** Where the light comes from: degrees around (0 = behind the camera, + = right) and above the horizon. */
  from: [azimuth: number, elevation: number];
  ambient: [sky: string, power: number, ground: string, power: number];
  rim: [string, number];
  fog: number;
  night: number;
  clouds: [cover: number, scale: number, softness: number, kind: number];
  cloud: [lit: string, dark: string];
  stars?: number;
  aurora?: number;
  nebula?: number;
  /** Sun or moon in the background: size, brightness, moon texture, eclipse, and its own position. */
  disc?: { size: number; power: number; moon?: number; eclipse?: number; color: string; at?: [number, number]; glow?: number };
}

export const RIGS: Record<TimeId, LightRig> = {
  dawn: {
    sky: ['#5f7fba', '#d3aec4', '#ffdcb4', '#94869a'], key: ['#ffc59a', 1.75], from: [-62, 20], ambient: ['#9a9cc6', 0.72, '#96787a', 0.5], rim: ['#ffd0b0', 0.9], fog: 0.017, night: 0.15,
    clouds: [0.5, 0.9, 0.5, 1], cloud: ['#ffe3cf', '#b59ac0'], disc: { size: 0.05, power: 1.6, color: '#fff0d0', at: [-158, 7], glow: 1.5 },
  },
  morning: {
    sky: ['#4a90d8', '#9dd0f0', '#eef6ec', '#8f9a86'], key: ['#fff0d2', 2], from: [-48, 42], ambient: ['#a2c6e6', 0.76, '#97a27c', 0.48], rim: ['#eaf4ff', 0.55], fog: 0.009, night: 0,
    clouds: [0.46, 1, 0.3, 0], cloud: ['#ffffff', '#b5cbe2'], disc: { size: 0.03, power: 2, color: '#fffbe8', at: [-150, 34], glow: 0.7 },
  },
  noon: {
    sky: ['#2c78cf', '#7cbfee', '#dcf0f6', '#9a9a86'], key: ['#fffaf0', 2.25], from: [24, 62], ambient: ['#abd0ec', 0.8, '#a4a284', 0.52], rim: ['#ffffff', 0.4], fog: 0.007, night: 0,
    clouds: [0.42, 1.1, 0.22, 0], cloud: ['#ffffff', '#a9c6e2'],
  },
  afternoon: {
    sky: ['#3f86cc', '#a6d1e8', '#f8edd2', '#a09880'], key: ['#ffe5b4', 2.1], from: [46, 40], ambient: ['#a2bfd8', 0.74, '#a8946f', 0.52], rim: ['#fff0d0', 0.6], fog: 0.009, night: 0,
    clouds: [0.44, 1, 0.3, 0], cloud: ['#fff8ea', '#b7c4d6'], disc: { size: 0.034, power: 1.8, color: '#fff4d8', at: [140, 30], glow: 0.9 },
  },
  golden: {
    sky: ['#5c82b4', '#f1c48e', '#ffe3a4', '#a08468'], key: ['#ffb45f', 2.3], from: [66, 20], ambient: ['#aea2b8', 0.66, '#a4754f', 0.55], rim: ['#ffd38a', 1.1], fog: 0.013, night: 0.05,
    clouds: [0.46, 0.9, 0.4, 0], cloud: ['#ffe9c0', '#c69a8c'], disc: { size: 0.055, power: 2.1, color: '#fff0c0', at: [164, 11], glow: 1.8 },
  },
  sunset: {
    sky: ['#3b3f80', '#dc6c8c', '#ffb05c', '#7c4e58'], key: ['#ff8a48', 2.15], from: [74, 14], ambient: ['#8a74aa', 0.66, '#86504e', 0.52], rim: ['#ffb070', 1.4], fog: 0.014, night: 0.25,
    clouds: [0.52, 0.8, 0.4, 1], cloud: ['#ffc99a', '#8c4c80'], disc: { size: 0.075, power: 1.7, color: '#ffe0a0', at: [172, 6], glow: 2 },
  },
  dusk: {
    sky: ['#1f2b58', '#5e5292', '#de8f9e', '#4a3f5c'], key: ['#b79adb', 1.05], from: [-60, 26], ambient: ['#6a6eb0', 0.78, '#54496e', 0.55], rim: ['#ffb0b8', 0.9], fog: 0.016, night: 0.7,
    clouds: [0.42, 0.8, 0.5, 1], cloud: ['#e6a4b4', '#463f74'], stars: 0.35, disc: { size: 0.026, power: 1.3, moon: 1, color: '#fdf0dc', at: [-160, 24], glow: 0.4 },
  },
  night: {
    sky: ['#0a1332', '#1d2f5e', '#3a5a8a', '#141b30'], key: ['#93b4ff', 0.95], from: [-44, 46], ambient: ['#3d5394', 0.8, '#28305a', 0.6], rim: ['#a8c4ff', 0.9], fog: 0.015, night: 1,
    clouds: [0.32, 0.9, 0.5, 0], cloud: ['#4a639a', '#1b2748'], stars: 1, disc: { size: 0.03, power: 1.5, moon: 1, color: '#f4f2e2', at: [-156, 30], glow: 0.5 },
  },
  moonlit: {
    sky: ['#0f2150', '#2d528c', '#86aecf', '#1b2a45'], key: ['#c2dbff', 1.5], from: [-30, 44], ambient: ['#4d6cac', 0.8, '#33446e', 0.6], rim: ['#d4e6ff', 1.2], fog: 0.015, night: 1,
    clouds: [0.4, 0.8, 0.35, 0], cloud: ['#b4cce6', '#2c4574'], stars: 0.6, disc: { size: 0.115, power: 1.25, moon: 1, color: '#fbf6e4', at: [-171, 20], glow: 1.3 },
  },
  overcast: {
    sky: ['#98a5b2', '#b9c2c9', '#d8dbd9', '#8d8f8e'], key: ['#eef0f0', 0.95], from: [-20, 62], ambient: ['#bcc6d0', 1, '#94938e', 0.62], rim: ['#ffffff', 0.25], fog: 0.02, night: 0.1,
    clouds: [0.7, 0.8, 0.9, 0], cloud: ['#dfe3e6', '#a0abb6'],
  },
  stormy: {
    sky: ['#29323f', '#4b5867', '#8b979e', '#3c4248'], key: ['#b4c4d6', 0.85], from: [-52, 48], ambient: ['#687890', 0.86, '#50535a', 0.6], rim: ['#cfe0f4', 0.7], fog: 0.024, night: 0.6,
    clouds: [0.76, 0.7, 0.6, 0], cloud: ['#76838f', '#2a323c'],
  },
  eclipse: {
    sky: ['#130f20', '#3e2644', '#bc5a3c', '#241a26'], key: ['#ffb489', 0.95], from: [-160, 32], ambient: ['#64507e', 0.72, '#4c3444', 0.6], rim: ['#ffb27a', 2], fog: 0.016, night: 0.75,
    clouds: [0.36, 0.8, 0.5, 1], cloud: ['#b0654c', '#2a1a30'], stars: 0.5, disc: { size: 0.1, power: 1, eclipse: 1, color: '#ffd9a0', at: [180, 24], glow: 1.1 },
  },
  'blood-moon': {
    sky: ['#17060f', '#4e101e', '#ab2f28', '#1f0a10'], key: ['#ff6450', 1.4], from: [-35, 40], ambient: ['#7c2c42', 0.76, '#4a1a26', 0.6], rim: ['#ff8a70', 1.3], fog: 0.018, night: 0.9,
    clouds: [0.42, 0.8, 0.45, 1], cloud: ['#8c2a2c', '#2a0a14'], stars: 0.35, disc: { size: 0.13, power: 1.15, moon: 1, color: '#ff7058', at: [174, 21], glow: 1.4 },
  },
  aurora: {
    sky: ['#061a30', '#103f55', '#33888a', '#12262e'], key: ['#a8ffe4', 1], from: [-40, 50], ambient: ['#387888', 0.82, '#274a5a', 0.6], rim: ['#b0ffe8', 1.1], fog: 0.012, night: 1,
    clouds: [0, 1, 0.5, 0], cloud: ['#4a8a90', '#123a48'], stars: 1.1, aurora: 1,
  },
  cosmos: {
    sky: ['#06051a', '#180f42', '#41286f', '#0a0720'], key: ['#e2d6ff', 1.6], from: [58, 34], ambient: ['#5648a0', 0.7, '#3a2a6a', 0.55], rim: ['#b0a0ff', 1.5], fog: 0.006, night: 1,
    clouds: [0, 1, 0.5, 0], cloud: ['#ffffff', '#000000'], stars: 1.6, nebula: 1, disc: { size: 0.045, power: 2.2, color: '#f0f4ff', at: [150, 26], glow: 0.7 },
  },
  dream: {
    sky: ['#8f9dec', '#f2bade', '#fff2d2', '#e0b8c8'], key: ['#ffe6f0', 1.85], from: [-40, 38], ambient: ['#d0bcee', 0.92, '#e0b2c2', 0.62], rim: ['#ffffff', 1.1], fog: 0.015, night: 0.1,
    clouds: [0.55, 0.7, 0.4, 2], cloud: ['#fffaf2', '#dda6d8'], disc: { size: 0.09, power: 1.4, color: '#fff6e0', at: [-165, 20], glow: 1.2 },
  },
  inferno: {
    sky: ['#1b0606', '#64150a', '#ff7020', '#2a0a06'], key: ['#ff8c40', 1.8], from: [-125, 18], ambient: ['#8a3422', 0.7, '#d24c1e', 0.75], rim: ['#ffa050', 1.8], fog: 0.02, night: 0.8,
    clouds: [0.6, 0.7, 0.5, 1], cloud: ['#c0421c', '#220808'],
  },
};

interface MoodGrade {
  key: number;
  ambient: number;
  fog: number;
  tint: string;
  amount: number;
  gloom: number;
}

export const MOOD_GRADES: Record<MoodId, MoodGrade> = {
  serene: { key: 1, ambient: 1.05, fog: 1, tint: '#ffffff', amount: 0, gloom: 0.1 },
  joyful: { key: 1.1, ambient: 1.08, fog: 0.8, tint: '#fff0c8', amount: 0.1, gloom: 0 },
  playful: { key: 1.08, ambient: 1.1, fog: 0.8, tint: '#ffe8f0', amount: 0.08, gloom: 0 },
  romantic: { key: 1, ambient: 1, fog: 1.3, tint: '#ffc4c8', amount: 0.16, gloom: 0.1 },
  melancholic: { key: 0.85, ambient: 0.98, fog: 1.4, tint: '#a9bcd6', amount: 0.2, gloom: 0.4 },
  mysterious: { key: 0.86, ambient: 0.88, fog: 1.6, tint: '#9fb4d8', amount: 0.16, gloom: 0.5 },
  tense: { key: 0.98, ambient: 0.8, fog: 1.1, tint: '#d8d0b8', amount: 0.1, gloom: 0.55 },
  horror: { key: 0.78, ambient: 0.7, fog: 1.8, tint: '#a8c0a8', amount: 0.24, gloom: 0.85 },
  desolate: { key: 0.88, ambient: 0.95, fog: 1.7, tint: '#cfc6b4', amount: 0.22, gloom: 0.5 },
  sacred: { key: 1.12, ambient: 0.95, fog: 1.2, tint: '#ffe9b8', amount: 0.14, gloom: 0.1 },
  dreamlike: { key: 1, ambient: 1.1, fog: 1.5, tint: '#e6c8ff', amount: 0.18, gloom: 0.1 },
  epic: { key: 1.2, ambient: 0.86, fog: 1.1, tint: '#ffd8a8', amount: 0.1, gloom: 0.3 },
  furious: { key: 1.12, ambient: 0.78, fog: 1.2, tint: '#ff9c80', amount: 0.2, gloom: 0.6 },
  triumphant: { key: 1.22, ambient: 1, fog: 0.9, tint: '#ffe4a0', amount: 0.14, gloom: 0 },
};

/** Balance between direct light and the light of the sky: albedos stay below white in full sun. */
const SUN = 0.72;

const polar = (azimuth: number, elevation: number): Vector3 => {
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize();
};

const scaled = (hex: string, power: number, tint?: Color): Color => {
  const c = new Color(hex);
  if (tint) c.multiply(tint);
  return c.multiplyScalar(power);
};

export interface LitScene {
  key: Vector3;
  night: number;
  gloom: number;
  /** What the mood does to every light. */
  tint: Color;
  rig: LightRig;
}

export function applyLight(shared: WorldUniforms, sky: ShaderMaterial, options: { time: TimeId; mood: MoodId; weather: readonly WeatherId[]; inside: boolean; tint?: string }): LitScene {
  const rig = RIGS[options.time];
  const grade = MOOD_GRADES[options.mood];
  const tint = new Color(1, 1, 1).lerp(new Color(grade.tint), grade.amount);
  const wet = options.weather.some(w => w === 'rain' || w === 'storm');
  const thick = options.weather.includes('fog') ? 3.2 : options.weather.some(w => w === 'blizzard' || w === 'sandstorm') ? 4.2 : options.weather.includes('mist') ? 1.8 : wet ? 1.5 : 1;
  // Snow doubles the light by itself; under rain clouds the sun is a memory.
  const white = options.weather.some(w => w === 'snow' || w === 'blizzard'), cloudy = wet || white;

  const u = shared;
  (u.uKeyDir.value as Vector3).copy(polar(...rig.from));
  (u.uKeyCol.value as Color).copy(scaled(rig.key[0], rig.key[1] * SUN * grade.key * (white ? 0.5 : wet ? 0.6 : 1), tint));
  (u.uSkyCol.value as Color).copy(scaled(rig.ambient[0], rig.ambient[1] * grade.ambient * (white ? 0.8 : 1), tint));
  (u.uGndCol.value as Color).copy(scaled(rig.ambient[2], rig.ambient[3] * grade.ambient, tint));
  (u.uRimCol.value as Color).copy(scaled(rig.rim[0], rig.rim[1]));
  (u.uSkyTop.value as Color).copy(scaled(rig.sky[0], 1, tint));
  (u.uSkyMid.value as Color).copy(scaled(rig.sky[1], 1, tint));
  (u.uSkyLow.value as Color).copy(scaled(rig.sky[2], 1, tint));
  (u.uSkyGround.value as Color).copy(scaled(rig.sky[3], 1, tint));
  if (options.weather.includes('sandstorm')) for (const k of ['uSkyMid', 'uSkyLow', 'uSkyTop'] as const) (u[k].value as Color).lerp(new Color('#d9a45c'), 0.6);
  if (wet) {
    const grey = new Color('#8d9aa6').multiplyScalar((1 - rig.night * 0.8) * (options.weather.includes('storm') ? 0.6 : 0.85));
    for (const [k, amount] of [['uSkyMid', 0.6], ['uSkyLow', 0.5], ['uSkyTop', 0.6]] as const) (u[k].value as Color).lerp(grey, amount);
  }
  if (options.weather.includes('fog') || options.weather.includes('blizzard')) {
    const veil = (u.uSkyLow.value as Color).clone().lerp(new Color('#dfe4e6').multiplyScalar(1 - rig.night * 0.72), 0.5);
    for (const [k, amount] of [['uSkyMid', 0.75], ['uSkyLow', 0.6], ['uSkyTop', 0.45]] as const) (u[k].value as Color).lerp(veil, amount);
  }
  u.uFogDensity.value = rig.fog * grade.fog * thick;
  u.uFogStart.value = options.weather.includes('fog') ? 4.5 : options.weather.some(w => w === 'blizzard' || w === 'sandstorm') ? 5 : 15;
  u.uNight.value = rig.night;
  u.uGlow.value = 0.8 + rig.night * 0.9;
  u.uWind.value = options.weather.some(w => w === 'storm' || w === 'blizzard' || w === 'sandstorm') ? 3.2 : options.weather.some(w => w === 'leaves' || w === 'petals') ? 1.5 : 1;

  const disc = rig.disc;
  (u.uSunDir.value as Vector3).copy(disc?.at ? polar(...disc.at) : polar(...rig.from));
  (u.uSunCol.value as Color).copy(scaled(disc?.color ?? rig.key[0], 1));
  u.uSunGlow.value = (disc?.glow ?? 0.35) * (cloudy ? 0.35 : 1);
  const s = sky.uniforms;
  const cover = cloudy ? Math.max(rig.clouds[0], 0.68) : rig.clouds[0];
  (s.uClouds.value as Vector4).set(cover, rig.clouds[1], rig.clouds[2], rig.clouds[3]);
  (s.uCloudLit.value as Color).copy(scaled(rig.cloud[0], 1, tint));
  (s.uCloudDark.value as Color).copy(scaled(rig.cloud[1], 1, tint));
  s.uStars.value = cloudy ? 0 : rig.stars ?? 0;
  s.uAurora.value = rig.aurora ?? 0;
  s.uNebula.value = rig.nebula ?? 0;
  (s.uDisc.value as Vector4).set(cloudy ? 0 : disc?.size ?? 0, disc?.power ?? 1, disc?.moon ?? 0, disc?.eclipse ?? 0);
  (s.uDiscCol.value as Color).copy(scaled(disc?.color ?? '#ffffff', 1));

  if (options.inside) {
    // Indoors the key light is a window at the left and the fog is only dust in the air.
    (u.uKeyDir.value as Vector3).copy(polar(rig.night > 0.5 ? -58 : -60, rig.night > 0.5 ? 30 : 26));
    (u.uKeyCol.value as Color).multiplyScalar(rig.night > 0.5 ? 0.8 : 1.15);
    (u.uSkyCol.value as Color).lerp(new Color('#d8cdbc').multiplyScalar(0.62), 0.45).multiplyScalar(rig.night > 0.5 ? 0.5 : 1.28 - rig.night * 0.9);
    (u.uGndCol.value as Color).lerp(new Color('#a5866a').multiplyScalar(0.6), 0.5).multiplyScalar(rig.night > 0.5 ? 0.7 : 1.1 - rig.night * 0.6);
    (u.uRimCol.value as Color).multiplyScalar(0.55);
    u.uFogDensity.value *= options.weather.includes('fog') || options.weather.includes('mist') ? 0.8 : 0.25;
    u.uFogStart.value = 9;
    u.uWind.value = 0.35;
  }
  // The darker the scene, the more the faces need it.
  const sum = (c: Color): number => c.r * 0.3 + c.g * 0.55 + c.b * 0.15, dark = 1 - Math.min(1, sum(u.uKeyCol.value as Color) * 0.55 + sum(u.uSkyCol.value as Color) * 0.75);
  (u.uFill.value as Color).set('#ffe9d8').lerp(new Color(rig.key[0]), 0.45).multiplyScalar((0.17 + 0.52 * dark * dark) * (1 - grade.gloom * 0.45));
  return { key: (u.uKeyDir.value as Vector3).clone(), night: rig.night, gloom: grade.gloom, tint, rig };
}
