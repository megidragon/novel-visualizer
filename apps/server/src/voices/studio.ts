/** Records scenes: reads every line with the voice of whoever says it and saves one file per scene. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pauseAfter, type CharacterDesign, type NarratorVoice, type Scene, type SceneAudio, type VoiceBankInfo } from '@nv/core';
import * as ort from 'onnxruntime-node';
import { castCharacter, castNarrator, type Speaker, type Voice } from './casting.ts';
import { phonemize, sentences, type Clause } from './phonemes.ts';
import { applyEffect, concat, level, pitchOf, repitch, silence, toPcm, toWav } from './sound.ts';

/** The part of a Piper voice description that matters here. */
interface PiperConfig {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference?: { noise_scale?: number; length_scale?: number; noise_w?: number };
  language?: { code?: string; family?: string };
  num_speakers?: number;
  phoneme_id_map: Record<string, number[]>;
}

export interface VoiceModel {
  file: string;
  language: string;
  config: PiperConfig;
}

/** Every `x.onnx` with its `x.onnx.json` next to it. */
export async function findVoices(folder: string): Promise<VoiceModel[]> {
  if (!existsSync(folder)) return [];
  const found: VoiceModel[] = [];
  for (const name of (await readdir(folder)).sort()) {
    const file = path.join(folder, name);
    if (!name.endsWith('.onnx') || !existsSync(`${file}.json`)) continue;
    try {
      const config = JSON.parse(await readFile(`${file}.json`, 'utf8')) as PiperConfig;
      if (!config.phoneme_id_map || !config.espeak?.voice) continue;
      found.push({ file, config, language: (config.language?.family ?? config.language?.code ?? config.espeak.voice).slice(0, 2).toLowerCase() });
    } catch {
      // Not a voice we understand.
    }
  }
  return found;
}

export const describeVoices = (models: readonly VoiceModel[]): VoiceBankInfo[] =>
  models.map(m => ({ language: m.language, name: path.basename(m.file, '.onnx'), speakers: Math.max(1, m.config.num_speakers ?? 1) }));

const sessions = new Map<string, Promise<ort.InferenceSession>>();

function open(file: string): Promise<ort.InferenceSession> {
  let session = sessions.get(file);
  if (!session) {
    // Leave room for the browser, which is drawing the book at the same time.
    session = ort.InferenceSession.create(file, { intraOpNumThreads: 4, graphOptimizationLevel: 'all' });
    sessions.set(file, session);
  }
  return session;
}

const longs = (values: number[], dims: number[]): ort.Tensor => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), dims);

async function synthesize(model: VoiceModel, sid: number | null, phonemes: string, length: number): Promise<Float32Array> {
  const session = await open(model.file);
  const map = model.config.phoneme_id_map;
  const pad = map._ ?? [0];
  const ids = [...(map['^'] ?? []), ...pad];
  for (const symbol of phonemes.normalize('NFD')) if (map[symbol]) ids.push(...map[symbol], ...pad);
  ids.push(...(map.$ ?? []));
  const { noise_scale: noise = 0.667, noise_w: noiseW = 0.8, length_scale: scale = 1 } = model.config.inference ?? {};
  const output = await session.run({
    input: longs(ids, [1, ids.length]),
    input_lengths: longs([ids.length], [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noise, scale * length, noiseW]), [3]),
    ...(sid === null ? {} : { sid: longs([sid], [1]) }),
  });
  return output[session.outputNames[0]].data as Float32Array;
}

const TEST_LINE: Record<string, string> = { es: 'La mañana llegó despacio sobre los tejados del pueblo.', en: 'The morning came slowly over the roofs of the town.' };
/** Models with hundreds of speakers are sampled, not listened to one by one. */
const MOST_SPEAKERS = 10;

/** Listens to each speaker once to know how deep it is. */
async function audition(model: VoiceModel): Promise<Speaker[]> {
  const count = Math.max(1, model.config.num_speakers ?? 1);
  const taken = Math.min(count, MOST_SPEAKERS);
  const [phonemes] = await phonemize([TEST_LINE[model.language] ?? 'La la la, ma na mo.'], model.config.espeak.voice);
  const speakers: Speaker[] = [];
  for (let i = 0; i < taken; i++) {
    const sid = count > 1 ? Math.floor((i * count) / taken) : null;
    const samples = await synthesize(model, sid, `${phonemes}.`, 1);
    speakers.push({ model: model.file, sid, pitch: pitchOf(samples, model.config.audio.sample_rate) || 160 });
  }
  return speakers;
}

const LEVEL = 0.12;
const PAUSE: Record<Clause['mark'], number> = { ',': 0.1, ';': 0.2, ':': 0.18, '.': 0.24, '?': 0.24, '!': 0.24 };

