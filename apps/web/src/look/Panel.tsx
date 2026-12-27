/** A box drawn by the hand of the art style. */
import { useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from 'react';
import { outline, type Tail } from './outline.ts';
import type { Box } from './skins.ts';

export function Frame({ box, width, height, seed, tail }: { box: Box; width: number; height: number; seed: string; tail?: Tail | null }): ReactNode {
  if (box.shape === 'none' || !width) return null;
  const { shape, radius, wobble, line = 0, inner, under } = box;
  const d = outline(shape, width, height, { radius, wobble, seed, tail });
  return (
    <svg className="frame" width={width} height={height} aria-hidden="true" style={box.glow ? ({ filter: `drop-shadow(0 0 3px ${box.glow}) drop-shadow(0 0 11px ${box.glow}88)` } as CSSProperties) : undefined}>
      {under && <path d={d} transform={`translate(${under.x} ${under.y})`} fill={under.color} />}
      <path d={d} fill={box.fill} stroke={line ? box.stroke : 'none'} strokeWidth={line} strokeLinejoin={shape === 'pixel' || shape === 'burst' ? 'miter' : 'round'} />
      {inner && (
        <path
          d={outline(shape, width, height, { radius: Math.max(0, (radius ?? 14) - inner.gap * 0.6), wobble, seed: inner.gap < 0 ? `${seed}again` : seed, grow: -inner.gap, tail: inner.gap < 0 ? tail : null })}
          fill="none" stroke={inner.color} strokeWidth={inner.line} strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** Follows the size of an element. */
export function useSize<T extends HTMLElement>(): [ref: React.RefObject<T | null>, size: { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = (): void => setSize(old => (old.width === element.offsetWidth && old.height === element.offsetHeight ? old : { width: element.offsetWidth, height: element.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

export function Panel({ box, seed = '', className = '', children, ...rest }: { box: Box; seed?: string } & Omit<ComponentPropsWithRef<'div'>, 'ref'>): ReactNode {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  return (
    <div ref={ref} className={`panel ${className}`} {...rest}>
      <Frame box={box} width={width} height={height} seed={seed} />
      {children}
    </div>
  );
}
