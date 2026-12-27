/** Chooses the model that directs, and tells which ones could. */
import type { ProviderId, ProviderStatus, Settings } from '@nv/core';
import { env, LMSTUDIO_URL } from '../config.ts';
import { ChatModel } from './chat.ts';
import { CLAUDE_MODELS, ClaudeApi, identity } from './claude-api.ts';
import { CLI_MODELS, ClaudeCli, findClaude } from './claude-cli.ts';
import { ModelError, type Model } from './model.ts';

export { ModelError, type Answer, type Model, type Question } from './model.ts';

const NO_IDENTITY = 'Falta entrar con «ant auth login» o poner ANTHROPIC_API_KEY en el archivo .env';
const OPENROUTER_MODELS = ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6', 'anthropic/claude-haiku-5.5'];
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

/** Null means directing without AI. */
export async function openModel(settings: Settings): Promise<Model | null> {
  const { provider, model, effort } = settings;
  const maxTokens = Number(env('AI_MAX_TOKENS')) || 16_000;
  switch (provider) {
    case 'none':
      return null;
    case 'claude-cli':
      return new ClaudeCli(model, effort);
    case 'claude-api':
      if (!(await identity())) throw new ModelError('setup', `${NO_IDENTITY}.`);
      return new ClaudeApi(model, effort);
    case 'openrouter': {
      const key = env('OPENROUTER_API_KEY');
      if (!key) throw new ModelError('setup', 'Falta OPENROUTER_API_KEY en el archivo .env.');
      // OpenRouter asks for enough credit to pay the whole limit, even if the answer is short.
      return new ChatModel({ service: 'OpenRouter', url: 'https://openrouter.ai/api/v1', key, model: model || OPENROUTER_MODELS[0], small: false, maxTokens: Math.min(Math.max(maxTokens, 16_000), 32_000) });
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
  }
}

export async function surveyProviders(): Promise<ProviderStatus[]> {
  const [local, claude] = await Promise.all([localModels(), identity()]);
  const hasClaude = findClaude() !== null;
  const routerKey = Boolean(env('OPENROUTER_API_KEY'));
  return [
    { id: 'claude-cli', ready: hasClaude, detail: hasClaude ? 'Instalado en este equipo' : 'No encuentro el comando «claude»', models: CLI_MODELS },
    { id: 'claude-api', ready: claude !== null, detail: claude === 'key' ? 'Clave configurada' : claude ? 'Sesión iniciada con «ant auth login»' : NO_IDENTITY, models: CLAUDE_MODELS },
    { id: 'openrouter', ready: routerKey, detail: routerKey ? 'Clave configurada' : 'Falta OPENROUTER_API_KEY en el archivo .env', models: OPENROUTER_MODELS },
    { id: 'lmstudio', ready: Boolean(local?.length), detail: local ? (local.length ? `${local.length} modelos en ${LMSTUDIO_URL}` : 'Abierto, pero sin modelos') : `No responde en ${LMSTUDIO_URL}`, models: local?.map(m => m.id) ?? [] },
    { id: 'none', ready: true, detail: 'Siempre disponible', models: [] },
  ];
}

/** First choice when the `.env` file does not name one. */
export async function bestProvider(): Promise<ProviderId> {
  const status = await surveyProviders();
  return status.find(s => s.ready)?.id ?? 'none';
}
