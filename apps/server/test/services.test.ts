import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { BookSurvey, nearestEffort, type CustomProvider, type Settings } from '@nv/core';
import { addCustom, changeSettings, keyOf, readSettings, serviceUrl } from '../src/config.ts';
import { ChatModel } from '../src/ai/chat.ts';
import { openModel, surveyProviders } from '../src/ai/index.ts';
import { effortsIn } from '../src/ai/openrouter.ts';

type Asked = Record<string, unknown> & { reasoning?: unknown; reasoning_effort?: string; provider?: { ignore: string[] }; max_tokens?: number; max_completion_tokens?: number; response_format?: unknown };
/** A service that is as fussy as the test wants. `by`: who answers, and how much it thinks. */
const service = { by: (_: Asked): [string, number] | null => null, refuses: (_: Asked): string => '', fails: (_: Asked): number | 'silent' | 'cut' | 'broken' => 0, key: '', models: [] as object[] | null, asked: [] as Asked[] };
const server = createServer((request, response) => {
  if (service.key && request.headers.authorization !== `Bearer ${service.key}`) return void response.writeHead(401).end('{}');
  if (request.url === '/v1/models') return void (service.models ? response.end(JSON.stringify({ data: service.models })) : response.writeHead(404).end('no'));
  let body = '';
  request.on('data', data => (body += data)).on('end', () => {
    const asked = JSON.parse(body) as Asked, no = service.refuses(asked), failure = service.fails(asked);
    service.asked.push(asked);
    if (no || typeof failure === 'number' && failure) return void response.writeHead(failure as number || 400).end(JSON.stringify({ error: { message: no } }));
    if (failure) response.write(`data: ${JSON.stringify(failure === 'broken' ? { error: { message: 'Provider returned error' } } : { choices: [{ delta: { content: '{"log' } }] })}\n\n`, () => failure === 'cut' && response.destroy());
    if (failure === 'silent' || failure === 'cut') return;
    const [provider, reasoning_tokens] = service.by(asked) ?? [];
    response.end(`data: ${JSON.stringify({ provider, choices: [{ delta: { content: '{"logline":"hola"}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 2, ...(provider && { cost: 0.5, completion_tokens_details: { reasoning_tokens } }) } })}\n\ndata: [DONE]\n\n`);
  });
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
const question = { system: 's', prompt: 'p', shape: BookSurvey, name: 'x' };
const base: Settings = { provider: 'none', model: '', effort: 'medium', voices: true, ahead: true, context: null, custom: [] };
const reset = (change: Partial<typeof service> = {}): void => void Object.assign(service, { by: () => null, refuses: () => '', fails: () => 0, key: '', models: [], asked: [] }, change);

test('OpenRouter is told how much to think, and gets room for it', async () => {
  reset();
  for (const [level, room] of [['low', 40_000], ['medium', 48_000], ['high', 64_000]] as const) {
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
  assert.deepEqual([service.asked.length, service.asked[1].max_completion_tokens, service.asked[1].reasoning_effort], [2, 64_000, 'high']);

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

test('what fails for a moment is asked again, and what will never work is not', async () => {
  const model = (more: object = {}): ChatModel => new ChatModel({ service: 'OpenRouter', url, key: 'k', model: 'm', small: false, maxTokens: 16_000, waits: [0, 0], patience: 0.15, ...more });
  for (const failure of [429, 503, 'broken', 'cut', 'silent'] as const) {
    reset({ fails: () => (service.asked.length < 2 ? failure : 0) });
    assert.equal((await model().ask(question)).value.logline, 'hola', `${failure}`);
    assert.equal(service.asked.length, 3, `${failure}`);
  }
  for (const [failure, message] of [[503, /saturado \(503\)/], ['broken', /falló: Provider returned error/], ['cut', /Se cortó la conexión/], ['silent', /dejó de responder a mitad/]] as const) {
    reset({ fails: () => failure });
    await assert.rejects(model().ask(question), { trouble: 'busy', message });
    assert.equal(service.asked.length, 3, `${failure}`);
  }
  reset({ fails: () => 401 });
  await assert.rejects(model().ask(question), { trouble: 'setup' });
  assert.equal(service.asked.length, 1);

  // A server at home has nobody else to ask.
  reset({ fails: () => 503 });
  await assert.rejects(model({ home: true }).ask(question), { trouble: 'busy' });
  assert.equal(service.asked.length, 1);

  // And whoever stops it does not wait.
  const stop = new AbortController();
  reset({ fails: () => (stop.abort(new Error('basta')), 503) });
  await assert.rejects(model({ waits: [60] }).ask({ ...question, signal: stop.signal }));
  assert.equal(service.asked.length, 1);
});

test('whoever answers without thinking when told to is left out', async () => {
  const model = (level?: 'high'): ChatModel => new ChatModel({ service: 'OpenRouter', url, key: 'k', model: 'm', small: false, maxTokens: 16_000, ...(level && { effort: { level, as: 'reasoning' as const } }) });
  const left = (): (string[] | undefined)[] => service.asked.map(asked => asked.provider?.ignore);
  const hasty = (asked: Asked): [string, number] => (asked.provider?.ignore.includes('Rauda') ? ['Lenta', 900] : ['Rauda', 0]);
  reset({ by: hasty });
  const patient = model('high');
  assert.deepEqual((await patient.ask(question)).usage, { calls: 2, input: 10, output: 4, cost: 1 });
  await patient.ask(question);
  assert.deepEqual(left(), [undefined, ['Rauda'], ['Rauda']], 'and is not asked again');

  reset({ by: hasty });
  await model().ask(question);
  assert.equal(service.asked.length, 1, 'nobody told it to think');

  reset({ by: () => ['Rauda', 0], fails: asked => (asked.provider ? 404 : 0) });
  const alone = model('high');
  for (let i = 0; i < 2; i++) assert.equal((await alone.ask(question)).value.logline, 'hola');
  assert.deepEqual(left(), [undefined, ['Rauda'], undefined, undefined], 'there is nobody else');
  assert.deepEqual(service.asked.at(-1)!.reasoning, { effort: 'high' });

  reset({ by: asked => (asked.provider ? ['Otra', 0] : ['Rauda', 0]) });
  const quick = model('high');
  for (let i = 0; i < 2; i++) await quick.ask(question);
  assert.deepEqual(left(), [undefined, ['Rauda'], undefined], 'it is the model that does not think');
});

test('with little balance left it asks for shorter answers', async () => {
  const model = (): ChatModel => new ChatModel({ service: 'OpenRouter', url, key: 'k', model: 'm', small: false, maxTokens: 16_000, effort: { level: 'low', as: 'reasoning' } });
  const balance = (tokens: number): void => reset({ fails: asked => (asked.max_tokens! > tokens ? 402 : 0), refuses: asked => (asked.max_tokens! > tokens ? `This request requires more credits, or fewer max_tokens. You requested up to ${asked.max_tokens} tokens, but can only afford ${tokens}.` : '') });
  balance(13_500);
  const poor = model();
  for (let i = 0; i < 2; i++) assert.equal((await poor.ask(question)).value.logline, 'hola');
  assert.deepEqual(service.asked.map(asked => asked.max_tokens), [40_000, 13_500, 13_500], 'and remembers it');
  balance(4_000);
  await assert.rejects(model().ask(question), { trouble: 'setup', message: 'Tu cuenta de OpenRouter no tiene saldo.' });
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
  assert.equal(changeSettings({ context: null, custom: [] }, saved).provider, 'none');
});

test('services of the reader: how they are, and asking them', async () => {
  const own: CustomProvider = { id: 'custom-mio', name: 'Mío', url, model: 'grande' }, settings: Settings = { ...base, provider: own.id, custom: [own] };
  const status = async () => (await surveyProviders([own])).find(p => p.id === own.id)!;
  reset({ models: [{ id: 'text-embedding' }, { id: 'otro' }, { id: 'grande', context_length: 200_000 }] });
  assert.deepEqual(await status(), { id: own.id, label: 'Mío', hint: url, effort: true, ready: true, detail: 'Responde', models: ['grande', 'otro'], key: { from: null } });
  const model = await openModel(settings);
  assert.deepEqual([model?.label, model?.small], ['grande', false]);
  assert.equal((await openModel({ ...settings, model: 'otro' }))?.small, true, 'nobody says how much it can read, and it is at home');
  await model!.ask(question);
  assert.deepEqual([service.asked[0].model, service.asked[0].reasoning_effort], ['grande', 'medium']);

  reset({ models: null });
  assert.deepEqual([(await status()).ready, (await status()).models], [true, ['grande']], 'only has the chat');

  reset({ key: 'secreta' });
  assert.deepEqual([(await status()).ready, (await status()).detail], [false, 'Falta la clave']);
  await assert.rejects((await openModel(settings))!.ask(question), { trouble: 'setup', message: /pide una clave.*Ajustes/ });
  process.env.AI_KEY_MIO = 'secreta';
  assert.equal((await status()).ready, true);
  assert.equal((await openModel(settings))?.small, false);
  assert.equal((await (await openModel(settings))!.ask(question)).value.logline, 'hola');
  delete process.env.AI_KEY_MIO;

  assert.match((await surveyProviders([{ ...own, url: 'http://127.0.0.1:9/v1' }])).find(p => p.id === own.id)!.detail, /No responde/);
  await assert.rejects(openModel({ ...settings, context: null, custom: [] }), { trouble: 'setup', message: /ya no existe/ });
});
