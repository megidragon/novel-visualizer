/** The text of the chapter from top to bottom: its scenes, who says each line and what is seen meanwhile. */
import { automate, missing, recover, SILENCE, timeline, TIMES, type Beat, type Bible, type Line, type LineKind, type Scene } from '@nv/core';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { Button, Icon, IconButton } from '../parts/controls.tsx';
import { Menu } from '../parts/Menu.tsx';
import { Still } from '../parts/Still.tsx';
import { useDesk, useNow, useTable, type Desk } from './desk.ts';
import { Face } from './pieces.tsx';
import { cameraOf, happenings, nameOf, plural, seconds, troubles, type Happening } from './words.ts';

export function Script(): ReactNode {
  const { bible, scenes, lines } = useNow(), desk = useDesk(), { cursor, anchor } = useSyncExternalStore(desk.draft.subscribe, desk.draft.snapshot), box = useRef<HTMLDivElement>(null);
  const from = Math.min(cursor, anchor), to = Math.max(cursor, anchor), mixed = scenes.some(s => s.beats.some(b => b.auto));
  // The text that is left out stays between the lines that are seen.
  const gaps = useMemo(() => {
    const all: number[][] = scenes.map(() => []);
    for (const line of missing(scenes, lines)) all[Math.max(0, scenes.findLastIndex(({ beats }) => beats[0].line < line))].push(line);
    return all;
  }, [scenes, lines]);
  useEffect(() => { box.current?.querySelector('.line-on')?.scrollIntoView({ block: 'nearest' }); }, [cursor]);
  return (
    <div ref={box} className="script" role="listbox" aria-label="Guion" aria-multiselectable="true">
      {scenes.map((scene, s) => {
        const { beats } = scene, last = beats[beats.length - 1].line, touched = from <= last && to >= beats[0].line;
        return <Block key={scene.id} {...{ desk, bible, scene, lines, mixed }} length={timeline(desk.draft.heard(scene)).duration} last={s === scenes.length - 1} gap={gaps[s].join()} cursor={cursor >= beats[0].line && cursor <= last ? cursor : null} from={touched ? from : null} to={touched ? to : null} />;
      })}
    </div>
  );
}

interface BlockProps {
  desk: Desk;
  bible: Bible;
  scene: Scene;
  lines: readonly Line[];
  /** Some cameras are chosen by hand and others are not. */
  mixed: boolean;
  /** How many seconds it lasts, with its voice if it has one. */
  length: number;
  last: boolean;
  /** The lines that nobody will see, one after another. */
  gap: string;
  cursor: number | null;
  from: number | null;
  to: number | null;
}

/** The scene as it was left the last time that somebody stopped changing it: painting its pictures takes a while. */
function useSettled(scene: Scene): Scene {
  const [settled, setSettled] = useState(scene);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(scene), 700);
    return () => clearTimeout(timer);
  }, [scene]);
  return settled;
}

const Block = memo(function Block({ desk, bible, scene, lines, mixed, length, last, gap, cursor, from, to }: BlockProps): ReactNode {
  const { beats, index } = scene, settled = useSettled(scene), painted = useMemo(() => new Map(settled.beats.map((b, k) => [b.line, k])), [settled]), place = bible.places.find(p => p.id === scene.place);
  const left = gap ? gap.split(',').map(Number) : [], open = (): void => { desk.draft.go(beats[0].line); useTable.setState({ tab: 'scene', choosing: null }); };
  const rows: ReactNode[] = [];
  const hidden = (until: number): void => {
    const run = left.splice(0, left.findIndex(l => l > until) === -1 ? left.length : left.findIndex(l => l > until));
    if (run.length) rows.push(<Omitted key={`gap${run[0]}`} desk={desk} lines={lines} which={run} />);
  };
  for (const [i, beat] of beats.entries()) {
    hidden(beat.line);
    // Where the book itself leaves a gap is where a scene usually ends.
    if (i > 0 && lines.slice(Math.floor(beats[i - 1].line) + 1, Math.floor(beat.line)).some(l => l.kind === 'b')) rows.push(<li key={`break${beat.line}`} className="line-break"><span>Pausa en el libro</span><Button className="small" icon="cut" onClick={() => desk.cut(beat.line)}>Empezar otra escena</Button></li>);
    const k = painted.get(beat.line);
    rows.push(
      <Row
        key={beat.line} desk={desk} beat={beat} first={i === 0} name={beat.who ? nameOf(bible, beat.who) : ''} camera={cameraOf(bible, beat)} happens={happenings(scene, i, bible)} wrong={troubles(scene, i, bible).map(t => t.text).join(' ')}
        on={cursor === beat.line} picked={from !== null && to !== null && from !== to && beat.line >= from && beat.line <= to} bible={bible} seen={k === undefined ? scene : settled} at={k ?? i} chosen={mixed && !beat.auto}
      />,
    );
  }
  hidden(Infinity);
  return (
    <section className={`block ${cursor !== null ? 'block-on' : ''}`} aria-label={`Escena ${index + 1}: ${scene.title}`}>
      <header>
        <button type="button" onClick={open} title="Lugar, hora, atmósfera y objetos de la escena">
          <span><small>Escena {index + 1}</small><b>{scene.title || place?.name || 'Sin título'}</b><small>{[place && place.name !== scene.title && place.name, TIMES[scene.time].label, plural(Math.round(length), 'segundo', 'segundos')].filter(Boolean).join(' · ')}</small></span>
        </button>
        <Menu
          label={`Qué hacer con la escena ${index + 1}`} actions={[
            { icon: 'tune', label: 'Lugar, hora y objetos', run: open },
            { icon: 'camera', label: 'Que la aplicación elija todas las cámaras', run: () => void desk.draft.edit(all => all.with(index, automate(all[index], [...all[index].beats.keys()]))) },
            index > 0 && { icon: 'join', label: 'Unir con la escena anterior', run: () => desk.join(index - 1) },
            !last && { icon: 'join', label: 'Unir con la escena siguiente', run: () => desk.join(index) },
            (index > 0 || !last) && { icon: 'hidden', label: 'No mostrar esta escena', hint: 'Su texto se queda en el guion', run: () => { desk.draft.go(beats[0].line); desk.draft.go(beats[beats.length - 1].line, true); desk.omit(); } },
          ]}
        />
      </header>
      <ol>{rows}</ol>
    </section>
  );
});

