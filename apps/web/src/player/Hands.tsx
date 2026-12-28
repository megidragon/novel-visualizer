/** Drag to look around, wheel or pinch to come closer. What a tap does is up to each page. */
import type { Stage } from '@nv/stage';
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

interface HandsProps {
  stage: Stage;
  /** Where, in pixels of the picture. */
  onTap: (x: number, y: number) => void;
  onDouble?: () => void;
  /** The camera is no longer where the direction says. */
  onFree: () => void;
}

export function Hands({ stage, onTap, onDouble, onFree }: HandsProps): ReactNode {
  const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), tap = useRef(0);
  useEffect(() => () => clearTimeout(tap.current), []);
  const down = (e: PointerEvent): void => {
    if (!fingers.current.size) moved.current = 0;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent): void => {
    const all = fingers.current, last = all.get(e.pointerId), now = { x: e.clientX, y: e.clientY };
    if (!last) return;
    const dx = now.x - last.x, dy = now.y - last.y, other = [...all].find(([id]) => id !== e.pointerId)?.[1], { operator } = stage;
    all.set(e.pointerId, now);
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (moved.current < 6) return;
    operator.held = true;
    if (other) operator.zoom(Math.hypot(last.x - other.x, last.y - other.y) / Math.max(1, Math.hypot(now.x - other.x, now.y - other.y)));
    else operator.look(dx, dy);
    onFree();
  };
  const up = (e: PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    stage.operator.held = false;
    clearTimeout(tap.current);
    if (moved.current >= 6) return;
    const box = e.currentTarget.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    // Only where a second tap means something does the first one have to wait for it.
    if (onDouble) tap.current = window.setTimeout(() => onTap(x, y), 190);
    else onTap(x, y);
  };
  return (
    <div
      className="hands" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={e => { moved.current = 99; up(e); }}
      onWheel={e => { stage.operator.zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1); onFree(); }} onDoubleClick={() => { clearTimeout(tap.current); onDouble?.(); }}
    />
  );
}
