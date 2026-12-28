import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Scene } from '@nv/core';
import type { Stage } from '@nv/stage';
import { Show } from '../src/player/show.ts';

globalThis.Audio = class { src = ''; volume = 1; paused = true; ended = false; currentTime = 0; pause(): void { this.paused = true; } play(): Promise<void> { this.paused = false; return Promise.resolve(); } removeAttribute(): void { this.src = ''; } } as never;

/** A scene with the lines of a chapter from one to another. */
const scene = (n: number, from: number, to: number, place = 'casa'): Scene => ({
  id: `c1s${n}`, title: `Escena ${n}`, place, cast: [], beats: Array.from({ length: to - from + 1 }, (_, i) => ({ line: from + i, kind: 'n', text: `Esta es la línea ${from + i}.`, acts: [] })),
}) as unknown as Scene;

interface FakeStage { playing: Scene | null }

function theatre(scenes: Scene[]): { show: Show; stage: FakeStage; run: (until?: () => boolean) => void; line: () => number; entered: string[]; watched: number[] } {
  const entered: string[] = [], watched: number[] = [];
  const stage = {
    playing: null as Scene | null, voice: null, onFrame: null as ((dt: number) => void) | null,
    enter(next: Scene, at: number, cut: boolean) { this.playing = next; entered.push(`${next.id}@${at}${cut ? ' cut' : ''}`); },
    beat(i: number) { watched.push(this.playing!.beats[i].line); },
  };
  const show = new Show({ stage: stage as unknown as Stage, bible: { characters: [] } as never, language: 'es', audio: file => file, onEnd: () => undefined });
  show.scenes = scenes;
  show.go(0);
  show.play();
  return { show, stage, entered, watched, line: () => show.beat!.line, run: (until = () => show.state.ended) => { for (let i = 0; i < 2000 && !until(); i++) stage.onFrame!(0.25); } };
}
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test('a chapter is watched from its first line to its last', () => {
  const { show, run, watched, entered } = theatre([scene(1, 0, 3), scene(2, 4, 6)]);
  run();
  assert.deepEqual(watched, range(0, 6));
  assert.deepEqual(entered, ['c1s1@0', 'c1s2@0']);
  assert.deepEqual([show.state.ended, show.state.playing, show.state.scene], [true, false, 1]);
  show.update([scene(1, 0, 3), scene(2, 4, 6)]);
  assert.equal(show.state.ended, true, 'nothing new, nothing happens');
});

test('no line is lost when the last scene grows', () => {
  const waiting = theatre([scene(1, 0, 3)]);
  waiting.run();
  waiting.show.update([scene(1, 0, 7), scene(2, 8, 9)]);
  assert.equal(waiting.line(), 4);
  waiting.run();
  assert.deepEqual(waiting.watched, range(0, 9), 'whoever was waiting goes on');

  const watching = theatre([scene(1, 0, 3)]);
  watching.run(() => watching.line() === 2);
  watching.show.update([scene(1, 0, 7)]);
  assert.equal(watching.line(), 2);
  watching.run();
  assert.deepEqual(watching.watched, range(0, 7), 'and whoever was watching does not notice');
  assert.deepEqual(watching.entered, ['c1s1@0', 'c1s1@4 cut']);
});

test('directed again under the reader, the show follows the line and not the scene', () => {
  const { show, run, line, watched } = theatre([scene(1, 0, 3), scene(2, 4, 9)]);
  run(() => line() === 6);
  show.update([scene(1, 0, 4, 'bosque')]);
  assert.deepEqual([show.state.ended, show.state.playing], [true, false], 'that line is not there yet');
  show.update([scene(1, 0, 4, 'bosque'), scene(2, 5, 5), scene(3, 6, 9)]);
  assert.deepEqual([line(), show.state.scene, show.state.playing], [6, 2, true]);
  run();
  assert.deepEqual(watched, [...range(0, 6), ...range(6, 9)]);
});

test('skipping reaches the end, and the next scenes when they come', () => {
  const { show, line } = theatre([scene(1, 0, 3), scene(2, 4, 9)]);
  show.nextScene();
  assert.equal(line(), 4);
  show.step(1);
  assert.equal(line(), 5);
  show.nextScene();
  assert.equal(show.state.ended, true);
  show.update([scene(1, 0, 3), scene(2, 4, 9), scene(3, 10, 12)]);
  assert.deepEqual([line(), show.state.playing], [10, true]);
  show.step(-1);
  assert.equal(line(), 9);
});

test('news about the scene that is being watched do not leave the stage empty', () => {
  const { show, stage, run, line, entered, watched } = theatre([scene(1, 0, 3), scene(2, 4, 6)]);
  run(() => line() === 2);
  show.dress({ characters: [] } as never);
  assert.deepEqual(entered, ['c1s1@0'], 'the stage kept its scene: nothing to do');
  stage.playing = null;
  show.dress({ characters: [] } as never);
  assert.deepEqual(entered, ['c1s1@0', 'c1s1@2 cut']);
  assert.deepEqual([line(), show.state.playing, show.state.opening], [2, true, false]);
  run();
  assert.deepEqual(watched, [0, 1, 2, 2, 3, 4, 5, 6], 'and it goes on from there');
});
