import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookInfo, Scene, Version } from '@nv/core';
import { labelOf, locate, nameOf, optionsOf, pick as choose, refresh, takeOf, urlOf } from '../src/versions.ts';

const version = (id: string, chapters: number[], more: Partial<Version> = {}): Version => ({ id, by: id, original: false, mine: false, published: true, stamp: 1, busy: false, chapters: Object.fromEntries(chapters.map(n => [n, 0])), takes: {}, ...more });
const pick = (...args: Parameters<typeof choose>): Version | undefined => choose(...args)?.version;
const all = [version('ana', [0, 1], { original: true }), version('luis', [1, 2]), version('eva', [1, 3])];

test('the version of a chapter: the one chosen for it, the one being watched, the preferred one, and then whoever has it', () => {
  assert.equal(pick(all, 1)?.id, 'ana');
  assert.equal(pick(all, 2)?.id, 'luis');
  assert.equal(pick(all, 9), undefined);
  assert.equal(pick(all, 1, { all: 'eva' })?.id, 'eva');
  assert.equal(pick(all, 1, { all: 'eva' }, 'luis')?.id, 'luis');
  assert.equal(pick(all, 1, { all: 'eva', chapters: { 1: 'ana' } }, 'luis')?.id, 'ana');
  assert.equal(pick(all, 0, { all: 'eva', chapters: { 0: 'luis' } }, 'luis')?.id, 'ana', 'nobody else has it');
});

const at = '2026-12-28', twice = version('ana', [0, 1], { original: true, takes: { 1: { now: 2, all: [{ id: 1, at: null, by: null }, { id: 2, at, by: 'qwen/qwen4-35b-a3b', effort: 'medium' }, { id: 4, at, by: null }] } } });

test('of whoever has directed a chapter more than once, the take that the reader chose or else the one that its author prefers', () => {
  const both = [twice, version('luis', [1])], key = (...args: Parameters<typeof choose>): string | undefined => choose(...args)?.key;
  assert.deepEqual(optionsOf(both, 1).map(o => o.key), ['ana@1', 'ana@2', 'ana@4', 'luis']);
  assert.deepEqual([key(both, 0), key(both, 1), key(both, 1, { all: 'ana' }), key(both, 1, {}, 'luis')], ['ana', 'ana@2', 'ana@2', 'luis']);
  assert.deepEqual([key(both, 1, { chapters: { 1: 'ana@4' } }, 'luis'), key(both, 1, { chapters: { 1: 'ana@3' } }), key(both, 1, { chapters: { 1: 'ana' } }), key(both, 1, { chapters: { 1: 'luis@7' } })], ['ana@4', 'ana@2', 'ana@2', 'luis'], 'one that is gone is another of the same person');
  assert.deepEqual([takeOf({ chapters: { 1: 'ana@4' } }, 'ana', 1), takeOf({ chapters: { 1: 'ana@4' } }, 'luis', 1), takeOf({ chapters: { 1: 'ana' } }, 'ana', 1), takeOf(undefined, 'ana', 1)], [4, undefined, undefined, undefined]);
  assert.deepEqual(optionsOf(both, 1).map(o => urlOf(o, 1)), ['/ver/ana/2?version=1', '/ver/ana/2', '/ver/ana/2?version=4', '/ver/luis/2']);
});

test('and each take says how it was made', () => {
  const [first, second, last] = optionsOf([twice], 1);
  assert.deepEqual([labelOf(first, true), labelOf(second, true), labelOf(last), labelOf({ key: '', version: twice })], ['Versión 1', 'Versión 2: qwen4-35b-a3b, esfuerzo medio', 'La de ana, versión 4: sin IA', 'La de ana']);
});

test('what is open is newer than what was told of it', () => {
  const chapter = { scenes: ['c1s1'], edition: 5, take: 3, takes: [{ id: 1 }, { id: 3 }] }, book = { id: 'ana', owner: 'ana', published: at, chapters: [chapter, { ...chapter, take: 1, takes: [{ id: 1 }] }, { scenes: [], takes: [] }] } as unknown as BookInfo;
  const [now, other] = refresh([twice, version('luis', [1])], book);
  assert.deepEqual([now.chapters, Object.keys(now.takes), now.takes[0].now, other.id, now.original], [{ 0: 5, 1: 5 }, ['0'], 3, 'luis', true]);
  assert.deepEqual([refresh(undefined, book).map(v => [v.id, v.mine]), refresh([version('luis', [1])], book).map(v => v.id), refresh(undefined, null)], [[['ana', true]], ['luis', 'ana'], []]);
});

test('each version has a name', () => {
  assert.deepEqual([all[0], version('x', [], { mine: true }), version('x', [], { mine: true, published: false }), version('x', [], { by: null, original: true })].map(nameOf), ['La de ana', 'La tuya', 'La tuya (oculta)', 'La original']);
});

test('the same line of the text, in another version', () => {
  const scenes = [[0, 1, 1, 2], [3, 5]].map(lines => ({ beats: lines.map(line => ({ line })) })) as unknown as Scene[];
  assert.deepEqual([0, 1, 4, 5, 99, -1].map(line => locate(scenes, line)), [{ scene: 0, beat: 0 }, { scene: 0, beat: 2 }, { scene: 1, beat: 0 }, { scene: 1, beat: 1 }, { scene: 1, beat: 1 }, { scene: 0, beat: 0 }]);
});
