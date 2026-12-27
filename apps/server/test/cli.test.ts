import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { BookSurvey } from '@nv/core';

/** A Claude Code that answers whatever its prompt asks for, and tells how it was called. */
const FAKE = `
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2), prompt = readFileSync(0, 'utf8'), say = event => console.log(JSON.stringify(event));
const usage = { input_tokens: 7, cache_read_input_tokens: 100, output_tokens: 20 };
if (prompt.startsWith('error:')) say({ type: 'result', is_error: true, result: prompt.slice(6), usage });
else if (prompt === 'wait') setTimeout(() => undefined, 60_000);
else if (prompt === 'die') { console.error('se rompió'); process.exit(3); }
else {
  const system = readFileSync(args[args.indexOf('--system-prompt-file') + 1], 'utf8');
  const result = JSON.stringify({ logline: [system, args[args.indexOf('--model') + 1], args[args.indexOf('--effort') + 1], args[args.indexOf('--tools') + 1] === '', process.env.CLAUDECODE ?? 'clean'].join('|') });
  say({ type: 'system' });
  for (const text of [result.slice(0, 9), result.slice(9)]) say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  say({ type: 'result', is_error: false, result, usage });
}
`;
const folder = await mkdtemp(path.join(tmpdir(), 'nv-claude-'));
after(() => rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
await writeFile(path.join(folder, 'fake.mjs'), FAKE);
await writeFile(path.join(folder, 'claude.cmd'), '@node "%~dp0fake.mjs" %*\r\n');
await writeFile(path.join(folder, 'claude'), '#!/bin/sh\nexec node "$(dirname "$0")/fake.mjs" "$@"\n');
await chmod(path.join(folder, 'claude'), 0o755);
process.env.PATH = folder + path.delimiter + (process.env.PATH ?? '');
process.env.CLAUDECODE = '1';
const { ClaudeCli } = await import('../src/ai/claude-cli.ts');

const model = new ClaudeCli('sonnet', 'low');
const ask = (prompt: string, signal?: AbortSignal, onText?: (characters: number) => void) => model.ask({ system: 'Dirige «esto».', prompt, shape: BookSurvey, name: 'x', signal, onText });

test('Claude Code: alone, without tools, and counting what it spends', async () => {
  const heard: number[] = [], { value, usage } = await ask('hola', undefined, n => heard.push(n));
  assert.equal(value.logline, 'Dirige «esto».|sonnet|low|true|clean');
  assert.deepEqual(usage, { calls: 1, input: 107, output: 20 });
  assert.equal(heard.length, 2);
  assert.ok(heard[1] > heard[0]);
});

test('Claude Code: what the reader has to fix is not taken for a bad moment', async () => {
  for (const reason of ['Invalid API key · Please run /login', 'Not logged in · Please run /login', 'Credit balance is too low', "You've hit your limit · resets 5pm", 'You have reached your weekly Opus limit', "There's an issue with the selected model (x). It may not exist"])
    await assert.rejects(ask(`error:${reason}`), { trouble: 'setup' }, reason);
  await assert.rejects(ask('error:API Error: 529 Overloaded'), { trouble: 'busy', message: /529/, usage: { calls: 1, input: 107, output: 20 } });
  await assert.rejects(ask('die'), { trouble: 'setup', message: /código 3.*se rompió/s });
});

test('Claude Code: stops when it is told to', async () => {
  const abort = new AbortController(), started = Date.now(), waiting = ask('wait', abort.signal);
  setTimeout(() => abort.abort(new Error('basta')), 250);
  await assert.rejects(waiting, /basta|abort/i);
  assert.ok(Date.now() - started < 8000);
  await assert.rejects(new ClaudeCli('opus" & calc "', 'low').ask({ system: '', prompt: '', shape: BookSurvey, name: 'x' }), /no es el nombre de un modelo/);
});
