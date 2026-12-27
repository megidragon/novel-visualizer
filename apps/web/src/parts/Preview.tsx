/** One scene, alive, that can be turned with the mouse. */
import type { ArtId, Bible, Scene } from '@nv/core';
import { useEffect, useRef, type ReactNode } from 'react';
import { live, useStage } from '../theatre.ts';
import { Progress } from './controls.tsx';

export function Preview({ bible, scene, art, className = '', children }: { bible: Bible; scene: Scene; art: ArtId; className?: string; children?: ReactNode }): ReactNode {
  const slot = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null);
  const { stage, progress, failed } = useStage(slot, [art]);
  useEffect(() => {
    if (!stage) return;
    live.setBook(bible);
    // Before going in: whatever was on the stage has nothing to do with this.
    stage.setArt(art);
    stage.enter(scene, 0, true);
    stage.beat(0, 12);
  }, [stage, bible, scene]);
  useEffect(() => stage?.setArt(art), [stage, art]);
  return (
    <div
      ref={slot} className={`preview ${className}`}
      onPointerDown={e => { if (e.target instanceof HTMLCanvasElement) { from.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } }}
      onPointerMove={e => { if (from.current && stage) { stage.operator.look((e.clientX - from.current.x) * 1.6, e.clientY - from.current.y); from.current = { x: e.clientX, y: e.clientY }; } }}
      onPointerUp={() => { from.current = null; }} onWheel={e => stage?.operator.zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1)} onDoubleClick={() => stage?.operator.release()}
    >
      {!stage && <div className="preview-wait">{failed ? <p>Este navegador no puede abrir el escenario: necesita WebGL 2.</p> : <Progress value={progress || undefined} label="Preparando el escenario" />}</div>}
      {children}
    </div>
  );
}
