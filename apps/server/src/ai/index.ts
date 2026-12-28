/** Chooses the model that directs, and tells which ones could. */
import { nearestEffort, PROVIDERS, type CustomProvider, type ProviderId, type ProviderStatus, type Settings } from '@nv/core';
import { env, FOR_MEMBERS, HOUSE, keyName, keyOf, LMSTUDIO_URL, readEnv, type Keyring } from '../config.ts';
import { ChatModel } from './chat.ts';
import { claudeAccepts, CLAUDE_MODELS, ClaudeApi, identity } from './claude-api.ts';
import { CLI_MODELS, ClaudeCli, findClaude } from './claude-cli.ts';
import { CodexCli, codexModels, findCodex } from './codex-cli.ts';
import { findAntigravity, findGemini, GEMINI_MODELS, GeminiCli } from './gemini-cli.ts';
import { findGrok, GROK_MODELS, GrokCli } from './grok-cli.ts';
import { ModelError, type Model } from './model.ts';
import { OPENROUTER_MODELS, OPENROUTER_URL, routerAccepts, routerEfforts, routerModels } from './openrouter.ts';

export { Agents } from './agent.ts';
export { ModelError, type Answer, type Model, type Question } from './model.ts';

const NO_IDENTITY = 'Falta la clave, o entrar con «ant auth login»', NO_KEY = 'Falta la clave', BAD_KEY = 'No acepta la clave';
const LOCAL_KEY = 'LMSTUDIO_API_KEY';
const isRefusal = (answer: unknown): boolean => answer === 401 || answer === 403;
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

const withKey = (key: string): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {});

