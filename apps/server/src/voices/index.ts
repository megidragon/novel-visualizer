/** The recording studio as the rest of the server sees it. */
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import type { SceneAudio, VoiceBankInfo } from '@nv/core';
import { FFMPEG, MODELS_DIR } from '../config.ts';
import { describeVoices, findVoices, type Recording } from './studio.ts';

export type { Recording } from './studio.ts';

export interface Recorder {
  readonly voices: VoiceBankInfo[];
  speaks(language: string): boolean;
  record(job: Omit<Recording, 'ffmpeg'>): Promise<SceneAudio | null>;
}

type Reply = { id: number; audio?: SceneAudio | null; error?: string };

const hasFfmpeg = (): Promise<boolean> =>
  new Promise(resolve => {
    const child = spawn(FFMPEG, ['-version'], { stdio: 'ignore', windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('close', code => resolve(code === 0));
  });

export async function openRecorder(): Promise<Recorder> {
  const [voices, ffmpeg] = await Promise.all([findVoices(MODELS_DIR).then(describeVoices), hasFfmpeg()]);
  let worker: Worker | null = null;
  let next = 0;
  const waiting = new Map<number, { resolve: (audio: SceneAudio | null) => void; reject: (error: Error) => void }>();

  /** The thread starts with the first recording: loading the voices takes memory. */
  const start = (): Worker => {
    const thread = new Worker(new URL('./worker.ts', import.meta.url), { workerData: MODELS_DIR });
    thread.on('message', ({ id, audio, error }: Reply) => {
      const job = waiting.get(id);
      waiting.delete(id);
      if (error !== undefined) job?.reject(new Error(error));
      else job?.resolve(audio ?? null);
    });
    const fail = (reason: string): void => {
      // A thread that breaks also ends, and by then another one may be working.
      if (worker !== thread) return;
      worker = null;
      for (const job of waiting.values()) job.reject(new Error(reason));
      waiting.clear();
    };
    thread.on('error', error => fail(error instanceof Error ? error.message : String(error)));
    thread.on('exit', () => fail('La grabación se interrumpió.'));
    thread.unref();
    return thread;
  };

  return {
    voices,
    speaks: language => voices.some(v => v.language === language.slice(0, 2)),
    record: job =>
      new Promise((resolve, reject) => {
        worker ??= start();
        const id = next++;
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, job: { ...job, ffmpeg: ffmpeg ? FFMPEG : null } });
      }),
  };
}
