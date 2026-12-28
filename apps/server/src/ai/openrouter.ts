/** What OpenRouter says of its models. Its list is public, but it is only asked for when the reader has a key. */
import { EFFORTS, type Effort } from '@nv/core';

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1';
/** The first one directs when none is chosen. */
export const OPENROUTER_MODELS = ['deepseek/deepseek-v4.1-flash-1214', 'qwen/qwen4-35b-a3b'];

/** False only when it says so. This question costs nothing. */
export async function routerAccepts(key: string): Promise<boolean> {
  try {
    return (await fetch(`${OPENROUTER_URL}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) })).status !== 401;
  } catch {
    return true;
  }
}

interface RouterModel {
  id: string;
  /** Tokens, with the answer. */
  context_length?: number | null;
  /** Missing in the models that do not think. */
  reasoning?: { supported_efforts?: string[] | null };
}

export type Efforts = Record<string, Effort[]>;

/** The models that lack some level, with the ones they have. */
export const effortsIn = (models: readonly RouterModel[]): Efforts =>
  Object.fromEntries(models.flatMap(({ id, reasoning }): [string, Effort[]][] => {
    const has = !reasoning ? [] : reasoning.supported_efforts ? EFFORTS.filter(e => reasoning.supported_efforts?.includes(e)) : [...EFFORTS];
    return has.length < EFFORTS.length ? [[id, has]] : [];
  }));

interface Known {
  efforts: Efforts;
  rooms: Record<string, number>;
}
let known: (Known & { at: number }) | null = null;
let asking: Promise<Known> | null = null;

/** Nothing is certain without an answer, so every level is taken for good. */
export const routerEfforts = async (): Promise<Efforts> => (await routerModels()).efforts;

export function routerModels(url = OPENROUTER_URL): Promise<Known> {
  if (known && Date.now() - known.at < 6 * 3600_000) return Promise.resolve(known);
  return (asking ??= (async () => {
    try {
      const response = await fetch(`${url}/models`, { signal: AbortSignal.timeout(4000) });
      const { data } = (await response.json()) as { data: RouterModel[] };
      known = { at: Date.now(), efforts: effortsIn(data), rooms: Object.fromEntries(data.flatMap(m => (m.context_length ? [[m.id, m.context_length]] : []))) };
    } catch { /* The next time. */ }
    asking = null;
    return known ?? { efforts: {}, rooms: {} };
  })());
}
