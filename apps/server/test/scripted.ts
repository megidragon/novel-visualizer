import { parseAnswer, type Answer, type Model, type Question } from '../src/ai/model.ts';

/** Answers with whatever the function says, as if a model had written it. */
export const scripted = (answer: (question: Question<unknown>, call: number) => string | Error, small = false): Model & { prompts: string[] } => {
  const prompts: string[] = [];
  return {
    label: 'de mentira', small, prompts,
    ask<T>(question: Question<T>): Promise<Answer<T>> {
      prompts.push(question.prompt);
      const text = answer(question as Question<unknown>, prompts.length - 1);
      if (text instanceof Error) return Promise.reject(text);
      question.onText?.(text.length);
      return Promise.resolve(parseAnswer(text, question.shape, { calls: 1, input: 10, output: 5 }));
    },
  };
};
