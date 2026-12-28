/**
 * An agent on the computer of the reader, such as Claude Code or Codex, that comes to the API for its work.
 *
 * Nothing has to be installed there and nothing is called from here: each question waits on a counter until
 * the agent takes it and brings the answer.
 */
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Answer, Model, Question } from './model.ts';
import { ModelError, parseAnswer } from './model.ts';

/** How long a question is kept. */
const PATIENCE = 24 * 3600_000;

export interface Task {
  id: string;
  /** The instructions it goes with, that are the same every time. */
  guide: string;
  prompt: string;
}

interface Waiting extends Task {
  take(text: string): void;
}

export class Agents {
  private readonly guides = new Map<string, string>();
  /** Each book asks one thing at a time. */
  private readonly waiting = new Map<string, Waiting>();
  private readonly patience: number;

  constructor(patience = PATIENCE) {
    this.patience = patience;
  }

  guide(name: string): string | undefined {
    return this.guides.get(name);
  }

  /** The question of this book, waiting a little for it while there is `more` to come. */
  async next(book: string, more: () => boolean, patience = 20_000): Promise<Task | null> {
    for (const end = Date.now() + patience; ; await sleep(50)) {
      const task = this.waiting.get(book);
      if (task || !more() || Date.now() >= end) return task ?? null;
    }
  }

  /** Whether that was the question. An answer that cannot be read throws, and the question stays. */
  answer(book: string, id: string, text: string): boolean {
    const task = this.waiting.get(book);
    if (task?.id !== id) return false;
    task.take(text);
    return true;
  }

  model(book: string): Model {
    return { label: 'un agente', small: false, ask: question => this.ask(book, question) };
  }

  private ask<T>(book: string, { system, prompt, shape, name, signal }: Question<T>): Promise<Answer<T>> {
    this.guides.set(name, system);
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const leave = (): void => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
        if (this.waiting.get(book) === task) this.waiting.delete(book);
      };
      const stop = (): void => {
        leave();
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        leave();
        reject(new ModelError('setup', 'Ningún agente trajo la respuesta a tiempo. Vuelve a dirigirlo y avisa a tu agente.'));
      }, this.patience).unref();
      const task: Waiting = {
        id: randomBytes(4).toString('hex'), guide: name, prompt,
        take(text) {
          // What it spent is between the agent and its plan.
          const answer = parseAnswer(text, shape, { calls: 1, input: 0, output: 0 });
          if (answer.truncated) throw new ModelError('answer', 'La respuesta está a medias: el JSON termina antes de tiempo.');
          leave();
          resolve(answer);
        },
      };
      signal?.addEventListener('abort', stop, { once: true });
      this.waiting.set(book, task);
    });
  }
}
