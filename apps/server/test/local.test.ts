import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import type { Settings } from '@nv/core';

/** LM Studio as the app sees it: the models it has, and a chat that answers whatever the test wants. */
const studio = { context: 32_768, answer: { status: 200, body: '' }, asked: [] as { model?: string; response_format?: unknown }[] };
const server = createServer((request, response) => {
  if (request.url === '/api/v0/models') {
    const models = [{ id: 'text-embedding-nomic', type: 'embeddings', state: 'loaded' }, { id: 'other', type: 'llm', state: 'not-loaded', max_context_length: 8192 }, { id: 'gemma-4-e4b-it', type: 'vlm', state: 'loaded', max_context_length: 131_072, loaded_context_length: studio.context }];
    return void response.setHeader('content-type', 'application/json').end(JSON.stringify({ data: models }));
  }
  let body = '';
  request.on('data', data => (body += data)).on('end', () => {
    studio.asked.push(JSON.parse(body));
    response.writeHead(studio.answer.status).end(studio.answer.body);
  });
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());

process.env.LMSTUDIO_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`;
const { openModel, surveyProviders } = await import('../src/ai/index.ts');
const { ChapterDirection } = await import('@nv/core');
const settings: Settings = { provider: 'lmstudio', model: 'gemma-4-e4b-it', effort: 'medium', voices: false, ahead: false, context: null, custom: [] };
const question = { system: 's', prompt: 'p', shape: ChapterDirection, name: 'x' };

test('LM Studio: which model, and whether the long prompt fits in it', async () => {
  const status = (await surveyProviders()).find(p => p.id === 'lmstudio');
  assert.deepEqual([status?.ready, status?.models], [true, ['other', 'gemma-4-e4b-it']]);
  assert.equal((await openModel(settings))?.small, false);
  assert.equal((await openModel({ ...settings, model: 'gone' }))?.label, 'gemma-4-e4b-it', 'the one that is loaded, if the chosen one is not there any more');
  studio.context = 16_384;
  assert.equal((await openModel(settings))?.small, true);
  studio.context = 4096;
  await assert.rejects(openModel(settings), { message: /4\.?096 tokens y hacen falta al menos 10\.000/ });
  studio.context = 32_768;
});

test('LM Studio: a question that does not fit is explained once', async () => {
  const model = await openModel(settings), words = 'The number of tokens to keep from the initial prompt is greater than the context length (n_keep: 5210 >= n_ctx: 4096).';
  for (const answer of [{ status: 400, body: JSON.stringify({ error: words }) }, { status: 200, body: `event: error\ndata: ${JSON.stringify({ error: { message: words } })}\n\n` }]) {
    Object.assign(studio, { answer, asked: [] });
    await assert.rejects(model!.ask(question), { trouble: 'setup', message: /no cabe en el contexto de «gemma-4-e4b-it»/ });
    assert.equal(studio.asked.length, 1);
    assert.equal(studio.asked[0].model, 'gemma-4-e4b-it');
  }
});
