/** The words on the picture: balloons that point at whoever speaks, thoughts and captions. */
import type { Beat, Bible, Scene } from '@nv/core';
import type { Located, Stage } from '@nv/stage';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Frame } from '../look/Panel.tsx';
import type { Tail } from '../look/outline.ts';
import type { Box, Skin } from '../look/skins.ts';

interface Head { x: number; y: number; size: number }
interface Placed { x: number; y: number; tail: Tail | null; /** It stands on the controls, and goes where they go. */ low: boolean }

const LOUD = new Set(['furious', 'angry', 'afraid', 'surprised']);

/** A line that is shouted gets a balloon that shouts. */
function boxFor(skin: Skin, beat: Beat, feeling: string | undefined): Box {
  if (beat.kind === 't') return skin.thought;
  if (beat.kind !== 'd') return skin.narration;
  const loud = /[!¡]/.test(beat.text) && beat.text.length < 70 && (LOUD.has(feeling ?? '') || /\p{Lu}{4,}/u.test(beat.text));
  return loud && skin.shout ? { ...skin.speech, ...skin.shout } : skin.speech;
}

function letters(effect: string | undefined): { className: string; style: CSSProperties } {
  const [kind = '', color = ''] = effect?.split(' ') ?? [];
  return { className: kind ? `letters-${kind}` : '', style: color ? ({ '--letters': color } as CSSProperties) : {} };
}

const heads = (stage: Stage, scene: Scene, width: number, height: number): Map<string, Head> => {
  const found = new Map<string, Head>();
  for (const { who } of scene.cast) {
    const at: Located | null = stage.locate(who);
    if (at?.visible) found.set(who, { x: at.x * width, y: at.y * height, size: Math.max(12, (at.y - at.top) * height) });
  }
  return found;
};

/** Finds room for a balloon close to a head without covering any face. */
function settle(w: number, h: number, speaker: Head, others: Head[], width: number, height: number, floor: number): Placed {
  const margin = 18, reach = Math.min(speaker.size * 1.15, height * 0.4), lift = Math.max(26, speaker.size * 0.35);
  const inside = (x: number, y: number): [number, number] => [Math.max(margin, Math.min(width - w - margin, x)), Math.max(margin + 34, Math.min(floor - h, y))];
  const lean = speaker.x < width / 2 ? 0.3 : -0.3;
  const options: [number, number, number][] = [
    [speaker.x - w / 2 + w * lean, speaker.y - speaker.size - lift - h, 0],
    [speaker.x + reach + 34, speaker.y - h * 0.75, speaker.x < width * 0.56 ? 6 : 26],
    [speaker.x - reach - 34 - w, speaker.y - h * 0.75, speaker.x > width * 0.44 ? 6 : 26],
    [speaker.x - w / 2 + w * lean, floor - h, 30],
  ];
  let best: Placed | null = null, least = Infinity;
  for (const [i, [ox, oy, cost]] of options.entries()) {
    const [x, y] = inside(ox, oy);
    let bad = cost + (Math.abs(x - ox) + Math.abs(y - oy)) * 0.18;
    for (const head of [speaker, ...others]) {
      const nx = Math.max(x, Math.min(x + w, head.x)), ny = Math.max(y, Math.min(y + h, head.y)), gap = Math.hypot(nx - head.x, ny - head.y), need = head.size * (head === speaker ? 1 : 0.85);
      if (gap < need) bad += 40 + (1 - gap / need) * 140;
    }
    if (bad < least) { least = bad; best = { x, y, tail: null, low: i === 3 }; }
  }
  return best!;
}

/** The tail stops a little before the mouth. */
function tailTo(at: Placed, w: number, h: number, head: Head): Tail | null {
  const cx = at.x + w / 2, cy = at.y + h / 2, dx = head.x - cx, dy = head.y - cy, l = Math.hypot(dx, dy) || 1, short = Math.min(l * 0.5, head.size * 0.95 + 6);
  let x = head.x - (dx / l) * short, y = head.y - (dy / l) * short;
  // A tail longer than this looks like a leash.
  const nx = Math.max(at.x, Math.min(at.x + w, x)), ny = Math.max(at.y, Math.min(at.y + h, y)), far = Math.hypot(x - nx, y - ny), most = 84;
  if (far > most) { x = nx + ((x - nx) / far) * most; y = ny + ((y - ny) / far) * most; }
  if (far < 7) return null;
  return { x: x - at.x, y: y - at.y, width: Math.max(18, Math.min(30, h * 0.3)) };
}

export interface SpeechProps {
  stage: Stage;
  scene: Scene;
  beat: Beat;
  bible: Bible;
  skin: Skin;
  /** How feelings stand at this line, to know who is shouting. */
  feeling?: string;
  size: number;
  /** How much of the line has been said, 0..1. */
  said: () => number;
  width: number;
  height: number;
  /** Room taken by the controls at the bottom. */
  bottom: number;
}

