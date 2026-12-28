/** What each user has of their own, and what they cannot do. */
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { BookInfo } from '@nv/core';
import { epub, prose } from './fixtures.ts';
import { novel, PASSWORD, town } from './town.ts';

test('each one has their own settings and keys, and only whoever runs it uses this computer', async () => {
  const s = await town();
  assert.deepEqual([(await s.admin('GET', '/session')).said.admin, (await s.ana('GET', '/session')).said.admin], [true, false]);
  await s.admin('PUT', '/settings', { provider: 'claude-cli', effort: 'high' });
  assert.equal((await s.ana('GET', '/state')).said.settings.provider, 'none');
  assert.deepEqual((await s.ana('GET', '/state')).said.providers.map((p: { id: string }) => p.id), ['openrouter', 'agent', 'claude-api', 'none']);
  assert.equal((await s.ana('PUT', '/settings', { provider: 'claude-cli' })).said.provider, 'none');
  assert.equal((await s.ana('PUT', '/settings', { provider: 'agent' })).said.provider, 'agent', 'their own agent spends nothing of others');
  assert.equal((await s.ana('PUT', '/settings', { provider: 'claude-api', effort: 'low' })).said.provider, 'claude-api');
  assert.deepEqual([s.settings().provider, s.settings('ana').provider, s.settings('luis').provider], ['claude-cli', 'claude-api', 'none']);
  assert.equal((await s.ana('PUT', '/keys/lmstudio', { key: 'abc' })).status, 404);
  assert.equal((await s.ana('POST', '/providers', { name: 'x', url: 'http://10.0.0.1/v1' })).status, 403);

  await s.keys.set('OPENROUTER_API_KEY', 'la-de-la-jefa');
  assert.equal(s.keys.ring('ana').get('OPENROUTER_API_KEY'), '', 'nobody uses the key of another');
  await s.keys.set('OPENROUTER_API_KEY', 'la-de-ana', 'ana');
  const again = await town(s.folder);
  assert.deepEqual([again.keys.ring(null).get('OPENROUTER_API_KEY'), again.keys.ring('ana').get('OPENROUTER_API_KEY'), again.keys.ring('luis').get('OPENROUTER_API_KEY')], ['la-de-la-jefa', 'la-de-ana', '']);
  assert.ok(!JSON.stringify((await again.ana('GET', '/state')).said).includes('la-de-'));
  await s.keys.set('OPENROUTER_API_KEY', null);

  const book = await novel(s), theirs = await novel(s, null);
  assert.equal((await s.ana('PATCH', `/books/${book.id}`, { director: { provider: 'codex' } })).said.director.provider, 'none');
  assert.deepEqual([(await s.admin('GET', `/books/${theirs.id}`)).status, (await s.ana('GET', `/books/${theirs.id}`)).status], [200, 404], 'what was there before the users is of whoever runs it');
  await s.accounts.remove('ana');
  assert.equal((await s.admin('GET', `/books/${book.id}`)).status, 200, 'and so is what is left by those who go');
});

test('creating an account is only for when it is open', async () => {
  const s = await town(), visit = s.visit(), join = (name: string, from = visit) => from('POST', '/accounts', { name, password: PASSWORD });
  assert.equal((await join('eva')).status, 403);
  assert.equal((await s.ana('PUT', '/accounts', { open: true })).status, 403);
  assert.equal((await s.admin('PUT', '/accounts', { open: true })).said.signUp, true);
  assert.equal((await visit('POST', '/accounts', { name: 'eva', password: 'corta' })).status, 400);
  assert.equal((await join('ANA')).status, 409);
  await novel(s, 'antigua');
  assert.equal((await join('Antigua')).status, 409, 'its books would be of someone else');
  const made = await join('eva');
  assert.deepEqual([made.status, made.said.user, made.said.admin], [200, 'eva', false]);
  assert.equal((await visit('GET', '/books')).status, 200);
  assert.match(made.cookie, /HttpOnly/i);
  for (const name of ['uno', 'dos', 'tres']) assert.equal((await join(name, s.visit())).status, 200);
  assert.equal((await join('cuatro', s.visit())).status, 429);
  await s.admin('PUT', '/accounts', { open: false });
  assert.equal((await town(s.folder)).accounts.signUp, false);
});

