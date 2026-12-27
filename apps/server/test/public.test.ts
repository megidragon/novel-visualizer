import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

process.env.PUBLIC_URL = 'https://teatro.example.com';
const { createApi } = await import('../src/api.ts');
const { Library } = await import('../src/library.ts');
const { Producer } = await import('../src/producer.ts');
const { defaultSettings } = await import('../src/config.ts');

const folder = await mkdtemp(path.join(tmpdir(), 'nv-public-'));
after(() => rm(folder, { recursive: true, force: true }));

test('behind a proxy it also answers to its public name, and to no other', async () => {
  const library = await Library.open(folder), recorder = { voices: [], speaks: () => false, record: async () => null }, now = defaultSettings('none');
  const api = createApi({ library, recorder, producer: new Producer({ library, recorder, settings: () => now }), settings: { get: () => now, set: async () => now } });
  const status = async (host: string, origin?: string) => (await api.request('http://x/api/books', { headers: { host, ...(origin ? { origin } : {}) } })).status;
  assert.equal(await status('teatro.example.com', 'https://teatro.example.com'), 200);
  assert.equal(await status('localhost:4321'), 200);
  assert.equal(await status('teatro.example.com', 'https://example.com'), 403);
  assert.equal(await status('example.com', 'https://example.com'), 403);
});
