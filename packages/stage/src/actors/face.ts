/**
 * Faces are painted, not modelled: a small canvas wrapped around the front of
 * the head. An expression is a short list of numbers, so any feeling melts into
 * any other, and blinking or talking only nudges a few of them.
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { CharacterDesign, EmotionId } from '@nv/core';
import { rng } from '@nv/core';
import { clamp, mix } from '../gfx/noise.ts';
import { blend, lightness, shade } from './tailor.ts';

export interface Expression {
  /** Upper lid: 0 closed, 1 normal, 1.3 wide. */
  open: number;
  /** Lower lid pushed up. */
  squint: number;
  /** Outer corner up (+) or down (-). */
  slant: number;
  /** Shape of a closed eye: 1 = asleep, -1 = laughing. */
  arc: number;
  brow: number;
  /** Inner end of the brow down (+, anger) or up (-, sorrow). */
  tilt: number;
  bend: number;
  /** One brow higher than the other. */
  cock: number;
  pupil: number;
  gaze: number;
  wide: number;
  mouth: number;
  curve: number;
  teeth: number;
  skew: number;
  blush: number;
  tears: number;
  sweat: number;
  gloom: number;
  bags: number;
}

const REST: Expression = { open: 1, squint: 0, slant: 0.1, arc: 1, brow: 0, tilt: 0, bend: 0.25, cock: 0, pupil: 1, gaze: 0, wide: 1, mouth: 0, curve: 0.1, teeth: 0, skew: 0, blush: 0, tears: 0, sweat: 0, gloom: 0, bags: 0 };

export const EXPRESSIONS: Record<EmotionId, Expression> = {
  neutral: REST,
  happy: { ...REST, open: 0.92, squint: 0.4, brow: 0.3, bend: 0.5, wide: 1.3, mouth: 0.16, curve: 0.85, teeth: 1, blush: 0.35 },
  laughing: { ...REST, open: 0, arc: -1, brow: 0.45, bend: 0.6, wide: 1.5, mouth: 0.8, curve: 0.9, teeth: 1, blush: 0.45 },
  tender: { ...REST, open: 0.74, squint: 0.2, slant: 0, brow: 0.25, tilt: -0.25, bend: 0.4, curve: 0.5, blush: 0.4 },
  sad: { ...REST, open: 0.7, slant: -0.4, brow: 0.2, tilt: -0.75, bend: -0.1, wide: 0.8, curve: -0.5 },
  crying: { ...REST, open: 0.46, squint: 0.4, slant: -0.4, brow: 0.2, tilt: -1, bend: -0.1, wide: 1.05, mouth: 0.4, curve: -0.75, tears: 1, blush: 0.4 },
  angry: { ...REST, open: 0.84, squint: 0.25, slant: 0.4, brow: -0.5, tilt: 0.8, bend: 0, wide: 0.95, curve: -0.5, gloom: 0.12 },
  furious: { ...REST, open: 1.02, squint: 0.3, slant: 0.55, brow: -0.65, tilt: 1.15, bend: -0.1, pupil: 0.7, wide: 1.25, mouth: 0.5, curve: -0.6, teeth: 2, gloom: 0.4 },
  afraid: { ...REST, open: 1.18, slant: -0.1, brow: 0.5, tilt: -0.7, pupil: 0.6, wide: 0.9, mouth: 0.25, curve: -0.5, sweat: 1, gloom: 0.15 },
  surprised: { ...REST, open: 1.32, slant: 0, brow: 0.9, tilt: -0.1, bend: 0.6, pupil: 0.75, wide: 0.62, mouth: 0.62, curve: 0 },
  determined: { ...REST, open: 0.86, squint: 0.16, slant: 0.3, brow: -0.34, tilt: 0.55, bend: 0.1, wide: 0.9, curve: -0.08 },
  smug: { ...REST, open: 0.58, squint: 0.3, slant: 0.25, brow: 0.1, tilt: 0.12, cock: 0.7, wide: 1.05, curve: 0.45, skew: 0.8 },
  suspicious: { ...REST, open: 0.48, squint: 0.36, slant: 0.2, brow: -0.28, tilt: 0.4, cock: 0.35, gaze: 0.55, wide: 0.8, curve: -0.25, skew: -0.4 },
  tired: { ...REST, open: 0.42, squint: 0.08, slant: -0.2, brow: 0.08, tilt: -0.3, wide: 0.85, curve: -0.2, bags: 1 },
  pained: { ...REST, open: 0.2, squint: 0.55, slant: -0.1, arc: 0.4, brow: -0.2, tilt: -0.55, bend: -0.2, wide: 1.15, mouth: 0.32, curve: -0.6, teeth: 2, sweat: 0.7 },
  calm: { ...REST, open: 0.7, arc: 0.9, slant: 0.05, brow: 0.12, bend: 0.4, wide: 0.95, curve: 0.26 },
};

const KEYS = Object.keys(REST) as (keyof Expression)[];
export const restFace = (): Expression => ({ ...REST });
export function blendFace(out: Expression, to: Expression, t: number): void {
  for (const k of KEYS) out[k] += (to[k] - out[k]) * t;
}

/** Outfits whose mask is that of a ball, not that of a thief. */
export const MASQUERADE = new Set<CharacterDesign['outfit']>(['noble', 'gown', 'suit', 'dress', 'tunic']);

