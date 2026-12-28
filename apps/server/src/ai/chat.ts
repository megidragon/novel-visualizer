/** Any server that speaks the chat completions protocol: LM Studio on this machine, OpenRouter elsewhere, and whatever the reader adds. */
import { setTimeout as delay } from 'node:timers/promises';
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
  /** Tokens it can handle in all, if the server tells. */
  room?: number;
  /** Room for the answer. */
  maxTokens: number;
  /** How much to think, and how this server wants to be told. */
  effort?: { level: Effort; as: 'reasoning' | 'reasoning_effort' };
  /** A server of the reader, with models as large as the computer allows. Without a key, it is one. */
  home?: boolean;
  /** Seconds before asking again when the service fails, once for each. */
  waits?: readonly number[];
  /** Seconds without a word before giving it up for lost. */
  patience?: number;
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

/**
 * What a model thinks takes room from its answer, and nobody knows how much it will be: with the least effort, some think
 * twice what they write. Whatever is not used is not paid, and an answer cut in half is paid and lost.
 */
const THOUGHT: Record<Effort, number> = { low: 24_000, medium: 32_000, high: 48_000 };

/** The trouble of a moment: another try, which may go to another machine, usually works. */
class Hiccup extends ModelError {}

/** It was told to think and has answered at once. */
class Rash extends ModelError {
  readonly who: string;

  constructor(who: string, usage: Usage) {
    super('answer', `${who} respondió sin pensar.`, usage);
    this.who = who;
  }
}

interface Chunk {
  /** Which of the companies behind OpenRouter is answering. */
  provider?: string;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  /** Only OpenRouter tells the cost, in dollars. */
  usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } | null; cost?: number } | null;
  error?: { message?: string };
}

/** Tokens in which a chapter can be directed. */
const SHORTEST = 12_000;

/** Every server has its own words for a question that does not fit. */
const OVERFLOW = /context (?:length|window|size)|maximum context|n_ctx|n_keep/i;

export class ChatModel implements Model {
  readonly label: string;
  readonly small: boolean;
  readonly room?: number;
  private readonly options: ChatOptions;
  private readonly home: boolean;
  /** Many models behind these servers cannot follow a schema, or think as much as they are told. */
  private structured = true;
  private thinking: boolean;
  /** The newest models of OpenAI only understand the second one. */
  private limit: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';
  /** The longest answer that the account can pay. */
  private afford = Infinity;
  /**
   * Who answers without thinking, however much is asked: behind OpenRouter there are many, and some skip it when there is
   * a schema to follow. Null once it is known that nobody does better.
   */
  private rash: string[] | null = [];

  constructor(options: ChatOptions) {
    this.options = options;
    this.home = options.home ?? !options.key;
    this.label = options.model;
    this.small = options.small;
    this.room = options.room;
    this.thinking = Boolean(options.effort);
  }

  get effort(): Effort | undefined {
    return this.thinking ? this.options.effort?.level : undefined;
  }