export function Speech({ stage, scene, beat, bible, skin, feeling, size, said, width, height, bottom }: SpeechProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const box = boxFor(skin, beat, feeling), spoken = beat.kind === 'd' || (beat.kind === 't' && Boolean(beat.who));
  const speaker = beat.who ? bible.characters.find(c => c.id === beat.who) : undefined;
  const [place, setPlace] = useState<(Placed & { w: number; h: number; named: boolean }) | null>(null);
  const words = useMemo(() => beat.text.split(/(\s+)/), [beat.text]);
  const effect = letters(box.letters);
  const floor = height - bottom, ground = useRef(floor);
  ground.current = floor;
  // From its second picture on it glides when the controls push it.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 260);
    return () => clearTimeout(timer);
  }, []);

  // The letters of a style may arrive after the words that are written with them.
  const [again, setAgain] = useState(0), taken = useRef('');
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const watch = new ResizeObserver(() => { if (taken.current !== `${element.offsetWidth} ${element.offsetHeight}`) setAgain(n => n + 1); });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const w = element.offsetWidth, h = element.offsetHeight, everyone = heads(stage, scene, width, height), head = beat.who ? everyone.get(beat.who) : undefined;
    taken.current = `${w} ${h}`;
    if (spoken && head && box.shape !== 'none') {
      const others = [...everyone].filter(([id]) => id !== beat.who).map(([, other]) => other);
      const at = settle(w, h, head, others, width, height, ground.current);
      setPlace({ ...at, tail: tailTo(at, w, h, head), w, h, named: false });
    } else {
      const x = skin.align === 'left' && width > 900 && !spoken ? Math.max(28, width * 0.06) : (width - w) / 2;
      setPlace({ x, y: ground.current - h, tail: null, low: true, w, h, named: spoken && Boolean(speaker) });
    }
    // The camera has already cut to this line when it is written, so one look is enough.
  }, [stage, scene, beat, box.shape, spoken, width, height, size, skin, speaker, again]);

  // The controls come and go in the middle of a line: they push it, but it does not change sides.
  useLayoutEffect(() => {
    setPlace(old => {
      const y = !old ? 0 : old.low ? floor - old.h : Math.min(old.y, floor - old.h);
      return !old || y === old.y ? old : { ...old, y, tail: old.tail && { ...old.tail, y: old.tail.y + old.y - y } };
    });
  }, [floor]);

  // Words light up as they are said, and the tail follows the mouth.
  useLayoutEffect(() => {
    let frame = 0, shown = -1, turn = 0;
    const spans = [...(ref.current?.querySelectorAll<HTMLElement>('.word') ?? [])], lengths = spans.map(s => (s.textContent?.length ?? 0) + 1), total = lengths.reduce((a, b) => a + b, 0);
    const tick = (): void => {
      frame = requestAnimationFrame(tick);
      if (++turn % 6 === 0) setPlace(old => {
        const at = old?.tail && beat.who ? stage.locate(beat.who) : null;
        if (!old?.tail || !at?.visible) return old;
        const tail = tailTo(old, old.w, old.h, { x: at.x * width, y: at.y * height, size: Math.max(12, (at.y - at.top) * height) });
        return tail && Math.hypot(tail.x - old.tail.x, tail.y - old.tail.y) > 3 ? { ...old, tail } : old;
      });
      const goal = said() * (total + 4) + 1;
      let sum = 0, count = 0;
      while (count < spans.length && sum < goal) sum += lengths[count++];
      if (count === shown) return;
      shown = count;
      spans.forEach((s, i) => s.classList.toggle('said', i < count));
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [beat, said, stage, width, height]);

  const style = {
    ...effect.style,
    color: box.color, fontFamily: skin.text.family, fontWeight: skin.text.weight, fontSize: `calc(var(--speech) * ${(skin.text.size ?? 1) * size})`, lineHeight: skin.text.leading ?? 1.4, letterSpacing: skin.text.tracking,
    textAlign: spoken && box.shape !== 'none' ? 'center' : skin.align, padding: `${box.pad?.[0] ?? 0.72}em ${box.pad?.[1] ?? 1.15}em`,
    fontStyle: beat.kind === 't' && !skin.title.italic ? 'italic' : undefined,
    transform: place ? `translate(${place.x.toFixed(1)}px, ${place.y.toFixed(1)}px)` : undefined, visibility: place ? 'visible' : 'hidden',
  } as CSSProperties;

  return (
    <div ref={ref} className={`speech speech-${beat.kind} ${settled ? 'settled' : ''} reveal-${skin.reveal} ${spoken && box.shape !== 'none' ? 'balloon' : 'caption'}`} style={style}>
      {place && <Frame box={box} width={place.w} height={place.h} seed={`${scene.id}${beat.line}`} tail={place.tail} />}
      {place?.named && speaker && <span className="speaker">{speaker.name}</span>}
      <p className={effect.className} aria-live="polite">
        <span>{words.map((word, i) => (/^\s*$/.test(word) ? word : <span key={i} className={word.length < 22 ? 'word' : 'word long'}>{word}</span>))}</span>
      </p>
    </div>
  );
}
