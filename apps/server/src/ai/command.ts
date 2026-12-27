/** The AIs that come as a program with its own session: how to find it, launch it and listen to it. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { inheritedEnv } from '../config.ts';
import { ModelError } from './model.ts';

/** No session, no credit, no such model or the limit of the plan: asking again for the next page would change nothing. */
const LOCKED = /\/login|log(?:ged)?[ -]?in\b|sign(?:ed)?[ -]?in\b|api[ _-]?key|auth(?:entication|enticate|orized|orization)?\b|credit balance|quota|usage limit|your (?:[\w-]+ )*limit|(?:selected |unknown |invalid )model|model\b.*(?:not found|not exist|not supported|not recognized)|\bis not found/i;

export const troubleIn = (reason: string): 'setup' | 'busy' => (LOCKED.test(reason) ? 'setup' : 'busy');

/** Looks in the PATH and then in the folders where its installer leaves it, that a window opened before does not know yet. */
export function findCommand(name: string, folders: string[] = []): string | null {
  const files = process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`] : [name];
  for (const folder of [...(inheritedEnv.PATH ?? inheritedEnv.Path ?? '').split(path.delimiter), ...folders]) {
    for (const file of files) if (folder && existsSync(path.join(folder, file))) return path.join(folder, file);
  }
  return null;
}

/** Inside the home of the reader. */
export const home = (...parts: string[]): string => path.join(homedir(), ...parts);

/** An empty folder of its own: no project instructions, nothing to look at. */
export async function inEmptyFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(path.join(tmpdir(), 'novel-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }).catch(() => undefined);
  }
}

/** A model name goes in a command line, and some of those go through a shell. */
export function checkName(model: string): void {
  if (/[^\w.:/@[\]-]/.test(model) || model.startsWith('-')) throw new ModelError('setup', `«${model}» no es el nombre de un modelo.`);
}

export interface Errand {
  /** How to call the program in messages for the reader. */
  program: string;
  executable: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  input: string;
  signal?: AbortSignal;
  /** Every line it writes is an event in JSON. */
  onEvent(event: unknown): void;
}

/** Resolves when the program ends, with whatever it wrote to complain. */
export function launch({ program, executable, args, cwd, env, input, signal, onEvent }: Errand): Promise<{ code: number | null; errors: string }> {
  // npm installs a .cmd, which Windows only runs through a shell.
  const shell = executable.endsWith('.cmd'), options = { cwd, env, shell, windowsHide: true };
  return new Promise((resolve, reject) => {
    const child = shell ? spawn([executable, ...args].map(part => `"${part}"`).join(' '), options) : spawn(executable, args, options);
    const stop = (): void => {
      // Without its shell, the program would go on working for nobody.
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', `${child.pid}`, '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill());
      else child.kill();
    };
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
    let pending = '', errors = '';
    const read = (row: string): void => {
      let event: unknown;
      try {
        event = JSON.parse(row);
      } catch {
        return;
      }
      if (event && typeof event === 'object') onEvent(event);
    };
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      const rows = (pending + data).split('\n');
      pending = rows.pop() ?? '';
      rows.forEach(read);
    });
    child.stderr.setEncoding('utf8').on('data', (data: string) => (errors = (errors + data).slice(-600)));
    child.on('error', error => reject(signal?.aborted ? signal.reason : new ModelError('setup', `No pude abrir ${program}: ${error.message}`)));
    child.on('close', code => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(signal.reason);
      read(pending);
      resolve({ code, errors: errors.trim() });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

export const silent = (program: string, { code, errors }: { code: number | null; errors: string }): ModelError =>
  new ModelError('setup', `${program} terminó sin responder (código ${code}). ${errors}`.trim());
