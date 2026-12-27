/** Chooses the model that directs, and tells which ones could. */
import { nearestEffort, PROVIDERS, type CustomProvider, type ProviderId, type ProviderStatus, type Settings } from '@nv/core';
import { env, keyOf, LMSTUDIO_URL, readEnv } from '../config.ts';
import { ChatModel } from './chat.ts';
import { CLAUDE_MODELS, ClaudeApi, identity } from './claude-api.ts';
import { CLI_MODELS, ClaudeCli, findClaude } from './claude-cli.ts';
import { CodexCli, codexModels, findCodex } from './codex-cli.ts';
import { findAntigravity, findGemini, GEMINI_MODELS, GeminiCli } from './gemini-cli.ts';
import { findGrok, GROK_MODELS, GrokCli } from './grok-cli.ts';
import { ModelError, type Model } from './model.ts';
import { OPENROUTER_MODELS, OPENROUTER_URL, routerEfforts } from './openrouter.ts';

export { ModelError, type Answer, type Model, type Question } from './model.ts';

const NO_IDENTITY = 'Falta entrar con «ant auth login» o poner ANTHROPIC_API_KEY en el archivo .env';
/** Below this context a full prompt with a long stretch of text does not fit. */
const ROOMY = 24_000;
/** And below this one, not even the short prompt and its answer. */
const TIGHT = 10_000;

interface LocalModel {
  id: string;
  type?: string;
  state?: string;
  max_context_length?: number;
  loaded_context_length?: number;
}

async function localModels(): Promise<LocalModel[] | null> {
  const read = async (path: string): Promise<LocalModel[] | null> => {
    try {
      const response = await fetch(`${LMSTUDIO_URL}${path}`, { signal: AbortSignal.timeout(900) });
      if (!response.ok) return null;
      const body = (await response.json()) as { data?: LocalModel[] };
      return Array.isArray(body.data) ? body.data.filter(m => m.type !== 'embeddings' && !/embed/i.test(m.id)) : null;
    } catch {
      return null;
    }
  };
  // The native API also tells how much context the model was loaded with.
  return (await read('/api/v0/models')) ?? (await read('/v1/models'));
}

interface ServiceModel {
  id: string;
  /** Few servers tell it, and each one in its own words. */
  context_length?: number;
  max_model_len?: number;
}

