/** Any server that speaks the chat completions protocol: LM Studio on this machine, OpenRouter elsewhere. */
import type { Usage } from '@nv/core';
import { ModelError, parseAnswer, type Answer, type Model, type Question } from './model.ts';

export interface ChatOptions {
  /** How to call the service in messages for the reader. */
  service: string;
  /** Base address, up to and including `/v1`. */
  url: string;
  key?: string;
  model: string;
  small: boolean;
  maxTokens: number;
}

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
  /** Many models behind these servers cannot follow a schema. */
  private structured = true;

  constructor(options: ChatOptions) {
    this.options = options;
    this.label = options.model;
    this.small = options.small;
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
    const { service, model, key } = this.options;
    return new ModelError('setup', `Lo que hay que leer no cabe en el contexto de «${model}». ${key ? 'Elige un modelo con más contexto.' : `Vuelve a cargarlo en ${service} con un contexto de 16.000 tokens o más.`}`);
  }

  private async send<T>(question: Question<T>): Promise<Response> {
    const { service, url, key, model, maxTokens } = this.options;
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
          max_tokens: maxTokens,
          // Small models make fewer mistakes when they are calm; some of the large ones do not accept it.
          ...(key ? {} : { temperature: 0.4 }),
          messages: [{ role: 'system', content: question.system }, { role: 'user', content: question.prompt }],
          ...(this.structured ? { response_format: { type: 'json_schema', json_schema: { name: question.name, strict: true, schema: question.shape.json() } } } : {}),
        }),
      });
    } catch (error) {
      question.signal?.throwIfAborted();
      throw new ModelError('setup', key ? `${service} no responde. Comprueba la conexión a internet.` : `${service} no responde en ${url}. Comprueba que sigue abierto y con su servidor activo.`);
    }
    if (response.ok) return response;
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    if (OVERFLOW.test(detail)) throw this.tooLong();
    if ((response.status === 400 || response.status === 404 || response.status === 422) && this.structured) {
      this.structured = false;
      return this.send(question);
    }
    if (response.status === 401 || response.status === 403) throw new ModelError('setup', `${service} no acepta la clave. Revísala en el archivo .env.`);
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
