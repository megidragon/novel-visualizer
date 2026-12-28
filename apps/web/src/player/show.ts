/**
 * Plays a chapter: keeps the clock, tells the stage when each line starts and
 * tells the page what to write.
 *
 * The clock is the recorded voice when there is one. Without it, the browser
 * reads aloud, and if it cannot, every line lasts what it takes to read it.
 */
import { pauseAfter, readingTime, timeline, type Beat, type Bible, type Scene, type Timeline } from '@nv/core';
import type { Stage } from '@nv/stage';

export type Voice = 'recorded' | 'browser' | 'silent';

export interface ShowState {
  scene: number;
  beat: number;
  playing: boolean;
  /** The curtain is still up: the title of the scene is on screen. */
  opening: boolean;
  ended: boolean;
  voice: Voice;
}

export interface ShowOptions {
  stage: Stage;
  bible: Bible;
  language: string;
  audio: (file: string) => string;
  onEnd: () => void;
}

/** Seconds to look at a new place before anyone speaks. */
const AIR = 1.5;
const TAIL = 0.7;

/** What a scene looks like. Neither its voice nor its words change it. */
const drawing = (scene: Scene): string => JSON.stringify({ ...scene, audio: undefined, title: undefined, beats: scene.beats.map(b => ({ ...b, text: undefined, hold: undefined })) });

export class Show {
  state: ShowState = { scene: 0, beat: 0, playing: false, opening: true, ended: false, voice: 'silent' };
  scenes: Scene[] = [];
  /** How much of the current line has been said, 0..1. */
  said = 0;
  /** How loud the voice is right now, 0..1. */
  loudness = 0;

  private readonly options: ShowOptions;
  private readonly listeners = new Set<() => void>();
  private readonly player = new Audio();
  private sound: { context: AudioContext; meter: AnalyserNode; gain: GainNode; samples: Float32Array<ArrayBuffer> } | null = null;
  /** The scene on the stage, as it was when it was opened. The direction may have changed since. */
  private opened: Scene | null = null;
  private line: Timeline = { cues: [], duration: 0 };
  /** The last line of the chapter that has been watched, once there is nothing else to watch. */
  private seen = -1;
  private clock = 0;
  private air = 0;
  private rate = 1;
  private volume = 1;
  private speaks = true;
  private utterance: SpeechSynthesisUtterance | null = null;
  private heard = 0;
  /** Seconds of silence that are left after a line the browser has read. */
  private rest = 0;
  /** Only the current line has been asked for. */
  private alone = false;
  private closed = false;

  constructor(options: ShowOptions) {
    this.options = options;
    this.player.preload = 'auto';
    this.player.preservesPitch = true;
    options.stage.onFrame = dt => this.tick(dt);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): ShowState => this.state;

