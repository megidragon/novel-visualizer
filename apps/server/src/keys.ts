/**
 * The keys written in the page. They are kept in this computer, in a file of their own: the settings travel to
 * every page that is open, and a key never leaves again once it is here.
 */
import path from 'node:path';
import { Refused } from './accounts.ts';
import { written } from './config.ts';
import { read, save } from './disk.ts';

export class Keys {
  private readonly file: string;

  private constructor(folder: string) {
    this.file = path.join(folder, 'keys.json');
  }

  static async open(folder: string): Promise<Keys> {
    const keys = new Keys(folder), saved = await read<Record<string, unknown> | null>(keys.file, null);
    written.clear();
    for (const [name, value] of Object.entries(saved ?? {})) if (typeof value === 'string' && value) written.set(name, value);
    return keys;
  }

  /** Null forgets it, and then the one in `.env` counts again. */
  async set(name: string, value: string | null): Promise<void> {
    if (value === null && !written.has(name)) return;
    if (value === null) written.delete(name);
    else written.set(name, value);
    await save(this.file, JSON.stringify(Object.fromEntries(written), null, 2), 0o600);
  }
}

/** What was pasted, without what often comes along with it. */
export function cleanKey(pasted: unknown, name: string): string {
  let key = typeof pasted === 'string' ? pasted.trim() : '';
  if (key.startsWith(`${name}=`)) key = key.slice(name.length + 1).trim();
  key = key.replace(/^(["'])(.*)\1$/, '$2');
  if (!key) throw new Refused(400, 'Pega la clave.');
  // The pages of these services show it cut once it has been created.
  if (/\.\.\.|…|\*{3}/.test(key)) throw new Refused(400, 'Esa clave está recortada. Hay que copiarla entera, y casi todos los servicios solo la enseñan al crearla.');
  if (!/^[\x21-\x7e]{1,1000}$/.test(key)) throw new Refused(400, 'Eso no parece una clave: no puede llevar espacios ni acentos.');
  return key;
}
