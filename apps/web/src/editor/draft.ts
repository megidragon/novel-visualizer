/**
 * The chapter that is on the table: every change, how to go back, and keeping it without anyone having to ask.
 *
 * Whoever edits never waits for the server. What they do is kept a moment after they do it, and if that cannot be
 * done it is tried again until it can. The server only refuses when the chapter is no longer what they started from.
 */
import { fingerprint, reframe, spoken, steady, type Bible, type ChapterContent, type Line, type Scene, type SceneAudio } from '@nv/core';
import { Refused, Unreachable } from '../api.ts';

/**
 * `waiting`: there is something to keep. `offline`: it could not be done and it is being tried again. `busy`: an AI is
 * directing the chapter. `changed`: somebody has changed it somewhere else, and one of the two has to go.
 */
export type Saving = 'saved' | 'waiting' | 'saving' | 'offline' | 'busy' | 'changed';

export interface DraftState {
  scenes: readonly Scene[];
  /** The line that is being edited, by its number in the chapter, and the other end of what is selected. */
  cursor: number;
  anchor: number;
  saving: Saving;
  undo: boolean;
  redo: boolean;
}

interface Past { scenes: readonly Scene[]; cursor: number }

export interface DraftOptions {
  content: ChapterContent;
  bible: () => Bible;
  /** `take`: which of the ways in which the chapter has been directed is the one on the table. */
  save: (scenes: readonly Scene[], base: string | null, take: number) => Promise<ChapterContent>;
  load: (take: number) => Promise<ChapterContent>;
  /** Milliseconds without changes before they are kept. */
  patience?: number;
}

export interface EditOptions {
  /** Changes in a row with the same name are undone together. */
  as?: string;
  /** The line to go to. */
  cursor?: number;
}

const MOST_STEPS = 300;
/** A pause longer than this starts another step to undo, although the name is the same. */
const SAME = 2500;

const silent = (scenes: readonly Scene[]): Scene[] => scenes.map(({ audio: _, ...scene }) => scene);
const words = new WeakMap<Scene, string>();
/** Asked for at every change, of every scene. */
const saidIn = (scene: Scene): string => {
  const known = words.get(scene) ?? spoken(scene);
  words.set(scene, known);
  return known;
};
const voicesOf = (scenes: readonly Scene[]): Map<string, SceneAudio> => new Map(scenes.flatMap(s => (s.audio ? [[saidIn(s), s.audio] as const] : [])));

/** Where a line is: its scene and its place in it. The nearest one before it when it is no longer there. */
export function find(scenes: readonly Scene[], line: number): { s: number; i: number } {
  const s = Math.max(0, scenes.findLastIndex(({ beats }) => beats[0].line <= line));
  return { s, i: Math.max(0, scenes[s]?.beats.findLastIndex(b => b.line <= line) ?? 0) };
}

export class Draft {
  state: DraftState;
  readonly lines: readonly Line[];
  /** The last edition of the chapter that is known here. */
  edition: number;
  /** The take that is being changed. The others are not touched. */
  take: number;
  private readonly options: DraftOptions;
  private readonly listeners = new Set<() => void>();
  private past: Past[] = [];
  private future: Past[] = [];
  private last = { name: '', at: 0 };
  /** What the server has: its fingerprint, and what was here when it was sent. */
  private base: string;
  private kept: readonly Scene[];
  private voices: Map<string, SceneAudio>;
  private readonly voiced = new WeakMap<Scene, Scene>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private work: Promise<void> | null = null;
  private failures = 0;
  private stale = false;

  constructor(options: DraftOptions) {
    const { lines, scenes, edition, take } = options.content;
    this.options = options;
    this.lines = lines;
    this.edition = edition;
    this.take = take;
    this.base = fingerprint(scenes);
    this.voices = voicesOf(scenes);
    // Cutting a scene must not turn the cameras of the ones that follow. This is not a change that anyone has made.
    this.kept = steady(silent(scenes));
    const first = this.kept[0]?.beats[0].line ?? 0;
    this.state = { scenes: this.kept, cursor: first, anchor: first, saving: 'saved', undo: false, redo: false };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): DraftState => this.state;

  private set(change: Partial<DraftState>): void {
    this.state = { ...this.state, ...change, undo: this.past.length > 0, redo: this.future.length > 0 };
    for (const listener of this.listeners) listener();
  }

  /** There is something that only exists in this window. */
  get unsaved(): boolean {
    return this.state.scenes !== this.kept;
  }

  /** A scene with its recording, if it still says what it says. */
  heard(scene: Scene): Scene {
    const audio = this.voices.get(saidIn(scene)), known = this.voiced.get(scene);
    // Saving must not interrupt whoever is speaking.
    if (known && known.audio?.file === audio?.file) return known;
    const made = audio ? { ...scene, audio } : scene;
    this.voiced.set(scene, made);
    return made;
  }

  /** Goes to a line; `far` keeps the other end of the selection where it was. */
  go(cursor: number, far = false): void {
    if (cursor === this.state.cursor && (far || cursor === this.state.anchor)) return;
    this.last.name = '';
    this.set({ cursor, anchor: far ? this.state.anchor : cursor });
  }

