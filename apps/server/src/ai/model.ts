/** What every provider looks like from the inside. */
import type { Effort, Shape, Usage } from '@nv/core';
import { readJson } from './json.ts';

export interface Question<T> {
  /** Stable instructions: identical between calls, so providers can cache them. */
  system: string;
  prompt: string;
  /** How many characters of the prompt, from its beginning, come again in the next question. */
  shared?: number;
  shape: Shape<T>;
  /** Short name of the answer, for the providers that ask for one. */
  name: string;
  signal?: AbortSignal;
  /** Characters of the answer received so far. */
  onText?: (characters: number) => void;
}

export interface Answer<T> {
  value: T;
  usage: Usage;
  /** The answer was cut short; what arrived is still usable. */
  truncated: boolean;
}

export interface Model {
  readonly label: string;
  /** Small models get shorter instructions and shorter stretches of text. */
  readonly small: boolean;
  /** Tokens that fit in a question with its answer, when it is known. */
  readonly room?: number;
  /** How much it thinks, when it can be told. */
  readonly effort?: Effort;
  ask<T>(question: Question<T>): Promise<Answer<T>>;
}

/**
 * setup   – nothing will work until the reader fixes something (no key, no server).
 * busy    – may work later.
 * refused – the model declined this particular text.
 * answer  – the model answered something unusable.
 */
export type Trouble = 'setup' | 'busy' | 'refused' | 'answer';

/** The message is written for the reader, in Spanish. */
export class ModelError extends Error {
  readonly trouble: Trouble;
  /** An answer nobody can use costs as much as a good one. */
  readonly usage?: Usage;

  constructor(trouble: Trouble, message: string, usage?: Usage) {
    super(message);
    this.name = 'ModelError';
    this.trouble = trouble;
    this.usage = usage;
  }
}

export function parseAnswer<T>(text: string, shape: Shape<T>, usage: Usage, cut = false): Answer<T> {
  const json = readJson(text);
  if (!json || typeof json.value !== 'object' || json.value === null) throw new ModelError('answer', 'La IA respondió algo que no se puede interpretar.', usage);
  return { value: shape.parse(json.value), usage, truncated: cut || !json.complete };
}
