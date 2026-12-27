/** Small signal processing toolbox: enough to turn two recorded voices into a whole cast. */
import { hash } from '@nv/core';

export type Effect = 'huge' | 'tiny' | 'metal' | 'ghost' | 'bone' | 'thought' | 'dream';

/** Plays a signal faster or slower, which moves its pitch: ratio 1.2 sounds higher and lasts less. */
export function repitch(samples: Float32Array, ratio: number): Float32Array {
  if (Math.abs(ratio - 1) < 0.005) return samples;
  // Going up folds the highest frequencies back; soften them first.
  const source = ratio > 1.08 ? lowpass(samples, 0.46 / ratio) : samples;
  const result = new Float32Array(Math.floor(source.length / ratio));
  for (let i = 0; i < result.length; i++) {
    const x = i * ratio;
    const at = Math.floor(x);
    const t = x - at;
    const a = source[at - 1] ?? 0, b = source[at] ?? 0, c = source[at + 1] ?? 0, d = source[at + 2] ?? 0;
    result[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  return result;
}

/** Second-order filters; `cutoff` is a fraction of the sample rate. */
function biquad(samples: Float32Array, b0: number, b1: number, b2: number, a1: number, a2: number): Float32Array {
  const result = new Float32Array(samples.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    result[i] = y;
  }
  return result;
}

export function lowpass(samples: Float32Array, cutoff: number): Float32Array {
  const w = 2 * Math.PI * Math.min(0.49, cutoff);
  const alpha = Math.sin(w) / 1.414;
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return biquad(samples, (1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0);
}

export function highpass(samples: Float32Array, cutoff: number): Float32Array {
  const w = 2 * Math.PI * Math.min(0.49, cutoff);
  const alpha = Math.sin(w) / 1.414;
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return biquad(samples, (1 + cos) / 2 / a0, -(1 + cos) / a0, (1 + cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0);
}

/** A room: four echoes that feed themselves, smeared by two all-pass filters. The tail makes the result longer. */
export function reverb(samples: Float32Array, rate: number, wet: number, size = 1, decay = 0.76): Float32Array {
  const tail = Math.floor(rate * 0.55 * size);
  const length = samples.length + tail;
  const sum = new Float32Array(length);
  for (const time of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const delay = Math.floor(rate * time * size);
    const line = new Float32Array(delay);
    let damp = 0;
    for (let i = 0; i < length; i++) {
      const echo = line[i % delay];
      damp = echo * 0.6 + damp * 0.4;
      line[i % delay] = (samples[i] ?? 0) + damp * decay;
      sum[i] += echo * 0.25;
    }
  }
  for (const time of [0.005, 0.0017]) {
    const delay = Math.floor(rate * time * size);
    const line = new Float32Array(delay);
    for (let i = 0; i < length; i++) {
      const held = line[i % delay];
      const x = sum[i] + held * 0.7;
      line[i % delay] = x;
      sum[i] = held - x * 0.7;
    }
  }
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) result[i] = (samples[i] ?? 0) * (1 - wet * 0.35) + sum[i] * wet;
  return result;
}

/** A copy that drifts in time against the original. */
function chorus(samples: Float32Array, rate: number, depth: number, speed: number, mix: number): Float32Array {
  const result = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const x = i - rate * (0.012 + depth * (0.5 + 0.5 * Math.sin((2 * Math.PI * speed * i) / rate)));
    const at = Math.floor(x);
    const other = at < 0 ? 0 : samples[at] + ((samples[at + 1] ?? 0) - samples[at]) * (x - at);
    result[i] = samples[i] * (1 - mix * 0.4) + other * mix;
  }
  return result;
}

export function applyEffect(samples: Float32Array, rate: number, effect: Effect | undefined): Float32Array {
  switch (effect) {
    case undefined:
      return samples;
    case 'huge':
      return reverb(chorus(samples, rate, 0.004, 0.7, 0.5), rate, 0.22, 1.5);
    case 'tiny':
      return reverb(chorus(highpass(samples, 260 / rate), rate, 0.002, 5, 0.35), rate, 0.18, 0.6);
    case 'metal': {
      const result = new Float32Array(samples.length);
      const echo = Math.floor(rate * 0.0062);
      for (let i = 0; i < samples.length; i++) {
        const ring = Math.sin((2 * Math.PI * 58 * i) / rate);
        result[i] = samples[i] * (0.55 + 0.45 * ring) + (samples[i - echo] ?? 0) * 0.45;
      }
      return result;
    }
    case 'ghost':
      return reverb(chorus(highpass(samples, 220 / rate), rate, 0.006, 0.35, 0.7), rate, 0.6, 1.7, 0.84);
    case 'bone': {
      const thin = highpass(samples, 420 / rate);
      const echo = Math.floor(rate * 0.011);
      return thin.map((x, i) => x * 0.8 + (thin[i - echo] ?? 0) * 0.5);
    }
    case 'thought':
      return reverb(samples, rate, 0.28, 0.8);
    case 'dream':
      return reverb(samples, rate, 0.34, 1.6, 0.8);
  }
}

export function loudness(samples: Float32Array): number {
  let sum = 0;
  let count = 0;
  // Only what sounds: silence between words says nothing about level.
  for (const x of samples) {
    if (Math.abs(x) < 0.008) continue;
    sum += x * x;
    count++;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

export function level(samples: Float32Array, target: number): Float32Array {
  const now = loudness(samples);
  if (!now) return samples;
  let peak = 0;
  for (const x of samples) peak = Math.max(peak, Math.abs(x));
  const gain = Math.min(target / now, 0.97 / peak);
  return samples.map(x => x * gain);
}

/** The usual pitch of a voice in hertz, by looking for the delay at which the signal repeats itself. */
export function pitchOf(samples: Float32Array, rate: number): number {
  const smooth = lowpass(samples, 900 / rate);
  const size = Math.floor(rate * 0.045);
  const low = Math.floor(rate / 420);
  const high = Math.floor(rate / 65);
  const found: number[] = [];
  for (let start = 0; start + size + high < smooth.length; start += Math.floor(rate * 0.03)) {
    let energy = 0;
    for (let i = 0; i < size; i++) energy += smooth[start + i] ** 2;
    if (energy / size < 0.0009) continue;
    let best = 0;
    let bestScore = 0;
    for (let lag = low; lag <= high; lag++) {
      let cross = 0;
      let other = 0;
      for (let i = 0; i < size; i += 2) {
        cross += smooth[start + i] * smooth[start + i + lag];
        other += smooth[start + i + lag] ** 2;
      }
      const score = (2 * cross) / Math.sqrt(energy * 2 * other + 1e-9);
      // A longer delay also repeats; prefer the first good one.
      if (score > bestScore * 1.06) {
        bestScore = score;
        best = lag;
      }
    }
    if (bestScore > 0.75 && best) found.push(rate / best);
  }
  found.sort((a, b) => a - b);
  return found[found.length >> 1] ?? 0;
}

export const silence = (seconds: number, rate: number): Float32Array => new Float32Array(Math.max(0, Math.round(seconds * rate)));

export function concat(parts: readonly Float32Array[]): Float32Array {
  const result = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

export function toPcm(samples: Float32Array): Buffer {
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  return pcm;
}

export function toWav(samples: Float32Array, rate: number): Buffer {
  const pcm = toPcm(samples);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** A stable number in [0, 1) for a name. */
export const fraction = (name: string): number => (hash(name) >>> 0) / 4294967296;