  async ask<T>(question: Question<T>): Promise<Answer<T>> {
    // Whoever has it at home knows at once that it is closed, and has nobody else to ask.
    const waits = this.home ? [] : (this.options.waits ?? [3, 15]);
    let hurried: Rash | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const answer = await this.listen(question, Boolean(hurried)), { usage } = answer;
        if (hurried?.usage) {
          usage.calls += hurried.usage.calls;
          usage.input += hurried.usage.input;
          usage.output += hurried.usage.output;
          if (usage.cost !== undefined) usage.cost += hurried.usage.cost ?? 0;
        }
        return answer;
      } catch (error) {
        if (error instanceof Rash) {
          hurried = error;
          this.rash?.push(error.who);
          attempt--;
          continue;
        }
        if (!(error instanceof Hiccup) || attempt >= waits.length) throw error;
        await delay(waits[attempt] * 1000, undefined, { signal: question.signal });
      }
    }
  }

  /** `resigned`: an answer is good although whoever gives it has not thought. */
  private async listen<T>(question: Question<T>, resigned: boolean): Promise<Answer<T>> {
    const { service, patience = 300 } = this.options, silence = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    // A computer at home may take its time to read. A service that says nothing for so long has lost the question.
    const heard = (): void => {
      clearTimeout(timer);
      if (!this.home) timer = setTimeout(() => silence.abort(), patience * 1000);
    };
    heard();
    try {
      const response = await this.send(question, AbortSignal.any([silence.signal, ...(question.signal ? [question.signal] : [])]));
      const usage: Usage = { calls: 1, input: 0, output: 0 };
      let text = '';
      let finish = '';
      let who = '';
      let thought: number | undefined;
      for await (const chunk of events(response)) {
        who ||= chunk.provider ?? '';
        if (chunk.error) {
          const reason = chunk.error.message ?? 'error desconocido';
          throw OVERFLOW.test(reason) ? this.tooLong() : new Hiccup('busy', `${service} falló: ${reason}`);
        }
        const choice = chunk.choices?.[0];
        if (choice) heard();
        if (choice?.delta?.content) {
          text += choice.delta.content;
          question.onText?.(text.length);
        }
        if (choice?.finish_reason) finish = choice.finish_reason;
        if (chunk.usage) {
          usage.input = chunk.usage.prompt_tokens ?? 0;
          usage.output = chunk.usage.completion_tokens ?? 0;
          if (chunk.usage.cost) usage.cost = chunk.usage.cost;
          thought = chunk.usage.completion_tokens_details?.reasoning_tokens;
        }
      }
      if (this.thinking && this.rash && who && thought === 0) {
        if (!resigned) throw new Rash(who, usage);
        // Two in a row: it is the model, not who serves it.
        this.rash = null;
      }
      return parseAnswer(text, question.shape, usage, finish === 'length');
    } catch (error) {
      question.signal?.throwIfAborted();
      if (silence.signal.aborted) throw new Hiccup('busy', `${service} dejó de responder a mitad.`);
      // The line went dead while it was speaking.
      if (!(error instanceof ModelError)) throw new Hiccup('busy', `Se cortó la conexión con ${service}.`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private tooLong(): ModelError {
    const { service, model } = this.options;
    return new ModelError('setup', `Lo que hay que leer no cabe en el contexto de «${model}». ${!this.home ? 'Elige un modelo con más contexto, o envíale menos capítulos.' : `Vuelve a cargarlo en ${service} con un contexto de 16.000 tokens o más, o envíale menos capítulos.`}`);
  }

  private async send<T>(question: Question<T>, signal: AbortSignal): Promise<Response> {
    const { service, url, key, model, maxTokens, effort } = this.options, think = this.thinking ? effort : undefined;
    let response: Response;
    try {
      response = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          [this.limit]: Math.min(maxTokens + (think ? THOUGHT[think.level] : 0), this.afford),
          ...(think && this.rash?.length && { provider: { ignore: this.rash } }),
          ...(think && (think.as === 'reasoning' ? { reasoning: { effort: think.level } } : { reasoning_effort: think.level })),
          // Small models make fewer mistakes when they are calm; some of the large ones do not accept it.
          ...(this.home ? { temperature: 0.4 } : {}),
          messages: [{ role: 'system', content: question.system }, { role: 'user', content: question.prompt }],
          ...(this.structured ? { response_format: { type: 'json_schema', json_schema: { name: question.name, strict: true, schema: question.shape.json() } } } : {}),
        }),
      });
    } catch (error) {
      if (signal.aborted) throw error;
      throw this.home ? new ModelError('setup', `${service} no responde en ${url}. Comprueba que sigue abierto y con su servidor activo.`) : new Hiccup('setup', `${service} no responde. Comprueba la conexión a internet.`);
    }
    if (response.ok) return response;
    const detail = reason(await response.text().catch(() => ''));
    if (OVERFLOW.test(detail)) throw this.tooLong();
    if (response.status === 404 && this.rash?.length) {
      // There was nobody else.
      this.rash = null;
      return this.send(question, signal);
    }
    if (response.status === 400 || response.status === 404 || response.status === 422) {
      // It may be any of the things not every server knows. One less each time, starting with the one it names.
      if (this.limit === 'max_tokens' && /max_completion_tokens/.test(detail)) this.limit = 'max_completion_tokens';
      else if (this.thinking && !/response_format|json_schema/.test(detail)) this.thinking = false;
      else if (this.structured) this.structured = false;
      else if (this.thinking) this.thinking = false;
      else throw new ModelError('setup', `${service} rechazó la petición (${response.status}): ${detail}`);
      return this.send(question, signal);
    }
    if (response.status === 401 || response.status === 403) throw new ModelError('setup', key ? `${service} no acepta la clave. Revísala en Ajustes.` : `${service} pide una clave. Escríbela en Ajustes.`);
    if (response.status === 402) {
      // The balance has to cover the longest answer possible. With less room there may be enough for this one.
      const most = Number(/can only afford (\d+)/.exec(detail)?.[1]);
      if (most >= SHORTEST && most < this.afford) {
        this.afford = most;
        return this.send(question, signal);
      }
      throw new ModelError('setup', `Tu cuenta de ${service} no tiene saldo.`);
    }
    if (response.status === 429 || response.status >= 500) throw new Hiccup('busy', `${service} está saturado (${response.status}). Prueba de nuevo en unos minutos.`);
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
