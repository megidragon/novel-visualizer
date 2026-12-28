/**
 * The two stages of the app: one plays live wherever it is needed, and the
 * other paints pictures (portraits, storyboards, covers) out of sight.
 */
import { needsOf, type ArtId, type Beat, type Bible, type Scene } from '@nv/core';
import type { Stage } from '@nv/stage';
import { useEffect, useRef, useState, type RefObject } from 'react';

const load = (): Promise<typeof import('@nv/stage')> => import('@nv/stage');

class Live {
  stage: Stage | null = null;
  private opening: Promise<Stage> | null = null;
  private slot: HTMLElement | null = null;
  private observer: ResizeObserver | null = null;
  private bible: Bible | null = null;

  /** Builds the stage once. It lasts as long as the page: starting over would compile every shader again. */
  open(): Promise<Stage> {
    this.opening ??= load().then(({ Stage }) => {
      const canvas = document.createElement('canvas');
      canvas.className = 'stage';
      this.stage = new Stage(canvas);
      return this.stage;
    });
    return this.opening;
  }

  setBook(bible: Bible): void {
    if (this.bible === bible) return;
    this.bible = bible;
    this.stage?.setBook(bible);
  }

  mount(slot: HTMLElement): void {
    const { stage } = this;
    if (!stage) return;
    this.observer?.disconnect();
    this.slot = slot;
    slot.prepend(stage.canvas);
    const fit = (): void => stage.resize(slot.clientWidth, slot.clientHeight);
    fit();
    this.observer = new ResizeObserver(fit);
    this.observer.observe(slot);
    stage.start();
  }

  unmount(slot: HTMLElement): void {
    if (this.slot !== slot || !this.stage) return;
    this.observer?.disconnect();
    this.slot = null;
    this.stage.stop();
    this.stage.onFrame = null;
    this.stage.voice = null;
    this.stage.operator.release();
    this.stage.setArt(null);
    this.stage.canvas.remove();
  }
}

export const live = new Live();

/** Puts the live stage inside an element. `progress` goes from 0 to 1 while it gets ready. */
export function useStage(slot: RefObject<HTMLElement | null>, arts: readonly ArtId[], active = true): { stage: Stage | null; progress: number; failed: boolean } {
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const wanted = useRef(arts);
  wanted.current = arts;
  useEffect(() => {
    const element = slot.current;
    if (!active || !element) return;
    let here = true;
    live.open().then(async stage => {
      await stage.prepare(wanted.current, (done, total) => here && setProgress(done / Math.max(1, total)));
      if (!here) return;
      live.mount(element);
      setStage(stage);
    }).catch((error: unknown) => {
      console.error(error);
      if (here) setFailed(true);
    });
    return () => {
      here = false;
      setStage(null);
      live.unmount(element);
    };
  }, [slot, active]);
  return { stage, progress, failed };
}

/* ------------------------------------------------------------------ */
/* Pictures                                                             */
/* ------------------------------------------------------------------ */

/** Change it when the engine draws differently, so that old pictures are painted again. */
const LOOK = 2;

export interface Picture {
  bible: Bible;
  scene: Scene;
  beat: number;
  art: ArtId;
  width: number;
  height: number;
}

interface Order {
  key: string;
  picture: Picture;
  /** It can wait until nobody asks for anything else. */
  late: boolean;
  done: (url: string | null) => void;
}

