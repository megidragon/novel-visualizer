/** The small parts that every panel of the editor is made of. */
import { MARKS, plain, type ArtId, type Bible, type MarkId, type Scene, type StageMarkId, type Standing } from '@nv/core';
import { portrait } from '@nv/stage/samples';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, IconButton, type IconId } from '../parts/controls.tsx';
import { Still } from '../parts/Still.tsx';
import { nameOf, personOf } from './words.ts';

/** Someone's face, to know them at a glance. */
export const Face = memo(function Face({ bible, who, size = 32 }: { bible: Bible; who: string; size?: number }): ReactNode {
  const design = personOf(bible, who), scene = useMemo(() => design && portrait(design, { shot: 'close' }), [design]);
  return (
    <span className="face" style={{ '--face': `${size}px` } as CSSProperties}>
      {scene && <Still bible={bible} scene={scene} art={bible.arts.now} width={96} height={96} title={null} />}
    </span>
  );
}, (a, b) => a.who === b.who && a.size === b.size && a.bible.arts.now === b.bible.arts.now && personOf(a.bible, a.who) === personOf(b.bible, b.who));

export function Section({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }): ReactNode {
  return (
    <section className={`side-section ${className}`}>
      <header><h3>{title}</h3>{aside}</header>
      {children}
    </section>
  );
}

/**
 * Something that has a value and can have another: it opens where to choose it.
 * `changed`: it changes at this line, and `undo` leaves it as it was.
 */
export function Setting({ label, value, icon, changed = false, undo, onOpen, disabled }: { label: string; value: ReactNode; icon?: IconId; changed?: boolean; undo?: () => void; onOpen: () => void; disabled?: boolean }): ReactNode {
  return (
    <div className={`setting ${changed ? 'setting-changed' : ''}`}>
      <button type="button" disabled={disabled} onClick={onOpen}>{icon && <Icon id={icon} size={18} />}<span><small>{label}</small><b>{value}</b></span></button>
      {changed && undo && <IconButton icon="close" label={`Quitar este cambio: ${label.toLowerCase()}`} size={14} onClick={undo} />}
    </div>
  );
}

/** One of a few words. */
export function Pills<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T | null; options: readonly { id: T; label: string; hint?: string; icon?: IconId }[]; onChange: (value: T) => void; className?: string }): ReactNode {
  return (
    <div className={`pills ${className}`} role="radiogroup" aria-label={label}>
      {options.map(o => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} title={o.hint} onClick={() => onChange(o.id)}>{o.icon && <Icon id={o.icon} size={17} />}{o.label}</button>)}
    </div>
  );
}

/** A name to be chosen, with a face when it is somebody's. */
export function Tag({ on, children, face, bible, icon, title, onClick, className = '' }: { on?: boolean; children: ReactNode; face?: string; bible?: Bible; icon?: IconId; title?: string; onClick: () => void; className?: string }): ReactNode {
  return <button type="button" className={`tag ${face ? 'tag-face' : ''} ${className}`} aria-pressed={on} title={title} onClick={onClick}>{icon && <Icon id={icon} size={16} />}{face && bible && <Face bible={bible} who={face} size={26} />}<span>{children}</span></button>;
}

/* ------------------------------------------------------------------ */
/* Choosing by looking                                                  */
/* ------------------------------------------------------------------ */

export interface Choice<T extends string = string> {
  id: T;
  label: string;
  hint?: string;
  /** What it looks like. */
  scene?: Scene;
  beat?: number;
  art?: ArtId;
  icon?: ReactNode;
}

const Card = memo(function Card({ choice: { id, label, hint, scene, beat, art, icon }, on, several, bible, size, onPick }: { choice: Choice; on: boolean; several: boolean; bible: Bible; size: readonly [number, number]; onPick: (id: string) => void }): ReactNode {
  return (
    <button type="button" role={several ? 'checkbox' : 'radio'} aria-checked={on} className="choice" title={hint} onClick={() => onPick(id)}>
      {scene ? <Still bible={bible} scene={scene} beat={beat} art={art ?? scene.art ?? bible.arts[scene.register]} width={size[0]} height={size[1]} title={null} /> : icon}
      <span>{label}</span>
      {on && <i><Icon id="check" size={14} /></i>}
    </button>
  );
});

