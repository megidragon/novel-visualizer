/**
 * The sound of the place, made on the spot from noise and a few oscillators:
 * rain, wind, sea, fire, crickets, a city, the hum of a ship.
 */
import type { FxId, LocationDesign, Scene } from '@nv/core';

type Bed = 'rain' | 'wind' | 'sea' | 'stream' | 'fire' | 'crickets' | 'birds' | 'city' | 'hum' | 'cave';

const NIGHT = new Set(['dusk', 'night', 'moonlit', 'eclipse', 'blood-moon', 'aurora', 'cosmos']);

/** How loud each sound is in a scene. */
export function mix(scene: Scene, place: LocationDesign | undefined): Partial<Record<Bed, number>> {
  const beds: Partial<Record<Bed, number>> = {}, add = (bed: Bed, level: number): void => { beds[bed] = Math.max(beds[bed] ?? 0, level); };
  const inside = place?.inside ?? false, muffle = inside ? 0.35 : 1, night = NIGHT.has(scene.time);
  for (const w of scene.weather) {
    if (w === 'rain') add('rain', 0.55 * muffle);
    if (w === 'storm') { add('rain', 0.8 * muffle); add('wind', 0.6 * muffle); }
    if (w === 'blizzard' || w === 'sandstorm') add('wind', 0.85 * muffle);
    if (w === 'snow' || w === 'dust' || w === 'mist' || w === 'fog') add('wind', 0.22 * muffle);
    if (w === 'embers' || w === 'ash') add('fire', 0.35);
  }
  if (!place) return beds;
  if (inside) {
    if (place.props.some(p => ['fireplace', 'forge', 'campfire', 'brazier'].includes(p)) || place.room === 'forge') add('fire', 0.5);
    if (place.room === 'command-deck' || place.room === 'laboratory' || place.culture === 'scifi') add('hum', 0.4);
    if (place.room === 'crypt' || place.room === 'dungeon') add('cave', 0.5);
    if (place.room === 'ship-cabin') add('sea', 0.3);
    return beds;
  }
  if (place.water === 'sea' || place.land === 'shore' || place.land === 'island' || place.backdrop === 'ocean') add('sea', 0.6);
  if (place.water === 'river' || place.water === 'canal') add('stream', 0.35);
  if (place.water === 'waterfall') add('stream', 0.7);
  if (['peaks', 'dunes', 'cliff', 'canyon', 'floating', 'crater'].includes(place.land)) add('wind', 0.35);
  if (place.land === 'cavern') add('cave', 0.6);
  if (place.props.includes('campfire') || place.props.includes('bonfire') || place.water === 'lava') add('fire', 0.55);
  if (place.backdrop === 'megacity' || place.backdrop === 'skyline' || place.culture === 'industrial') add('city', 0.4);
  if (scene.time === 'cosmos' || place.backdrop === 'planets') add('hum', 0.3);
  const green = place.flora.length > 0 && !scene.weather.some(w => w === 'storm' || w === 'snow' || w === 'blizzard');
  if (green && night && place.land !== 'cavern') add('crickets', 0.3);
  if (green && ['dawn', 'morning', 'noon', 'golden'].includes(scene.time)) add('birds', 0.3);
  if (!Object.keys(beds).length) add('wind', 0.14);
  return beds;
}