  private set(change: Partial<ShowState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  get scene(): Scene | undefined {
    return this.scenes[this.state.scene];
  }

  get beat(): Beat | undefined {
    return this.scene?.beats[this.state.beat];
  }

  /** New scenes may arrive while the first ones are being watched, the last one may grow, and all of them may be directed again. */
  update(scenes: Scene[]): void {
    this.scenes = scenes;
    const { opened, state } = this;
    if (!opened) return;
    if (state.ended) {
      // Whoever had watched everything there was goes on with the news.
      if (this.reach(this.seen)) this.play();
      return;
    }
    const now = scenes[state.scene], { line } = opened.beats[state.beat];
    if (now?.id !== opened.id || now.beats[state.beat]?.line !== line) {
      // The same line, wherever it is now. If it is not there yet, it is waited for. Long lines are told in pieces: 12, 12.33…
      const before = line - 0.001;
      if (!this.reach(before)) this.finish(before);
    } else if (state.opening && state.voice !== 'recorded' && now.audio) {
      // A voice that arrives later is used from the next scene on.
      this.go(state.scene, state.beat);
    }
  }

  /** The book has news. When they are about the scene that is being watched, it leaves the stage and has to come back. */
  dress(bible: Bible): void {
    const { options, opened, state } = this;
    options.bible = bible;
    if (!opened || options.stage.playing) return;
    options.stage.enter(opened, state.beat, true);
    options.stage.beat(state.beat, this.span(state.beat), true);
  }

  /** Goes to the first line after another one. False if there is none yet. */
  private reach(line: number): boolean {
    for (const [scene, { beats }] of this.scenes.entries()) {
      const beat = beats.findIndex(b => b.line > line);
      if (beat === -1) continue;
      this.go(scene, beat);
      return true;
    }
    return false;
  }

  /** After the last line of a scene, which may have grown since it was opened. */
  private goOn(): void {
    const last = this.opened?.beats.at(-1)?.line ?? -1;
    if (!this.reach(last)) this.finish(last);
  }

  private finish(seen: number): void {
    this.seen = seen;
    this.hush();
    this.set({ playing: false, ended: true, opening: false });
    this.options.onEnd();
  }

  tune({ volume, rate, speak }: { volume: number; rate: number; speak: boolean }): void {
    this.volume = volume;
    this.rate = rate;
    this.speaks = speak;
    this.player.playbackRate = rate;
    if (this.sound) this.sound.gain.gain.value = volume;
    else this.player.volume = Math.min(1, volume);
  }

  /** Opens a scene at one of its lines. */
  go(scene: number, beat = 0, cut = false): void {
    const target = this.scenes[scene];
    if (!target) return;
    this.hush();
    if (this.alone) {
      this.alone = false;
      this.set({ playing: false });
    }
    const { stage } = this.options, { playing } = stage, fresh = playing?.id !== target.id;
    const redrawn = !fresh && playing !== target && drawing(playing) !== drawing(target);
    const at = Math.max(0, Math.min(beat, target.beats.length - 1)), voice = this.load(target, at);
    this.air = fresh && at === 0 ? AIR : 0.15;
    this.set({ scene, beat: at, opening: fresh && at === 0, ended: false, voice });
    if (fresh || redrawn) stage.enter(target, at, cut || redrawn);
    stage.beat(at, this.span(at) + this.air, true);
  }

  /** The scenes have been changed by hand and a line has to be shown. The picture starts over only when it is another one. */
  revise(scenes: Scene[], scene: number, beat: number): void {
    const { opened, state } = this, target = scenes[scene], here = state.scene === scene && state.beat === beat && !state.ended;
    this.scenes = scenes;
    if (!target || (here && opened === target)) return;
    if (!here || !opened || !this.options.stage.playing || opened.id !== target.id || drawing(opened) !== drawing(target)) return this.go(scene, beat, true);
    // They say something else, or somebody has recorded them.
    this.hush();
    this.set({ voice: this.load(target, beat) });
  }

  /** Gets ready to say a scene from one of its lines. */
  private load(target: Scene, at: number): Voice {
    const { language, audio } = this.options;
    this.opened = target;
    this.line = timeline(target);
    const voice: Voice = target.audio ? 'recorded' : this.speaks && this.volume > 0 && voiceFor(language) ? 'browser' : 'silent';
    if (target.audio) {
      const source = audio(target.audio.file);
      if (!this.player.src.endsWith(source)) this.player.src = source;
      this.player.playbackRate = this.rate;
    } else this.player.removeAttribute('src');
    this.clock = at === 0 ? 0 : (this.line.cues[at]?.start ?? 0);
    this.said = 0;
    return voice;
  }

  private span(i: number): number {
    const { cues, duration } = this.line, cue = cues[i];
    return cue ? ((cues[i + 1]?.start ?? duration) - cue.start) / this.rate : 4;
  }

  play(): void {
    if (this.state.playing || !this.scene) return;
    if (this.state.ended) this.go(this.state.scene, 0);
    this.set({ playing: true, ended: false });
    this.listen();
  }

  pause(): void {
    if (!this.state.playing) return;
    this.hush();
    this.alone = false;
    this.set({ playing: false });
  }

  /** Plays the current line, from its beginning, and stops there. */
  repeat(): void {
    if (!this.scene) return;
    this.go(this.state.scene, this.state.beat, true);
    this.alone = true;
    this.set({ playing: true });
    this.listen();
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  /** One line back or forward. */
  step(by: 1 | -1): void {
    const { scene, beat } = this.state, beats = this.scene?.beats.length ?? 0;
    if (by === 1 && beat + 1 >= beats) this.nextScene();
    else if (by === -1 && beat === 0) {
      if (scene > 0) this.go(scene - 1, Math.max(0, (this.scenes[scene - 1]?.beats.length ?? 1) - 1));
    } else this.go(scene, beat + by);
  }

  nextScene(): void {
    if (this.state.scene + 1 < this.scenes.length) this.go(this.state.scene + 1);
    else this.finish(this.scene?.beats.at(-1)?.line ?? -1);
  }

  close(): void {
    this.closed = true;
    this.hush();
    this.player.removeAttribute('src');
    this.options.stage.onFrame = null;
    this.options.stage.voice = null;
    void this.sound?.context.close();
  }

  /** Analysing the voice needs permission from the first click of the reader. */
  private listen(): void {
    if (this.sound) {
      void this.sound.context.resume();
      return;
    }
    try {
      const context = new AudioContext(), source = context.createMediaElementSource(this.player), meter = context.createAnalyser(), gain = context.createGain();
      meter.fftSize = 1024;
      gain.gain.value = this.volume;
      this.player.volume = 1;
      source.connect(meter).connect(gain).connect(context.destination);
      this.sound = { context, meter, gain, samples: new Float32Array(meter.fftSize) };
    } catch {
      // The voice still plays; only the lips will improvise.
    }
  }

  private hush(): void {
    this.player.pause();
    this.rest = 0;
    if (this.utterance) {
      this.utterance = null;
      speechSynthesis.cancel();
    }
    this.loudness = 0;
    this.options.stage.voice = 0;
  }

  private tick(dt: number): void {
    const { state, scene, line } = this;
    if (this.closed || !scene || !state.playing) return;
    if (this.air > 0) {
      this.air -= dt;
      this.options.stage.voice = 0;
      if (this.air > 0) return;
      if (state.opening) this.set({ opening: false });
    }
    if (state.voice === 'browser') return this.recite(dt);

    if (state.voice === 'recorded') {
      const { player } = this;
      if (player.paused && !player.ended && this.clock < line.duration) {
        // Entering in the middle of a scene, or coming back from a pause.
        if (Math.abs(player.currentTime - this.clock) > 0.08) player.currentTime = this.clock;
        player.play().catch(() => this.pause());
      }
      this.clock = player.ended ? Math.max(this.clock + dt, line.duration) : Math.max(this.clock, player.currentTime);
      this.measure();
    } else {
      this.clock += dt * this.rate;
      // Without sound, lips still have to move.
      this.options.stage.voice = scene.beats[state.beat]?.kind === 'd' && this.said < 0.96 ? null : 0;
    }

    let i = state.beat;
    while (i + 1 < line.cues.length && this.clock >= line.cues[i + 1].start - 0.04) i++;
    if (i !== state.beat) {
      if (this.alone) return this.go(state.scene, state.beat, true);
      this.set({ beat: i });
      this.options.stage.beat(i, this.span(i));
    }
    const cue = line.cues[i];
    this.said = Math.max(0, Math.min(1, (this.clock - cue.start) / Math.max(0.2, cue.end - cue.start)));
    if (this.clock >= line.duration + TAIL) {
      if (this.alone) this.go(state.scene, state.beat, true);
      else this.goOn();
    }
  }

  private measure(): void {
    const { sound } = this;
    if (!sound) return;
    sound.meter.getFloatTimeDomainData(sound.samples);
    let sum = 0;
    for (const s of sound.samples) sum += s * s;
    const level = Math.min(1, Math.sqrt(sum / sound.samples.length) * 6.5);
    // Lips open at once and close a little later.
    this.loudness = level > this.loudness ? level : this.loudness * 0.72 + level * 0.28;
    this.options.stage.voice = this.beat?.kind === 'd' ? this.loudness : 0;
  }

  /** Reads line by line with the voice of the browser. */
  private recite(dt: number): void {
    const { state, scene } = this, beat = scene?.beats[state.beat];
    if (!beat) return;
    if (this.rest > 0) {
      this.rest -= dt * this.rate;
      this.options.stage.voice = 0;
      if (this.rest <= 0) this.advance();
      return;
    }
    if (!beat.text) {
      this.said = 1;
      this.rest = Math.max(0.05, pauseAfter(beat));
      return;
    }
    if (this.utterance) {
      this.heard += dt;
      this.said = Math.min(0.98, this.heard / (readingTime(beat.text) / this.rate));
      this.options.stage.voice = beat.kind === 'd' ? null : 0;
      // Some voices stop without telling anyone.
      const lost = this.heard > 2 && !speechSynthesis.speaking && !speechSynthesis.pending;
      if (lost || this.heard > (3 * readingTime(beat.text)) / this.rate + 5) this.utterance.dispatchEvent(new Event('end'));
      return;
    }
    const utterance = new SpeechSynthesisUtterance(beat.text), index = state.beat;
    const character = this.options.bible.characters.find(c => c.id === beat.who);
    utterance.lang = this.options.language;
    utterance.voice = voiceFor(this.options.language) ?? null;
    utterance.rate = this.rate * (1 + (character?.pace ?? 0) * 0.12);
    utterance.pitch = Math.max(0.3, Math.min(1.8, 1 + (character?.pitch ?? 0) * 0.5));
    utterance.volume = Math.min(1, this.volume);
    const next = (): void => {
      if (this.utterance !== utterance) return;
      this.utterance = null;
      speechSynthesis.cancel();
      this.said = 1;
      this.rest = pauseAfter(beat);
      if (!this.rest) this.advance();
    };
    utterance.onend = next;
    utterance.onerror = event => {
      if (event.error !== 'canceled' && event.error !== 'interrupted' && this.utterance === utterance) {
        // Not allowed or not installed: go on in silence.
        this.utterance = null;
        this.clock = this.line.cues[index]?.start ?? 0;
        this.set({ voice: 'silent' });
      }
    };
    this.heard = 0;
    this.utterance = utterance;
    speechSynthesis.speak(utterance);
  }

  /** On to the next line, when they are read one by one. */
  private advance(): void {
    const next = this.state.beat + 1;
    this.rest = 0;
    if (this.alone) return this.go(this.state.scene, this.state.beat, true);
    this.air = 0.3;
    if (next < this.line.cues.length) {
      this.set({ beat: next });
      this.options.stage.beat(next, this.span(next));
      this.said = 0;
    } else this.goOn();
  }
}

function voiceFor(language: string): SpeechSynthesisVoice | undefined {
  if (!('speechSynthesis' in globalThis)) return undefined;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));
  // The online ones sound better, but they send the book to whoever offers them.
  const own = voices.filter(v => v.localService), among = own.length ? own : voices;
  return among.find(v => /natural|neural/i.test(v.name)) ?? among[0];
}