/** Browsers only offer their own digests to safe addresses, and a phone at home reaches this computer through one that is not. */
function digest(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [a, b].map(half => (half >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Only what can be seen in the picture takes part in its name. */
function nameOf({ bible, scene, beat, art, width, height }: Picture): string {
  const seen = ({ text: _text, line: _line, hold: _hold, auto: _auto, ...rest }: Beat): Omit<Beat, 'text' | 'line' | 'hold' | 'auto'> => rest, now = seen(scene.beats[beat]);
  const before = scene.beats.slice(0, beat).map(b => ({ ...seen(b), take: undefined }));
  // A chair is there before anybody sits on it.
  const marks = [...new Set(scene.beats.slice(beat + 1).flatMap(b => b.acts.flatMap(a => a.at ?? [])))].sort();
  return digest(JSON.stringify([LOOK, ...needsOf(scene, bible), now.take === undefined ? [scene.id, beat] : [], scene.time, scene.weather, scene.mood, scene.cast, scene.props, before, now, marks, art, width, height, devicePixelRatio]));
}

class Easel {
  private readonly known = new Map<string, string>();
  private orders: Order[] = [];
  private stage: Stage | null = null;
  private bible: Bible | null = null;
  private readonly ready = new Set<ArtId>();
  private working = false;
  private rest = 0;
  private readonly album = 'caches' in globalThis ? caches.open('nv-pictures').catch(() => null) : Promise.resolve(null);

  /** The address of a picture that has already been seen in this visit. */
  glance(picture: Picture): string | null {
    return this.known.size ? (this.known.get(nameOf(picture)) ?? null) : null;
  }

  /** The address of a picture, painting it if nobody has done it before. */
  async picture(picture: Picture, signal?: AbortSignal, late = false): Promise<string | null> {
    const key = nameOf(picture), known = this.known.get(key);
    if (known) return known;
    const saved = await (await this.album)?.match(`/pictures/${key}`);
    if (saved) return this.remember(key, await saved.blob());
    if (signal?.aborted) return null;
    return new Promise(resolve => {
      const order: Order = { key, picture, late, done: resolve };
      this.orders.push(order);
      signal?.addEventListener('abort', () => {
        this.orders = this.orders.filter(o => o !== order);
        resolve(null);
      });
      void this.work();
    });
  }

  private next(): Order | undefined {
    const first = this.orders.findIndex(o => !o.late);
    return this.orders.splice(Math.max(0, first), 1)[0];
  }

  private remember(key: string, blob: Blob): string {
    const url = this.known.get(key) ?? URL.createObjectURL(blob);
    this.known.set(key, url);
    return url;
  }

  private async work(): Promise<void> {
    if (this.working) return;
    this.working = true;
    clearTimeout(this.rest);
    try {
      this.stage ??= new (await load()).Stage(document.createElement('canvas'), { density: 1.5, adapt: false });
      for (let order = this.next(); order; order = this.next()) {
        const { key, picture, done } = order, known = this.known.get(key);
        if (known) { done(known); continue; }
        try {
          const blob = await this.paint(this.stage, picture);
          done(blob && this.remember(key, blob));
          if (blob) void this.album.then(album => album?.put(`/pictures/${key}`, new Response(blob))).catch(() => undefined);
        } catch (error) {
          console.error(error);
          done(null);
        }
        live.stage?.excuse();
        // The page breathes between pictures.
        await new Promise(resolve => setTimeout(resolve, 12));
      }
    } catch (error) {
      console.error(error);
      for (const order of this.orders.splice(0)) order.done(null);
    } finally {
      this.working = false;
      this.rest = window.setTimeout(() => this.close(), 45_000);
    }
  }

  private async paint(stage: Stage, { bible, scene, beat, art, width, height }: Picture): Promise<Blob | null> {
    if (!this.ready.has(art)) {
      await stage.prepare([art]);
      this.ready.add(art);
    }
    if (this.bible !== bible) {
      this.bible = bible;
      stage.setBook(bible);
    }
    stage.setArt(art);
    const canvas = stage.still(scene, beat, width, height);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
  }

  /** A second stage takes a good piece of the graphics memory; it goes away when nobody needs it. */
  private close(): void {
    this.stage?.dispose();
    this.stage?.renderer.forceContextLoss();
    this.stage = null;
    this.bible = null;
    this.ready.clear();
  }
}

export const easel = new Easel();