const S = 512, C = S / 2, TAU = Math.PI * 2;
export type FaceKind = 'person' | 'robot' | 'skull' | 'golem' | 'ghost';
type Pen = CanvasRenderingContext2D;

export class Face {
  readonly texture: CanvasTexture;
  readonly kind: FaceKind;
  private readonly g: Pen;
  private readonly d: CharacterDesign;
  private readonly look;
  private last = '';
  /** 0 up close, 1 when the whole head is a few dozen pixels. */
  private far = 0;
  private readonly domino: boolean;

  constructor(design: CharacterDesign, kind: FaceKind) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    this.g = canvas.getContext('2d')!;
    this.g.lineCap = this.g.lineJoin = 'round';
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.anisotropy = 4;
    this.kind = kind;
    this.domino = design.headwear === 'mask' && MASQUERADE.has(design.outfit);
    this.d = design;
    const r = rng(`${design.id}·${design.name}`), { figure, age } = design, soft = figure === 'feminine' ? 1 : figure === 'neutral' ? 0.5 : 0, child = age === 'child' ? 1 : age === 'teen' ? 0.35 : 0, old = age === 'elder' ? 1 : 0;
    const dark = lightness(design.skin) < 0.42;
    this.look = {
      soft, child, old, dark,
      y: C + S * (mix(0.05, 0.085, child) + r.range(-0.006, 0.006)),
      gap: S * (mix(0.182, 0.176, child) + r.range(-0.008, 0.01)),
      w: S * (mix(0.088, 0.099, soft) + child * 0.01 - old * 0.007 + r.range(-0.005, 0.006)),
      h: S * (mix(0.05, 0.072, soft) + child * 0.018 - old * 0.008 + r.range(-0.006, 0.006)),
      slant: r.range(-0.12, 0.3) * (1 - child * 0.6), iris: mix(0.92, 1.02, child) + r.range(-0.06, 0.06),
      brow: S * (mix(0.026, 0.015, soft) + r.range(-0.003, 0.004) + (design.build === 'broad' || design.build === 'stout' ? 0.003 : 0)), browGap: S * (0.05 + r.range(-0.006, 0.012)),
      lash: mix(0.4, 1, soft) * (1 - old * 0.4), mouth: S * (mix(0.084, 0.072, soft) - child * 0.012 + r.range(-0.006, 0.008)), mouthY: C + S * (0.322 - child * 0.008 + r.range(-0.006, 0.006)),
      lips: soft > 0.6 && !child ? r.range(0.35, 0.85) : 0.12, rouge: soft > 0.6 && !child && r.chance(0.45) ? r.range(0.25, 0.6) : 0, mole: r.chance(0.14) ? r.range(-1, 1) : 0, mark: r.int(0, 5), seed: r.int(0, 9999),
      ink: dark ? '#120a0c' : '#2a1a1c', shadow: shade(design.skin, dark ? -0.35 : -0.28, 0.25),
      browColor: old && lightness(design.hairColor) > 0.6 ? shade(design.hairColor, -0.25) : lightness(design.hairColor) > 0.62 ? shade(design.hairColor, -0.45, -0.2) : blend(design.hairColor, '#1c1214', 0.35),
    };
  }

  /** Repaints when something visible changed. `talk` opens the mouth, `x`/`y` move the eyes, `size` is how big the face is seen, in pixels. */
  paint(e: Expression, x = 0, y = 0, blink = 0, talk = 0, size = 999): void {
    // From afar a face is two eyes and a mouth: thin lines would vanish.
    this.far = Math.round(clamp((200 / Math.max(20, size) - 1) / 3, 0, 1) * 8) / 8;
    const open = e.open * (1 - blink), mouth = Math.max(e.mouth * (talk > 0 ? 0.55 : 1), talk);
    const q = (v: number, k = 24): number => Math.round(v * k);
    const key = [open, x, y, mouth, this.far].map(v => q(v, 18)).join() + KEYS.map(k => (k === 'open' || k === 'mouth' ? '' : q(e[k], 14))).join();
    if (key === this.last) return;
    this.last = key;
    const g = this.g;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = this.d.skin;
    g.fillRect(0, 0, S, S);
    const now: Expression = { ...e, open, mouth };
    if (this.kind === 'robot') this.robot(now, x, y);
    else if (this.kind === 'skull') this.skull(now, x);
    else if (this.kind === 'golem') this.golem(now, x, y);
    else if (this.kind === 'ghost') this.ghost(now, x, y);
    else this.person(now, x, y);
    this.texture.needsUpdate = true;
  }

  private line(points: [number, number][], width: number, color: string, alpha = 1): void {
    const g = this.g;
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(...points[0]);
    if (points.length === 3) g.quadraticCurveTo(...points[1], ...points[2]);
    else for (const p of points.slice(1)) g.lineTo(...p);
    g.stroke();
    g.globalAlpha = 1;
  }

  private blot(x: number, y: number, rx: number, ry: number, color: string, alpha: number): void {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    f.addColorStop(0, color);
    f.addColorStop(0.45, `${color}a0`);
    f.addColorStop(1, `${color}00`);
    g.globalAlpha = alpha;
    g.fillStyle = f;
    g.fillRect(-rx, -rx, rx * 2, rx * 2);
    g.restore();
    g.globalAlpha = 1;
  }

  /* ---- people ---- */

  private person(e: Expression, x: number, y: number): void {
    const { g, d, look: k } = this, has = (t: CharacterDesign['traits'][number]): boolean => d.traits.includes(t), nose = C + S * 0.205;
    // Modelling: cheeks, sockets, under the lip.
    for (const s of [-1, 1]) {
      this.blot(C + s * k.gap, k.y - S * 0.012, S * 0.12, S * 0.075, k.shadow, 0.2 + k.old * 0.14 + e.gloom * 0.3);
      this.blot(C + s * S * 0.235, C + S * 0.18, S * 0.1, S * 0.065, k.dark ? '#a8413a' : '#e8655c', 0.1 + 0.16 * Math.max(k.soft * 0.7, k.child) + e.blush * 0.5);
    }
    if (k.rouge) for (const s of [-1, 1]) this.blot(C + s * (k.gap + k.w * 0.35), k.y - k.h * 0.5, k.w * 1.4, k.h * 1.25, '#c0392f', k.rouge);
    this.blot(C, k.mouthY + S * 0.055, S * 0.055, S * 0.018, k.shadow, 0.45);
    if (e.gloom > 0.05) {
      const f = g.createLinearGradient(0, 0, 0, k.y + S * 0.12);
      f.addColorStop(0, '#1a1020');
      f.addColorStop(0.7, '#1a102080');
      f.addColorStop(1, '#1a102000');
      g.globalAlpha = e.gloom;
      g.fillStyle = f;
      g.fillRect(0, 0, S, k.y + S * 0.12);
      g.globalAlpha = 1;
    }
    if (has('freckles')) this.dots(26, k.shadow, 0.6, (r, i) => [C + (i % 2 ? 1 : -1) * S * r.range(0.05, 0.24), C + S * r.range(0.1, 0.2)], 1.7, 3);
    if (d.beard === 'stubble' || (d.beard !== 'none' && d.beard !== 'mustache')) {
      this.blot(C, C + S * 0.42, S * 0.36, S * 0.18, blend(d.hairColor, d.skin, 0.4), 0.5);
      this.dots(420, d.hairColor, 0.45, r => { const a = r.range(-1, 1); return [C + a * S * 0.4, C + S * (0.36 + 0.16 * r() - 0.12 * Math.abs(a) ** 1.5)]; }, 1, 1.8);
      this.dots(60, d.hairColor, 0.4, r => [C + r.range(-0.11, 0.11) * S, C + S * r.range(0.255, 0.285)], 1, 1.7);
    }
    if (has('tattoo')) this.tattoo();
    // Age.
    if (k.old) {
      for (const s of [-1, 1]) {
        this.line([[C + s * S * 0.07, nose - S * 0.01], [C + s * S * 0.125, C + S * 0.26], [C + s * S * 0.118, C + S * 0.335]], 3.4, k.shadow, 0.8);
        this.line([[C + s * (k.gap + k.w * 1.12), k.y], [C + s * (k.gap + k.w * 1.3), k.y + 3], [C + s * (k.gap + k.w * 1.46), k.y + 13]], 2.6, k.shadow, 0.75);
        this.line([[C + s * (k.gap + k.w * 1.12), k.y - 6], [C + s * (k.gap + k.w * 1.3), k.y - 10], [C + s * (k.gap + k.w * 1.46), k.y - 10]], 2.4, k.shadow, 0.6);
      }
      for (const i of [0, 1, 2]) this.line([[C - S * (0.15 - i * 0.01), C - S * (0.13 + i * 0.045)], [C, C - S * (0.145 + i * 0.045)], [C + S * (0.15 - i * 0.01), C - S * (0.13 + i * 0.045)]], 2.6, k.shadow, 0.55);
    } else if (k.soft < 0.4 && !k.child) for (const s of [-1, 1]) this.line([[C + s * S * 0.075, nose + S * 0.012], [C + s * S * 0.105, C + S * 0.25], [C + s * S * 0.108, C + S * 0.285]], 2.4, k.shadow, 0.34 + Math.max(0, -e.curve) * 0.3);
    if (e.tilt > 0.4) for (const s of [-1, 1]) this.line([[C + s * S * 0.02, k.y - S * 0.075], [C + s * S * 0.028, k.y - S * 0.05], [C + s * S * 0.02, k.y - S * 0.03]], 3, k.shadow, (e.tilt - 0.4) * 1.1);
    // Nose.
    this.line([[C + S * 0.036, nose - S * 0.002], [C + S * 0.018, nose + S * 0.014], [C - S * 0.012, nose + S * 0.008]], 3.4, k.shadow, 0.75);
    this.line([[C - S * 0.036, nose], [C - S * 0.034, nose + S * 0.008], [C - S * 0.026, nose + S * 0.01]], 3, k.shadow, 0.55);

    if (this.domino) this.mask();
    for (const s of [-1, 1]) this.eye(s, e, x + e.gaze * 0.9, y);
    this.mouth(e);

    if (k.mole) { g.fillStyle = k.ink; g.beginPath(); g.arc(C + k.mole * S * 0.16, C + S * (0.2 + 0.08 * Math.abs(k.mole)), 3.2, 0, TAU); g.fill(); }
    if (has('scar')) {
      const s = k.seed % 2 ? 1 : -1, pink = k.dark ? shade(d.skin, 0.28) : blend(d.skin, '#b8474a', 0.55);
      this.line([[C + s * k.gap * 1.22, k.y - S * 0.14], [C + s * k.gap * 0.98, k.y], [C + s * k.gap * 1.04, k.y + S * 0.15]], 7, shade(pink, -0.25), 0.8);
      this.line([[C + s * k.gap * 1.22, k.y - S * 0.14], [C + s * k.gap * 0.98, k.y], [C + s * k.gap * 1.04, k.y + S * 0.15]], 3.4, pink, 1);
    }
    if (has('forehead-mark')) this.forehead();
    if (e.tears > 0.05) for (const s of [-1, 1]) {
      const tx = C + s * (k.gap + k.w * 0.25), ty = k.y + k.h * 0.8;
      this.line([[tx, ty], [tx + s * S * 0.03, ty + S * 0.14], [tx + s * S * 0.012, ty + S * 0.3 * e.tears]], 11, '#9fd2ee', 0.75 * e.tears);
      this.line([[tx + 2, ty], [tx + s * S * 0.03 + 2, ty + S * 0.14], [tx + s * S * 0.012 + 2, ty + S * 0.28 * e.tears]], 3.6, '#f4fbff', 0.95 * e.tears);
    }
    if (e.sweat > 0.05) {
      g.globalAlpha = clamp(e.sweat, 0, 1);
      for (const [px, py, r] of [[0.31, -0.06, 9], [-0.29, 0.06, 7]]) {
        const cx = C + S * px, cy = C + S * py;
        g.fillStyle = '#b9e2f6'; g.beginPath(); g.moveTo(cx, cy - r * 2); g.quadraticCurveTo(cx + r * 1.4, cy, cx, cy + r); g.quadraticCurveTo(cx - r * 1.4, cy, cx, cy - r * 2); g.fill();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx - r * 0.3, cy, r * 0.28, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  /** A masquerade mask: a painted shape around the eyes. */
  private mask(): void {
    const { g, look: k, d } = this, c = d.colors[2] ?? '#7a2f3a', y = k.y, w = k.gap + k.w * 1.75;
    const shape = (o: number): void => {
      g.beginPath();
      g.moveTo(C, y - S * 0.075 - o);
      for (const s of [1, -1]) {
        const p = (px: number, py: number): [number, number] => [C + s * px, y + py];
        if (s > 0) { g.bezierCurveTo(...p(w * 0.4, -S * 0.15 - o), ...p(w * 0.85, -S * 0.14 - o), ...p(w * 1.12 + o, -S * 0.15 - o)); g.bezierCurveTo(...p(w * 1.05 + o, S * 0.02), ...p(w * 0.8, S * 0.13 + o), ...p(w * 0.4, S * 0.1 + o)); g.quadraticCurveTo(...p(S * 0.05, S * 0.07 + o), C, y + S * 0.045 + o); }
        else { g.quadraticCurveTo(...p(S * 0.05, S * 0.07 + o), ...p(w * 0.4, S * 0.1 + o)); g.bezierCurveTo(...p(w * 0.8, S * 0.13 + o), ...p(w * 1.05 + o, S * 0.02), ...p(w * 1.12 + o, -S * 0.15 - o)); g.bezierCurveTo(...p(w * 0.85, -S * 0.14 - o), ...p(w * 0.4, -S * 0.15 - o), C, y - S * 0.075 - o); }
      }
      g.closePath();
    };
    g.fillStyle = '#c9a04a'; shape(5); g.fill();
    g.fillStyle = shade(c, lightness(c) > 0.5 ? -0.45 : -0.15); shape(-1); g.fill();
    for (const s of [-1, 1]) for (const i of [0, 1, 2]) this.line([[C + s * (k.gap + k.w * (0.9 + i * 0.22)), y - S * (0.05 + i * 0.012)], [C + s * (k.gap + k.w * (1.2 + i * 0.2)), y - S * (0.085 + i * 0.01)], [C + s * (k.gap + k.w * (1.42 + i * 0.14)), y - S * (0.095 + i * 0.012)]], 3, '#c9a04a', 0.9);
  }

  private dots(n: number, color: string, alpha: number, where: (r: ReturnType<typeof rng>, i: number) => [number, number], min: number, max: number): void {
    const g = this.g, r = rng(this.look.seed + n);
    g.fillStyle = color;
    g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      const [x, y] = where(r, i);
      g.beginPath();
      g.arc(x, y, r.range(min, max), 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private eye(s: number, e: Expression, gx: number, gy: number): void {
    const { g, d, look: k, far } = this, w = k.w * (1 + far * 0.22), h = k.h * (1 + far * 0.5), bold = 1 + far * 3, slant = (k.slant + e.slant) * h, glow = d.traits.includes('glowing-eyes');
    const open = Math.max(0, e.open), low = 1 - e.squint * 0.8;
    g.save();
    g.translate(C + s * k.gap, k.y);
    g.scale(s, 1);
    // From here on +x is the outer corner.
    const inner: [number, number] = [-w, h * 0.22 + slant * 0.3], outer: [number, number] = [w, h * 0.02 - slant];
    if (open < 0.14) {
      const bow = e.arc * h * 0.8 * (1 - e.squint * 0.4), y0 = h * 0.35;
      g.strokeStyle = k.ink;
      g.lineWidth = S * (0.0085 + 0.004 * k.lash) * bold;
      g.beginPath();
      g.moveTo(inner[0], inner[1] + y0 * 0.6);
      g.quadraticCurveTo(0, y0 + bow * 1.5, outer[0] * 1.05, outer[1] + y0 * 0.6);
      g.stroke();
      if (k.lash > 0.5 && far < 0.5) { g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.86, outer[1] + y0 * 0.6 + bow * 0.18); g.lineTo(w * 1.22, outer[1] + y0 * 0.6 + bow * 0.1 + 5); g.stroke(); }
    } else {
      const top = h * 1.42 * open, bot = h * 1.12 * low;
      const upper = (): void => g.bezierCurveTo(-w * 0.66, -top, w * 0.42, -top * 1.12 - slant * 0.5, ...outer);
      const shape = (): void => { g.beginPath(); g.moveTo(...inner); upper(); g.bezierCurveTo(w * 0.6, bot * 0.95, -w * 0.45, bot * 1.1, ...inner); g.closePath(); };
      g.save();
      shape();
      g.fillStyle = k.dark ? '#ece4dc' : '#f7f3ee';
      g.fill();
      g.clip();
      // Iris, a little hidden by the lid.
      const r = h * 1.06 * k.iris * mix(1, 0.86, clamp(open - 1, 0, 1)), ix = clamp(gx * s, -1, 1) * w * 0.4 - w * 0.02, iy = clamp(-gy, -1, 1) * h * 0.42 - h * 0.06;
      const base = glow ? d.eyes : blend(d.eyes, '#140c10', far * 0.5), f = g.createLinearGradient(0, iy - r, 0, iy + r);
      f.addColorStop(0, shade(base, -0.62));
      f.addColorStop(0.45, base);
      f.addColorStop(1, shade(base, 0.42, 0.2));
      g.fillStyle = f;
      g.beginPath(); g.ellipse(ix, iy, r * 0.93, r, 0, 0, TAU); g.fill();
      g.strokeStyle = shade(base, -0.75);
      g.lineWidth = r * 0.16;
      g.beginPath(); g.ellipse(ix, iy, r * 0.87, r * 0.94, 0, 0, TAU); g.stroke();
      const slit = d.traits.includes('cat-ears') || d.traits.includes('demon-horns');
      g.fillStyle = glow ? shade(base, 0.8) : '#0d080b';
      g.beginPath(); g.ellipse(ix, iy + r * 0.04, r * (slit ? 0.17 : 0.42) * e.pupil, r * (slit ? 0.66 : 0.46) * e.pupil, 0, 0, TAU); g.fill();
      // Shadow of the lid.
      const sh = g.createLinearGradient(0, -top * 0.8, 0, -top * 0.8 + h * 0.95);
      sh.addColorStop(0, '#2a1a2a90');
      sh.addColorStop(1, '#2a1a2a00');
      g.fillStyle = sh;
      g.fillRect(-w * 1.2, -h * 2, w * 2.4, h * 4);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(ix - s * r * 0.34, iy - r * 0.36, r * 0.27, r * 0.31, 0, 0, TAU); g.fill();
      g.globalAlpha = 0.75;
      g.beginPath(); g.arc(ix + s * r * 0.36, iy + r * 0.42, r * 0.14, 0, TAU); g.fill();
      g.globalAlpha = 1;
      g.restore();
      if (glow) {
        g.save();
        g.globalCompositeOperation = 'destination-out';
        shape(); g.clip();
        g.globalAlpha = 0.6;
        g.beginPath(); g.ellipse(ix, iy, r, r, 0, 0, TAU); g.fill();
        g.restore();
      }
      // Lash line: thin inside, thick outside, with a flick.
      const t0 = S * (0.006 + 0.004 * k.lash) * (1 + far), t1 = S * (0.012 + 0.009 * k.lash) * (1 + far), wing = 0.05 + 0.24 * k.lash;
      g.fillStyle = k.ink;
      g.beginPath();
      g.moveTo(inner[0] - 3, inner[1] + 2);
      g.bezierCurveTo(-w * 0.66, -top, w * 0.42, -top * 1.12 - slant * 0.5, outer[0], outer[1]);
      g.lineTo(outer[0] * (1 + wing), outer[1] - h * 0.28 * k.lash - 2);
      g.bezierCurveTo(w * 0.62, -top * 1.16 - slant * 0.6 - t1, -w * 0.6, -top * 1.04 - t0, inner[0] - 3, inner[1] - 1);
      g.closePath(); g.fill();
      g.strokeStyle = blend(k.ink, d.skin, 0.3);
      g.lineWidth = 3;
      g.globalAlpha = 0.75;
      g.beginPath(); g.moveTo(outer[0] * 0.98, outer[1] + 3); g.bezierCurveTo(w * 0.6, bot * 0.97, w * 0.1, bot * 1.02, -w * 0.3, bot * 0.92); g.stroke();
      g.strokeStyle = k.shadow;
      g.lineWidth = 3;
      g.globalAlpha = 0.65;
      g.beginPath(); g.moveTo(-w * 0.72, -top * 0.78 - h * 0.18); g.bezierCurveTo(-w * 0.3, -top * 1.12 - h * 0.24, w * 0.5, -top * 1.12 - slant * 0.5 - h * 0.24, w * 1.04, outer[1] - h * 0.42); g.stroke();
      g.globalAlpha = 1;
    }
    if (e.bags > 0.05 || k.old) { g.strokeStyle = k.shadow; g.lineWidth = 3.4; g.globalAlpha = Math.max(e.bags * 0.85, k.old * 0.6); g.beginPath(); g.moveTo(-w * 0.8, h * 1.02); g.quadraticCurveTo(0, h * 1.75, w * 0.8, h * 0.95); g.stroke(); g.globalAlpha = 1; }

    // Brow.
    const cock = e.cock * (s > 0 ? 1 : -0.35), by = -h * 0.95 - k.browGap - (e.brow + cock) * S * 0.034 + (1 - Math.min(1, open)) * h * 0.12, tilt = e.tilt * S * 0.03, bend = (0.35 + e.bend) * S * 0.02, bw = k.brow * (1 + far * 0.8);
    g.fillStyle = far ? blend(k.browColor, k.ink, far * 0.35) : k.browColor;
    g.beginPath();
    g.moveTo(-w * 0.98, by + tilt - bw * 0.35);
    g.quadraticCurveTo(w * 0.12, by - bend - tilt * 0.25 - bw * 0.7, w * 1.24, by + S * 0.013 - tilt * 0.75);
    g.quadraticCurveTo(w * 0.14, by - bend - tilt * 0.25 + bw * 0.55, -w * 0.94, by + tilt + bw * 0.7);
    g.closePath();
    g.fill();
    g.restore();
  }

  private mouth(e: Expression): void {
    const { g, d, look: k, far } = this, bold = 1 + far * 2.4, w = k.mouth * e.wide * (1 + far * 0.15), y = k.mouthY, c = -e.curve * S * 0.024, open = e.mouth * S * 0.1, skew = e.skew * S * 0.012;
    const L: [number, number] = [C - w, y + c + skew], R: [number, number] = [C + w, y + c - skew], lip = k.dark ? shade(blend(d.skin, '#8a2f38', 0.5), -0.05) : blend(d.skin, '#c03a44', 0.35 + k.lips * 0.45);
    if (open > S * 0.006) {
      const up = y - c * 0.7 - open * 0.22, down = y - c * 0.5 + open * 1.15;
      const shape = (): void => { g.beginPath(); g.moveTo(...L); g.bezierCurveTo(C - w * 0.5, up - c * 0.2, C + w * 0.5, up - c * 0.2, ...R); g.bezierCurveTo(C + w * 0.72, down, C - w * 0.72, down, ...L); g.closePath(); };
      if (k.lips > 0.2) { shape(); g.strokeStyle = lip; g.lineWidth = S * 0.02; g.stroke(); }
      g.save();
      shape();
      g.fillStyle = '#4a1218';
      g.fill();
      g.clip();
      g.fillStyle = '#c65a5e';
      g.beginPath(); g.ellipse(C, down - open * 0.12, w * 0.62, open * 0.42, 0, 0, TAU); g.fill();
      if (e.teeth > 0.3) {
        g.fillStyle = '#fbf7f0';
        g.globalAlpha = clamp(e.teeth, 0, 1);
        g.beginPath(); g.moveTo(L[0], L[1] - 20); g.lineTo(R[0], R[1] - 20); g.lineTo(R[0], R[1]);
        g.bezierCurveTo(C + w * 0.5, up - c * 0.2 + open * (e.teeth > 1.3 ? 1.25 : 0.42), C - w * 0.5, up - c * 0.2 + open * (e.teeth > 1.3 ? 1.25 : 0.42), ...L); g.fill();
        if (e.teeth > 1.3) { g.strokeStyle = '#8a6f68'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(L[0], y + open * 0.3); g.quadraticCurveTo(C, y - c + open * 0.35, R[0], y + open * 0.3); g.stroke(); for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(C + (i * w) / 4, y - open); g.lineTo(C + (i * w) / 4, y + open * 1.4); g.stroke(); } }
        g.globalAlpha = 1;
      }
      g.restore();
      shape();
      g.strokeStyle = k.ink;
      g.lineWidth = S * 0.0075 * bold;
      g.stroke();
      return;
    }
    if (k.lips > 0.2) {
      g.fillStyle = lip;
      g.beginPath(); g.moveTo(...L); g.quadraticCurveTo(C - w * 0.35, y - S * 0.022 - c * 0.4, C, y - S * 0.012 - c * 0.6); g.quadraticCurveTo(C + w * 0.35, y - S * 0.022 - c * 0.4, ...R); g.quadraticCurveTo(C, y + S * 0.042 - c, ...L); g.fill();
    } else this.line([[C - w * 0.4, y + S * 0.028 - c * 0.7], [C, y + S * 0.034 - c * 0.7], [C + w * 0.4, y + S * 0.028 - c * 0.7]], 3, k.shadow, 0.6);
    this.line([L, [C + skew * 1.5, y - c * 1.1], R], S * (0.0088 + 0.002 * (1 - k.soft)) * bold, k.lips > 0.2 ? shade(lip, -0.6) : k.ink);
    for (const p of [L, R]) this.line([[p[0], p[1] - 2], [p[0], p[1] + 2]], S * 0.011, k.ink, 0.7);
  }

  private forehead(): void {
    const { g, d, look: k } = this, x = C, y = C - S * 0.13, u = S * 0.034, color = d.colors[2] ?? '#c0282f';
    const glow = d.traits.includes('glowing-eyes') || d.traits.includes('aura');
    const draw = (): void => {
      g.beginPath();
      if (k.mark === 0) { g.moveTo(x, y - u * 1.5); g.quadraticCurveTo(x + u, y, x, y + u); g.quadraticCurveTo(x - u, y, x, y - u * 1.5); }
      else if (k.mark === 1) { for (const s of [-1, 0, 1]) { g.moveTo(x + s * u * 0.2, y + u); g.quadraticCurveTo(x + s * u * 1.8 - u * 0.4, y - u * 0.4, x + s * u * 1.1, y - u * (1.5 - Math.abs(s) * 0.7)); g.quadraticCurveTo(x + s * u * 0.8 + u * 0.4, y - u * 0.2, x + s * u * 0.2, y + u); } }
      else if (k.mark === 2) { g.arc(x, y, u * 0.75, 0, TAU); g.moveTo(x + u * 1.6, y); g.arc(x, y, u * 1.6, 0.5, 2.64); }
      else if (k.mark === 3) { g.moveTo(x, y - u * 1.4); g.lineTo(x + u * 0.8, y); g.lineTo(x, y + u * 1.4); g.lineTo(x - u * 0.8, y); g.closePath(); }
      else if (k.mark === 4) { g.moveTo(x, y - u * 1.6); g.quadraticCurveTo(x + u * 0.9, y, x, y + u * 1.6); g.quadraticCurveTo(x - u * 0.9, y, x, y - u * 1.6); g.moveTo(x + u * 0.3, y); g.arc(x, y, u * 0.3, 0, TAU, true); }
      else { g.moveTo(x - u * 1.2, y - u * 1.1); g.arc(x, y - u * 0.7, u * 1.25, Math.PI * 1.05, Math.PI * 1.95, true); g.quadraticCurveTo(x, y + u * 0.4, x - u * 1.2, y - u * 1.1); }
      g.fill();
    };
    g.fillStyle = color;
    draw();
    if (glow) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.35; draw(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }

  private tattoo(): void {
    const { d, look: k } = this, c = blend(d.colors[2] ?? '#234a6a', '#1a1f2c', 0.35), s = k.seed % 2 ? 1 : -1, y = k.y;
    if (k.mark % 3 === 0) for (const e of [-1, 1]) for (const i of [0, 1, 2]) this.line([[C + e * S * 0.36, y + S * (0.05 + i * 0.045)], [C + e * S * (0.2 + i * 0.02), y + S * (0.1 + i * 0.045)]], 11, c, 0.85);
    else if (k.mark % 3 === 1) { this.line([[C + s * k.gap * 0.7, y - S * 0.24], [C + s * k.gap * 1.35, y - S * 0.02], [C + s * k.gap * 0.95, y + S * 0.24]], 13, c, 0.85); this.line([[C + s * k.gap * 1.5, y - S * 0.16], [C + s * k.gap * 1.95, y], [C + s * k.gap * 1.5, y + S * 0.16]], 7, c, 0.85); }
    else for (const e of [-1, 1]) { this.line([[C + e * k.gap, y + S * 0.075], [C + e * k.gap * 1.05, y + S * 0.13], [C + e * k.gap * 0.94, y + S * 0.21]], 12, c, 0.85); this.line([[C + e * k.gap * 1.4, y + S * 0.05], [C + e * k.gap * 1.5, y + S * 0.1], [C + e * k.gap * 1.42, y + S * 0.16]], 8, c, 0.85); }
  }

  /* ---- others ---- */

  private cut(draw: () => void, amount: number): void {
    const g = this.g;
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = amount;
    draw();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** A dark visor where feelings are drawn with light. */
  private robot(e: Expression, x: number, y: number): void {
    const { g, d } = this, c = d.eyes;
    g.fillStyle = shade(d.skin, -0.16);
    g.fillRect(0, C + S * 0.24, S, S * 0.3);
    g.fillStyle = '#0c1016';
    g.beginPath(); g.roundRect(C - S * 0.4, C - S * 0.15, S * 0.8, S * 0.36, S * 0.12); g.fill();
    for (const s of [-1, 1]) {
      const cx = C + s * S * 0.185 + x * S * 0.05, cy = C + S * 0.03 - y * S * 0.03, h = Math.max(0.1, e.open) * S * 0.062 * (1 - e.squint * 0.4), w = S * 0.066 * (e.pupil * 0.5 + 0.5);
      const draw = (): void => {
        g.save(); g.translate(cx, cy); g.scale(s, 1); g.fillStyle = c; g.strokeStyle = c; g.lineWidth = S * 0.024;
        if (e.open < 0.15) { g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(0, e.arc * S * 0.07, w, 0); g.stroke(); }
        else { const t = (e.tilt + e.slant * 0.5) * h * 0.75; g.beginPath(); g.moveTo(-w, -h + Math.max(0, t) * 1.3); g.lineTo(w, -h + Math.max(0, -t) * 1.3); g.lineTo(w, h); g.lineTo(-w, h); g.closePath(); g.lineWidth = S * 0.02; g.stroke(); g.fill(); }
        g.restore();
      };
      draw();
      this.cut(draw, 0.7);
    }
    const bars = 9;
    for (let i = 0; i < bars; i++) {
      const u = (i / (bars - 1)) * 2 - 1, h = S * (0.008 + e.mouth * 0.07 * (0.5 + 0.5 * Math.cos(u * 2.6 + i * 1.7))), yy = C + S * 0.33 - (1 - u * u) * -e.curve * S * 0.03;
      const draw = (): void => { g.fillStyle = c; g.fillRect(C + u * S * 0.12 - S * 0.008, yy - h, S * 0.016, h * 2); };
      draw();
      this.cut(draw, 0.45);
    }
  }

  private skull(e: Expression, x: number): void {
    const { g, d, look: k } = this, bone = d.skin, dark = '#150f10';
    this.blot(C, C + S * 0.12, S * 0.36, S * 0.2, shade(bone, -0.4), 0.5);
    for (const s of [-1, 1]) {
      const cx = C + s * S * 0.18, cy = C + S * 0.045, r = S * 0.1 * mix(0.8, 1.08, clamp(e.open, 0, 1.3));
      g.save(); g.translate(cx, cy); g.rotate(s * (0.12 + e.tilt * 0.28)); g.fillStyle = dark; g.beginPath(); g.ellipse(0, 0, S * 0.105, r, 0, 0, TAU); g.fill(); g.restore();
      if (e.open > 0.1) { const draw = (): void => { g.fillStyle = d.eyes; g.beginPath(); g.arc(cx + x * S * 0.03, cy + S * 0.008, S * 0.022 * (0.6 + e.pupil * 0.5), 0, TAU); g.fill(); }; draw(); this.cut(draw, 0.75); }
    }
    g.fillStyle = dark; g.beginPath(); g.moveTo(C, C + S * 0.13); g.lineTo(C + S * 0.036, C + S * 0.21); g.lineTo(C, C + S * 0.195); g.lineTo(C - S * 0.036, C + S * 0.21); g.closePath(); g.fill();
    const y = C + S * 0.33, w = S * 0.15, open = S * (0.006 + e.mouth * 0.05);
    g.fillStyle = dark; g.beginPath(); g.roundRect(C - w, y - open, w * 2, open * 2, open); g.fill();
    for (let i = -5; i <= 5; i++) this.line([[C + (i * w) / 5.4, y - open - S * 0.032], [C + (i * w) / 5.4, y - open]], 3.6, dark, 0.85);
    for (let i = -5; i <= 5; i++) this.line([[C + (i * w) / 5.4, y + open], [C + (i * w) / 5.4, y + open + S * 0.03]], 3.6, dark, 0.85);
    this.line([[C + S * 0.1, C - S * 0.3], [C + S * 0.06, C - S * 0.2], [C + S * (0.12 + (k.seed % 5) * 0.01), C - S * 0.12]], 3, shade(bone, -0.6), 0.8);
  }

  private golem(e: Expression, x: number, y: number): void {
    const { g, d } = this;
    this.dots(40, shade(d.skin, -0.3), 0.5, r => [r() * S, r() * S], 3, 16);
    for (const s of [-1, 1]) {
      const cx = C + s * S * 0.17, cy = C + S * 0.05;
      g.fillStyle = shade(d.skin, -0.72); g.beginPath(); g.ellipse(cx, cy, S * 0.1, S * 0.07, s * (0.1 + e.tilt * 0.4), 0, TAU); g.fill();
      if (e.open < 0.08) continue;
      const draw = (): void => { g.save(); g.translate(cx + x * S * 0.03, cy - y * S * 0.02); g.rotate(s * e.tilt * 0.4); g.fillStyle = d.eyes; g.beginPath(); g.ellipse(0, 0, S * 0.058, S * 0.036 * clamp(e.open, 0.2, 1.3), 0, 0, TAU); g.fill(); g.restore(); };
      draw();
      this.cut(draw, 0.8);
    }
    const w = S * 0.14 * e.wide, yy = C + S * 0.32, c = -e.curve * S * 0.03, h = S * (0.012 + e.mouth * 0.05);
    g.fillStyle = shade(d.skin, -0.78); g.beginPath(); g.moveTo(C - w, yy + c - h); g.lineTo(C - w * 0.3, yy - h - c * 0.4); g.lineTo(C + w * 0.3, yy - h * 0.7 - c * 0.4); g.lineTo(C + w, yy + c - h); g.lineTo(C + w * 0.8, yy + c + h); g.lineTo(C, yy + h * 1.4 - c * 0.4); g.lineTo(C - w * 0.8, yy + c + h); g.closePath(); g.fill();
  }

  private ghost(e: Expression, x: number, y: number): void {
    const { g } = this, dark = '#0e1626';
    for (const s of [-1, 1]) {
      const cx = C + s * S * 0.175 + x * S * 0.03, cy = C + S * 0.04 - y * S * 0.02, h = S * 0.075 * clamp(e.open, 0.08, 1.4);
      this.blot(cx, cy, S * 0.13, S * 0.13, dark, 0.7);
      g.fillStyle = dark; g.beginPath(); g.ellipse(cx, cy, S * 0.058, h, s * (0.1 + e.tilt * 0.35), 0, TAU); g.fill();
    }
    const h = S * (0.012 + e.mouth * 0.09), c = -e.curve * S * 0.03, w = S * 0.07 * e.wide, yy = C + S * 0.31;
    g.fillStyle = dark; g.beginPath(); g.moveTo(C - w, yy + c); g.quadraticCurveTo(C, yy - h - c, C + w, yy + c); g.quadraticCurveTo(C, yy + h * 1.6 - c, C - w, yy + c); g.fill();
  }

  dispose(): void {
    this.texture.dispose();
  }
}