interface RowProps {
  desk: Desk;
  bible: Bible;
  beat: Beat;
  first: boolean;
  name: string;
  camera: string;
  happens: Happening[];
  wrong: string;
  on: boolean;
  picked: boolean;
  /** What its picture is painted from. */
  seen: Scene;
  at: number;
  /** Worth saying that somebody chose its camera. */
  chosen: boolean;
}

const THINGS: Record<LineKind, string> = { n: 'Narración', d: 'Diálogo', t: 'Pensamiento', b: '' };

const Row = memo(function Row({ desk, bible, beat, first, name, camera, happens, wrong, on, picked, seen, at, chosen }: RowProps): ReactNode {
  const { line, kind, text, who, hold } = beat;
  const pick = (e: MouseEvent): void => { desk.draft.go(line, e.shiftKey); if (useTable.getState().tab === 'scene') useTable.setState({ tab: 'line', choosing: null }); };
  return (
    <li className={`line line-${kind} ${on ? 'line-on' : ''} ${picked ? 'line-picked' : ''} ${line % 1 ? 'line-piece' : ''}`}>
      <button type="button" role="option" aria-selected={on || picked} aria-label={`${THINGS[kind]}${name ? ` de ${name}` : ''}: ${text || 'un momento sin palabras'}`} onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }} onClick={pick}>
        {who && kind !== 'n' ? <Face bible={bible} who={who} size={28} /> : <span className="face face-none" />}
        <span className="line-text">
          {kind !== 'n' && (name ? <b>{name}</b> : kind === 'd' && <b className="line-unknown">¿Quién habla?</b>)}
          <span>{text || `Sin palabras, ${seconds(hold ?? SILENCE)}`}</span>
          {happens.length > 0 && <span className="line-notes">{happens.map(h => <em key={h.text} className={`note-${h.kind}`}>{h.text}</em>)}</span>}
        </span>
        <span className="line-shot" title={`${camera}${chosen ? ', elegido a mano' : ''}`}>
          <Still bible={bible} scene={seen} beat={at} art={seen.art ?? bible.arts[seen.register]} width={144} height={81} title={null} late />
          {chosen && <i className="line-mine"><Icon id="camera" size={12} /></i>}
          {wrong && <i className="line-wrong" title={wrong}><Icon id="warn" size={14} /></i>}
        </span>
      </button>
      <span className="line-tools">
        <Button className="small line-change" icon="pencil" onClick={() => useTable.setState({ tab: 'line', choosing: null })}>Cambiar esta línea</Button>
        {!first && <IconButton icon="cut" size={16} label="Empezar otra escena aquí" onClick={() => desk.cut(line)} />}
        <IconButton icon="hidden" size={16} label={line % 1 ? 'Quitar este trozo' : 'No mostrar esta línea'} onClick={() => { if (!picked) desk.draft.go(line); desk.omit(); }} />
      </span>
    </li>
  );
}, (a, b) => a.beat === b.beat && a.seen === b.seen && a.at === b.at && a.chosen === b.chosen && a.name === b.name && a.camera === b.camera && a.wrong === b.wrong && a.on === b.on && a.picked === b.picked && a.first === b.first && a.bible === b.bible && a.happens.map(h => h.text).join() === b.happens.map(h => h.text).join());

/** Text of the book that will not be seen, and the way to bring it back. */
function Omitted({ desk, lines, which }: { desk: Desk; lines: readonly Line[]; which: readonly number[] }): ReactNode {
  const [open, setOpen] = useState(false), many = which.length > 1;
  const back = (some: readonly number[]): void => void desk.draft.edit(all => some.reduce<readonly Scene[]>((now, line) => recover(now, lines, line), all), { cursor: some[0] });
  return (
    <li className="omitted">
      <div>
        {many ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon id={open ? 'up' : 'down'} size={16} />{which.length} líneas que no se muestran</button> : <p title={lines[which[0]].text}>{lines[which[0]].text}</p>}
        <Button className="small" onClick={() => back(which)}>{many ? 'Recuperar todas' : 'Recuperar'}</Button>
      </div>
      {many && open && <ul>{which.map(line => <li key={line}><p>{lines[line].text}</p><Button className="small" onClick={() => back([line])}>Recuperar</Button></li>)}</ul>}
    </li>
  );
}
