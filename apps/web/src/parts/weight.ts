import { TOKENS_PER_WORD, type Context } from '@nv/core';

/**
 * The tokens that a context adds to the reading of a chapter, more or less. A long chapter is directed in several
 * pieces, and the context goes with each of them.
 */
export function weight(words: readonly number[], n: number, { before, after }: Context, small = false): number {
  const tokens = (from: number, to: number): number => words.slice(Math.max(0, from), Math.max(0, to)).reduce((sum, w) => sum + w, 0) * TOKENS_PER_WORD;
  const pieces = Math.max(1, Math.ceil(((words[n] ?? 0) * 5.8) / (small ? 4_200 : 12_000))), recap = Math.min(8_000, Math.max(0, n - before) * 130);
  return pieces * (tokens(n - before, n) + tokens(n + 1, n + 1 + after) + (pieces > 1 ? tokens(n, n + 1) : 0) + recap);
}

/** Two figures are enough for something that nobody has counted. */
export function roughly(tokens: number): string {
  const step = 10 ** Math.max(2, Math.floor(Math.log10(Math.max(1, tokens))) - 1);
  return (Math.max(1, Math.round(tokens / step)) * step).toLocaleString('es');
}
