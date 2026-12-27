/**
 * A shorthand for directing by hand.
 *
 *   ¡Abuelo! // close iris push-in; iris recoil afraid; fx darkness borron
 *
 * `iris: …` is spoken, `iris~ …` is thought, anything else is narrated. After
 * `//` come the camera, whoever acts and the effects, in any order. It ends up
 * in exactly the same form as the answer of a model.
 */
import { EMOTIONS, FX, HELD, MARKS, MOVES, POSES, SceneDirection, SHOTS, type ArtId, type Cue, type Line } from '@nv/core';

export interface SceneScript {
  title: string;
  place: string;
  time: string;
  weather?: string[];
  mood: string;
  register?: string;
  art?: ArtId;
  /** `iris left stand happy lantern` */
  cast?: string[];
  /** `treasure back-left` */
  props?: string[];
  lines: string[];
}

const has = (catalog: object, word: string): boolean => Object.hasOwn(catalog, word);

function actor(words: string[]): Record<string, string> {
  const entry: Record<string, string> = { who: words[0] };
  for (const word of words.slice(1)) {
    if (has(MARKS, word)) entry.at = word;
    else if (has(POSES, word)) entry.pose = word;
    else if (has(EMOTIONS, word)) entry.feel = word;
    else if (has(HELD, word)) entry.held = word;
    else throw new Error(`«${word}» no es una marca, una pose, una emoción ni un objeto`);
  }
  return entry;
}

function cueOf(notes: string, line: number): Partial<Record<keyof Cue, unknown>> {
  const cue: { line: number; shot?: string; on?: string; move?: string; fx?: string; acts: unknown[] } = { line, acts: [] };
  for (const note of notes.split(';')) {
    const words = note.trim().split(/\s+/);
    if (has(SHOTS, words[0]) || has(MOVES, words[0])) {
      for (const word of words) {
        if (has(SHOTS, word)) cue.shot = word;
        else if (has(MOVES, word)) cue.move = word;
        else cue.on = word;
      }
    } else if (words[0] === 'fx') {
      if (!has(FX, words[1])) throw new Error(`«${words[1]}» no es un efecto`);
      cue.fx = words[1];
      cue.on ??= words[2];
    } else cue.acts.push(actor(words));
  }
  return cue;
}

export function readScript(scenes: readonly SceneScript[]): { lines: Line[]; notes: SceneDirection[]; arts: (ArtId | undefined)[] } {
  const lines: Line[] = [];
  const notes = scenes.map(scene => {
    const from = lines.length;
    const voices: unknown[] = [];
    const cues: unknown[] = [];
    for (const row of scene.lines) {
      const [spoken, directions] = row.split(/\s+\/\/\s+/);
      const said = /^([a-z0-9-]+)([:~])\s+(.+)$/s.exec(spoken);
      if (said) voices.push({ line: lines.length, who: said[1] });
      if (directions) cues.push(cueOf(directions, lines.length));
      lines.push({ kind: said ? (said[2] === ':' ? 'd' : 't') : 'n', text: said ? said[3] : spoken });
    }
    return SceneDirection.parse({
      from, voices, cues,
      title: scene.title, place: scene.place, time: scene.time, weather: scene.weather ?? [], mood: scene.mood, register: scene.register ?? 'now',
      cast: (scene.cast ?? []).map(entry => actor(entry.split(/\s+/))),
      props: (scene.props ?? []).map(entry => ({ item: entry.split(/\s+/)[0], at: entry.split(/\s+/)[1] })),
    });
  });
  return { lines, notes, arts: scenes.map(scene => scene.art) };
}
