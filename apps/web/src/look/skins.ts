/**
 * How each art style writes: typefaces, paper, balloons and captions.
 *
 * The stage draws the picture and this draws everything around it, so that a
 * book looks like one thing from its cover to its last subtitle.
 */
import type { ArtId } from '@nv/core';
import type { CSSProperties } from 'react';
import type { ShapeId } from './outline.ts';

export interface Box {
  shape: ShapeId | 'none';
  fill: string;
  color: string;
  stroke?: string;
  line?: number;
  radius?: number;
  wobble?: number;
  /** A second line inside the first. */
  inner?: { gap: number; line: number; color: string };
  /** The same shape again, underneath and to one side. */
  under?: { x: number; y: number; color: string };
  glow?: string;
  /** Space around the text: vertical and horizontal, in em. */
  pad?: [number, number];
  /** Shadow or outline of the letters. */
  letters?: string;
}

export interface Skin {
  paper: string;
  ink: string;
  accent: string;
  onAccent: string;
  dark?: boolean;
  /** Corners of buttons and fields. */
  radius: number;
  title: { family: string; weight: number; size?: number; caps?: boolean; tracking?: string; italic?: boolean; leading?: number };
  text: { family: string; weight: number; size?: number; leading?: number; tracking?: string };
  align: 'center' | 'left';
  /** Words waiting to be read are faint, or are not there yet. */
  reveal: 'faint' | 'typed';
  narration: Box;
  speech: Box;
  thought: Box;
  shout?: Partial<Box>;
}

const serif = (name: string): string => `'${name}', Georgia, serif`;
const sans = (name: string): string => `'${name}', system-ui, sans-serif`;

