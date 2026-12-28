/** Where things live and what the `.env` file says. */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import type { Context, CustomId, CustomProvider, Effort, ProviderId, Settings } from '@nv/core';
import { MOST_CONTEXT, PROVIDERS } from '@nv/core';

export const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The environment before reading `.env`: what the programs of other AIs should see when we launch them. */
export const inheritedEnv: NodeJS.ProcessEnv = { ...process.env };

const envFile = path.join(ROOT, '.env');

/** The keys that came from the page, by the name they would have in `.env`. They win: someone has just chosen them. */
export const written = new Map<string, string>();

/** What `.env` or the system says, treating the placeholders of `.env.example` as empty. */
function given(name: string): string {
  const value = (process.env[name] ?? '').trim();
  return /\.\.\.$/.test(value) ? '' : value;
}

/** Reads `.env` again: a key can be written while the application is open. What the system already had wins. */
export function readEnv(): void {
  if (existsSync(envFile)) for (const [name, value] of Object.entries(parseEnv(readFileSync(envFile, 'utf8')))) if (!(name in inheritedEnv)) process.env[name] = value;
  // The SDK reads its key from the environment by itself, and a placeholder is not a key.
  for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) if (!given(name)) delete process.env[name];
}

export const env = (name: string): string => written.get(name) ?? given(name);

/** The keys that someone can use. */
export interface Keyring {
  get(name: string): string;
  /** Written in the page or in `.env`. */
  from(name: string): 'page' | 'file' | null;
  /** Of whoever runs the application, who also has the programs, the sessions and the network of this computer. */
  house: boolean;
}
export const HOUSE: Keyring = { get: env, from: name => (written.has(name) ? 'page' : env(name) ? 'file' : null), house: true };

readEnv();

export const PORT = Number(env('PORT')) || 4321;
/** Only this computer, unless told otherwise: the library holds the reader's own books. */
export const HOST = env('HOST') || '127.0.0.1';
/** The name it has outside, behind a proxy. Then nobody comes in without a user. */
export const PUBLIC_HOST = URL.parse(env('PUBLIC_URL'))?.host ?? '';
export const LIBRARY_DIR = path.resolve(ROOT, env('LIBRARY_DIR') || 'library');
export const MODELS_DIR = path.resolve(ROOT, env('VOICES_DIR') || 'models');
export const WEB_DIR = path.join(ROOT, 'apps/web');
const ffmpeg = env('FFMPEG_PATH');
/** An address from another computer is worse than none: the command may well be in the PATH. */
export const FFMPEG = ffmpeg && (!/[\\/]/.test(ffmpeg) || existsSync(ffmpeg)) ? ffmpeg : 'ffmpeg';
export const LMSTUDIO_URL = (env('LMSTUDIO_BASE_URL') || 'http://127.0.0.1:1234').replace(/\/+$/, '').replace(/\/v1$/, '');

const isProvider = (value: string): value is keyof typeof PROVIDERS => Object.hasOwn(PROVIDERS, value);
const isEffort = (value: string): value is Effort => value === 'low' || value === 'medium' || value === 'high';

/** `AI_MODEL` belongs to the provider named next to it, not to the others. */
export const envProvider: ProviderId | null = isProvider(env('AI_PROVIDER')) ? (env('AI_PROVIDER') as ProviderId) : null;
export const envModel = env('AI_MODEL');

export function defaultSettings(provider: ProviderId): Settings {
  const effort = env('AI_EFFORT');
  return { provider, model: provider === envProvider ? envModel : '', effort: isEffort(effort) ? effort : 'medium', context: null, voices: true, ahead: true, custom: [] };
}

/** What other users can direct with: services on the internet, with a key of their own, or the agent of their own computer. */
export const FOR_MEMBERS: readonly ProviderId[] = ['openrouter', 'claude-api', 'agent', 'none'];
export const forMembers = (settings: Settings): Settings => ({ ...settings, ...(FOR_MEMBERS.includes(settings.provider) ? {} : { provider: 'none', model: '' }), custom: [] });

