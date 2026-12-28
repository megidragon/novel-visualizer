/**
 * Gemini through one of the two programs of Google that use its session on this machine. Since June 2026
 * personal accounts work in Antigravity CLI; Gemini CLI goes on for companies and for whoever has a key.
 */
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Effort, Usage } from '@nv/core';
import { env, inheritedEnv } from '../config.ts';
import { checkName, findCommand, home, inEmptyFolder, launch, silent, troubleIn } from './command.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

/** Of Gemini CLI. The other one has its own names, which depend on the account. */
export const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.1-pro-preview', 'gemini-2.5-pro', 'gemini-3.1-flash-lite'];

export const findAntigravity = (): string | null => findCommand('agy', [path.join(inheritedEnv.LOCALAPPDATA ?? home('AppData/Local'), 'agy/bin'), home('.local/bin')]);
export const findGemini = (): string | null => findCommand('gemini');

interface Spent {
  input_tokens?: number;
  output_tokens?: number;
}

interface GeminiEvent {
  type?: string;
  session_id?: string;
  role?: string;
  content?: string;
  status?: string;
  error?: { message?: string };
  stats?: Spent;
}

interface AntigravityEvent {
  step_update?: { step_type?: string; text_delta?: string };
  result?: { status?: string; response?: string; error?: string; usage?: Spent };
}

/** Version 2 counts what it thinks in tokens; the following ones, in levels. */
const BUDGET: Record<Effort, number> = { low: 1024, medium: 8192, high: 24_576 };

export class GeminiCli implements Model {
  readonly label: string;
  readonly small = false;
  readonly room = 1_000_000;
  private readonly model: string;
  readonly effort: Effort;

  constructor(model: string, effort: Effort) {
    this.model = model;
    this.effort = effort;
    this.label = model ? `Gemini (${model})` : 'Gemini';
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    checkName(this.model);
    const agy = findAntigravity(), gemini = agy ?? findGemini();
    if (!gemini) throw new ModelError('setup', 'No encuentro el comando «agy» ni «gemini». Instala Antigravity CLI o elige otra IA.');
    return agy ? this.antigravity(agy, question) : this.gemini(gemini, question);
  }

  private antigravity<T>(executable: string, question: Question<T>): Promise<Answer<T>> {
    return inEmptyFolder(async cwd => {
      // Its default mode asks before doing anything, and here nobody would say yes.
      await writeFile(path.join(cwd, 'settings.json'), JSON.stringify({ agentMode: '', disableSlashCommands: true }));
      // The names of its models may already say how much they think.
      const effort = /-(?:low|medium|high|xhigh|max)$/.test(this.model) ? [] : ['--effort', this.effort];
      let characters = 0, final: AntigravityEvent['result'];
      const end = await launch({
        program: 'Antigravity CLI', executable, cwd, env: inheritedEnv, signal: question.signal,
        args: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--settings', 'settings.json', ...effort, ...(this.model ? ['--model', this.model] : [])],
        // It has no place of its own for the instructions.
        input: `${JSON.stringify({ event: 'user', message: { content: `${question.system}\n\n---\n\n${question.prompt}` } })}\n`,
        onEvent({ step_update: step, result }: AntigravityEvent) {
          if (result) final = result;
          else if (step?.step_type === 'agent_response' && step.text_delta) question.onText?.((characters += step.text_delta.length));
        },
      });
      if (!final) throw silent('Antigravity CLI', end);
      return this.answer('Antigravity CLI', final.response ?? '', final.status === 'SUCCESS' ? '' : (final.error ?? final.status ?? 'sin respuesta'), final.usage, question);
    });
  }

  private gemini<T>(executable: string, question: Question<T>): Promise<Answer<T>> {
    return inEmptyFolder(async folder => {
      const model = this.model || GEMINI_MODELS[0], key = env('GEMINI_API_KEY');
      // It takes note of every folder where it has worked, so it always works in the same one.
      const cwd = path.join(tmpdir(), `novel-gemini-${model.replace(/\W+/g, '-')}-${this.effort}`), system = path.join(folder, 'system.md');
      await mkdir(path.join(cwd, '.gemini'), { recursive: true });
      const thinkingConfig = model.startsWith('gemini-2') ? { thinkingBudget: BUDGET[this.effort] } : { thinkingLevel: this.effort.toUpperCase() };
      await writeFile(path.join(cwd, '.gemini/settings.json'), JSON.stringify({
        tools: { core: [] }, skills: { enabled: false }, hooksConfig: { enabled: false }, experimental: { enableAgents: false }, context: { fileName: 'NOTHING.md' },
        general: { enableAutoUpdate: false, maxAttempts: 3 },
        modelConfigs: { overrides: [{ match: { overrideScope: 'core' }, modelConfig: { generateContentConfig: { thinkingConfig } } }] },
        ...(key ? { security: { auth: { selectedType: 'gemini-api-key' } } } : {}),
      }));
      await writeFile(system, question.system, 'utf8');
      let text = '', session = '', final: GeminiEvent | undefined;
      try {
        const end = await launch({
          program: 'Gemini CLI', executable, cwd, signal: question.signal,
          args: ['-p', ' ', '--output-format', 'stream-json', '--extensions', 'none', '--model', model],
          env: { ...inheritedEnv, GEMINI_SYSTEM_MD: system, GEMINI_CLI_TRUST_WORKSPACE: 'true', ...(key ? { GEMINI_API_KEY: key } : {}) },
          // An at sign would be a file to read.
          input: question.prompt.replaceAll('@', '\\@'),
          onEvent(event: GeminiEvent) {
            if (event.type === 'init') session = event.session_id ?? '';
            else if (event.type === 'result') final = event;
            else if (event.type === 'message' && event.role === 'assistant') {
              text += event.content ?? '';
              question.onText?.(text.length);
            }
          },
        });
        if (!final) throw silent('Gemini CLI', end);
        return this.answer('Gemini CLI', text, final.status === 'success' ? '' : (final.error?.message ?? 'sin respuesta'), final.stats, question);
      } catch (error) {
        if (!(error instanceof ModelError) || error.trouble !== 'setup' || key) throw error;
        throw new ModelError('setup', `${error.message} Desde junio de 2026 las cuentas personales de Google funcionan en Antigravity CLI: instálalo, o escribe GEMINI_API_KEY en el archivo .env.`, error.usage);
      } finally {
        if (session) await forget(path.basename(cwd), session);
      }
    });
  }

  private answer<T>(program: string, text: string, trouble: string, spent: Spent | undefined, question: Question<T>): Answer<T> {
    const usage: Usage = { calls: 1, input: spent?.input_tokens ?? 0, output: spent?.output_tokens ?? 0 };
    if (trouble) throw new ModelError(troubleIn(trouble), `${program} respondió con un error: ${trouble.slice(0, 300)}`, usage);
    return parseAnswer(text, question.shape, usage);
  }
}

/** Gemini CLI keeps every conversation, and nobody is going to go on with these. */
async function forget(project: string, session: string): Promise<void> {
  const chats = path.join(inheritedEnv.GEMINI_CLI_HOME || home(), '.gemini/tmp', project, 'chats');
  for (const file of await readdir(chats).catch(() => [])) if (file.includes(session.slice(0, 8))) await rm(path.join(chats, file), { force: true }).catch(() => undefined);
}