  /** Changes the scenes. Nothing happens when they are left as they were; the cameras that nobody has chosen follow the change. */
  edit(change: (scenes: readonly Scene[]) => readonly Scene[] | null, { as = '', cursor }: EditOptions = {}): boolean {
    const { scenes, cursor: at } = this.state, made = change(scenes);
    if (!made) return false;
    const bible = this.options.bible(), next = made.map(scene => (scenes.includes(scene) ? scene : reframe(scene, bible)));
    if (next.length === scenes.length && next.every((s, i) => s === scenes[i])) return false;
    const now = Date.now();
    if (!as || as !== this.last.name || now - this.last.at > SAME) this.past = [...this.past.slice(1 - MOST_STEPS), { scenes, cursor: at }];
    this.last = { name: as, at: now };
    this.future = [];
    this.put(next, cursor ?? at);
    return true;
  }

  undo(): void {
    this.turn(this.past, this.future);
  }
  redo(): void {
    this.turn(this.future, this.past);
  }
  private turn(from: Past[], to: Past[]): void {
    const back = from.pop();
    if (!back) return;
    to.push({ scenes: this.state.scenes, cursor: this.state.cursor });
    this.last.name = '';
    this.put(back.scenes, back.cursor);
  }

  private put(scenes: readonly Scene[], wanted: number): void {
    const { s, i } = find(scenes, wanted), cursor = scenes[s].beats[i].line, { saving } = this.state;
    this.set({ scenes, cursor, anchor: cursor, saving: saving === 'saved' ? 'waiting' : saving });
    if (saving !== 'changed' && saving !== 'busy') this.later(this.options.patience ?? 900);
  }

  private later(wait: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  /** Keeps what there is to keep, now. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    while (this.work) await this.work;
    if (!this.unsaved || this.state.saving === 'changed') return;
    await (this.work = this.send(this.base).finally(() => { this.work = null; }));
  }

  private async send(base: string | null): Promise<void> {
    const { scenes } = this.state;
    this.set({ saving: 'saving' });
    try {
      const content = await this.options.save(scenes, base, this.take);
      this.failures = 0;
      this.learn(content);
      this.kept = scenes;
      const { unsaved } = this;
      this.set({ saving: unsaved ? 'waiting' : 'saved' });
      if (unsaved) this.later(this.options.patience ?? 900);
      if (this.stale) void this.hear(Infinity);
    } catch (error) {
      if (error instanceof Refused) return this.set({ saving: error.why });
      this.failures++;
      this.set({ saving: 'offline' });
      // What the server does not understand today it will not understand in a minute, but the next change may be another story.
      this.later(error instanceof Unreachable ? Math.min(15_000, 1500 * this.failures) : 20_000);
    }
  }

  private learn({ scenes, edition, take }: ChapterContent): void {
    this.edition = Math.max(this.edition, edition);
    this.take = take;
    this.base = fingerprint(scenes);
    this.voices = voicesOf(scenes);
  }

  /** The chapter has another edition: new voices, or something that was done somewhere else. */
  async hear(edition: number): Promise<void> {
    if (edition <= this.edition) return;
    if (this.work) return void (this.stale = true);
    this.stale = false;
    const content = await this.options.load(this.take).catch(() => null);
    if (!content || !content.scenes.length || content.edition < this.edition) return;
    // Something was sent in the meantime, and its answer is newer than this.
    if (this.work) return void (this.stale = true);
    // When someone has thrown this take away, what comes is another one.
    const same = content.take === this.take && fingerprint(content.scenes) === this.base;
    if (same) {
      this.learn(content);
      // They were waiting for an AI that has changed its mind.
      if (this.state.saving === 'busy') this.later(0);
      this.set({ saving: this.unsaved ? 'waiting' : 'saved' });
    } else if (this.unsaved) this.set({ saving: 'changed' });
    else this.replace(content);
  }

  /** Two people, or two windows: `mine` stays and what they did goes, or the other way round. Whoever regrets giving up theirs can undo it. */
  async settle(which: 'mine' | 'theirs'): Promise<void> {
    if (which === 'mine') return void (await (this.work = this.send(null).finally(() => { this.work = null; })));
    const content = await this.options.load(this.take);
    if (content.scenes.length) this.replace(content, this.step());
  }

  /** Whoever edits has asked the server to start over, which is another take. What there was can still be brought back. */
  restart(content: ChapterContent): void {
    this.replace(content, this.step(), content.scenes[0].beats[0].line);
  }

  /** What there is now, on top of everything that can be undone. */
  private step(): Past[] {
    return [...this.past.slice(1 - MOST_STEPS), { scenes: this.state.scenes, cursor: this.state.cursor }];
  }

  /** What the server says, instead of what there was. Without a `past`, nobody here can undo what others did. */
  private replace(content: ChapterContent, past: Past[] = [], near = this.state.cursor): void {
    clearTimeout(this.timer);
    this.learn(content);
    const scenes = steady(silent(content.scenes)), { s, i } = find(scenes, near), cursor = scenes[s].beats[i].line;
    this.kept = scenes;
    this.past = past;
    this.future = [];
    this.last.name = '';
    this.set({ scenes, cursor, anchor: cursor, saving: 'saved' });
  }

  close(): void {
    clearTimeout(this.timer);
  }
}
