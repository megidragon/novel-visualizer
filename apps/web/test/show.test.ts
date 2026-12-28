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

interface FakeStage { playing: Scene | null; onFrame: ((dt: number) => void) | null }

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

test('while it is being edited, only another picture starts over', () => {
  const { show, entered, watched, line } = theatre([scene(1, 0, 3), scene(2, 4, 6)]), [a, b] = show.scenes;
  show.pause();
  show.revise(show.scenes, 0, 2);
  assert.deepEqual([line(), watched, entered], [2, [0, 2], ['c1s1@0']]);
  show.revise([a, b], 0, 2);
  assert.deepEqual(watched, [0, 2], 'nothing has changed');
  show.revise([{ ...a, beats: a.beats.with(2, { ...a.beats[2], text: 'Otras palabras.' }) }, b], 0, 2);
  assert.deepEqual([watched, show.beat?.text], [[0, 2], 'Otras palabras.'], 'words are not in the picture');
  show.revise([{ ...a, beats: a.beats.with(2, { ...a.beats[2], shot: 'close' }) }, b], 0, 2);
  assert.deepEqual([watched, entered], [[0, 2, 2], ['c1s1@0', 'c1s1@2 cut']]);
  show.revise([a, b], 1, 0);
  assert.deepEqual([line(), show.state.playing, entered.at(-1)], [4, false, 'c1s2@0 cut']);
});

test('one line can be seen again and again without the next one', () => {
  const { show, run, watched, line, entered } = theatre([scene(1, 0, 2), scene(2, 3, 4)]);
  show.pause();
  for (const [at, beat] of [[0, 1], [0, 2]] as const) {
    show.go(at, beat);
    watched.length = 0;
    show.repeat();
    assert.equal(show.state.playing, true);
    run(() => !show.state.playing);
    assert.deepEqual([line(), watched, show.state.ended], [beat, [beat, beat], false], 'it goes back to its beginning');
  }
  show.repeat();
  show.go(1, 0);
  assert.deepEqual([show.state.playing, line()], [false, 3], 'another line is not what was asked for');
  show.play();
  run();
  assert.deepEqual([show.state.ended, watched.slice(-2)], [true, [3, 4]], 'and after that everything goes on');
  assert.deepEqual(entered, ['c1s1@0', 'c1s2@0']);
});

test('a moment without words is a moment', () => {
  const quiet = scene(1, 0, 3), beats = quiet.beats.toSpliced(2, 0, { ...quiet.beats[1], line: 1.5, text: '', hold: 3 });
  const waiting = (): { show: Show; watched: number[]; lasted: number } => {
    const { show, stage, watched, line } = theatre([{ ...quiet, beats }]);
    let lasted = 0;
    for (let i = 0; i < 2000 && !show.state.ended; i++) {
      stage.onFrame!(0.1);
      if (!show.state.ended && line() === 1.5) lasted += 0.1;
      (globalThis as { speechSynthesis?: { finish?: () => void } }).speechSynthesis?.finish?.();
    }
    return { show, watched, lasted };
  };
  const silent = waiting();
  assert.deepEqual(silent.watched, [0, 1, 1.5, 2, 3]);
  assert.ok(silent.lasted > 2.8 && silent.lasted < 3.8, `${silent.lasted}`);

  // With the voice of the browser nobody says it, and it lasts the same.
  const said: string[] = [];
  let now: { dispatchEvent(event: Event): boolean } | null = null;
  Object.assign(globalThis, {
    SpeechSynthesisUtterance: class extends EventTarget { text: string; onend: (() => void) | null = null; constructor(text: string) { super(); this.text = text; this.addEventListener('end', () => this.onend?.()); } },
    speechSynthesis: { speaking: true, pending: false, getVoices: () => [{ lang: 'es-ES', name: 'x', localService: true }], cancel: () => undefined, speak(u: never) { now = u; said.push((u as { text: string }).text); }, finish() { const u = now; now = null; u?.dispatchEvent(new Event('end')); } },
  });
  try {
    const spoken = waiting();
    assert.equal(spoken.show.state.voice, 'browser');
    assert.deepEqual(spoken.watched, [0, 1, 1.5, 2, 3]);
    assert.deepEqual(said, quiet.beats.map(b => b.text));
    assert.ok(spoken.lasted > 2.8 && spoken.lasted < 3.8, `${spoken.lasted}`);
  } finally {
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
    Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance');
  }
});
