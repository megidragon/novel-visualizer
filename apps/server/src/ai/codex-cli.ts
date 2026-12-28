/** ChatGPT through Codex, the program of OpenAI: with the session, and the plan, that it already has on this machine. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Effort, Usage } from '@nv/core';
import { env, inheritedEnv } from '../config.ts';
import { checkName, findCommand, home, inEmptyFolder, launch, silent, troubleIn } from './command.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

const HOME = (): string => inheritedEnv.CODEX_HOME || home('.codex');

/** The Codex application for Windows does not add the command to the PATH, but it leaves a copy in its folder. */
export const findCodex = (): string | null => findCommand('codex', [path.join(HOME(), '.sandbox-bin'), home('.local/bin')]);

/** The models of this account, as Codex wrote them down the last time it was used. */
export async function codexModels(): Promise<string[]> {
  try {
    const { models } = JSON.parse(await readFile(path.join(HOME(), 'models_cache.json'), 'utf8')) as { models: { slug: string; visibility?: string; priority?: number }[] };
    return models.filter(m => m.visibility === 'list').sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)).map(m => m.slug);
  } catch {
    return [];
  }
}

/** It is an assistant that programs. Here it only has to answer, so everything else goes away. */
const ALONE = [
  'web_search="disabled"', 'approval_policy="never"', 'project_doc_max_bytes=0', 'agents.enabled=false', 'skills.include_instructions=false', 'skills.bundled.enabled=false',
  'include_environment_context=false', 'include_permissions_instructions=false', 'include_apps_instructions=false',
  ...['shell_tool', 'unified_exec', 'multi_agent', 'apps', 'plugins', 'hooks', 'image_generation', 'view_image', 'goals', 'sleep_tool'].map(feature => `features.${feature}=false`),
];

interface CodexEvent {
  type?: string;
  message?: string;
  error?: { message?: string };
  item?: { type?: string; text?: string };
  usage?: { input_tokens?: number; output_tokens?: number };
}

export class CodexCli implements Model {
  readonly label: string;
  readonly small = false;
  readonly room = 200_000;
  private readonly model: string;
  readonly effort: Effort;

  constructor(model: string, effort: Effort) {
    this.model = model;
    this.effort = effort;
    this.label = model ? `ChatGPT (${model})` : 'ChatGPT';
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const executable = findCodex();
    if (!executable) throw new ModelError('setup', 'No encuentro Codex. Instala la aplicación de Codex o su comando, o elige otra IA.');
    checkName(this.model);
    return inEmptyFolder(async cwd => {
      await writeFile(path.join(cwd, 'system.md'), question.system, 'utf8');
      const settings = [...ALONE, "model_instructions_file='system.md'", `model_reasoning_effort="${this.effort}"`];
      const args = [
        'exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only', '--color', 'never',
        // Its quotes would not survive the shell that a .cmd needs, and a value that is not TOML is taken as it is.
        ...settings.flatMap(setting => ['-c', executable.endsWith('.cmd') ? setting.replace(/["']/g, '') : setting]),
        ...(this.model ? ['--model', this.model] : []), '-',
      ];
      const key = env('CODEX_API_KEY'), usage: Usage = { calls: 1, input: 0, output: 0 };
      let text = '', trouble = '';
      const end = await launch({
        program: 'Codex', executable, args, cwd, env: { ...inheritedEnv, ...(key ? { CODEX_API_KEY: key } : {}) }, input: question.prompt, signal: question.signal,
        onEvent(event: CodexEvent) {
          if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
            text = event.item.text ?? '';
            question.onText?.(text.length);
          } else if (event.type === 'turn.completed') {
            usage.input = event.usage?.input_tokens ?? 0;
            usage.output = event.usage?.output_tokens ?? 0;
          } else if (event.type === 'turn.failed' || event.type === 'error') trouble = event.error?.message ?? event.message ?? trouble;
        },
      });
      if (!text && trouble) throw new ModelError(troubleIn(trouble), `Codex respondió con un error: ${trouble.slice(0, 300)}`, usage);
      if (!text) throw silent('Codex', end);
      return parseAnswer(text, question.shape, usage);
    });
  }
}
