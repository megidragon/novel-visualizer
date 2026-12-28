/** A library with people: whoever runs it, two more users and someone who only came to look. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { BookInfo, Line } from '@nv/core';
import type { Recorder } from '../src/voices/index.ts';
import { house } from './house.ts';
import { scripted } from './scripted.ts';

export const PASSWORD = 'una clave larga';
export const lines = (n: number): Line[] => [{ kind: 'n', text: `Capítulo número ${n}.` }, { kind: 'd', text: 'Hola.' }];
export const recorder: Recorder = {
  voices: [], speaks: () => true,
  async record({ scene, target }) {
    await writeFile(`${target}.wav`, Buffer.from('RIFF0123456789'));
    return { file: `${path.basename(target)}.wav`, duration: 9, cues: scene.beats.map((_, i) => ({ start: i, end: i + 1 })) };
  },
};

export async function town(folder?: string) {
  const seats: (string | null)[] = [];
  const model = scripted(question => (question.name === 'book_survey'
    ? JSON.stringify({ logline: 'Un faro.', characters: [{ name: 'Marta' }], places: [{ id: 'faro', name: 'El faro' }] })
    : JSON.stringify({ synopsis: 'Secreto.', scenes: [{ from: 0, title: `Luz ${seats.at(-1)}`, place: 'faro', cast: [{ who: 'marta' }] }] })));
  const s = await house({ folder, recorder, open: async (_, seat) => (seats.push(seat), model) });
  const enter = async (name: string) => {
    if (!s.accounts.exists(name)) await s.accounts.set(name, PASSWORD);
    const visit = s.visit({});
    assert.equal((await visit('POST', '/session', { name, password: PASSWORD })).said.user, name);
    return visit;
  };
  return { ...s, seats, admin: await enter('jefa'), ana: await enter('ana'), luis: await enter('luis'), nobody: s.visit() };
}
type Town = Awaited<ReturnType<typeof town>>;

export const novel = (s: Town, owner: string | null = 'ana', chapters = [1, 2, 3]): Promise<BookInfo> =>
  s.library.addLines({ title: 'Faro', author: 'Yo', language: 'es', index: 'contents', chapters: chapters.map(n => ({ title: `C${n}`, lines: lines(n) })) }, 'text', undefined, owner);
