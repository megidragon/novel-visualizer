import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.PUBLIC_URL = 'https://teatro.example.com';
const { house } = await import('./house.ts');
const HERE = 'https://teatro.example.com', PASSWORD = 'una frase de prueba';

test('behind a proxy it also answers to its public name, and to no other', async () => {
  const s = await house(), status = async (host: string, origin?: string) => (await s.api.request('http://x/api/session', { headers: { host, ...(origin ? { origin } : {}) } })).status;
  assert.equal(await status('teatro.example.com', HERE), 200);
  assert.equal(await status('localhost:4321'), 200);
  assert.equal(await status('teatro.example.com', 'https://example.com'), 403);
  assert.equal(await status('example.com', 'https://example.com'), 403);
});

test('in public it is closed before there is anybody, and the session only travels encrypted', async () => {
  const s = await house({ always: true }), jar = {}, visit = s.visit(jar, {}, HERE);
  assert.deepEqual((await visit('GET', '/session')).said, { required: true, user: null, users: false, admin: false, signUp: false });
  assert.equal((await visit('GET', '/books')).status, 401);
  await s.accounts.set('ana', PASSWORD);
  assert.match((await visit('POST', '/session', { name: 'ana', password: PASSWORD })).cookie, /^__Host-nv-session=[\w-]{43}; Max-Age=5184000; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  assert.equal((await visit('GET', '/books')).status, 200);
  assert.match((await visit('DELETE', '/session')).cookie, /^__Host-nv-session=; Max-Age=0; Path=\/; Secure/);
});

test('who guesses does not leave the others outside, nor escapes by inventing addresses', async () => {
  const s = await house({ always: true }), from = (address: string) => s.visit({}, { 'x-forwarded-for': address }, HERE);
  await s.accounts.set('ana', PASSWORD);
  const guess = async (address: string) => (await from(address)('POST', '/session', { name: 'ana', password: 'no es esta' })).status;
  for (let i = 0; i < 5; i++) assert.equal(await guess(`10.0.0.${i}, 203.0.113.7`), 401);
  assert.equal(await guess('10.9.9.9, 203.0.113.7'), 429);
  assert.equal((await from('203.0.113.8')('POST', '/session', { name: 'ana', password: PASSWORD })).status, 200);
});