/** A number is its refusal: LM Studio can be told to ask for a key. */
async function localModels(key = env(LOCAL_KEY)): Promise<LocalModel[] | number | null> {
  const read = async (path: string): Promise<LocalModel[] | number | null> => {
    try {
      const response = await fetch(`${LMSTUDIO_URL}${path}`, { headers: withKey(key), signal: AbortSignal.timeout(900) });
      if (!response.ok) return isRefusal(response.status) ? response.status : null;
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
async function serviceModels({ id, url }: CustomProvider, key = env(keyOf(id))): Promise<ServiceModel[] | number | null> {
  try {
    const response = await fetch(`${url}/models`, { headers: withKey(key), signal: AbortSignal.timeout(2500) });
    if (!response.ok) return response.status;
    const { data } = (await response.json()) as { data?: ServiceModel[] };
    return Array.isArray(data) ? data.filter(m => typeof m?.id === 'string' && !/embed/i.test(m.id)) : [];
  } catch (error) {
    // Something answered, but not a list. Many services only have the chat.
    return error instanceof SyntaxError ? [] : null;
  }
}

/** Null means directing without AI. */
export async function openModel(settings: Settings, keys: Keyring = HOUSE): Promise<Model | null> {
  const { provider, model, effort } = settings;
  if (!keys.house && !FOR_MEMBERS.includes(provider)) throw new ModelError('setup', 'Esa IA solo la puede usar quien administra la aplicación. Elige otra.');
  const own = settings.custom.find(p => p.id === provider);
  const maxTokens = Number(env('AI_MAX_TOKENS')) || 16_000;
  if (own) {
    const key = env(keyOf(own.id)), name = model || own.model, list = await serviceModels(own);
    const found = Array.isArray(list) ? list.find(m => m.id === name) : undefined, context = found?.context_length ?? found?.max_model_len ?? 0;
    // Without a key it is a server at home, and those run small models.
    return new ChatModel({ service: own.name, url: own.url, key, model: name, small: context ? context < ROOMY : !key, room: context || undefined, maxTokens, effort: { level: effort, as: 'reasoning_effort' } });
  }
  switch (provider) {
    case 'none':
      return null;
    case 'agent':
      // It belongs to a book, and whoever produces the book opens it.
      throw new ModelError('setup', 'Tu agente solo trabaja con un libro.');
    case 'claude-cli':
      return new ClaudeCli(model, effort);
    case 'codex':
      return new CodexCli(model, effort);
    case 'gemini':
      return new GeminiCli(model, effort);
    case 'grok':
      return new GrokCli(model, effort);
    case 'claude-api':
      if (!(keys.house ? await identity() : keys.get('ANTHROPIC_API_KEY'))) throw new ModelError('setup', `La API de Claude pide una clave. Escríbela en Ajustes${keys.house ? ', o entra con «ant auth login»' : ''}.`);
      return new ClaudeApi(model, effort, keys);
    case 'openrouter': {
      const key = keys.get('OPENROUTER_API_KEY');
      if (!key) throw new ModelError('setup', 'Falta la clave de OpenRouter. Escríbela en Ajustes.');
      const name = model || OPENROUTER_MODELS[0], { efforts, rooms } = await routerModels(), level = nearestEffort(effort, efforts[name]);
      // OpenRouter asks for enough credit to pay the whole limit, even if the answer is short.
      return new ChatModel({ service: 'OpenRouter', url: OPENROUTER_URL, key, model: name, small: false, room: rooms[name], maxTokens: Math.min(Math.max(maxTokens, 16_000), 32_000), effort: level ? { level, as: 'reasoning' } : undefined });
    }
    case 'lmstudio': {
      const key = env(LOCAL_KEY), models = await localModels();
      if (typeof models === 'number') throw new ModelError('setup', key ? 'LM Studio no acepta la clave. Revísala en Ajustes.' : 'LM Studio pide una clave. Escríbela en Ajustes.');
      if (!models) throw new ModelError('setup', `LM Studio no responde en ${LMSTUDIO_URL}. Ábrelo, carga un modelo y activa su servidor.`);
      const chosen = models.find(m => m.id === model) ?? models.find(m => m.state === 'loaded') ?? models[0];
      if (!chosen && !model) throw new ModelError('setup', 'LM Studio está abierto, pero no tiene ningún modelo.');
      const context = chosen?.loaded_context_length ?? chosen?.max_context_length ?? 0;
      if (chosen && context && context < TIGHT) throw new ModelError('setup', `LM Studio tiene «${chosen.id}» con un contexto de ${context.toLocaleString('es')} tokens y hacen falta al menos ${TIGHT.toLocaleString('es')}. Vuelve a cargarlo con 16.000 o más.`);
      return new ChatModel({ service: 'LM Studio', url: `${LMSTUDIO_URL}/v1`, key, home: true, model: chosen?.id ?? model, small: context < ROOMY, room: context || undefined, maxTokens });
    }
    default:
      throw new ModelError('setup', 'El proveedor que dirigía ya no existe. Elige otra IA.');
  }
}

/** Whether it has a key, for those that work with one. */
function keyState(id: ProviderId, keys = HOUSE): ProviderStatus['key'] {
  const name = keyName(id);
  return name ? { from: keys.from(name) } : undefined;
}

/** False only when the service says that this key is not good: it may be closed now, and answer later. */
export async function acceptsKey(id: ProviderId, key: string, custom: readonly CustomProvider[]): Promise<boolean> {
  const own = custom.find(p => p.id === id);
  if (own) return (await serviceModels(own, key)) !== 401;
  if (id === 'openrouter') return routerAccepts(key);
  if (id === 'claude-api') return claudeAccepts(key);
  return !isRefusal(await localModels(key));
}

async function surveyCustom(own: CustomProvider): Promise<ProviderStatus> {
  const list = await serviceModels(own), refused = isRefusal(list);
  const detail = list === null ? `No responde en ${own.url}` : refused ? (env(keyOf(own.id)) ? BAD_KEY : NO_KEY) : 'Responde';
  const others = Array.isArray(list) ? list.map(m => m.id).filter(id => id !== own.model) : [];
  return { id: own.id, label: own.name, hint: own.url, effort: true, ready: list !== null && !refused, detail, models: [own.model, ...others], key: keyState(own.id) };
}

/** Those of someone who does not run the application. Nothing of this computer is told, nor asked for. */
async function surveyForMember(keys: Keyring): Promise<ProviderStatus[]> {
  const row = (id: 'openrouter' | 'claude-api', hint: string, models: string[]): ProviderStatus => {
    const key = keyState(id, keys), ready = Boolean(key?.from);
    return { id, ...PROVIDERS[id], hint, ready, detail: ready ? 'Clave configurada' : NO_KEY, models, key };
  };
  const router = row('openrouter', PROVIDERS.openrouter.hint, OPENROUTER_MODELS);
  return [
    { ...router, efforts: router.ready ? await routerEfforts() : undefined },
    { id: 'agent', ...PROVIDERS.agent, ready: true, detail: 'Siempre disponible', models: [] },
    row('claude-api', 'Usa tu cuenta de la API de Anthropic, con tu clave', CLAUDE_MODELS),
    { id: 'none', ...PROVIDERS.none, ready: true, detail: 'Siempre disponible', models: [] },
  ];
}

export async function surveyProviders(custom: readonly CustomProvider[] = [], keys = HOUSE): Promise<ProviderStatus[]> {
  if (!keys.house) return surveyForMember(keys);
  readEnv();
  const routerKey = Boolean(env('OPENROUTER_API_KEY'));
  const [local, claude, chatgpt, efforts, ...own] = await Promise.all([localModels(), identity(), codexModels(), routerKey ? routerEfforts() : undefined, ...custom.map(surveyCustom)]);
  const locals = Array.isArray(local) ? local : [];
  const installed = 'Instalado en este equipo', codex = findCodex(), agy = findAntigravity(), gemini = findGemini(), grok = findGrok();
  const status = (id: keyof typeof PROVIDERS, ready: boolean, detail: string, models: string[] = []): ProviderStatus => ({ id, ...PROVIDERS[id], ready, detail, models, key: keyState(id) });
  return [
    status('claude-cli', findClaude() !== null, findClaude() ? installed : 'No encuentro el comando «claude»', CLI_MODELS),
    status('agent', true, 'Siempre disponible'),
    status('claude-api', claude !== null, claude === 'key' ? 'Clave configurada' : claude ? 'Sesión iniciada con «ant auth login»' : NO_IDENTITY, CLAUDE_MODELS),
    status('codex', codex !== null, codex ? installed : 'No encuentro Codex en este equipo', chatgpt),
    {
      ...status('gemini', Boolean(agy ?? gemini), agy ? 'Con Antigravity CLI' : gemini ? 'Con Gemini CLI' : 'No encuentro el comando «agy» ni «gemini»', agy ? [] : GEMINI_MODELS),
      ...(gemini && !agy && !env('GEMINI_API_KEY') ? { hint: 'Usa Gemini CLI, que está instalado. Si tu cuenta de Google es personal, necesitas Antigravity CLI o una clave' } : {}),
    },
    status('grok', grok !== null, grok ? installed : 'No encuentro el comando «grok»', GROK_MODELS),
    { ...status('openrouter', routerKey, routerKey ? 'Clave configurada' : NO_KEY, OPENROUTER_MODELS), efforts },
    status('lmstudio', locals.length > 0, local === null ? `No responde en ${LMSTUDIO_URL}` : typeof local === 'number' ? (env(LOCAL_KEY) ? BAD_KEY : NO_KEY) : locals.length ? `${locals.length === 1 ? 'Un modelo' : `${locals.length} modelos`} en ${LMSTUDIO_URL}` : 'Abierto, pero sin modelos', locals.map(m => m.id)),
    ...own,
    status('none', true, 'Siempre disponible'),
  ];
}

/** First choice when the `.env` file does not name one. */
export async function bestProvider(): Promise<ProviderId> {
  const status = await surveyProviders();
  // An agent does nothing until someone calls it.
  return status.find(s => s.ready && s.id !== 'agent')?.id ?? 'none';
}

const PROGRAMS: readonly ProviderId[] = ['claude-cli', 'codex', 'gemini', 'grok'];

/** In a server far from the reader, a program that is not installed is not something they can solve. */
export const withoutPrograms = (list: ProviderStatus[], used: ReadonlySet<ProviderId>): ProviderStatus[] => list
  .filter(p => p.ready || used.has(p.id) || !PROGRAMS.includes(p.id))
  .map(p => (p.ready || !PROGRAMS.includes(p.id) ? p : { ...p, detail: `No está instalado en el servidor. Para usar el de tu equipo elige «${PROVIDERS.agent.label}»` }));
