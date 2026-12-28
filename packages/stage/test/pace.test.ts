import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../src/play/pace.ts';

/** Plays for a while on a computer where a frame takes as long as `cost` says. */
function run(pace: Pace, seconds: number, cost: (quality: number, frame: number) => number): void {
  for (let t = 0, i = 0; t < seconds; i++) {
    const lap = cost(pace.quality, i);
    pace.lap(lap);
    t += lap;
  }
}

test('a fast computer keeps every pixel, even if building a scene takes long', () => {
  const pace = new Pace();
  run(pace, 60, (_q, i) => (i % 400 === 0 ? 0.7 : i % 400 === 1 ? 0.2 : 1 / 60));
  assert.equal(pace.quality, 1);
});

test('a slow one gives up pixels until it moves', () => {
  const pace = new Pace();
  run(pace, 20, q => Math.max(1 / 60, 0.045 * q * q));
  assert.ok(pace.quality < 0.9 && pace.quality >= 0.5, `${pace.quality}`);
  assert.ok(0.045 * pace.quality ** 2 <= 1 / 38);
});

test('a very slow one goes straight to the lightest picture', () => {
  const pace = new Pace();
  run(pace, 3, q => 0.3 * q * q);
  assert.equal(pace.quality, 0.5);
});

test('fewer pixels are not kept when they do not help', () => {
  const pace = new Pace();
  run(pace, 12, () => 1 / 30);
  assert.equal(pace.quality, 1);
});

test('whoever was only busy for a while gets every pixel back', () => {
  const pace = new Pace();
  run(pace, 6, q => 0.09 * q * q);
  assert.ok(pace.quality < 1);
  run(pace, 20, () => 1 / 60);
  assert.equal(pace.quality, 1);
});

test('what turned out to be too many pixels is tried less and less', () => {
  const pace = new Pace(), seen: number[] = [];
  run(pace, 900, q => { if (seen.at(-1) !== q) seen.push(q); return Math.max(1 / 60, 0.045 * q * q); });
  assert.ok(seen.length < 16, seen.join(' '));
  assert.ok(0.045 * pace.quality ** 2 <= 1 / 38);
});

test('what the page was doing meanwhile does not count', () => {
  const pace = new Pace();
  // Painting pictures in between, one after another.
  for (let i = 0; i < 90; i++) { run(pace, 0.18, () => 0.09); pace.excuse(); }
  assert.equal(pace.quality, 1);
  run(pace, 20, () => 1 / 60);
  assert.equal(pace.quality, 1);
});

test('nor does time spent in another tab', () => {
  const pace = new Pace();
  run(pace, 200, (_q, i) => (i % 5 === 0 ? 8 : 1 / 60));
  assert.equal(pace.quality, 1);
});
