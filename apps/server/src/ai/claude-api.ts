/** Claude through the official SDK, with structured output and a cached system prompt. */
import { existsSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { getCredentialsPath, loadConfig } from '@anthropic-ai/sdk/core/credentials';
import type { Effort, Usage } from '@nv/core';
import { env, HOUSE, written, type Keyring } from '../config.ts';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export const CLAUDE_MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'];

/** Thinking counts towards this limit, so it is generous; only what is used is billed. */
const MAX_TOKENS = 64_000;

/** How the SDK will identify itself: with a key, or with the session that `ant auth login` leaves in this computer. */
export async function identity(): Promise<'key' | 'session' | null> {
  if (env('ANTHROPIC_API_KEY') || env('ANTHROPIC_AUTH_TOKEN')) return 'key';
  try {
    const config = await loadConfig();
    if (!config) return null;
    const file = config.authentication.type === 'user_oauth' ? await getCredentialsPath(config) : null;
    return config.authentication.type !== 'user_oauth' || (file && existsSync(file)) ? 'session' : null;
  } catch {
    return null;
  }
}

/** False only when it says so. Asking for the list of models costs nothing. */
export async function claudeAccepts(apiKey: string): Promise<boolean> {
  try {
    await new Anthropic({ apiKey, maxRetries: 0, timeout: 8000 }).models.list({ limit: 1 });
  } catch (error) {
    return !(error instanceof Anthropic.AuthenticationError);
  }
  return true;
}

export class ClaudeApi implements Model {
  readonly label: string;
  readonly small = false;
  readonly room: number;
  private readonly client: Anthropic;
  private readonly model: string;
  readonly effort: Effort;
  /** Turned off when the API cannot work with our schema; the prompt describes the format anyway. */
  private structured = true;

  constructor(model: string, effort: Effort, keys: Keyring = HOUSE) {
    // It finds by itself what is in the environment, but not what was written in the page. And what is in the
    // environment is only for whoever runs this.
    this.client = new Anthropic({ maxRetries: 4, ...(keys.house ? { apiKey: written.get('ANTHROPIC_API_KEY') } : { apiKey: keys.get('ANTHROPIC_API_KEY'), authToken: null }) });
    this.model = model || CLAUDE_MODELS[0];
    this.effort = effort;
    this.label = this.model;
    this.room = /-(?:3|4-[0-5])(?:-|$)/.test(this.model) ? 200_000 : 1_000_000;
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const usage: Usage = { calls: 0, input: 0, output: 0 };
    for (let attempt = 0; ; attempt++) {
      const message = await this.send(question);
      const { usage: spent } = message;
      usage.calls++;
      usage.input += spent.input_tokens + (spent.cache_creation_input_tokens ?? 0) + (spent.cache_read_input_tokens ?? 0);
      usage.output += spent.output_tokens;

      if (message.stop_reason === 'refusal') throw new ModelError('refused', 'Claude no quiso dirigir este pasaje.', usage);
      if (message.stop_reason === 'schema_enforcement_failed') {
        if (attempt > 0) this.structured = false;
        if (attempt < 2) continue;
        throw new ModelError('answer', 'Claude no consiguió dar la dirección en el formato pedido.', usage);
      }
      const text = message.content.findLast(block => block.type === 'text')?.text ?? '';
      return parseAnswer(text, question.shape, usage, message.stop_reason === 'max_tokens');
    }
  }

  private async send<T>(question: Question<T>): Promise<Anthropic.Beta.BetaMessage> {
    const { model, effort } = this, { prompt, shared = 0 } = question;
    // The first 4.x models know neither adaptive thinking nor effort.
    const modern = !/-(?:3|4-[0-5])(?:-|$)/.test(model);
    // Models with safety classifiers that can hand a declined request over to another model.
    const fallback = /^claude-(?:fable-5|opus-5|sonnet-5-[5-9])/.test(model);
    try {
      const stream = this.client.beta.messages.stream(
        {
          model,
          max_tokens: MAX_TOKENS,
          system: [{ type: 'text', text: question.system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: shared ? [{ type: 'text', text: prompt.slice(0, shared), cache_control: { type: 'ephemeral' } }, { type: 'text', text: prompt.slice(shared) }] : prompt }],
          ...(modern ? { thinking: { type: 'adaptive' } } : {}),
          output_config: {
            ...(modern ? { effort } : {}),
            ...(this.structured ? { format: { type: 'json_schema', schema: question.shape.json() } } : {}),
          },
          ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
        },
        { signal: question.signal },
      );
      stream.on('text', (_, snapshot) => question.onText?.(snapshot.length));
      return await stream.finalMessage();
    } catch (error) {
      question.signal?.throwIfAborted();
      if (error instanceof Anthropic.BadRequestError && this.structured) {
        // Most likely the schema; the same question without it tells for sure.
        this.structured = false;
        return this.send(question);
      }
      throw translate(error, model);
    }
  }
}

function translate(error: unknown, model: string): unknown {
  if (error instanceof Anthropic.AuthenticationError) return new ModelError('setup', 'La API de Claude no acepta tu clave o tu sesión: revisa la clave en Ajustes, o repite «ant auth login».');
  if (error instanceof Anthropic.PermissionDeniedError) return new ModelError('setup', `Tu cuenta de la API de Claude no tiene acceso a ${model}.`);
  if (error instanceof Anthropic.NotFoundError) return new ModelError('setup', `La API de Claude no conoce el modelo «${model}».`);
  if (error instanceof Anthropic.RateLimitError) return new ModelError('busy', 'La API de Claude pide ir más despacio. Prueba de nuevo en unos minutos.');
  if (error instanceof Anthropic.BadRequestError) return new ModelError('setup', `La API de Claude rechazó la petición: ${error.message}`);
  if (error instanceof Anthropic.APIConnectionError) return new ModelError('busy', 'No hay conexión con la API de Claude.');
  if (error instanceof Anthropic.APIError) return new ModelError('busy', `La API de Claude falló (${error.status ?? 'sin código'}).`);
  return error;
}
