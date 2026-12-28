import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { Accounts } from '../src/accounts.ts';
import { house } from './house.ts';

const PASSWORD = 'una frase de prueba', OTHER = 'otra frase distinta';

test('at home nobody is asked anything until there is a user', async () => {
  const s = await house(), visit = s.visit();
  assert.deepEqual((await visit('GET', '/session')).said, { required: false, user: null, users: false, admin: true, signUp: false });
  assert.equal((await visit('GET', '/books')).status, 200);
  await s.accounts.set('ana', PASSWORD);
  assert.deepEqual((await visit('GET', '/session')).said, { required: true, user: null, users: true, admin: false, signUp: false });
  assert.equal((await visit('GET', '/books')).status, 401);
});

test('without a session there is nothing to see or to do, whatever the address', async () => {
  const s = await house(), visit = s.visit();
  await s.accounts.set('ana', PASSWORD);
  const routes = s.api.routes.filter(r => r.method !== 'ALL' && r.path !== '/api/session');
  assert.ok(routes.length > 20);
  // What can be public answers the same for a book that is private and for one that does not exist.
  const outside = ['GET /api/public 200', 'POST /api/accounts 403', ...['', '/versions', '/cover', '/audio/:file', '/chapters/:n'].map(end => `GET /api/books/:id${end} 404`)];
  const mine = await s.library.addLines({ title: 'Mío', author: '', language: 'es', index: 'none', chapters: [{ title: 'Uno', lines: [{ kind: 'n', text: 'Secreto.' }] }] }, 'text', undefined, 'ana');
  for (const id of ['0', mine.id]) for (const { method, path } of routes) {
    const expected = Number(outside.find(line => line.startsWith(`${method} ${path} `))?.split(' ')[2] ?? 401);
    const { status, said } = await visit(method, path.slice(4).replace(':id', id).replace(/:[a-z]+(?:\{[^}]*\})?/g, '0'), path === '/api/accounts' ? { name: 'eva', password: PASSWORD } : undefined);
    assert.equal(status, expected, `${method} ${path}`);
    if (status === 200) assert.deepEqual(said, []);
  }
  for (const url of ['/Session', '/session/', '//session', '/session/../books', '/nada']) assert.equal((await visit('GET', url)).status, 401, url);
});

test('coming in, staying after a restart, and leaving', async () => {
  const s = await house(), jar: { cookie?: string } = {}, visit = s.visit(jar);
  await s.accounts.set('Ana', PASSWORD);
  const wrong = await visit('POST', '/session', { name: 'Ana', password: 'no es esta' }), nobody = await visit('POST', '/session', { name: 'Eva', password: PASSWORD });
  assert.deepEqual([wrong.status, wrong.cookie, wrong.said], [401, '', nobody.said], 'it does not tell which of the two is wrong');
  for (const odd of [{}, { name: ['Ana'], password: { length: 9 } }, null, 'x'.repeat(5000)]) assert.equal((await s.visit()('POST', '/session', odd)).status, 400);

  const right = await visit('POST', '/session', { name: ' ana ', password: PASSWORD });
  assert.deepEqual([right.status, right.said], [200, { required: true, user: 'Ana', users: true, admin: true, signUp: false }]);
  assert.match(right.cookie, /^nv-session=[\w-]{43}; Max-Age=5184000; Path=\/; HttpOnly; SameSite=Strict$/);
  assert.equal((await visit('GET', '/books')).status, 200);
  assert.equal((await s.visit({ cookie: `${jar.cookie}x` })('GET', '/books')).status, 401);

  const files = await Promise.all(['users.json', 'sessions.json'].map(name => readFile(path.join(s.folder, name), 'utf8')));
  for (const secret of [PASSWORD, jar.cookie!.split('=')[1]]) assert.ok(!files.join().includes(secret));

  const again = await house({ folder: s.folder }), later = again.visit(jar), old = { ...jar };
  assert.equal((await later('GET', '/session')).said.user, 'Ana');
  assert.equal((await later('DELETE', '/session')).said.user, null);
  assert.equal(jar.cookie, undefined);
  assert.equal((await again.visit(old)('GET', '/books')).status, 401, 'the old cookie is worth nothing');
});

test('a new password closes every other session', async () => {
  const s = await house(), here = s.visit(), there = s.visit();
  await s.accounts.set('ana', PASSWORD);
  for (const visit of [here, there]) await visit('POST', '/session', { name: 'ana', password: PASSWORD });
  const change = (password: string, next: string) => here('PUT', '/session/password', { password, next });
  assert.deepEqual([(await change('no es esta', OTHER)).status, (await change(PASSWORD, 'corta')).status], [400, 400]);
  assert.equal((await there('GET', '/books')).status, 200);
  assert.equal((await change(PASSWORD, OTHER)).said.user, 'ana');
  assert.deepEqual([(await here('GET', '/books')).status, (await there('GET', '/books')).status], [200, 401]);
  assert.deepEqual([(await there('POST', '/session', { name: 'ana', password: PASSWORD })).status, (await there('POST', '/session', { name: 'ana', password: OTHER })).status], [401, 200]);
});

test('guessing gets slower and slower', async () => {
  const s = await house(), visit = s.visit(), enter = (password: string) => visit('POST', '/session', { name: 'ana', password });
  await s.accounts.set('ana', PASSWORD);
  const all = await Promise.all(Array.from({ length: 9 }, (_, i) => enter(`intento ${i}`)));
  assert.deepEqual(all.map(a => a.status).sort(), [401, 401, 401, 401, 401, 429, 429, 429, 429]);
  const right = await enter(PASSWORD);
  assert.deepEqual([right.status, right.said.error], [429, 'Demasiados intentos. Vuelve a probar en un minuto.']);
});

test('the command adds and removes users while the application is running, and never shows a password', async () => {
  const s = await house(), jar = {}, visit = s.visit(jar);
  const run = (args: string[], input = '') => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../src/user.ts'), ...args], { input, encoding: 'utf8', env: { ...process.env, LIBRARY_DIR: s.folder } });
    assert.ok(!`${stdout}${stderr}`.includes('frase'));
    return { status, words: `${stdout}${stderr}` };
  };
  assert.match(run([]).words, /No hay ningún usuario/);
  assert.match(run(['eva luna'], `${PASSWORD}\r\n`).words, /Usuario «eva luna» creado/);
  assert.equal((await visit('GET', '/books')).status, 401);
  assert.equal((await visit('POST', '/session', { name: 'Eva Luna', password: PASSWORD })).status, 200);
  assert.match(run([]).words, /Pueden entrar: eva luna \(administra\)\./);
  assert.deepEqual([run(['x'], 'corta').status, run(['<b>'], PASSWORD).status, run(['--remove', 'nadie']).status], [1, 1, 1]);
  assert.match(run(['EVA LUNA'], OTHER).words, /cambiada/);
  assert.equal((await visit('GET', '/books')).status, 401);
  assert.equal(run(['--remove', 'eva luna']).status, 0);
  assert.equal((await visit('GET', '/books')).status, 200);
});

test('a broken list of users closes the door', async () => {
  const s = await house(), { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(s.folder, 'users.json'), '[{"name":"an');
  assert.equal((await s.visit()('GET', '/books')).status, 401);
  await assert.rejects((await Accounts.open(s.folder)).set('ana', PASSWORD), /No se puede leer/);
});
