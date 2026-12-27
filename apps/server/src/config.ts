/** Where things live and what the `.env` file says. */
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Effort, ProviderId, Settings } from '@nv/core';
import { PROVIDERS } from '@nv/core';

export const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The environment before reading `.env`: what Claude Code should see when we launch it. */
export const inheritedEnv: NodeJS.ProcessEnv = { ...process.env };

const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Reads a variable, treating the placeholders of `.env.example` as empty. */
export function env(name: string): string {
  const value = (process.env[name] ?? '').trim();
  return /\.\.\.$/.test(value) ? '' : value;
}

// The SDK reads its key from the environment by itself, and a placeholder is not a key.
for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) if (!env(name)) delete process.env[name];

export const PORT = Number(env('PORT')) || 4321;
/** Only this computer, unless told otherwise: the library holds the reader's own books. */
export const HOST = env('HOST') || '127.0.0.1';
export const LIBRARY_DIR = path.resolve(ROOT, env('LIBRARY_DIR') || 'library');
export const MODELS_DIR = path.resolve(ROOT, env('VOICES_DIR') || 'models');
export const WEB_DIR = path.join(ROOT, 'apps/web');
const ffmpeg = env('FFMPEG_PATH');
/** An address from another computer is worse than none: the command may well be in the PATH. */
export const FFMPEG = ffmpeg && (!/[\\/]/.test(ffmpeg) || existsSync(ffmpeg)) ? ffmpeg : 'ffmpeg';
export const LMSTUDIO_URL = (env('LMSTUDIO_BASE_URL') || 'http://127.0.0.1:1234').replace(/\/+$/, '').replace(/\/v1$/, '');

const isProvider = (value: string): value is ProviderId => value in PROVIDERS;
const isEffort = (value: string): value is Effort => value === 'low' || value === 'medium' || value === 'high';

/** `AI_MODEL` belongs to the provider named next to it, not to the others. */
export const envProvider: ProviderId | null = isProvider(env('AI_PROVIDER')) ? (env('AI_PROVIDER') as ProviderId) : null;
export const envModel = env('AI_MODEL');

export function defaultSettings(provider: ProviderId): Settings {
  const effort = env('AI_EFFORT');
  return { provider, model: provider === envProvider ? envModel : '', effort: isEffort(effort) ? effort : 'medium', voices: true, ahead: true };
}

export function readSettings(value: unknown, base: Settings): Settings {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    provider: typeof source.provider === 'string' && isProvider(source.provider) ? source.provider : base.provider,
    model: typeof source.model === 'string' ? source.model.trim().slice(0, 120) : base.model,
    effort: typeof source.effort === 'string' && isEffort(source.effort) ? source.effort : base.effort,
    voices: typeof source.voices === 'boolean' ? source.voices : base.voices,
    ahead: typeof source.ahead === 'boolean' ? source.ahead : base.ahead,
  };
}