export const SKINS: Record<ArtId, Skin> = {
  ink: {
    paper: '#f2ecdf', ink: '#1c1b1f', accent: '#b02a22', onAccent: '#fbf3e4', radius: 2,
    title: { family: serif('Zen Antique'), weight: 400, tracking: '-0.01em' }, text: { family: serif('Klee One'), weight: 600, size: 0.98 }, align: 'center', reveal: 'faint',
    narration: { shape: 'brush', fill: '#1c1b1fe0', color: '#f6f0e2', wobble: 5, pad: [0.75, 2] },
    speech: { shape: 'torn', fill: '#f8f3e6f2', color: '#1c1b1f', stroke: '#1c1b1f', line: 1.6, wobble: 2.4 },
    thought: { shape: 'cloud', fill: '#f8f3e6e0', color: '#3d3a40', stroke: '#8d877d', line: 1.2, wobble: 1.5, pad: [0.9, 1.4] },
  },
  watercolor: {
    paper: '#fbf8f1', ink: '#3a3948', accent: '#2f7391', onAccent: '#ffffff', radius: 14,
    title: { family: serif('Averia Serif Libre'), weight: 700, tracking: '-0.015em' }, text: { family: serif('Averia Serif Libre'), weight: 400 }, align: 'center', reveal: 'faint',
    narration: { shape: 'torn', fill: '#fdfaf3ee', color: '#3a3948', wobble: 5, under: { x: 0, y: 5, color: '#3a394826' }, pad: [0.8, 1.7] },
    speech: { shape: 'oval', fill: '#fffdf8f5', color: '#2f2f3c', stroke: '#5d6478', line: 1.4, wobble: 3 },
    thought: { shape: 'cloud', fill: '#eaf3f6ec', color: '#3c4a5c', wobble: 3, pad: [0.9, 1.5] },
  },
  engraving: {
    paper: '#ece2cc', ink: '#1e1812', accent: '#7c2d1c', onAccent: '#f6ecd6', radius: 0,
    title: { family: serif('IM Fell English'), weight: 400, italic: true, size: 1.12, leading: 0.96 }, text: { family: serif('IM Fell English'), weight: 400, size: 1.1, leading: 1.3 }, align: 'center', reveal: 'faint',
    narration: { shape: 'rect', fill: '#efe6d2f5', color: '#1e1812', stroke: '#1e1812', line: 2.4, inner: { gap: 5, line: 0.8, color: '#1e1812' }, pad: [0.85, 1.6] },
    speech: { shape: 'round', radius: 16, fill: '#f3ebd9', color: '#1e1812', stroke: '#1e1812', line: 1.5, inner: { gap: 3.5, line: 0.6, color: '#1e181299' } },
    thought: { shape: 'cloud', fill: '#f3ebd9e8', color: '#3b3128', stroke: '#1e1812', line: 1, pad: [0.9, 1.5] },
  },
  anime: {
    paper: '#f3f8ff', ink: '#1d2145', accent: '#d9284f', onAccent: '#ffffff', radius: 12,
    title: { family: sans('M PLUS Rounded 1c'), weight: 900, tracking: '-0.02em' }, text: { family: sans('M PLUS Rounded 1c'), weight: 700, size: 0.96 }, align: 'center', reveal: 'faint',
    narration: { shape: 'none', fill: 'none', color: '#ffffff', letters: 'outline #14163a' },
    speech: { shape: 'oval', fill: '#ffffff', color: '#1d2145', stroke: '#1d2145', line: 2.6 },
    thought: { shape: 'cloud', fill: '#ffffffe6', color: '#454b7a', stroke: '#454b7a', line: 1.8, pad: [0.9, 1.5] },
    shout: { shape: 'burst', line: 3 },
  },
  papercut: {
    paper: '#f5ecd9', ink: '#38302c', accent: '#b83e1b', onAccent: '#fff5e4', radius: 3,
    title: { family: sans('Londrina Solid'), weight: 900, caps: true, size: 1.12, leading: 0.94 }, text: { family: sans('Londrina Solid'), weight: 400, size: 1.14, leading: 1.26, tracking: '0.012em' }, align: 'center', reveal: 'faint',
    narration: { shape: 'notched', radius: 12, fill: '#f7eedb', color: '#38302c', under: { x: 5, y: 7, color: '#2b1f1a66' }, inner: { gap: 7, line: 1.4, color: '#d2512a' }, pad: [0.95, 1.8] },
    speech: { shape: 'round', radius: 20, fill: '#fffaf0', color: '#38302c', under: { x: 4, y: 6, color: '#2b1f1a5c' } },
    thought: { shape: 'cloud', fill: '#dfeae2', color: '#38302c', under: { x: 4, y: 6, color: '#2b1f1a4d' }, pad: [0.95, 1.5] },
    shout: { shape: 'burst', fill: '#ffd25e' },
  },
  clay: {
    paper: '#f4e9dd', ink: '#42332b', accent: '#b6461f', onAccent: '#fff7ef', radius: 22,
    title: { family: sans('Fredoka Variable'), weight: 640, tracking: '-0.02em' }, text: { family: sans('Fredoka Variable'), weight: 460, size: 1.02 }, align: 'center', reveal: 'faint',
    narration: { shape: 'round', radius: 26, wobble: 2.4, fill: '#fbe9cf', color: '#42332b', under: { x: 0, y: 7, color: '#b98a5c' }, pad: [0.8, 1.7] },
    speech: { shape: 'oval', wobble: 2.4, fill: '#ffffff', color: '#42332b', under: { x: 0, y: 7, color: '#cbb9ab' } },
    thought: { shape: 'cloud', wobble: 2, fill: '#dcecf2', color: '#3b4a55', under: { x: 0, y: 6, color: '#9db9c6' }, pad: [0.9, 1.5] },
    shout: { fill: '#ffd36b', under: { x: 0, y: 7, color: '#c98f2a' } },
  },
  pixel: {
    paper: '#1b1a2b', ink: '#f4f1de', accent: '#ffcc4d', onAccent: '#1b1a2b', dark: true, radius: 0,
    title: { family: sans('Pixelify Sans Variable'), weight: 700, size: 0.98 }, text: { family: sans('Pixelify Sans Variable'), weight: 500, size: 1.02, leading: 1.36 }, align: 'left', reveal: 'typed',
    narration: { shape: 'pixel', radius: 8, fill: '#1b1a2bf2', color: '#f4f1de', stroke: '#f4f1de', line: 4, inner: { gap: 7, line: 4, color: '#5c6bc0' }, pad: [1.05, 1.5] },
    speech: { shape: 'pixel', radius: 8, fill: '#f4f1de', color: '#1b1a2b', stroke: '#1b1a2b', line: 4 },
    thought: { shape: 'pixel', radius: 8, fill: '#2d3561f2', color: '#c9e4ff', stroke: '#c9e4ff', line: 4 },
  },
  noir: {
    paper: '#121214', ink: '#ece9e2', accent: '#d8262f', onAccent: '#ffffff', dark: true, radius: 0,
    title: { family: serif('Special Elite'), weight: 400, tracking: '-0.03em', leading: 1 }, text: { family: serif('Special Elite'), weight: 400, size: 0.95, leading: 1.6 }, align: 'left', reveal: 'typed',
    narration: { shape: 'none', fill: 'none', color: '#ece9e2', letters: 'strip #0b0b0d' },
    speech: { shape: 'rect', fill: '#f1eee6', color: '#0b0b0d', under: { x: 6, y: 6, color: '#0b0b0dcc' } },
    thought: { shape: 'none', fill: 'none', color: '#0b0b0d', letters: 'strip #e9e6ddf0' },
  },
  pop: {
    paper: '#fff4d6', ink: '#15131a', accent: '#d92920', onAccent: '#ffffff', radius: 0,
    title: { family: sans('Bangers'), weight: 400, size: 1.22, tracking: '0.015em', leading: 0.92 }, text: { family: sans('Comic Neue'), weight: 700, size: 1.03, leading: 1.26 }, align: 'left', reveal: 'faint',
    narration: { shape: 'rect', fill: '#ffe14a', color: '#15131a', stroke: '#15131a', line: 3.4, under: { x: 6, y: 6, color: '#15131a' }, pad: [0.65, 1] },
    speech: { shape: 'oval', fill: '#ffffff', color: '#15131a', stroke: '#15131a', line: 3.6 },
    thought: { shape: 'cloud', fill: '#d6f1ff', color: '#15131a', stroke: '#15131a', line: 3, pad: [0.9, 1.5] },
    shout: { shape: 'burst', fill: '#fff06a', line: 4.2 },
  },
  stained: {
    paper: '#14162e', ink: '#f3e4b4', accent: '#d9a53a', onAccent: '#14162e', dark: true, radius: 3,
    title: { family: serif('Grenze Gotisch Variable'), weight: 560, size: 1.18, leading: 0.94 }, text: { family: serif('Grenze Gotisch Variable'), weight: 420, size: 1.22, leading: 1.2, tracking: '0.008em' }, align: 'center', reveal: 'faint',
    narration: { shape: 'chamfer', radius: 16, fill: '#1a1d42f5', color: '#f7e8ba', stroke: '#08070d', line: 8, inner: { gap: 7, line: 2, color: '#d9a53a' }, pad: [1, 1.9] },
    speech: { shape: 'round', radius: 22, fill: '#f8e9bd', color: '#1b1722', stroke: '#08070d', line: 6 },
    thought: { shape: 'oval', fill: '#27566af2', color: '#e5f4ee', stroke: '#08070d', line: 6 },
  },
  neon: {
    paper: '#0c0819', ink: '#ece8ff', accent: '#ff3fa4', onAccent: '#12051a', dark: true, radius: 4,
    title: { family: sans('Tilt Neon'), weight: 400, size: 1.04 }, text: { family: sans('Tilt Neon'), weight: 400, size: 1 }, align: 'left', reveal: 'faint',
    narration: { shape: 'chamfer', radius: 12, fill: '#0c0819d9', color: '#d9f8ff', stroke: '#2de2e6', line: 2, glow: '#2de2e6', pad: [0.85, 1.5] },
    speech: { shape: 'round', radius: 12, fill: '#14091fe6', color: '#ffe3f4', stroke: '#ff3fa4', line: 2.2, glow: '#ff3fa4' },
    thought: { shape: 'round', radius: 26, fill: '#0f0d2bd9', color: '#dcd4ff', stroke: '#8f7bff', line: 1.6, glow: '#8f7bff' },
  },
  oil: {
    paper: '#1f1711', ink: '#f1e4c8', accent: '#cf9b3f', onAccent: '#1f1711', dark: true, radius: 2,
    title: { family: serif('Cormorant Garamond Variable'), weight: 600, size: 1.16, leading: 0.94, tracking: '-0.015em' }, text: { family: serif('Cormorant Garamond Variable'), weight: 600, size: 1.14, leading: 1.26 }, align: 'center', reveal: 'faint',
    narration: { shape: 'none', fill: 'none', color: '#f8ecd2', letters: 'shade #140d08' },
    speech: { shape: 'notched', radius: 9, fill: '#241a12f0', color: '#f6e8cb', stroke: '#b98b3c', line: 1.8, inner: { gap: 4, line: 0.7, color: '#b98b3c99' } },
    thought: { shape: 'none', fill: 'none', color: '#ecdcb8', letters: 'shade #140d08' },
  },
  ukiyoe: {
    paper: '#ecdfc2', ink: '#1b2233', accent: '#c03a29', onAccent: '#f8edd4', radius: 0,
    title: { family: serif('Zen Antique'), weight: 400, tracking: '-0.02em', leading: 1.02 }, text: { family: serif('Zen Antique'), weight: 400, size: 0.96, leading: 1.44 }, align: 'left', reveal: 'faint',
    narration: { shape: 'rect', wobble: 0.8, fill: '#c03a29', color: '#fbf0d8', stroke: '#1b2233', line: 2, pad: [0.75, 1.3] },
    speech: { shape: 'rect', wobble: 1.2, fill: '#f3e8ce', color: '#1b2233', stroke: '#1b2233', line: 2 },
    thought: { shape: 'cloud', fill: '#dfe3da', color: '#1b2233', stroke: '#1b2233', line: 1.6, pad: [0.9, 1.5] },
  },
  shadow: {
    paper: '#1b0f0a', ink: '#ffd99a', accent: '#ff9b45', onAccent: '#1b0f0a', dark: true, radius: 8,
    title: { family: serif('Almendra'), weight: 700, size: 1.06, leading: 1 }, text: { family: serif('Almendra'), weight: 400, size: 1.08, leading: 1.34 }, align: 'center', reveal: 'faint',
    narration: { shape: 'brush', wobble: 4, fill: '#140906f0', color: '#ffd99a', pad: [0.8, 2] },
    speech: { shape: 'round', radius: 22, wobble: 1, fill: '#140906', color: '#ffe3b3' },
    thought: { shape: 'cloud', fill: '#140906e6', color: '#ffc98a', pad: [0.9, 1.5] },
  },
  pencil: {
    paper: '#f9f6ee', ink: '#3a3540', accent: '#33719f', onAccent: '#ffffff', radius: 10,
    title: { family: sans('Patrick Hand'), weight: 400, size: 1.14, leading: 0.98 }, text: { family: sans('Patrick Hand'), weight: 400, size: 1.14, leading: 1.28 }, align: 'center', reveal: 'faint',
    narration: { shape: 'torn', wobble: 2, fill: '#fffdf7f7', color: '#3a3540', stroke: '#6b6470', line: 1.2, inner: { gap: -2.5, line: 0.8, color: '#6b647088' }, pad: [0.75, 1.5] },
    speech: { shape: 'oval', wobble: 2.4, fill: '#ffffff', color: '#3a3540', stroke: '#4a4450', line: 1.6, inner: { gap: -2, line: 0.9, color: '#4a445077' } },
    thought: { shape: 'cloud', wobble: 2, fill: '#eef4fb', color: '#3f5570', stroke: '#5f7ea3', line: 1.4, pad: [0.9, 1.5] },
  },
  mosaic: {
    paper: '#f0e4c4', ink: '#2b1e13', accent: '#1e6184', onAccent: '#fbf1d8', radius: 2,
    title: { family: serif('Cinzel Variable'), weight: 640, size: 0.9, tracking: '-0.01em', leading: 1.02 }, text: { family: serif('Forum'), weight: 400, size: 1.14, leading: 1.26 }, align: 'center', reveal: 'faint',
    narration: { shape: 'chamfer', radius: 9, fill: '#f3e8cbf7', color: '#2b1e13', stroke: '#8a4f1e', line: 5, inner: { gap: 6, line: 2.6, color: '#1e6184' }, pad: [1, 1.8] },
    speech: { shape: 'round', radius: 10, fill: '#fbf4e0', color: '#2b1e13', stroke: '#8a4f1e', line: 4 },
    thought: { shape: 'round', radius: 24, fill: '#d6e4e2', color: '#1d3b45', stroke: '#1e6184', line: 4 },
  },
};

/** The variables every page and control is painted with. */
export function skinVars(skin: Skin): CSSProperties {
  return {
    '--paper': skin.paper, '--ink': skin.ink, '--accent': skin.accent, '--on-accent': skin.onAccent, '--radius': `${skin.radius}px`,
    '--line': 'color-mix(in oklab, var(--ink) 26%, transparent)', '--soft': 'color-mix(in oklab, var(--ink) 80%, var(--paper))', '--field': 'color-mix(in oklab, var(--ink) 7%, var(--paper))',
    '--title': skin.title.family, '--title-weight': skin.title.weight, '--title-size': skin.title.size ?? 1, '--title-tracking': skin.title.tracking ?? '0', '--title-leading': skin.title.leading ?? 1.02,
    '--title-case': skin.title.caps ? 'uppercase' : 'none', '--title-style': skin.title.italic ? 'italic' : 'normal',
    '--text': skin.text.family, '--text-weight': skin.text.weight, '--text-size': skin.text.size ?? 1, '--text-leading': skin.text.leading ?? 1.4, '--text-tracking': skin.text.tracking ?? '0',
    colorScheme: skin.dark ? 'dark' : 'light',
  } as CSSProperties;
}
