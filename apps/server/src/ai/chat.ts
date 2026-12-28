/** Any server that speaks the chat completions protocol: LM Studio on this machine, OpenRouter elsewhere, and whatever the reader adds. */
import type { Effort, Usage } from '@nv/core';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export interface ChatOptions {
  /** How to call the service in messages for the reader. */
  service: string;
  /** Base address, up to and including `/v1`. */
  url: string;
  key?: string;
  model: string;
  small: boolean;
  /** Room for the answer. */
  maxTokens: number;
  /** How much to think, and how this server wants to be told. */
  effort?: { level: Effort; as: 'reasoning' | 'reasoning_effort' };
  /** A server of the reader, with models as large as the computer allows. Without a key, it is one. */
  home?: boolean;
}

/** The words of an error, without the JSON around them. */
function reason(body: string): string {
  let words: unknown;
  try {
    const { error, message } = JSON.parse(body) as { error?: string | { message?: string; metadata?: { raw?: string } }; message?: string };
    // OpenRouter only says that the provider failed, and what the provider said goes apart.
    words = typeof error === 'object' ? [error.message, error.metadata?.raw].filter(Boolean).join(': ') : (error ?? message);
  } catch { /* It was not JSON. */ }
  return (typeof words === 'string' && words ? words : body).slice(0, 300);
}

/** What a model thinks takes room from its answer: about this part of the whole, says OpenRouter. */
const THOUGHT: Record<Effort, number> = { low: 0.2, medium: 0.5, high: 0.8 };

interface Chunk {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { message?: string };
}

/** Every server has its own words for a question that does not fit. */
const OVERFLOW = /context (?:length|window|size)|maximum context|n_ctx|n_keep/i;

export class ChatModel implements Model {
  readonly label: string;
  readonly small: boolean;
  private readonly options: ChatOptions;
  private readonly home: boolean;
  /** Many models behind these servers cannot follow a schema, or think as much as they are told. */
  private structured = true;
  private thinking: boolean;
  /** The newest models of OpenAI only understand the second one. */
  private limit: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';

  constructor(options: ChatOptions) {
    this.options = options;
    this.home = options.home ?? !options.key;
    this.label = options.model;
    this.small = options.small;
    this.thinking = Boolean(options.effort);
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    const response = await this.send(question);
    const usage: Usage = { calls: 1, input: 0, output: 0 };
    let text = '';
    let finish = '';
    for await (const chunk of events(response)) {
      if (chunk.error) {
        const reason = chunk.error.message ?? 'error desconocido';
        throw OVERFLOW.test(reason) ? this.tooLong() : new ModelError('busy', `${this.options.service} falló: ${reason}`);
      }
      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) {
        text += choice.delta.content;
        question.onText?.(text.length);
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
      if (chunk.usage) {
        usage.input = chunk.usage.prompt_tokens ?? 0;
        usage.output = chunk.usage.completion_tokens ?? 0;
      }
    }
    return parseAnswer(text, question.shape, usage, finish === 'length');
  }

  private tooLong(): ModelError {
    const { service, model } = this.options;
    return new ModelError('setup', `Lo que hay que leer no cabe en el contexto de «${model}». ${!this.home ? 'Elige un modelo con más contexto.' : `Vuelve a cargarlo en ${service} con un contexto de 16.000 tokens o más.`}`);
  }

  private async send<T>(question: Question<T>): Promise<Response> {
    const { service, url, key, model, maxTokens, effort } = this.options, think = this.thinking ? effort : undefined;
    let response: Response;
    try {
      response = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        signal: question.signal,
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          [this.limit]: think ? Math.min(Math.round(maxTokens / (1 - THOUGHT[think.level]) / 1000) * 1000, 48_000) : maxTokens,
          ...(think && (think.as === 'reasoning' ? { reasoning: { effort: think.level } } : { reasoning_effort: think.level })),
          // Small models make fewer mistakes when they are calm; some of the large ones do not accept it.
          ...(this.home ? { temperature: 0.4 } : {}),
          messages: [{ role: 'system', content: question.system }, { role: 'user', content: question.prompt }],
          ...(this.structured ? { response_format: { type: 'json_schema', json_schema: { name: question.name, strict: true, schema: question.shape.json() } } } : {}),
        }),
      });
    } catch (error) {
      question.signal?.throwIfAborted();
      throw new ModelError('setup', this.home ? `${service} no responde en ${url}. Comprueba que sigue abierto y con su servidor activo.` : `${service} no responde. Comprueba la conexión a internet.`);
    }
    if (response.ok) return response;
    const detail = reason(await response.text().catch(() => ''));
    if (OVERFLOW.test(detail)) throw this.tooLong();
    if (response.status === 400 || response.status === 404 || response.status === 422) {
      // It may be any of the things not every server knows. One less each time, starting with the one it names.
      if (this.limit === 'max_tokens' && /max_completion_tokens/.test(detail)) this.limit = 'max_completion_tokens';
      else if (this.thinking && !/response_format|json_schema/.test(detail)) this.thinking = false;
      else if (this.structured) this.structured = false;
      else if (this.thinking) this.thinking = false;
      else throw new ModelError('setup', `${service} rechazó la petición (${response.status}): ${detail}`);
      return this.send(question);
    }
    if (response.status === 401 || response.status === 403) throw new ModelError('setup', key ? `${service} no acepta la clave. Revísala en Ajustes.` : `${service} pide una clave. Escríbela en Ajustes.`);
    if (response.status === 402) throw new ModelError('setup', `Tu cuenta de ${service} no tiene saldo.`);
    if (response.status === 429 || response.status >= 500) throw new ModelError('busy', `${service} está saturado (${response.status}). Prueba de nuevo en unos minutos.`);
    throw new ModelError('setup', `${service} rechazó la petición (${response.status}): ${detail}`);
  }
}

async function* events(response: Response): AsyncGenerator<Chunk> {
  for await (const row of rows(response)) {
    const payload = row.startsWith('data:') ? row.slice(5).trim() : '';
    if (!payload.startsWith('{')) continue;
    try {
      yield JSON.parse(payload) as Chunk;
    } catch {
      // A keep-alive or a half-written row: nothing to read in it.
    }
  }
}

async function* rows(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  let pending = '';
  for await (const data of response.body.pipeThrough(new TextDecoderStream())) {
    const all = (pending + data).split('\n');
    pending = all.pop() ?? '';
    yield* all;
  }
  yield pending;
}
