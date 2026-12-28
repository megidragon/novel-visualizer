/** What each one has chosen in the settings: whoever runs the application in `settings.json`, the others in `members.json`. */
import path from 'node:path';
import type { Settings } from '@nv/core';
import { changeSettings, defaultSettings, forMembers, readSettings } from './config.ts';
import { read, save } from './disk.ts';

export class Choices {
  private readonly folder: string;
  private house: Settings;
  private readonly members: Map<string, Settings>;

  private constructor(folder: string, house: Settings, members: Map<string, Settings>) {
    this.folder = folder;
    this.house = house;
    this.members = members;
  }

  /** `first` decides who directs when nobody has chosen yet. */
  static async open(folder: string, first: () => Promise<Settings['provider']>): Promise<Choices> {
    const saved = await read<Partial<Settings> | null>(path.join(folder, 'settings.json'), null), members = await read<Record<string, unknown> | null>(path.join(folder, 'members.json'), null);
    const house = readSettings(saved, defaultSettings(saved?.provider ? 'none' : await first()));
    return new Choices(folder, house, new Map(Object.entries(members ?? {}).map(([name, value]) => [name, forMembers(readSettings(value, defaultSettings('none')))])));
  }

  /** Null is whoever runs the application. */
  get(person: string | null): Settings {
    return person === null ? this.house : (this.members.get(person) ?? forMembers(defaultSettings('none')));
  }

  people(): string[] {
    return [...this.members.keys()];
  }

  async set(change: unknown, person: string | null): Promise<Settings> {
    const next = changeSettings(change, this.get(person));
    if (person === null) {
      this.house = next;
      await save(path.join(this.folder, 'settings.json'), JSON.stringify(next, null, 2));
      return next;
    }
    const own = forMembers(next);
    this.members.set(person, own);
    await save(path.join(this.folder, 'members.json'), JSON.stringify(Object.fromEntries(this.members), null, 2), 0o600);
    return own;
  }
}
