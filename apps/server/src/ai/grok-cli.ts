/** Grok through Grok Build, the program of xAI: with the session it has on this machine, or with a key. */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Effort, Usage } from '@nv/core';
import { env, inheritedEnv } from '../config.ts';
import { checkName, findCommand, home, inEmptyFolder, launch, silent, troubleIn } from './command.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export const GROK_MODELS = ['grok-4.6'];

export const findGrok = (): string | null => findCommand('grok', [home('.grok/bin')]);

/** Everything it could do besides answering. */
const TOOLS = ['run_terminal_cmd', 'read_file', 'search_replace', 'grep', 'list_dir', 'web_search', 'web_fetch', 'todo_write', 'memory_search', 'Agent'];

interface GrokEvent {
  type?: string;
  data?: string;
  message?: string;
  stopReason?: string;
  usage?: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number; output_tokens?: number };
}

export class GrokCli implements Model {
  readonly label: string;
  readonly small = false;
  readonly room = 200_000;
  private readonly model: string;
  readonly effort: Effort;

  constructor(model: string, effort: Effort) {
    this.model = model;
    this.effort = effort;
    this.label = model ? `Grok (${model})` : 'Grok';
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const executable = findGrok();
    if (!executable) throw new ModelError('setup', 'No encuentro el comando «grok». Instala Grok Build o elige otra IA.');
    checkName(this.model);
    return inEmptyFolder(async cwd => {
      // It does not read what comes through its input, and the instructions are too long for a command line.
      await writeFile(path.join(cwd, 'question.md'), `${question.system}\n\n---\n\n${question.prompt}`, 'utf8');
      const args = [
        '--prompt-file', 'question.md', '--verbatim', '--output-format', 'streaming-json', '--system-prompt-override', 'Follow the instructions of the message and answer only with the JSON it asks for.',
        '--disallowed-tools', TOOLS.join(','), '--disable-web-search', '--no-subagents', '--no-plan', '--permission-mode', 'dontAsk', '--no-auto-update',
        '--effort', this.effort, ...(this.model ? ['--model', this.model] : []),
      ];
      const key = env('XAI_API_KEY');
      let text = '', trouble = '', final: GrokEvent | undefined;
      const end = await launch({
        program: 'Grok', executable, args, cwd, env: { ...inheritedEnv, GROK_MEMORY: '0', ...(key ? { XAI_API_KEY: key } : {}) }, input: '', signal: question.signal,
        onEvent(event: GrokEvent) {
          if (event.type === 'text') {
            text += event.data ?? '';
            question.onText?.(text.length);
          } else if (event.type === 'end') final = event;
          else if (event.type === 'error') trouble = event.message ?? 'sin respuesta';
        },
      });
      const spent = final?.usage ?? {};
      const usage: Usage = { calls: 1, input: (spent.input_tokens ?? 0) + (spent.cache_read_input_tokens ?? 0) + (spent.cache_creation_input_tokens ?? 0), output: spent.output_tokens ?? 0 };
      if (trouble) throw new ModelError(troubleIn(trouble), `Grok respondió con un error: ${trouble.slice(0, 300)}`, usage);
      if (final?.stopReason === 'refusal') throw new ModelError('refused', 'Grok no quiso dirigir este pasaje.', usage);
      if (!text) throw silent('Grok', end);
      return parseAnswer(text, question.shape, usage, final?.stopReason === 'max_tokens');
    });
  }
}