export interface Recording {
  scene: Scene;
  characters: CharacterDesign[];
  language: string;
  narrator: NarratorVoice;
  /** Where to save, without extension. */
  target: string;
  ffmpeg: string | null;
}

export class VoiceStudio {
  private readonly models: VoiceModel[];
  private readonly banks = new Map<string, Promise<Speaker[]>>();

  constructor(models: VoiceModel[]) {
    this.models = models;
  }

  speaks(language: string): boolean {
    return this.models.some(m => m.language === language.slice(0, 2));
  }

  private bank(language: string): Promise<Speaker[]> {
    const key = language.slice(0, 2);
    let bank = this.banks.get(key);
    if (!bank) {
      bank = Promise.all(this.models.filter(m => m.language === key).map(audition)).then(all => all.flat());
      this.banks.set(key, bank);
    }
    return bank;
  }

  /** Null when no installed voice speaks the language. */
  async record({ scene, characters, language, narrator, target, ffmpeg }: Recording): Promise<SceneAudio | null> {
    const speakers = await this.bank(language);
    if (!speakers.length) return null;
    const telling = castNarrator(speakers, narrator);
    const voices = new Map<string, Voice>();
    const voiceOf = (who: string | undefined): Voice => {
      const character = who ? characters.find(c => c.id === who) : undefined;
      if (!character) return telling;
      let voice = voices.get(character.id);
      if (!voice) voices.set(character.id, (voice = castCharacter(character, speakers, telling)));
      return voice;
    };

    const plans = scene.beats.map(beat => ({ beat, voice: voiceOf(beat.who), sentences: sentences(beat.text, language) }));
    // Phonemes for the whole scene at once: starting eSpeak costs more than using it.
    const phonemes = new Map<Clause, string>();
    for (const model of this.models) {
      const clauses = plans.filter(p => p.voice.speaker.model === model.file).flatMap(p => p.sentences.flat());
      const spoken = await phonemize(clauses.map(c => c.text), model.config.espeak.voice);
      clauses.forEach((clause, i) => phonemes.set(clause, spoken[i]));
    }

    const rate = this.models.find(m => m.file === telling.speaker.model)?.config.audio.sample_rate ?? 22050;
    const parts: Float32Array[] = [silence(0.45, rate)];
    let now = parts[0].length;
    const cues: SceneAudio['cues'] = [];
    for (const { beat, voice, sentences: spoken } of plans) {
      const model = this.models.find(m => m.file === voice.speaker.model), breath = silence((beat.kind === 'n' ? 0.32 : 0.26) + pauseAfter(beat), rate);
      if (!model) continue;
      if (!spoken.length) {
        // A moment without words is also heard.
        cues.push({ start: round(now / rate), end: round(now / rate) });
        parts.push(breath);
        now += breath.length;
        continue;
      }
      const own: Float32Array[] = [];
      for (const [i, clauses] of spoken.entries()) {
        const text = clauses.map(clause => `${phonemes.get(clause) ?? ''}${clause.mark}`).join(' ');
        // Slower speech played faster keeps its speed and gains height.
        const raw = await synthesize(model, voice.speaker.sid, text, voice.ratio / voice.pace);
        const pitched = repitch(raw, voice.ratio * (model.config.audio.sample_rate / rate));
        own.push(pitched);
        if (i < spoken.length - 1) own.push(silence(PAUSE[clauses[clauses.length - 1].mark], rate));
      }
      const dry = level(concat(own), LEVEL);
      const effect = voice.effect ?? (beat.kind === 't' ? 'thought' : scene.register === 'dream' ? 'dream' : undefined);
      const wet = effect ? level(applyEffect(dry, rate, effect), LEVEL) : dry;
      cues.push({ start: round(now / rate), end: round((now + dry.length) / rate) });
      parts.push(wet, breath);
      now += wet.length + breath.length;
    }
    parts.push(silence(0.5, rate));
    const samples = concat(parts);
    const duration = round(samples.length / rate);
    const encoded = ffmpeg ? await encode(samples, rate, `${target}.m4a`, ffmpeg) : false;
    if (!encoded) await writeFile(`${target}.wav`, toWav(samples, rate));
    return { file: `${path.basename(target)}.${encoded ? 'm4a' : 'wav'}`, duration, cues };
  }
}

const round = (seconds: number): number => Math.round(seconds * 1000) / 1000;

/** AAC is about eight times smaller than the raw recording. False when ffmpeg cannot do it. */
function encode(samples: Float32Array, rate: number, target: string, ffmpeg: string): Promise<boolean> {
  return new Promise(resolve => {
    const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', `${rate}`, '-ac', '1', '-i', 'pipe:0', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', target], {
      stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true,
    });
    child.on('error', () => resolve(false));
    child.on('close', code => resolve(code === 0));
    child.stdin.on('error', () => undefined);
    child.stdin.end(toPcm(samples));
  });
}
