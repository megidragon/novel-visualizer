import type { Scene, ShotId } from '@nv/core';

/** How well each shot works as a small picture, without its text. */
const WORTH: Partial<Record<ShotId, number>> = { 'two-shot': 6, full: 5, medium: 5, 'low-angle': 4, wide: 4, behind: 4, 'over-shoulder': 4, 'high-angle': 3, dutch: 3, close: 3, profile: 3, 'top-down': 2, 'extreme-close': 1, detail: 0 };

/** The line of a scene that tells most in one picture. */
export function telling(scene: Scene): number {
  let best = 0, most = -1;
  scene.beats.forEach((beat, i) => {
    const score = (beat.shot === 'establishing' ? (scene.cast.length ? 1.5 : 6) : WORTH[beat.shot] ?? 2) + (beat.fx && beat.fx.kind !== 'darkness' && beat.fx.kind !== 'flash' && beat.shot !== 'detail' ? 2 : 0);
    if (score > most) { most = score; best = i; }
  });
  return best;
}
