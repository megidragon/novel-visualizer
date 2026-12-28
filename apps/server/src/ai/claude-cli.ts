/** Claude through the Claude Code that is already installed and signed in on this machine. */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Effort, Usage } from '@nv/core';
import { inheritedEnv } from '../config.ts';
import { checkName, findCommand, home, inEmptyFolder, launch, silent, troubleIn } from './command.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export const CLI_MODELS = ['opus', 'sonnet', 'haiku'];

export const findClaude = (): string | null => findCommand('claude', [home('.local/bin')]);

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
  readonly room = 200_000;
  private readonly model: string;
  readonly effort: Effort;

  constructor(model: string, effort: Effort) {
    this.model = model;
    this.effort = effort;
    this.label = model ? `Claude Code (${model})` : 'Claude Code';
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const executable = findClaude();
    if (!executable) throw new ModelError('setup', 'No encuentro el comando «claude». Instala Claude Code o elige otra IA.');
    checkName(this.model);
    return inEmptyFolder(async cwd => {
      const system = path.join(cwd, 'system.md');
      await writeFile(system, question.system, 'utf8');
      const args = [
        '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--system-prompt-file', system, '--tools', '',
        '--no-session-persistence', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--effort', this.effort,
        ...(this.model ? ['--model', this.model] : []),
      ];
      let characters = 0, final: StreamEvent | undefined;
      const end = await launch({
        program: 'Claude Code', executable, args, cwd, env: cleanEnv(), input: question.prompt, signal: question.signal,
        onEvent(event: StreamEvent) {
          if (event.type === 'result') final = event;
          else if (event.event?.delta?.type === 'text_delta') question.onText?.((characters += event.event.delta.text?.length ?? 0));
        },
      });
      if (!final) throw silent('Claude Code', end);
      const spent = final.usage ?? {};
      const usage: Usage = {
        calls: 1,
        input: (spent.input_tokens ?? 0) + (spent.cache_creation_input_tokens ?? 0) + (spent.cache_read_input_tokens ?? 0),
        output: spent.output_tokens ?? 0,
      };
      if (final.is_error) {
        const reason = (final.result ?? final.subtype ?? '').slice(0, 300);
        throw new ModelError(troubleIn(reason), `Claude Code respondió con un error: ${reason}`, usage);
      }
      return parseAnswer(final.result ?? '', question.shape, usage);
    });
  }
}
