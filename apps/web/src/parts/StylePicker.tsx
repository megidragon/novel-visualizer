/** The sixteen ways of drawing the same moment. */
import { ARTS, ids, type ArtId, type Bible, type Scene } from '@nv/core';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { SKINS } from '../look/skins.ts';
import { Still } from './Still.tsx';

export interface StylePickerProps {
  value: ArtId | null;
  /** The style the book itself asks for. */
  own?: ArtId;
  onPick: (art: ArtId | null) => void;
  /** With a scene, every style shows how it would draw it. */
  scene?: { bible: Bible; scene: Scene; beat: number };
}

const nameStyle = (art: ArtId): CSSProperties => {
  const { title, paper, ink } = SKINS[art];
  return { fontFamily: title.family, fontWeight: title.weight, fontStyle: title.italic ? 'italic' : undefined, textTransform: title.caps ? 'uppercase' : undefined, fontSize: `${(title.size ?? 1) * 1.02}em`, background: paper, color: ink };
};

export function StylePicker({ value, own, onPick, scene }: StylePickerProps): ReactNode {
  const list = useRef<HTMLDivElement>(null);
  // Where the strip is longer than the window it opens at the style in use.
  useEffect(() => {
    const strip = list.current, chosen = strip?.querySelector('[aria-checked="true"]'), scroller = strip && strip.scrollWidth <= strip.clientWidth ? strip.parentElement : strip;
    if (!scroller || !chosen) return;
    const a = scroller.getBoundingClientRect(), b = chosen.getBoundingClientRect();
    scroller.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2;
  }, []);
  return (
    <div ref={list} className={`styles ${scene ? 'styles-pictures' : 'styles-names'}`} role="radiogroup" aria-label="Estilo de dibujo">
      {ids(ARTS).map(art => (
        <button key={art} type="button" role="radio" aria-checked={value === art || (!value && own === art)} className="style" style={nameStyle(art)} onClick={() => onPick(art === value ? null : art)} title={art === own ? 'El estilo del libro' : undefined}>
          {scene && <Still {...scene} art={art} width={288} height={162} />}
          <span>{ARTS[art].label}{art === own && <i aria-label="estilo del libro" />}</span>
        </button>
      ))}
    </div>
  );
}