/** What a service added by the reader answers when it is asked for its models: a list, or the number of an error. */
async function serviceModels({ id, url }: CustomProvider): Promise<ServiceModel[] | number | null> {
  try {
    const key = env(keyOf(id)), response = await fetch(`${url}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(2500) });
    if (!response.ok) return response.status;
    const { data } = (await response.json()) as { data?: ServiceModel[] };
    return Array.isArray(data) ? data.filter(m => typeof m?.id === 'string' && !/embed/i.test(m.id)) : [];
  } catch (error) {
    // Something answered, but not a list. Many services only have the chat.
    return error instanceof SyntaxError ? [] : null;
  }
}

/** Null means directing without AI. */
export async function openModel(settings: Settings): Promise<Model | null> {
  const { provider, model, effort } = settings;
  const own = settings.custom.find(p => p.id === provider);
  const maxTokens = Number(env('AI_MAX_TOKENS')) || 16_000;
  if (own) {
    const key = env(keyOf(own.id)), name = model || own.model, list = await serviceModels(own);
    const found = Array.isArray(list) ? list.find(m => m.id === name) : undefined, context = found?.context_length ?? found?.max_model_len ?? 0;
    // Without a key it is a server at home, and those run small models.
    return new ChatModel({ service: own.name, url: own.url, key, keyName: keyOf(own.id), model: name, small: context ? context < ROOMY : !key, maxTokens, effort: { level: effort, as: 'reasoning_effort' } });
  }
  switch (provider) {
    case 'none':
      return null;
    case 'claude-cli':
      return new ClaudeCli(model, effort);
    case 'codex':
      return new CodexCli(model, effort);
    case 'gemini':
      return new GeminiCli(model, effort);
    case 'grok':
      return new GrokCli(model, effort);
    case 'claude-api':
      if (!(await identity())) throw new ModelError('setup', `${NO_IDENTITY}.`);
      return new ClaudeApi(model, effort);
    case 'openrouter': {
      const key = env('OPENROUTER_API_KEY');
      if (!key) throw new ModelError('setup', 'Falta OPENROUTER_API_KEY en el archivo .env.');
      const name = model || OPENROUTER_MODELS[0], level = nearestEffort(effort, (await routerEfforts())[name]);
      // OpenRouter asks for enough credit to pay the whole limit, even if the answer is short.
      return new ChatModel({ service: 'OpenRouter', url: OPENROUTER_URL, key, model: name, small: false, maxTokens: Math.min(Math.max(maxTokens, 16_000), 32_000), effort: level ? { level, as: 'reasoning' } : undefined });
    }
    case 'lmstudio': {
      const models = await localModels();
      if (!models) throw new ModelError('setup', `LM Studio no responde en ${LMSTUDIO_URL}. Ábrelo, carga un modelo y activa su servidor.`);
      const chosen = models.find(m => m.id === model) ?? models.find(m => m.state === 'loaded') ?? models[0];
      if (!chosen && !model) throw new ModelError('setup', 'LM Studio está abierto, pero no tiene ningún modelo.');
      const context = chosen?.loaded_context_length ?? chosen?.max_context_length ?? 0;
      if (chosen && context && context < TIGHT) throw new ModelError('setup', `LM Studio tiene «${chosen.id}» con un contexto de ${context.toLocaleString('es')} tokens y hacen falta al menos ${TIGHT.toLocaleString('es')}. Vuelve a cargarlo con 16.000 o más.`);
      return new ChatModel({ service: 'LM Studio', url: `${LMSTUDIO_URL}/v1`, model: chosen?.id ?? model, small: context < ROOMY, maxTokens });
    }
    default:
      throw new ModelError('setup', 'El proveedor que dirigía ya no existe. Elige otra IA.');
  }
}

async function surveyCustom(own: CustomProvider): Promise<ProviderStatus> {
  const list = await serviceModels(own), key = keyOf(own.id), refused = list === 401 || list === 403;
  const detail = list === null ? `No responde en ${own.url}` : refused ? (env(key) ? `No acepta la clave ${key}` : `Falta su clave: ${key} en el archivo .env`) : 'Responde';
  const others = Array.isArray(list) ? list.map(m => m.id).filter(id => id !== own.model) : [];
  return { id: own.id, label: own.name, hint: own.url, effort: true, ready: list !== null && !refused, detail, models: [own.model, ...others] };
}

export async function surveyProviders(custom: readonly CustomProvider[] = []): Promise<ProviderStatus[]> {
  readEnv();
  const routerKey = Boolean(env('OPENROUTER_API_KEY'));
  const [local, claude, chatgpt, efforts, ...own] = await Promise.all([localModels(), identity(), codexModels(), routerKey ? routerEfforts() : undefined, ...custom.map(surveyCustom)]);
  const installed = 'Instalado en este equipo', codex = findCodex(), agy = findAntigravity(), gemini = findGemini(), grok = findGrok();
  const status = (id: keyof typeof PROVIDERS, ready: boolean, detail: string, models: string[] = []): ProviderStatus => ({ id, ...PROVIDERS[id], ready, detail, models });
  return [
    status('claude-cli', findClaude() !== null, findClaude() ? installed : 'No encuentro el comando «claude»', CLI_MODELS),
    status('claude-api', claude !== null, claude === 'key' ? 'Clave configurada' : claude ? 'Sesión iniciada con «ant auth login»' : NO_IDENTITY, CLAUDE_MODELS),
    status('codex', codex !== null, codex ? installed : 'No encuentro Codex en este equipo', chatgpt),
    {
      ...status('gemini', Boolean(agy ?? gemini), agy ? 'Con Antigravity CLI' : gemini ? 'Con Gemini CLI' : 'No encuentro el comando «agy» ni «gemini»', agy ? [] : GEMINI_MODELS),
      ...(gemini && !agy && !env('GEMINI_API_KEY') ? { hint: 'Usa Gemini CLI, que está instalado. Si tu cuenta de Google es personal, necesitas Antigravity CLI o una clave' } : {}),
    },
    status('grok', grok !== null, grok ? installed : 'No encuentro el comando «grok»', GROK_MODELS),
    { ...status('openrouter', routerKey, routerKey ? 'Clave configurada' : 'Falta OPENROUTER_API_KEY en el archivo .env', OPENROUTER_MODELS), efforts },
    status('lmstudio', Boolean(local?.length), local ? (local.length ? `${local.length} modelos en ${LMSTUDIO_URL}` : 'Abierto, pero sin modelos') : `No responde en ${LMSTUDIO_URL}`, local?.map(m => m.id)),
    ...own,
    status('none', true, 'Siempre disponible'),
  ];
}

/** First choice when the `.env` file does not name one. */
export async function bestProvider(): Promise<ProviderId> {
  const status = await surveyProviders();
  return status.find(s => s.ready)?.id ?? 'none';
}
