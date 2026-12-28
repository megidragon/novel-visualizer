import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, test } from 'node:test';

/** Three services that ask for the same key: LM Studio, one of the reader and, with another way of asking, Claude. */
const GOOD = 'sk-buena-123456', asked: string[] = [];
const server = createServer((request, response) => {
  const key = request.headers['x-api-key'] ?? request.headers.authorization?.replace('Bearer ', '');
  asked.push(`${request.url} ${key}`);
  response.setHeader('content-type', 'application/json');
  if (key !== GOOD) return void response.writeHead(401).end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid' } }));
  response.end(JSON.stringify({ data: [{ id: 'modelo', state: 'loaded', loaded_context_length: 32_768 }], has_more: false }));
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
Object.assign(process.env, { LMSTUDIO_BASE_URL: url, ANTHROPIC_BASE_URL: url, LMSTUDIO_API_KEY: '', OPENROUTER_API_KEY: '', ANTHROPIC_API_KEY: '', AI_KEY_MIO: 'la-del-archivo' });
// OpenRouter has only one address, so what goes there is answered here.
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const target = String(input instanceof Request ? input.url : input);
  if (!target.startsWith('https://openrouter.ai')) return real(input, init);
  asked.push(`${target} ${new Headers(init?.headers).get('authorization')}`);
  if (target.endsWith('/key')) return new Response('{}', { status: new Headers(init?.headers).get('authorization') === `Bearer ${GOOD}` ? 200 : 401 });
  return Response.json({ data: [] });
};
const { house } = await import('./house.ts'), { env } = await import('../src/config.ts'), { openModel } = await import('../src/ai/index.ts');

test('a key is written in the page, checked, used at once, and never sent back', async () => {
  const s = await house(), visit = s.visit();
  await visit('POST', '/providers', { name: 'Mío', url, model: 'modelo' });
  const how = async (id: string) => (await visit('GET', '/state')).said.providers.find((p: { id: string }) => p.id === id);
  for (const [id, name] of [['openrouter', 'OPENROUTER_API_KEY'], ['lmstudio', 'LMSTUDIO_API_KEY'], ['claude-api', 'ANTHROPIC_API_KEY'], ['custom-mio', 'AI_KEY_MIO']]) {
    const before = await how(id), first = { from: id === 'custom-mio' ? 'file' : null };
    assert.deepEqual(before.key, first, id);
    const bad = await visit('PUT', `/keys/${id}`, { key: 'sk-mala' });
    assert.deepEqual([bad.status, /no acepta esa clave/.test(bad.said.error), (await how(id)).key], [400, true, first], id);

    assert.equal((await visit('PUT', `/keys/${id}`, { key: ` ${name}="${GOOD}"\n` })).status, 204);
    const now = await how(id);
    assert.deepEqual([now.ready, now.key], [true, { from: 'page' }], id);
    assert.equal(env(name), GOOD);
  }
  const everything = JSON.stringify([(await visit('GET', '/state')).said, (await visit('PUT', '/settings', { voices: true })).said]);
  assert.ok(!everything.includes(GOOD) && !everything.includes('la-del-archivo'));
  assert.ok(!(await readFile(path.join(s.folder, 'users.json'), 'utf8').catch(() => '')).includes(GOOD));
  assert.equal((await openModel({ ...s.settings(), provider: 'lmstudio' }))?.label, 'modelo');

  // It is still there after a restart.
  const again = await house({ folder: s.folder });
  assert.equal(env('OPENROUTER_API_KEY'), GOOD);
  assert.equal((await again.visit()('DELETE', '/keys/openrouter')).status, 204);
  assert.equal(env('OPENROUTER_API_KEY'), '');
  await assert.rejects(openModel({ ...s.settings(), provider: 'openrouter' }), { message: /Falta la clave de OpenRouter/ });

  // Without the one from the page, the file counts again; and a service that goes takes its key with it.
  assert.equal((await visit('DELETE', '/providers/custom-mio')).status, 200);
  assert.equal(env('AI_KEY_MIO'), 'la-del-archivo');
  assert.ok(!(await readFile(path.join(s.folder, 'keys.json'), 'utf8')).includes('AI_KEY_MIO'));
});

test('what is not a key, and what has none', async () => {
  const visit = (await house()).visit();
  for (const [key, words] of [['', /Pega la clave/], [undefined, /Pega la clave/], ['sk-or-v1-abc...f00', /recortada/], ['sk-or-v1-abc…f00', /recortada/], ['hola que tal', /espacios/], ['a\nb: c', /espacios/], [{ a: 1 }, /Pega/]] as const) {
    const { status, said } = await visit('PUT', '/keys/openrouter', { key });
    assert.deepEqual([status, words.test(said.error)], [400, true], String(key));
  }
  for (const id of ['none', 'codex', 'custom-nadie', 'constructor', 'PATH']) assert.equal((await visit('PUT', `/keys/${id}`, { key: GOOD })).status, 404, id);
});

test('a service that does not answer now keeps the key for later', async () => {
  const visit = (await house()).visit();
  await visit('POST', '/providers', { name: 'Apagado', url: 'http://127.0.0.1:9', model: 'm' });
  assert.equal((await visit('PUT', '/keys/custom-apagado', { key: GOOD })).status, 204);
});