/** Every option with its picture. What is chosen is seen at once, so it can be tried one after another. With a list for a value, several can be chosen. */
export function Gallery<T extends string>({ label, value, choices, bible, size = [132, 168], columns = 3, onPick }: {
  label: string; value: T | readonly T[] | null | undefined; choices: readonly Choice<T>[]; bible: Bible; size?: readonly [width: number, height: number]; columns?: number; onPick: (id: T) => void;
}): ReactNode {
  const [text, setText] = useState(''), list = useRef<HTMLDivElement>(null), latest = useRef(onPick), many = choices.length > 24, several = Array.isArray(value);
  latest.current = onPick;
  const pick = useCallback((id: string) => latest.current(id as T), []), wanted = plain(text), shown = wanted ? choices.filter(c => plain(c.label).includes(wanted)) : choices;
  // It opens at what there is now.
  useEffect(() => { list.current?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <>
      {many && <input type="search" className="search" value={text} placeholder={`Buscar entre ${choices.length}`} aria-label={`Buscar: ${label.toLowerCase()}`} onChange={e => setText(e.target.value)} />}
      <div ref={list} className={`choices ${choices[0]?.scene ? '' : 'choices-plain'}`} role={several ? 'group' : 'radiogroup'} aria-label={label} style={{ '--columns': columns } as CSSProperties}>
        {shown.map(choice => <Card key={choice.id} choice={choice} on={several ? value.includes(choice.id) : value === choice.id} several={several} bible={bible} size={size} onPick={pick} />)}
      </div>
      {!shown.length && <p className="hint">No hay nada que se llame así.</p>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Where everybody is                                                   */
/* ------------------------------------------------------------------ */

/** The floor seen from above, with the audience below. In fractions of the drawing. */
const FLOOR: readonly [StageMarkId, x: number, y: number][] = [
  ['back', 0.5, 0.13], ['back-left', 0.3, 0.27], ['back-right', 0.7, 0.27], ['far-left', 0.1, 0.52], ['left', 0.31, 0.52], ['center', 0.5, 0.52], ['right', 0.69, 0.52], ['far-right', 0.9, 0.52], ['front-left', 0.24, 0.8], ['front-right', 0.76, 0.8],
];
const APART: readonly StageMarkId[] = ['seat', 'door', 'height', 'air'];

/** Puts someone, or something, somewhere. `people`: who is where now. */
export function Floor({ value, people, bible, onPick, apart = true }: { value: MarkId | undefined; people: readonly Standing[]; bible: Bible; onPick: (at: MarkId) => void; apart?: boolean }): ReactNode {
  const at = (id: MarkId): readonly Standing[] => people.filter(p => p.at === id);
  const spot = (id: StageMarkId, style?: CSSProperties): ReactNode => {
    const here = at(id), names = here.map(p => nameOf(bible, p.who)).join(' y ');
    return (
      <button key={id} type="button" role="radio" aria-checked={value === id} className={`spot ${here.length ? 'spot-taken' : ''}`} style={style} title={`${MARKS[id].label}${names ? `: ${names}` : ''}`} aria-label={`${MARKS[id].label}${names ? `, donde está ${names}` : ''}`} onClick={() => onPick(id)}>
        {here[0] ? <Face bible={bible} who={here[0].who} size={34} /> : <i />}
        {!style && <span>{MARKS[id].label}</span>}
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label="Sitio">
      <div className="floor">
        <svg viewBox="0 0 340 210" preserveAspectRatio="none" aria-hidden="true"><path d="M70 8h200l66 194H4z" /></svg>
        {FLOOR.map(([id, x, y]) => spot(id, { left: `${x * 100}%`, top: `${y * 100}%` }))}
        <p>Público</p>
      </div>
      {apart && <div className="floor-apart">{APART.map(id => spot(id))}</div>}
    </div>
  );
}
