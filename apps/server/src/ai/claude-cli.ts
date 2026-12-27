/** Claude through the Claude Code that is already installed and signed in on this machine. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Effort, Usage } from '@nv/core';
import { inheritedEnv } from '../config.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export const CLI_MODELS = ['opus', 'sonnet', 'haiku'];

/** No session, no credit, no such model or the limit of the plan: asking again for the next page would change nothing. */
const LOCKED = /\/login|log(?:ged)?[ -]?in\b|api key|authenticat|credit balance|usage limit|your (?:[\w-]+ )*limit|selected model/i;

export function findClaude(): string | null {
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  for (const dir of (inheritedEnv.PATH ?? inheritedEnv.Path ?? '').split(path.delimiter)) {
    for (const name of names) if (dir && existsSync(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

/** A session started from inside another one would be taken for a nested call. */
function cleanEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(inheritedEnv).filter(([key]) => !/^CLAUDECODE$|^CLAUDE_CODE_(?:ENTRYPOINT|SSE_PORT|SESSION)/.test(key)));
}

interface StreamEvent {
  type?: string;
  event?: { type?: string; delta?: { type?: string; text?: string } };
  is_error?: boolean;
  subtype?: string;
  result?: string;
  usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
}

export class ClaudeCli implements Model {
  readonly label: string;
  readonly small = false;
  private readonly model: string;
  private readonly effort: Effort;

  constructor(model: string, effort: Effort) {
    this.model = model;
    this.effort = effort;
    this.label = model ? `Claude Code (${model})` : 'Claude Code';
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const executable = findClaude();
    if (!executable) throw new ModelError('setup', 'No encuentro el comando «claude». Instala Claude Code o elige otra IA en Ajustes.');
    if (/[^\w.:/@[\]-]/.test(this.model)) throw new ModelError('setup', `«${this.model}» no es el nombre de un modelo. Cámbialo en Ajustes.`);
    // An empty folder of its own: no project instructions, nothing to look at.
    const folder = await mkdtemp(path.join(tmpdir(), 'novel-'));
    try {
      const systemFile = path.join(folder, 'system.md');
      await writeFile(systemFile, question.system, 'utf8');
      const args = [
        '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--system-prompt-file', systemFile, '--tools', '',
        '--no-session-persistence', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--effort', this.effort,
        ...(this.model ? ['--model', this.model] : []),
      ];
      const result = await run(executable, args, folder, question);
      const spent = result.usage ?? {};
      const usage: Usage = {
        calls: 1,
        input: (spent.input_tokens ?? 0) + (spent.cache_creation_input_tokens ?? 0) + (spent.cache_read_input_tokens ?? 0),
        output: spent.output_tokens ?? 0,
      };
      if (result.is_error) {
        const reason = (result.result ?? result.subtype ?? '').slice(0, 300);
        throw new ModelError(LOCKED.test(reason) ? 'setup' : 'busy', `Claude Code respondió con un error: ${reason}`, usage);
      }
      return parseAnswer(result.result ?? '', question.shape, usage);
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function run<T>(executable: string, args: string[], cwd: string, question: Question<T>): Promise<StreamEvent> {
  // npm installs a .cmd, which Windows only runs through a shell.
  const shell = executable.endsWith('.cmd'), options = { cwd, env: cleanEnv(), shell, windowsHide: true };
  return new Promise((resolve, reject) => {
    const child = shell ? spawn([executable, ...args].map(part => `"${part}"`).join(' '), options) : spawn(executable, args, options);
    const stop = (): void => {
      // Without its shell, Claude would go on working for nobody.
      if (shell && child.pid) spawn('taskkill', ['/pid', `${child.pid}`, '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill());
      else child.kill();
    };
    if (question.signal?.aborted) stop();
    question.signal?.addEventListener('abort', stop, { once: true });
    let pending = '';
    let errors = '';
    let characters = 0;
    let final: StreamEvent | null = null;
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      const rows = (pending + data).split('\n');
      pending = rows.pop() ?? '';
      for (const row of rows) {
        let event: StreamEvent;
        try {
          event = JSON.parse(row) as StreamEvent;
        } catch {
          continue;
        }
        if (event.type === 'result') final = event;
        else if (event.event?.delta?.type === 'text_delta') question.onText?.((characters += event.event.delta.text?.length ?? 0));
      }
    });
    child.stderr.setEncoding('utf8').on('data', (data: string) => (errors = (errors + data).slice(-600)));
    child.on('error', error => reject(question.signal?.aborted ? question.signal.reason : new ModelError('setup', `No pude abrir Claude Code: ${error.message}`)));
    child.on('close', code => {
      question.signal?.removeEventListener('abort', stop);
      if (question.signal?.aborted) reject(question.signal.reason);
      else if (final) resolve(final);
      else reject(new ModelError('setup', `Claude Code terminó sin responder (código ${code}). ${errors.trim()}`.trim()));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(question.prompt);
  });
}
