/** A library with its API and nothing in it, in a folder that disappears at the end. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import type { Settings } from '@nv/core';
import { Accounts } from '../src/accounts.ts';
import { createApi } from '../src/api.ts';
import { changeSettings } from '../src/config.ts';
import { Keys } from '../src/keys.ts';
import { Library } from '../src/library.ts';
import { Producer, type ProducerOptions } from '../src/producer.ts';
import type { Recorder } from '../src/voices/index.ts';

export const HOUSE: Recorder = { voices: [], speaks: () => false, record: async () => null };

export interface HouseOptions extends Partial<Pick<ProducerOptions, 'open' | 'patience' | 'recorder'>> { folder?: string; always?: boolean; settings?: Partial<Settings> }

export async function house({ folder, always = false, recorder = HOUSE, open = async () => null, patience, settings }: HouseOptions = {}) {
  if (!folder) {
    const made = (folder = await mkdtemp(path.join(tmpdir(), 'nv-house-')));
    after(async () => {
      await library.settle();
      await rm(made, { recursive: true, force: true });
    });
  }
  let now: Settings = { provider: 'none', model: '', effort: 'low', voices: false, ahead: false, custom: [], ...settings };
  const library = await Library.open(folder), accounts = await Accounts.open(folder, always), keys = await Keys.open(folder);
  const producer = new Producer({ library, recorder, settings: () => now, open, patience });
  const api = createApi({ library, producer, recorder, accounts, keys, settings: { get: () => now, set: async value => (now = changeSettings(value, now)) } });
  /** Like a browser: with what it keeps, and saying where it comes from. */
  const visit = (jar: { cookie?: string } = {}, headers: Record<string, string> = {}, origin = 'http://localhost') => async (method: string, url: string, body?: unknown): Promise<{ status: number; said: any; cookie: string }> => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const response = await api.request(`${origin}/api${url}`, { method, body: text, headers: { host: new URL(origin).host, ...headers, ...(jar.cookie ? { cookie: jar.cookie } : {}), ...(text ? { 'content-length': `${Buffer.byteLength(text)}` } : {}) } });
    const cookie = response.headers.get('set-cookie') ?? '';
    if (cookie) jar.cookie = /max-age=0/i.test(cookie) ? undefined : cookie.split(';')[0];
    return { status: response.status, cookie, said: response.headers.get('content-type')?.includes('json') ? await response.json() : null };
  };
  return { folder, library, producer, accounts, keys, api, visit, settings: () => now };
}