test('whoever does not run the application cannot fill it', async () => {
  const s = await town(), book = await novel(s, 'ana', Array.from({ length: 40 }, (_, i) => i));
  const [first] = [await s.ana('POST', `/books/${book.id}/direct`, { count: 40 })];
  assert.equal(first.said.chapters.filter((c: { status: string }) => c.status !== 'idle').length, 20);
  assert.equal((await s.ana('POST', `/books/${book.id}/chapters/39/direct`, {})).status, 429);
  await s.idle();
  for (let i = s.library.list().length; i < 20; i++) await novel(s, 'ana', [1]);
  const form = new FormData();
  form.set('file', new File([epub([{ name: 'a.xhtml', body: `<h1>Uno</h1><p>${prose(3, 1)}</p>` }], { title: 'Otro' }) as Uint8Array<ArrayBuffer>], 'otro.epub'));
  assert.equal((await s.ana('POST', '/books', form)).status, 429);
  const luis = await s.luis('POST', '/books', form);
  assert.deepEqual([luis.status, luis.said.owner, luis.said.published], [201, 'luis', null]);
});

test('the title and the cover can be changed, and what the book had comes back', async () => {
  const s = await town(), book = await novel(s), at = `/books/${book.id}`;
  const png = Uint8Array.from([137, 80, 78, 71, 1]), jpg = Uint8Array.from([255, 216, 255, 9]), gif = new TextEncoder().encode('GIF89a..');
  await s.library.setCover(book, 'book', 'image/png', png);
  const shown = async () => Buffer.from(await (await s.api.request(`http://localhost/api${at}/cover`, { headers: { host: 'localhost' } })).arrayBuffer());
  await s.ana('PUT', `${at}/public`, { on: true });
  assert.equal((await s.ana('PUT', `${at}/cover`, jpg)).status, 409, 'a picture of the stage never takes the place of a real one');
  assert.deepEqual((await s.ana('PUT', `${at}/cover?own`, jpg)).said, { from: 'own', version: 2, was: 'book' });
  assert.deepEqual(await shown(), Buffer.from(jpg));
  assert.deepEqual((await s.ana('PUT', `${at}/cover?own`, gif)).said, { from: 'own', version: 3, was: 'book' });
  assert.deepEqual(await shown(), Buffer.from(gif));
  assert.equal((await s.ana('PUT', `${at}/cover?own`, new TextEncoder().encode('<svg onload="x"/>'))).status, 415);
  assert.equal((await s.ana('PUT', `${at}/cover?own`, new Uint8Array())).status, 400);
  const mine = (await s.luis('POST', `${at}/version`)).said as BookInfo;
  assert.equal((await s.luis('PUT', `/books/${mine.id}/cover?own`, jpg)).status, 409);
  assert.deepEqual((await s.ana('DELETE', `${at}/cover`)).said, { from: 'book', version: 4 });
  assert.deepEqual(await shown(), Buffer.from(png));
  assert.equal((await s.luis('GET', `/books/${mine.id}`)).said.cover.version, 4);
  assert.deepEqual((await readdir(path.join(s.folder, book.id))).filter(name => name.includes('cover')), ['cover.png']);

  assert.deepEqual([(await s.ana('PATCH', at, { title: '  El faro  ', author: 'Otra' })).said.title, book.author], ['El faro', 'Otra']);
  assert.equal((await s.ana('PATCH', at, { title: '   ' })).said.title, 'El faro');
  assert.equal((await s.nobody('GET', '/public')).said[0].title, 'El faro');

  const plain = await novel(s);
  assert.deepEqual((await s.ana('PUT', `/books/${plain.id}/cover?own`, jpg)).said, { from: 'own', version: 1 });
  assert.equal((await s.ana('DELETE', `/books/${plain.id}/cover`)).said, null);
});
