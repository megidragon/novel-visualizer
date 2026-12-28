/** What can be done from anywhere in the editor, and what each part of it is showing. */
import { amend, automate, cut, divide, give, join, omit, silence, unite, type Beat, type Bible, type BookInfo, type Line, type Scene } from '@nv/core';
import { createContext, useContext } from 'react';
import { create } from 'zustand';
import type { Show } from '../player/show.ts';
import { say } from '../store.ts';
import { find, type Draft, type EditOptions } from './draft.ts';
import { guesses } from './words.ts';

/* What is being looked at. */

export type Tab = 'script' | 'line' | 'scene';
/** What is being chosen, one thing at a time, in the place of the form it belongs to. */
export type Choosing =
  | { what: 'at' | 'pose' | 'feel' | 'held'; who: string }
  | { what: 'speaker' | 'person' | 'shot' | 'subject' | 'partner' | 'move' | 'effect' | 'effect-on' | 'place' | 'time' | 'weather' | 'mood' | 'art' | 'thing' | 'troubles' }
  | { what: 'thing-at'; item: string };
/** A window over everything else. `then`: what the new one was wanted for. */
export type Sheet =
  | { kind: 'characters' | 'places' | 'builds'; id: string | null; name?: string; then?: (made: { id: string; name: string }) => void }
  | { kind: 'help' };

interface Table {
  /** Only narrow windows have to choose between the script and the rest. */
  tab: Tab;
  choosing: Choosing | null;
  sheet: Sheet | null;
  /** The person whose card is open. Undefined: whoever speaks. */
  who: string | null | undefined;
  /** What is set at the first line of a scene is how it opens, instead of something that happens in it. */
  opening: boolean;
  /** The objects and buildings of the place that is on the stage. */
  things: readonly string[];
  /** Whoever plays what is being made. Nothing until there is a stage. */
  show: Show | null;
}
const EMPTY: Table = { tab: 'script', choosing: null, sheet: null, who: undefined, opening: true, things: [], show: null };

export const useTable = create<Table>(() => EMPTY);
/** For another chapter. What is on the stage is not on the table. */
export const clearTable = (): void => useTable.setState(({ show, things }) => ({ ...EMPTY, show, things }));
export const choose = (choosing: Choosing | null): void => useTable.setState({ choosing });
export const openSheet = (sheet: Sheet | null): void => useTable.setState({ sheet });

/* What can be done. */

export interface Picked { s: number; which: number[] }

/** The lines between two ends, scene by scene. */
export function pickedIn(scenes: readonly Scene[], a: number, b: number): Picked[] {
  const from = Math.min(a, b), to = Math.max(a, b);
  return scenes.flatMap(({ beats }, s) => {
    const which = beats.flatMap(({ line }, i) => (line >= from && line <= to ? [i] : []));
    return which.length ? [{ s, which }] : [];
  });
}

export class Desk {
  readonly draft: Draft;
  private readonly book: () => Bible;
  constructor(draft: Draft, bible: () => Bible) {
    this.draft = draft;
    this.book = bible;
  }

  get bible(): Bible {
    return this.book();
  }

  get now(): { scenes: readonly Scene[]; s: number; i: number; scene: Scene; beat: Beat } {
    const { scenes, cursor } = this.draft.state, { s, i } = find(scenes, cursor), scene = scenes[s];
    return { scenes, s, i, scene, beat: scene.beats[i] };
  }

  get picked(): Picked[] {
    const { scenes, cursor, anchor } = this.draft.state;
    return pickedIn(scenes, cursor, anchor);
  }

  /** Changes the scene of the line at hand. */
  scene(change: (scene: Scene, i: number) => Scene | null, options?: EditOptions): boolean {
    const { s, i } = this.now;
    return this.draft.edit(all => {
      const next = change(all[s], i);
      return next && (next === all[s] ? all : all.with(s, next));
    }, options);
  }

  /** Changes all the lines that are picked. */
  lines(change: (scene: Scene, which: number[]) => Scene, options?: EditOptions): boolean {
    const { picked } = this;
    return this.draft.edit(all => picked.reduce<readonly Scene[]>((now, { s, which }) => now.with(s, change(now[s], which)), all), options);
  }

  /** Another scene starts at a line. It is called like the place where it happens until somebody gives it a name. */
  cut(line = this.draft.state.cursor): void {
    const { s, i } = find(this.draft.state.scenes, line);
    this.draft.edit(all => {
      const made = cut(all, s, i), after = made[s + 1];
      return made.length === all.length ? all : made.with(s + 1, { ...after, title: this.placeName(after.place) });
    }, { cursor: line });
    // What a new scene needs first is to know where it happens.
    useTable.setState({ tab: 'scene', choosing: null });
  }

  placeName(id: string): string {
    return this.book().places.find(p => p.id === id)?.name ?? '';
  }

