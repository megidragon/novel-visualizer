import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { BookSurvey, nearestEffort, type CustomProvider, type Settings } from '@nv/core';
import { addCustom, changeSettings, keyOf, readSettings, serviceUrl } from '../src/config.ts';
import { ChatModel } from '../src/ai/chat.ts';
import { openModel, surveyProviders } from '../src/ai/index.ts';
import { effortsIn } from '../src/ai/openrouter.ts';

type Asked = Record<string, unknown> & { reasoning?: unknown; reasoning_effort?: string; max_tokens?: number; max_completion_tokens?: number; response_format?: unknown };
/** A service that is as fussy as the test wants. */
const service = { refuses: (_: Asked): string => '', key: '', models: [] as object[] | null, asked: [] as Asked[] };
const server = createServer((request, response) => {
  if (service.key && request.headers.authorization !== `Bearer ${service.key}`) return void response.writeHead(401).end('{}');
  if (request.url === '/v1/models') return void (service.models ? response.end(JSON.stringify({ data: service.models })) : response.writeHead(404).end('no'));
  let body = '';
  request.on('data', data => (body += data)).on('end', () => {
    const asked = JSON.parse(body) as Asked, no = service.refuses(asked);
    service.asked.push(asked);
    if (no) return void response.writeHead(400).end(JSON.stringify({ error: { message: no } }));
    response.end(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"logline":"hola"}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`);
  });
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
const question = { system: 's', prompt: 'p', shape: BookSurvey, name: 'x' };
const base: Settings = { provider: 'none', model: '', effort: 'medium', voices: true, ahead: true, custom: [] };
const reset = (change: Partial<typeof service> = {}): void => void Object.assign(service, { refuses: () => '', key: '', models: [], asked: [] }, change);

test('OpenRouter is told how much to think, and gets room for it', async () => {
  reset();
  for (const [level, room] of [['low', 20_000], ['medium', 32_000], ['high', 48_000]] as const) {
    await new ChatModel({ service: 'OpenRouter', url, key: 'k', model: 'm', small: false, maxTokens: 16_000, effort: { level, as: 'reasoning' } }).ask(question);
    const asked = service.asked.at(-1)!;
    assert.deepEqual([asked.reasoning, asked.max_tokens, asked.reasoning_effort], [{ effort: level }, room, undefined]);
  }
});

test('a model that lacks a level does the nearest one', () => {
  const has = effortsIn([{ id: 'two', reasoning: { supported_efforts: ['max', 'high', 'low', 'none'] } }, { id: 'all', reasoning: { supported_efforts: ['high', 'medium', 'low'] } }, { id: 'any', reasoning: { supported_efforts: null } }, { id: 'none' }]);
  assert.deepEqual((['low', 'medium', 'high'] as const).map(e => nearestEffort(e, has.two)), ['low', 'high', 'high']);
  assert.deepEqual([nearestEffort('high', ['low', 'medium']), nearestEffort('medium', has.none), nearestEffort('medium', has.all)], ['medium', null, 'medium']);
  assert.deepEqual(has, { two: ['low', 'high'], none: [] });
});

test('a service that does not know something is asked without it, and only once', async () => {
  const model = (): ChatModel => new ChatModel({ service: 'Mío', url, key: 'k', model: 'm', small: false, maxTokens: 16_000, effort: { level: 'high', as: 'reasoning_effort' } });
  reset({ refuses: asked => (asked.max_tokens ? "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead." : '') });
  await model().ask(question);
  assert.deepEqual([service.asked.length, service.asked[1].max_completion_tokens, service.asked[1].reasoning_effort], [2, 48_000, 'high']);

  reset({ refuses: asked => (asked.reasoning_effort ? 'unknown field reasoning_effort' : '') });
  const simple = model();
  for (let i = 0; i < 2; i++) assert.equal((await simple.ask(question)).value.logline, 'hola');
  assert.equal(service.asked.length, 3);
  assert.ok(service.asked[2].response_format && service.asked[2].max_tokens === 16_000);

  reset({ refuses: asked => (asked.response_format ? 'response_format is not supported' : '') });
  await model().ask(question);
  assert.deepEqual([service.asked.length, service.asked[1].reasoning_effort], [2, 'high']);

  reset({ refuses: () => 'nothing is right' });
  await assert.rejects(model().ask(question), { trouble: 'setup', message: 'Mío rechazó la petición (400): nothing is right' });
  assert.equal(service.asked.length, 3);
});

test('the address of a service, however it is written', () => {
  for (const [written, right] of [['https://api.example.com', 'https://api.example.com/v1'], ['https://api.example.com/v1/', 'https://api.example.com/v1'], ['https://api.example.com/openai/v1/chat/completions', 'https://api.example.com/openai/v1'], ['https://x.com/v1beta/openai/', 'https://x.com/v1beta/openai'], ['localhost:11434', 'http://localhost:11434/v1'], ['api.example.com/v1', 'https://api.example.com/v1'], ['192.168.1.5:8000/v1', 'http://192.168.1.5:8000/v1']])
    assert.equal(serviceUrl(written), right, written);
  for (const wrong of ['', 'hola', 'ftp://x.com', 'file:///c:/x', 'https://user:pass@x.com/v1', 'javascript:alert(1)']) assert.equal(serviceUrl(wrong), null, wrong);
});

test('services of the reader: adding, renaming, saving and removing', () => {
  const [first] = addCustom({ name: 'Mi  Servidor ñ', url: 'https://a.com', model: 'm1' }, []) as CustomProvider[];
  assert.deepEqual(first, { id: 'custom-mi-servidor-n', name: 'Mi  Servidor ñ', url: 'https://a.com/v1', model: 'm1' });
  assert.equal(keyOf(first.id), 'AI_KEY_MI_SERVIDOR_N');
  // The key of another provider can never end in the address of this one.
  assert.equal(keyOf((addCustom({ name: 'OPENROUTER_API_KEY', url: 'https://a.com', model: 'm' }, []) as CustomProvider[])[0].id), 'AI_KEY_OPENROUTER_API_KEY');
  const renamed = addCustom({ id: first.id, name: 'Otro', url: 'https://b.com/v1', model: 'm2' }, [first]) as CustomProvider[];
  assert.deepEqual(renamed, [{ id: first.id, name: 'Otro', url: 'https://b.com/v1', model: 'm2' }]);
  for (const [wrong, words] of [[{ name: '', url: 'https://a.com', model: 'm' }, /nombre/], [{ name: 'x', url: 'nada', model: 'm' }, /dirección/], [{ name: 'x', url: 'https://a.com', model: ' ' }, /modelo/], [{ name: 'mi servidor Ñ', url: 'https://a.com', model: 'm' }, /Ya hay/]] as const) assert.match(addCustom(wrong, [first]) as string, words);

  const saved = readSettings(JSON.parse(JSON.stringify({ ...base, provider: first.id, custom: [...renamed, { id: '../x', name: 'x', url: 'https://a.com', model: 'm' }, null] })), base);
  assert.deepEqual([saved.provider, saved.custom], [first.id, renamed]);
  assert.equal(readSettings({ provider: 'custom-nadie' }, base).provider, 'none');
  assert.equal(readSettings({ provider: 'constructor' }, base).provider, 'none');
  assert.equal(changeSettings({ custom: [] }, saved).provider, 'none');
});

test('services of the reader: how they are, and asking them', async () => {
  const own: CustomProvider = { id: 'custom-mio', name: 'Mío', url, model: 'grande' }, settings: Settings = { ...base, provider: own.id, custom: [own] };
  const status = async () => (await surveyProviders([own])).find(p => p.id === own.id)!;
  reset({ models: [{ id: 'text-embedding' }, { id: 'otro' }, { id: 'grande', context_length: 200_000 }] });
  assert.deepEqual(await status(), { id: own.id, label: 'Mío', hint: url, effort: true, ready: true, detail: 'Responde', models: ['grande', 'otro'] });
  const model = await openModel(settings);
  assert.deepEqual([model?.label, model?.small], ['grande', false]);
  assert.equal((await openModel({ ...settings, model: 'otro' }))?.small, true, 'nobody says how much it can read, and it is at home');
  await model!.ask(question);
  assert.deepEqual([service.asked[0].model, service.asked[0].reasoning_effort], ['grande', 'medium']);

  reset({ models: null });
  assert.deepEqual([(await status()).ready, (await status()).models], [true, ['grande']], 'only has the chat');

  reset({ key: 'secreta' });
  assert.deepEqual([(await status()).ready, (await status()).detail], [false, 'Falta su clave: AI_KEY_MIO en el archivo .env']);
  await assert.rejects((await openModel(settings))!.ask(question), { trouble: 'setup', message: /pide una clave.*AI_KEY_MIO/ });
  process.env.AI_KEY_MIO = 'secreta';
  assert.equal((await status()).ready, true);
  assert.equal((await openModel(settings))?.small, false);
  assert.equal((await (await openModel(settings))!.ask(question)).value.logline, 'hola');
  delete process.env.AI_KEY_MIO;

  assert.match((await surveyProviders([{ ...own, url: 'http://127.0.0.1:9/v1' }])).find(p => p.id === own.id)!.detail, /No responde/);
  await assert.rejects(openModel({ ...settings, custom: [] }), { trouble: 'setup', message: /ya no existe/ });
});