/** `https://example.com` and `https://example.com/v1/chat/completions` are the same service; null if it is not an address. */
export function serviceUrl(value: string): string | null {
  const written = value.trim(), near = /^(?:localhost|\d+(?:\.\d+){3}|[\w.-]+:\d+)(?:[:/]|$)/i.test(written), bare = near || /^[\w-]+(?:\.[\w-]+)+(?:\/|$)/.test(written);
  const url = URL.parse(bare ? `${near ? 'http' : 'https'}://${written}` : written);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  const route = url.pathname.replace(/\/(?:chat\/completions|models)?\/*$/, '').replace(/\/+$/, '');
  return `${url.origin}${route || '/v1'}`;
}

/** The variable with the key of a service: named after it, and never one that belongs to another provider. */
export const keyOf = (id: CustomId): string => `AI_KEY_${id.slice(7).replaceAll('-', '_').toUpperCase()}`;

const KEYS: Partial<Record<ProviderId, string>> = { 'claude-api': 'ANTHROPIC_API_KEY', openrouter: 'OPENROUTER_API_KEY', lmstudio: 'LMSTUDIO_API_KEY' };

/** The variable with the key of a provider, for those that are reached with one. */
export const keyName = (id: ProviderId): string | null => (id.startsWith('custom-') ? keyOf(id as CustomId) : Object.hasOwn(KEYS, id) ? KEYS[id]! : null);

const customId = (name: string): CustomId => `custom-${name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'otro'}`;

/** A string is what the reader has to correct. */
function readCustom(value: Record<string, unknown>): Omit<CustomProvider, 'id'> | string {
  const text = (key: string): string => (typeof value[key] === 'string' ? (value[key] as string).trim() : '');
  const name = text('name').slice(0, 40), url = serviceUrl(text('url')), model = text('model').slice(0, 120);
  if (!name) return 'Ponle un nombre al proveedor.';
  if (!url) return 'La dirección del servicio no es válida. Tiene que ser como https://ejemplo.com/v1';
  if (!model) return 'Escribe el nombre de un modelo de ese servicio.';
  return { name, url, model };
}

/** Adds a service, or changes the one with that id. */
export function addCustom(value: Record<string, unknown>, list: readonly CustomProvider[]): CustomProvider[] | string {
  const read = readCustom(value), old = list.find(p => p.id === value.id);
  if (typeof read === 'string') return read;
  // Books and keys know it by its id, which stays when it is renamed.
  if (old) return list.map(p => (p === old ? { ...read, id: old.id } : p));
  const id = customId(read.name);
  return list.some(p => p.id === id) ? `Ya hay un proveedor que se llama «${read.name}».` : [...list, { ...read, id }];
}

/** A model name means nothing to another provider, so a new one starts with its own. */
export function changeSettings(change: unknown, current: Settings): Settings {
  const next = readSettings(change, current);
  if (next.provider !== current.provider && !(change as { model?: unknown }).model) next.model = defaultSettings(next.provider).model;
  return next;
}

function readContext(value: unknown, base: Context | null): Context | null {
  if (value === undefined) return base;
  if (!value || typeof value !== 'object') return null;
  const chapters = (key: keyof Context): number => Math.min(MOST_CONTEXT[key], Math.max(0, Math.round(Number((value as Record<string, unknown>)[key])) || 0));
  return { before: chapters('before'), after: chapters('after') };
}

export function readSettings(value: unknown, base: Settings): Settings {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const custom = !Array.isArray(source.custom) ? base.custom : (source.custom as (Record<string, unknown> | null)[]).flatMap(entry => {
    const read = readCustom(entry ?? {});
    return typeof read === 'string' || !/^custom-[a-z0-9-]+$/.test(String(entry?.id)) ? [] : [{ ...read, id: entry?.id as CustomId }];
  });
  const known = (id: unknown): id is ProviderId => typeof id === 'string' && (isProvider(id) || custom.some(p => p.id === id));
  return {
    provider: known(source.provider) ? source.provider : known(base.provider) ? base.provider : 'none',
    model: typeof source.model === 'string' ? source.model.trim().slice(0, 120) : base.model,
    effort: typeof source.effort === 'string' && isEffort(source.effort) ? source.effort : base.effort,
    context: readContext(source.context, base.context),
    voices: typeof source.voices === 'boolean' ? source.voices : base.voices,
    ahead: typeof source.ahead === 'boolean' ? source.ahead : base.ahead,
    custom,
  };
}
