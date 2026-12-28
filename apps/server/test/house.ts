/** A library with its API and nothing in it, in a folder that disappears at the end. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import type { Settings } from '@nv/core';
import { Accounts } from '../src/accounts.ts';
import { createApi } from '../src/api.ts';
import { Choices } from '../src/choices.ts';
import { Keys } from '../src/keys.ts';
import { Library } from '../src/library.ts';
import { Producer, type ProducerOptions } from '../src/producer.ts';
import type { Recorder } from '../src/voices/index.ts';

export const HOUSE: Recorder = { voices: [], speaks: () => false, record: async () => null };

const made: string[] = [], opened: Library[] = [];
after(async () => {
  await Promise.all(opened.map(library => library.settle()));
  await Promise.all(made.map(folder => rm(folder, { recursive: true, force: true })));
});

export interface HouseOptions extends Partial<Pick<ProducerOptions, 'open' | 'patience' | 'recorder'>> { folder?: string; always?: boolean; settings?: Partial<Settings> }

export async function house({ folder, always = false, open = async () => null, recorder = HOUSE, patience, settings: chosen }: HouseOptions = {}) {
  if (!folder) made.push((folder = await mkdtemp(path.join(tmpdir(), 'nv-house-'))));
  const library = await Library.open(folder), accounts = await Accounts.open(folder, always), keys = await Keys.open(folder), settings = await Choices.open(folder, async () => 'none');
  opened.push(library);
  if (chosen) await settings.set(chosen, null);
  const producer = new Producer({ library, recorder, settings: seat => settings.get(seat), seat: owner => accounts.seat(owner), open, patience });
  const api = createApi({ library, producer, recorder, accounts, keys, settings });
  /** Like a browser: with what it keeps, and saying where it comes from. */
  const visit = (jar: { cookie?: string } = {}, headers: Record<string, string> = {}, origin = 'http://localhost') => async (method: string, url: string, body?: unknown): Promise<{ status: number; said: any; cookie: string }> => {
    if (body instanceof FormData || body instanceof Uint8Array) {
      const sent = new Request('http://x', { method: 'POST', body: body as BodyInit }), bytes = await sent.arrayBuffer();
      const response = await api.request(`${origin}/api${url}`, { method, body: bytes, headers: { host: new URL(origin).host, ...headers, ...(jar.cookie ? { cookie: jar.cookie } : {}), 'content-type': sent.headers.get('content-type') ?? 'application/octet-stream', 'content-length': `${bytes.byteLength}` } });
      return { status: response.status, cookie: '', said: await response.json().catch(() => null) };
    }
    const text = body === undefined ? undefined : JSON.stringify(body);
    const response = await api.request(`${origin}/api${url}`, { method, body: text, headers: { host: new URL(origin).host, ...headers, ...(jar.cookie ? { cookie: jar.cookie } : {}), ...(text ? { 'content-length': `${Buffer.byteLength(text)}` } : {}) } });
    const cookie = response.headers.get('set-cookie') ?? '';
    if (cookie) jar.cookie = /max-age=0/i.test(cookie) ? undefined : cookie.split(';')[0];
    return { status: response.status, cookie, said: response.headers.get('content-type')?.includes('json') ? await response.json() : (await response.text()) || null };
  };
  const idle = async (): Promise<void> => {
    while (producer.busy) await new Promise(resolve => setTimeout(resolve, 5));
    await library.settle();
  };
  return { folder, library, producer, accounts, keys, api, visit, idle, settings: (person: string | null = null) => settings.get(person) };
}
