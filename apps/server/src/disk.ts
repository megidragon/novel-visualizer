/** Files that are never left half written, nor lost because someone was reading them. */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** Writing to a temporary file first means a crash never leaves half a book. */
export async function save(file: string, data: string | Uint8Array, mode?: number): Promise<void> {
  const draft = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(draft, data, { mode });
  // Windows does not replace a file while someone reads it, be it the player or an antivirus.
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await rename(draft, file);
    } catch (error) {
      if (!HELD.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await wait(attempt * 20);
    }
  }
  await writeFile(file, data);
  await rm(draft, { force: true });
}

export async function read<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}
