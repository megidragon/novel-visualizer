/** Recording is heavy work, so it happens on a thread of its own and the server keeps answering. */
import { parentPort, workerData } from 'node:worker_threads';
import { findVoices, VoiceStudio, type Recording } from './studio.ts';

const studio = new VoiceStudio(await findVoices(workerData as string));

parentPort?.on('message', async ({ id, job }: { id: number; job: Recording }) => {
  try {
    parentPort?.postMessage({ id, audio: await studio.record(job) });
  } catch (error) {
    parentPort?.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