export class Ambience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly beds = new Map<Bed, { gain: GainNode; stop: () => void }>();
  private noise: AudioBuffer | null = null;

  /** `level` 0 fades everything out. */
  set(scene: Scene, place: LocationDesign | undefined, level: number): void {
    if (level <= 0 && !this.context) return;
    if (!navigator.userActivation?.hasBeenActive) return;
    const context = this.open(), wanted = level > 0 ? mix(scene, place) : {};
    this.master!.gain.setTargetAtTime(level * 0.5, context.currentTime, 0.4);
    for (const [bed, playing] of this.beds) {
      if (wanted[bed]) continue;
      playing.gain.gain.setTargetAtTime(0, context.currentTime, 0.5);
      this.beds.delete(bed);
      setTimeout(playing.stop, 2600);
    }
    for (const [bed, volume] of Object.entries(wanted) as [Bed, number][]) {
      const playing = this.beds.get(bed) ?? this.make(bed);
      this.beds.set(bed, playing);
      playing.gain.gain.setTargetAtTime(volume, context.currentTime, 0.9);
    }
  }

  /** One-off sounds of the effects. */
  strike(fx: FxId): void {
    const { context, master } = this;
    if (!context || !master || context.state !== 'running') return;
    const now = context.currentTime;
    const burst = (delay: number, length: number, from: number, to: number, volume: number, q = 0.8): void => {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = this.noise;
      source.loop = true;
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, now + delay);
      filter.frequency.exponentialRampToValueAtTime(to, now + delay + length);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(volume, now + delay + Math.min(0.05, length * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + length);
      source.connect(filter).connect(gain).connect(master);
      source.start(now + delay, Math.random());
      source.stop(now + delay + length + 0.1);
    };
    const chime = (notes: number[], length: number, volume: number): void => notes.forEach((note, i) => {
      const oscillator = context.createOscillator(), gain = context.createGain(), at = now + i * 0.07;
      oscillator.frequency.value = note;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      oscillator.connect(gain).connect(master);
      oscillator.start(at);
      oscillator.stop(at + length + 0.1);
    });
    if (fx === 'lightning') { burst(0.15, 0.25, 3000, 700, 1.4); burst(0.3, 2.8, 160, 50, 3, 0.5); }
    else if (fx === 'explosion' || fx === 'meteor') { burst(0, 0.3, 1200, 200, 1.6); burst(0.05, 2, 140, 45, 3, 0.5); }
    else if (fx === 'shockwave' || fx === 'shake') burst(0, 1.4, 130, 45, 2.6, 0.6);
    else if (fx === 'slash' || fx === 'sword-rain') { burst(0, 0.26, 1800, 5200, 3.6, 2.5); if (fx === 'sword-rain') for (let i = 1; i < 6; i++) burst(i * 0.13, 0.2, 1500 + i * 300, 5000, 2.4, 3); }
    else if (fx === 'fire') burst(0, 1.3, 260, 900, 1.2, 0.6);
    else if (fx === 'beam' || fx === 'portal') burst(0, 1.6, 300, 2400, 2.8, 5);
    else if (fx === 'sparkle' || fx === 'magic-circle' || fx === 'runes' || fx === 'aura' || fx === 'light-rays') chime([1046.500, 1318.500, 1568, 2093], 1.6, 0.13);
    else if (fx === 'darkness') burst(0, 2.4, 220, 55, 1.6, 1.4);
  }

  close(): void {
    for (const { stop } of this.beds.values()) stop();
    this.beds.clear();
    void this.context?.close();
    this.context = null;
  }

  private open(): AudioContext {
    if (this.context) {
      void this.context.resume();
      return this.context;
    }
    const context = (this.context = new AudioContext());
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.03 * white) / 1.03;
      data[i] = white * 0.35 + brown * 2.4;
    }
    return context;
  }

  private make(bed: Bed): { gain: GainNode; stop: () => void } {
    const context = this.context!, gain = context.createGain(), nodes: AudioScheduledSourceNode[] = [], timers: number[] = [];
    gain.gain.value = 0;
    gain.connect(this.master!);
    const wash = (type: BiquadFilterType, frequency: number, q: number, volume: number, sway?: { rate: number; depth: number; tone?: number }): void => {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), level = context.createGain();
      source.buffer = this.noise;
      source.loop = true;
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      level.gain.value = volume;
      source.connect(filter).connect(level).connect(gain);
      source.start(0, Math.random() * 3);
      nodes.push(source);
      if (sway) {
        const slow = context.createOscillator(), depth = context.createGain();
        slow.frequency.value = sway.rate;
        depth.gain.value = volume * sway.depth;
        slow.connect(depth).connect(level.gain);
        if (sway.tone) {
          const tone = context.createGain();
          tone.gain.value = sway.tone;
          slow.connect(tone).connect(filter.frequency);
        }
        slow.start();
        nodes.push(slow);
      }
    };
    /** Something that happens now and then. */
    const now = (every: [number, number], sound: (at: number) => void): void => {
      const again = (): void => {
        if (context.state === 'running') sound(context.currentTime);
        timers[0] = window.setTimeout(again, (every[0] + Math.random() * (every[1] - every[0])) * 1000);
      };
      timers[0] = window.setTimeout(again, Math.random() * every[1] * 1000);
    };
    const tone = (at: number, from: number, to: number, length: number, volume: number, type: OscillatorType = 'sine'): void => {
      const oscillator = context.createOscillator(), level = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, at);
      oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
      level.gain.setValueAtTime(0.0001, at);
      level.gain.exponentialRampToValueAtTime(volume, at + length * 0.25);
      level.gain.exponentialRampToValueAtTime(0.0001, at + length);
      oscillator.connect(level).connect(gain);
      oscillator.start(at);
      oscillator.stop(at + length + 0.02);
    };
    switch (bed) {
      case 'rain': wash('highpass', 1400, 0.4, 0.55); wash('bandpass', 420, 0.6, 0.35); break;
      case 'wind': wash('bandpass', 380, 1.6, 1.1, { rate: 0.09, depth: 0.7, tone: 170 }); wash('bandpass', 820, 5, 0.3, { rate: 0.13, depth: 0.9, tone: 240 }); break;
      case 'sea': wash('lowpass', 520, 0.3, 0.9, { rate: 0.1, depth: 0.75, tone: 240 }); wash('highpass', 1800, 0.3, 0.12, { rate: 0.1, depth: 0.9 }); break;
      case 'stream': wash('bandpass', 900, 0.7, 0.7, { rate: 0.4, depth: 0.18 }); wash('lowpass', 300, 0.4, 0.5); break;
      case 'fire': wash('lowpass', 220, 0.6, 0.9, { rate: 0.7, depth: 0.3 }); now([0.05, 0.5], at => tone(at, 1400 + Math.random() * 2600, 300, 0.02 + Math.random() * 0.03, 0.12, 'square')); break;
      case 'crickets': now([0.5, 1.3], at => { for (let i = 0; i < 4; i++) tone(at + i * 0.045, 4300, 4350, 0.032, 0.28); }); break;
      case 'birds': now([1.4, 5], at => { const base = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) tone(at + i * 0.14, base * (1 + Math.random() * 0.3), base * (0.8 + Math.random() * 0.5), 0.09, 0.22); }); wash('bandpass', 500, 0.8, 0.12, { rate: 0.1, depth: 0.6 }); break;
      case 'city': wash('lowpass', 190, 0.6, 1.1, { rate: 0.07, depth: 0.3 }); now([4, 11], at => tone(at, 320 + Math.random() * 90, 300, 0.5, 0.02, 'sawtooth')); break;
      case 'hum': for (const [f, v] of [[55, 0.16], [110.400, 0.07], [165, 0.03]]) { const o = context.createOscillator(), level = context.createGain(); o.frequency.value = f; level.gain.value = v; o.connect(level).connect(gain); o.start(); nodes.push(o); } wash('bandpass', 240, 3, 0.18); break;
      case 'cave': wash('lowpass', 160, 0.9, 0.9, { rate: 0.05, depth: 0.5 }); now([1.6, 5], at => { const f = 900 + Math.random() * 700; tone(at, f, f * 1.5, 0.07, 0.1); tone(at + 0.24, f, f * 1.4, 0.06, 0.03); }); break;
    }
    return { gain, stop: () => { for (const t of timers) clearTimeout(t); for (const node of nodes) try { node.stop(); } catch { /* it had already ended */ } gain.disconnect(); } };
  }
}
