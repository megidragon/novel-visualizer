import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CharacterDesign, ChapterDirection, findCharacter, slugify, toLines, type Bible } from '@nv/core';
import { adopt, emptyBible, fillGaps } from '../src/direct/bible.ts';
import { Library } from '../src/library.ts';

const known = (): Bible => ({ ...emptyBible(), characters: [CharacterDesign.parse({ id: 'bai-su', name: 'Bai Su', aliases: ['Mateo'], outfit: 'robe', age: 'teen' })] });

test('who somebody was in another life is a person of their own, with the clothes of then', () => {
  const news = (register: string, cast: string[]): ChapterDirection => ChapterDirection.parse({
    newCharacters: [{ id: 'mateo', name: 'Mateo', outfit: 'suit', age: 'adult' }], voices: [],
    scenes: [{ from: 0, register: 'now', cast: [{ who: 'bai-su' }] }, { from: 9, register, cast: cast.map(who => ({ who })) }],
  });
  const past = known(), same = known(), together = known();
  adopt(past, news('memory', ['mateo']));
  assert.deepEqual(past.characters.map(c => [c.id, c.outfit, c.aliases]), [['bai-su', 'robe', []], ['mateo', 'suit', []]]);
  adopt(same, news('now', ['mateo']));
  assert.equal(same.characters.length, 1, 'in the present it is only another name');
  adopt(together, news('memory', ['mateo', 'bai-su']));
  assert.equal(together.characters.length, 1);
});

test('a name badly spelt is nobody new, unless the chapter says it', () => {
  const bible: Bible = { ...emptyBible(), characters: ['Luo Chen', 'Marina'].map(name => CharacterDesign.parse({ id: slugify(name), name })) };
  const direction = ChapterDirection.parse({ voices: [{ line: 1, who: 'luchen' }], scenes: [{ from: 0, place: 'plaza', cast: [{ who: 'luchen' }, { who: 'marino' }] }] });
  fillGaps(bible, direction, toLines(['Luo Chen entró en la plaza con Marina.', '—Llegáis tarde —dijo Luo Chen.', 'Marino los esperaba junto al pozo.']), true);
  assert.deepEqual(bible.characters.map(c => c.id), ['luo-chen', 'marina', 'marino']);
  assert.equal(findCharacter(bible, 'luchen')?.id, 'luo-chen');
});

test('nobody new is a giant because the model answered in metres', () => {
  const bible = emptyBible();
  adopt(bible, { newCharacters: [['a', 1.86], ['b', 1.68], ['c', 1.75]].map(([id, height]) => ({ ...CharacterDesign.parse({ id, name: id }), height: height as number })), newPlaces: [], newBuilds: [] });
  assert.ok(bible.characters.every(c => c.height > 0.9 && c.height < 1.12), bible.characters.map(c => c.height).join());
});

test('books directed before that was known are put right when they are opened', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nv-heights-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await mkdir(path.join(folder, 'viejo'));
  const people = [1.86, 1.8, 0.96].map((height, i) => ({ ...CharacterDesign.parse({ id: `p${i}`, name: `P${i}`, figure: 'masculine' }), height }));
  await writeFile(path.join(folder, 'viejo', 'book.json'), JSON.stringify({ id: 'viejo', title: 'Viejo', author: '', language: 'es', createdAt: '2026-01-01', chapters: [], bible: { ...emptyBible(), characters: people } }));
  const library = await Library.open(folder);
  assert.deepEqual(library.get('viejo')?.bible?.characters.map(c => c.height), [1.04, 1.01, 0.96]);
});