  /** The lines that are picked, as a scene of their own. */
  apart(): void {
    const { picked: [{ s, which }], draft: { state: { scenes } } } = this, { beats } = scenes[s], end = beats[which[which.length - 1] + 1]?.line, start = beats[which[0]].line;
    this.draft.edit(all => {
      const name = (made: readonly Scene[], k: number): readonly Scene[] => made.with(k, { ...made[k], title: this.placeName(made[k].place) });
      const after = end === undefined ? all : name(cut(all, s, which[which.length - 1] + 1), s + 1);
      return which[0] > 0 ? name(cut(after, s, which[0]), s + 1) : after;
    }, { cursor: start });
  }

  /** A scene and the one that follows in a single one. */
  join(s: number): void {
    const done = this.draft.edit(all => join(all, s, this.book()));
    if (!done) say('Juntas tendrían más de ocho personajes. Quita a alguno de las dos escenas y vuelve a probar.');
  }

  /** The line at hand in two: where `at` says, or by the middle. */
  divide(at?: number): void {
    const { s, i } = this.now;
    if (!this.draft.edit(all => divide(all, s, i, at))) say('Esta línea es demasiado corta para dividirla.');
  }

  /** A moment without words after the line at hand. */
  silence(): void {
    const { s, i, beat } = this.now, before = this.draft.state.scenes[s].beats[i + 1]?.line;
    this.draft.edit(all => silence(all, s, i));
    const made = this.draft.state.scenes[s].beats[i + 1];
    if (made && made.line !== before && made.line > beat.line) this.draft.go(made.line);
  }

  /** The line at hand together with its next piece. */
  unite(i = this.now.i): void {
    const { s } = this.now;
    this.draft.edit(all => all.with(s, unite(all[s], i, this.book())));
  }

  /** The lines that are picked are left out of the show. Their text stays in the script, to bring them back. */
  omit(): void {
    const { picked } = this, { scenes, cursor, anchor } = this.draft.state, last = Math.max(cursor, anchor), next = scenes.flatMap(s => s.beats).find(b => b.line > last)?.line;
    const done = this.draft.edit(all => picked.toReversed().reduce<readonly Scene[] | null>((now, { s, which }) => now && omit(now, s, which, this.book()), all), { cursor: next });
    if (!done) say('Tiene que quedar alguna línea: un capítulo no puede estar vacío.');
  }

  /** The cameras of the lines that are picked go back to the application, or stay as they are and become of whoever edits. */
  camera(auto: boolean): void {
    this.lines((scene, which) => (auto ? automate(scene, which) : which.reduce((now, k) => amend(now, [k], { shot: now.beats[k].shot }), scene)));
  }

  /** The dialogues without a name get the one that the text gives to understand: those of this scene, or all. Whoever was missing comes in with the first thing they say. */
  recognize(everywhere = false): void {
    const { scenes, s } = this.now, bible = this.book(), found = scenes.map((scene, k) => (everywhere || k === s ? guesses(scene, this.draft.lines, bible) : null)), count = found.reduce((sum, some) => sum + (some?.size ?? 0), 0);
    if (!count) return say('El texto no da a entender quién habla. Elige tú a alguien en una línea, y el resto se podrá repartir por turnos.');
    this.draft.edit(all => all.map((scene, k) => [...(found[k] ?? [])].reduce((now, [i, who]) => give(now, [i], who), scene)));
    say(count === 1 ? 'El diálogo que faltaba ya tiene nombre.' : `${count} diálogos ya tienen nombre, por lo que dice el texto y por turnos. Repásalos.`);
  }

  /** Goes some lines up or down. `far` picks all those in between. */
  step(by: number, far = false): void {
    const { scenes, beat } = this.now, all = scenes.flatMap(s => s.beats.map(b => b.line)), at = all.indexOf(beat.line);
    this.draft.go(all[Math.max(0, Math.min(all.length - 1, at + by))], far);
  }

  /** Goes to the first line of a scene. */
  stepScene(by: number): void {
    const { scenes, s, i } = this.now, to = by < 0 && i > 0 ? s : Math.max(0, Math.min(scenes.length - 1, s + by));
    this.draft.go(scenes[to].beats[0].line);
  }
}

/* What all of that is about. */

export interface Now {
  book: BookInfo;
  bible: Bible;
  chapter: number;
  /** The text of the book. */
  lines: readonly Line[];
  scenes: readonly Scene[];
  s: number;
  i: number;
  scene: Scene;
  beat: Beat;
  picked: Picked[];
  /** How many lines are picked. */
  many: number;
  /** What is set now is how the scene opens. */
  opening: boolean;
}

export const DeskContext = createContext<Desk | null>(null);
export const NowContext = createContext<Now | null>(null);
export const useDesk = (): Desk => useContext(DeskContext)!;
export const useNow = (): Now => useContext(NowContext)!;
