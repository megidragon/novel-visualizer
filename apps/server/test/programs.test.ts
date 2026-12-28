import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { BookSurvey } from '@nv/core';

/** Every program, as its documents say it talks. The answer tells how it was called. */
const FAKE = `
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [program, ...args] = process.argv.slice(2), say = event => console.log(JSON.stringify(event));
const after = (name, all = args) => all[all.indexOf(name) + 1], config = Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === '-c' ? [a.replace(/"|'/g, '').split(/=(.*)/s)] : [])));
const input = program === 'grok' ? readFileSync(after('--prompt-file'), 'utf8') : readFileSync(0, 'utf8');
const trouble = /error:(.*)$/m.exec(input)?.[1].replace(/"}}$/, '');
const answer = parts => JSON.stringify({ logline: parts.join('|') });
if (input.includes('wait')) setTimeout(() => undefined, 60_000);
else if (input.includes('die')) { console.error('se rompió'); process.exitCode = 3; }
else if (program === 'codex') {
  say({ type: 'thread.started', thread_id: 'x' });
  say({ type: 'item.completed', item: { type: 'error', message: 'a warning that is not one' } });
  if (trouble) { say({ type: 'error', message: trouble }); say({ type: 'turn.failed', error: { message: trouble } }); process.exitCode = 1; }
  else {
    const system = readFileSync(config.model_instructions_file, 'utf8');
    say({ type: 'item.completed', item: { type: 'agent_message', text: answer([system, input, after('--model'), config.model_reasoning_effort, config['features.shell_tool'], args.includes('--ephemeral'), process.env.CODEX_API_KEY || 'plan']) } });
    say({ type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 9 } });
  }
} else if (program === 'gemini') {
  const project = process.cwd().split(/[\\\\/]/).pop(), chats = process.env.GEMINI_CLI_HOME + '/.gemini/tmp/' + project + '/chats', { tools, modelConfigs, security } = JSON.parse(readFileSync('.gemini/settings.json', 'utf8'));
  mkdirSync(chats, { recursive: true });
  writeFileSync(chats + '/session-1-abcdef01.jsonl', input);
  writeFileSync(chats + '/session-1-another0.jsonl', 'of the reader');
  say({ type: 'init', session_id: 'abcdef01-2345' });
  say({ type: 'message', role: 'user', content: input });
  const text = answer([readFileSync(process.env.GEMINI_SYSTEM_MD, 'utf8'), input, after('--model'), JSON.stringify(modelConfigs.overrides[0].modelConfig.generateContentConfig.thinkingConfig), tools.core.length, security?.auth.selectedType ?? 'session', process.env.GEMINI_CLI_TRUST_WORKSPACE]);
  if (!trouble) for (const content of [text.slice(0, 9), text.slice(9)]) say({ type: 'message', role: 'assistant', content, delta: true });
  say({ type: 'result', status: trouble ? 'error' : 'success', ...(trouble ? { error: { type: 'Error', message: trouble } } : {}), stats: { input_tokens: 100, output_tokens: 9 } });
} else if (program === 'agy') {
  const { event, message } = JSON.parse(input), response = answer([message.content, args.includes('--effort') ? after('--effort') : 'its own', args.includes('--model') ? after('--model') : 'usual', JSON.parse(readFileSync(after('--settings'), 'utf8')).agentMode === '']);
  say({ event: 'init', init: {} });
  if (!trouble) say({ event: 'step_update', step_update: { step_type: 'agent_response', state: 'DONE', text_delta: response } });
  say({ event: 'result', result: { status: trouble ? 'ERROR' : 'SUCCESS', response: trouble ? '' : response, error: trouble, usage: { input_tokens: 100, output_tokens: 9 } } });
} else {
  if (trouble) { say({ type: 'error', message: trouble }); process.exitCode = 1; }
  else {
    say({ type: 'thought', data: 'hm' });
    const text = answer([input, after('--effort'), args.includes('--model') ? after('--model') : 'usual', after('--permission-mode'), after('--disallowed-tools').includes('run_terminal_cmd')]);
    for (const data of [text.slice(0, 9), text.slice(9)]) say({ type: 'text', data });
    say({ type: 'end', stopReason: 'end_turn', usage: { input_tokens: 60, cache_read_input_tokens: 40, output_tokens: 9 } });
  }
}
`;
const folder = await mkdtemp(path.join(tmpdir(), 'nv-programs-'));
after(() => rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const install = async (program: string): Promise<void> => {
  await writeFile(path.join(folder, `${program}.cmd`), `@node "%~dp0fake.mjs" ${program} %*\r\n`);
  await writeFile(path.join(folder, program), `#!/bin/sh\nexec node "$(dirname "$0")/fake.mjs" ${program} "$@"\n`);
  await chmod(path.join(folder, program), 0o755);
};
await writeFile(path.join(folder, 'fake.mjs'), FAKE);
await mkdir(path.join(folder, 'home'));
for (const program of ['codex', 'gemini', 'grok']) await install(program);
Object.assign(process.env, { PATH: folder + path.delimiter + (process.env.PATH ?? ''), GEMINI_CLI_HOME: path.join(folder, 'home'), CODEX_HOME: path.join(folder, 'home'), CODEX_API_KEY: '', GEMINI_API_KEY: '', XAI_API_KEY: '', LOCALAPPDATA: folder });
const { openModel, surveyProviders } = await import('../src/ai/index.ts');

const open = async (provider: 'codex' | 'gemini' | 'grok', model: string, effort: 'low' | 'high' = 'low') => (await openModel({ provider, model, effort, voices: false, ahead: false, context: null, custom: [] }))!;
const question = (prompt: string, signal?: AbortSignal, onText?: (characters: number) => void) => ({ system: 'Dirige «esto».', prompt, shape: BookSurvey, name: 'x', signal, onText });
const USAGE = { calls: 1, input: 100, output: 9 };

test('Codex: only answers, with the plan or with a key', async () => {
  const { value, usage } = await (await open('codex', 'gpt-6.2-sol')).ask(question('hola'));
  assert.equal(value.logline, 'Dirige «esto».|hola|gpt-6.2-sol|low|false|true|plan');
  assert.deepEqual(usage, USAGE);
  process.env.CODEX_API_KEY = 'k1';
  assert.match((await (await open('codex', 'x')).ask(question('hola'))).value.logline, /\|k1$/);
  process.env.CODEX_API_KEY = '';
});

test('Codex: suggests the models of the account', async () => {
  const models = [{ slug: 'b', visibility: 'list', priority: 2 }, { slug: 'secret', visibility: 'hide', priority: 0 }, { slug: 'a', visibility: 'list', priority: 1 }];
  await writeFile(path.join(folder, 'home/models_cache.json'), JSON.stringify({ models }));
  const codex = (await surveyProviders()).find(p => p.id === 'codex');
  assert.deepEqual([codex?.ready, codex?.models, codex?.effort], [true, ['a', 'b'], true]);
});

test('Gemini CLI: thinks as told, reads no files and keeps no conversation', async () => {
  const heard: number[] = [], chats = path.join(folder, 'home/.gemini/tmp/novel-gemini-gemini-2-5-pro-high/chats');
  const { value, usage } = await (await open('gemini', 'gemini-2.5-pro', 'high')).ask(question('ana@correo.es', undefined, n => heard.push(n)));
  assert.equal(value.logline, 'Dirige «esto».|ana\\@correo.es|gemini-2.5-pro|{"thinkingBudget":24576}|0|session|true');
  assert.deepEqual(usage, USAGE);
  assert.equal(heard.length, 2);
  assert.deepEqual(await readdir(chats), ['session-1-another0.jsonl']);
  process.env.GEMINI_API_KEY = 'k2';
  assert.match((await (await open('gemini', '')).ask(question('hola'))).value.logline, /\|gemini-3\.5-flash\|{"thinkingLevel":"LOW"}\|0\|gemini-api-key\|true$/);
  process.env.GEMINI_API_KEY = '';
  await assert.rejects((await open('gemini', '')).ask(question('error:This account is not signed in')), { trouble: 'setup', message: /Antigravity CLI/ });
});

test('Antigravity CLI: goes first when it is there', async () => {
  await install('agy');
  assert.equal((await surveyProviders()).find(p => p.id === 'gemini')?.detail, 'Con Antigravity CLI');
  const { value, usage } = await (await open('gemini', '')).ask(question('hola'));
  assert.equal(value.logline, 'Dirige «esto». --- hola|low|usual|true');
  assert.deepEqual(usage, USAGE);
  assert.match((await (await open('gemini', 'gemini-4-neon-high')).ask(question('hola'))).value.logline, /\|its own\|gemini-4-neon-high\|true$/);
});

test('Grok: reads the question from a file', async () => {
  const { value, usage } = await (await open('grok', '', 'high')).ask(question('hola'));
  assert.equal(value.logline, 'Dirige «esto». --- hola|high|usual|dontAsk|true');
  assert.deepEqual(usage, USAGE);
});

test('every program: what the reader has to fix, what may work later, and stopping', async () => {
  await Promise.all((['codex', 'gemini', 'grok'] as const).map(async id => {
    const model = await open(id, '');
    for (const reason of ['You’ve hit your usage limit. Upgrade to Pro', 'The model nope does not exist', 'unexpected status 401 Unauthorized', 'API key not valid']) await assert.rejects(model.ask(question(`error:${reason}`)), { trouble: 'setup' }, `${id}: ${reason}`);
    await assert.rejects(model.ask(question('error:stream disconnected, 503')), { trouble: 'busy', message: /503/ }, id);
    await assert.rejects(model.ask(question('die')), { trouble: 'setup', message: /terminó sin responder.*se rompió/s }, id);
    const abort = new AbortController(), started = Date.now(), waiting = model.ask(question('wait', abort.signal));
    setTimeout(() => abort.abort(new Error('basta')), 300);
    await assert.rejects(waiting, /basta/);
    assert.ok(Date.now() - started < 8000);
    await assert.rejects((await open(id, 'x" & calc "')).ask(question('')), /no es el nombre de un modelo/);
  }));
});
