/**
 * Puts back in order the notes of a director who got lost in the numbers.
 *
 * The commonest slip, above all in small models: the story leaves the cave for a legend and comes back to it, and what
 * happens on the way back is written in the first scene of the cave, as if it were still open. Taken literally, all of
 * that would be drawn inside the legend. What they meant is clear, so the scene of the return is made here.
 */
import type { CastEntry, Line, SceneDirection } from './schema.ts';

const linesOf = (note: SceneDirection): number[] => [...note.voices, ...note.cues].map(item => item.line);
const alike = (a: SceneDirection, b: SceneDirection): boolean => a.place === b.place && a.register === b.register && a.time === b.time;

/** How everyone was left by what happened in a scene before a line. */
function castAt(note: SceneDirection, line: number): CastEntry[] {
  const cast = new Map(note.cast.map(entry => [entry.who, { ...entry }]));
  for (const cue of [...note.cues].sort((a, b) => a.line - b.line)) {
    if (cue.line >= line) break;
    for (const act of cue.acts) {
      const entry = cast.get(act.who);
      if (entry) Object.assign(entry, Object.fromEntries(Object.entries(act).filter(([, value]) => value !== undefined)));
    }
  }
  return [...cast.values()];
}

/** The scenes in order, each one with its own voices and cues, and none of those that belong to another. `end` is the first line that is not theirs. */
export function untangle(lines: readonly Line[], notes: readonly SceneDirection[], start: number, end: number): SceneDirection[] {
  const scenes = notes
    .filter(note => note.from < end)
    .map(note => ({ ...note, from: Math.max(start, note.from) }))
    .sort((a, b) => a.from - b.from);
  if (!scenes.length) return [];
  scenes[0].from = start;
  // Two that start in the same line are one that was written twice, or the first one is empty.
  for (let i = scenes.length - 2; i >= 0; i--) {
    const [one, two] = [scenes[i], scenes[i + 1]];
    if (one.from !== two.from) continue;
    const kept = alike(one, two) || !linesOf(two).length ? one : two, other = kept === one ? two : one;
    scenes.splice(i, 2, { ...kept, voices: [...kept.voices, ...other.voices], cues: alike(one, two) ? [...kept.cues, ...other.cues] : kept.cues });
  }

  const until = (i: number): number => scenes[i + 1]?.from ?? end;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    for (let j = i + 1; j < scenes.length; j++) {
      const other = scenes[j], strays = linesOf(scene).filter(line => line >= other.from && line < until(j));
      const last = Math.max(other.from, ...linesOf(other).filter(line => line < until(j)));
      // One could be a wrong number, and among those of the other scene they are only the same thing said twice.
      if (alike(scene, other) || new Set(strays).size < 2 || strays.some(line => line <= last)) continue;
      let from = Math.min(...strays);
      // A paragraph is not cut in two.
      while (from - 1 > last && lines[from]?.same) from--;
      scenes.splice(j + 1, 0, { ...scene, from, cast: castAt(scene, other.from) });
    }
  }

  // Whoever speaks in a line is the same, whatever the scene it was written in. The scene of the line knows best.
  const said = scenes.flatMap(scene => scene.voices);
  return scenes.map((scene, i) => {
    const here = (line: number): boolean => line >= scene.from && line < until(i), own = scene.voices.filter(voice => here(voice.line)), known = new Set(own.map(voice => voice.line));
    const others = said.filter(voice => here(voice.line) && !known.has(voice.line) && known.add(voice.line));
    return { ...scene, voices: [...own, ...others], cues: scene.cues.filter(cue => here(cue.line)) };
  });
}
