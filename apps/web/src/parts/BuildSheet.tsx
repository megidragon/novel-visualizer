/** The workshop of objects: simple pieces, one on top of another, that together look like something. */
import {
  COLOR_ROLES, improviseCharacter, MATERIALS, prop, PROPS, writePart, type BuildDesign, type ColorRole, type MaterialId, type Part, type Scene, type ShapeId,
} from '@nv/core';
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Gallery, Pills, type Choice } from '../editor/pieces.tsx';
import { say } from '../store.ts';
import { Button, Icon, IconButton, Select, Switch, TextField } from './controls.tsx';
import { display, dropDesign, keepDesign, SheetFrame, type SheetProps } from './designs.tsx';
import { Preview } from './Preview.tsx';
import { copiesOf, KINDS, partsOf, READY, reshape, sizesOf, spanOf, stack, stretch } from './sculpt.ts';

const byLabel = (a: { label: string }, b: { label: string }): number => a.label.localeCompare(b.label, 'es');
const SHAPES = (Object.keys(KINDS) as ShapeId[]).map(id => ({ id, label: KINDS[id].label }));
const STUFF = (Object.keys(MATERIALS) as MaterialId[]).map(id => ({ id, label: MATERIALS[id].label })).sort(byLabel);
const STORE = Object.entries(PROPS).map(([id, { label }]) => ({ id, label })).sort(byLabel);
const SIZES = [{ id: 'prop', label: 'Un objeto', hint: 'Algo que cabe junto a los personajes. Mide como mucho cinco metros y medio.' }, { id: 'landmark', label: 'Un edificio', hint: 'Algo tan grande que se ve al fondo, detrás de la acción' }] as const;
const MOST = 60, HERE = '~aqui', LIT = '#ff5a36';

/** What can be added, each by itself so that it can be seen. */
const SAMPLES: BuildDesign[] = [...SHAPES.map(({ id }) => ({ id: `~${id}`, parts: [KINDS[id].start] })), ...READY.map(([id, , ...parts]) => ({ id: `~${id}`, parts }))].map(s => ({ ...s, name: s.id, kind: 'prop' }));
const sample = (id: string, label: string): Choice => ({ id: `~${id}`, label, scene: display(`~${id}`) });
const PIECES = SHAPES.map(s => sample(s.id, s.label)), GROUPS = READY.map(([id, label]) => sample(id, label));

interface Draft { name: string; kind: BuildDesign['kind']; parts: Part[] }

export function BuildSheet({ book, bible, design, onClose, onDone }: SheetProps<BuildDesign>): ReactNode {
  const [start] = useState((): Draft => ({ name: design?.name ?? '', kind: design?.kind ?? 'prop', parts: partsOf(design?.parts ?? []) }));
  const [draft, setDraft] = useState(start), [past, setPast] = useState<{ parts: Part[]; as: string }[]>([]), [on, setOn] = useState<number | null>(null), [lit, setLit] = useState<number | null>(null), [adding, setAdding] = useState(!start.parts.length), [beside, setBeside] = useState(false);
  const list = useRef<HTMLUListElement>(null), { name, kind, parts } = draft, big = kind === 'landmark', full = parts.length >= MOST;
  // The whole of a gesture is undone at once.
  const edit = (next: Part[], as = ''): void => {
    setPast(all => (as && all.at(-1)?.as === as ? all : [...all.slice(-60), { parts, as }]));
    setDraft(d => ({ ...d, parts: next }));
  };
  const undo = (): void => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setDraft(d => ({ ...d, parts: last.parts }));
    if (on !== null && on >= last.parts.length) setOn(null);
  };
  const add = (lines: readonly string[]): void => {
    edit(stack(parts, lines).slice(0, MOST));
    setOn(parts.length);
    setAdding(false);
  };
  const from = (id: string): void => {
    const made = prop(id) ?? bible.builds.find(b => b.id === id);
    if (!made) return;
    edit(partsOf(made.parts));
    setDraft(d => ({ ...d, name: d.name || ('label' in made ? made.label : `${made.name} 2`) }));
    setOn(null);
    setAdding(false);
  };

  // The piece at hand is seen whole, wherever it is in the list.
  useEffect(() => { list.current?.querySelector('.piece-on')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [on]);

  const someone = useMemo(() => bible.characters[0] ?? improviseCharacter('Alguien', 'rustic'), [bible.characters]);
  const world = useMemo(() => ({ ...bible, characters: [someone], builds: [{ id: HERE, name: '', kind, parts: parts.map((p, k) => writePart(k === lit ? { ...p, color: LIT, glow: Math.max(p.glow, 0.7) } : p)) }] }), [bible, someone, kind, parts, lit]);
  const scene = useMemo((): Scene => {
    const alone = display(HERE, big);
    return beside ? { ...alone, cast: [{ who: someone.id, at: 'left', pose: 'stand', feel: 'neutral', held: 'none' }], beats: alone.beats.map(b => ({ ...b, shot: big ? 'establishing' : 'wide' })) } : alone;
  }, [big, beside, someone]);
  const shelf = useMemo(() => ({ ...bible, builds: SAMPLES }), [bible]);

  const lines = parts.map(writePart), same = name === start.name && kind === start.kind && parts === start.parts;
  const save = async (): Promise<boolean> => {
    const kept = await keepDesign(book, 'builds', { id: design?.id ?? '', name: name.trim(), kind, parts: lines }, design?.id ?? null);
    if (!kept) return false;
    say(design ? `«${kept.name}» se verá así en todas las escenas.` : `«${kept.name}» ya está entre los objetos del libro.`);
    onDone?.(kept);
    return true;
  };
  return (
    <SheetFrame
      title={design ? design.name : 'Nuevo objeto'} fresh={!design} name={parts.length ? name : ''} changed={!same && parts.length > 0} make="Crear objeto" save={save} onClose={onClose}
      reset={() => { setDraft(start); setPast([]); setOn(null); }} drop={design && (() => dropDesign(book, 'builds', design.id, design.name))}
      picture={(
        <Preview bible={world} scene={scene} art={bible.arts.now}>
          {!parts.length && <p className="preview-empty">Añade una pieza y empezará a verse aquí.</p>}
          <div className="preview-actions"><Button icon="person" aria-pressed={beside} onClick={() => setBeside(!beside)}>{beside ? 'Verlo solo' : 'Con alguien al lado'}</Button></div>
        </Preview>
      )}
    >
      <div className="fields fields-name">
        <TextField label="Nombre" value={name} maxLength={60} autoFocus={!design} placeholder="El reloj del abuelo" onChange={e => { const { value } = e.target; setDraft(d => ({ ...d, name: value })); }} />
        <div className="field"><span>Qué es</span><Pills label="Qué es" value={kind} options={SIZES} onChange={next => setDraft(d => ({ ...d, kind: next }))} /></div>
        {!design && <Select label="Partir de algo que ya existe" value="" options={[{ id: '', label: 'Elegir…' }, ...bible.builds.map(b => ({ id: b.id, label: b.name })), ...STORE]} onChange={from} />}
      </div>

      <section className="sculpt">
        <header>
          <h3>{parts.length ? `Piezas (${parts.length})` : 'Primera pieza'}</h3>
          <IconButton icon="undo" label="Deshacer el último cambio" disabled={!past.length} onClick={undo} />
          {parts.length > 0 && <Button className="small" icon={adding ? 'close' : 'plus'} aria-expanded={adding} disabled={full} onClick={() => setAdding(!adding)}>{adding ? 'Cerrar' : 'Añadir'}</Button>}
        </header>
        {full && <p className="hint">Caben sesenta piezas, y ya están todas.</p>}
        {adding && (
          <div className="sculpt-add">
            <Gallery label="Formas" value={null} choices={PIECES} bible={shelf} size={[120, 120]} columns={5} onPick={id => add([KINDS[id.slice(1) as ShapeId].start])} />
            <h4>Ya montadas</h4>
            <Gallery label="Ya montadas" value={null} choices={GROUPS} bible={shelf} size={[120, 120]} columns={5} onPick={id => add(READY.find(r => `~${r[0]}` === id)!.slice(2))} />
          </div>
        )}
        <ul ref={list} onPointerLeave={() => setLit(null)}>
          {parts.map((part, k) => {
            const { shape, mat, color } = part, copies = copiesOf(part), base = MATERIALS[mat], own = color?.startsWith('#') ? color : undefined;
            return (
              <li key={k} className={on === k ? 'piece piece-on' : 'piece'}>
                <div onPointerEnter={() => setLit(on === k ? null : k)}>
                  <button type="button" aria-expanded={on === k} onClick={() => { setLit(null); setOn(on === k ? null : k); }}>
                    <i style={{ background: own ?? base.color }} /><span><b>{KINDS[shape].label}</b><small>{base.label}{copies > 1 && `, ${copies} veces`}</small></span><Icon id={on === k ? 'up' : 'down'} size={18} />
                  </button>
                  <IconButton icon="copy" size={17} label="Hacer otra igual" disabled={full} onClick={() => { edit([...parts.slice(0, k + 1), { ...part, at: [part.at[0] + (big ? 1 : 0.1), part.at[1], part.at[2]] }, ...parts.slice(k + 1)]); setOn(k + 1); }} />
                  <IconButton icon="trash" size={17} label="Quitar esta pieza" onClick={() => { setLit(null); edit(parts.filter((_, i) => i !== k)); setOn(null); }} />
                </div>
                {on === k && <PieceFields part={part} big={big} onChange={(next, as) => edit(parts.with(k, next), as && `${k}/${as}`)} />}
              </li>
            );
          })}
        </ul>
        <AsText lines={lines} onChange={next => { edit(next, 'text'); setOn(null); }} />
      </section>
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* One piece                                                            */
/* ------------------------------------------------------------------ */

const ROLES: Record<ColorRole, string> = { primary: 'El primero del lugar', secondary: 'El segundo del lugar', accent: 'El tercero del lugar' };
const TINTS = [{ id: '', label: 'El del material' }, { id: 'own', label: 'Otro' }, ...COLOR_ROLES.map(id => ({ id, label: ROLES[id] }))];
const MIRRORS = [{ id: '', label: 'No' }, { id: 'x', label: 'A los dos lados' }, { id: 'z', label: 'Delante y detrás' }, { id: 'xz', label: 'En las cuatro esquinas' }] as const;
const REPEATS = [{ id: '', label: 'No' }, { id: 'row', label: 'En fila' }, { id: 'ring', label: 'En círculo' }] as const;
const EDGES: Record<number, string> = { 0: 'Redondo', 3: 'Triangular', 4: 'Cuadrado', 5: 'De cinco lados', 6: 'De seis lados', 8: 'De ocho lados' };

function PieceFields({ part, big, onChange }: { part: Part; big: boolean; onChange: (part: Part, as?: string) => void }): ReactNode {
  const { shape, mat, color, at, rot, mirror, row, ring, light, sides, bevel, taper, lump, glow, gloss, sway } = part, { sizes, round } = KINDS[shape], now = sizesOf(part), far = big ? 12 : 2;
  const own = color?.startsWith('#'), set = (change: Partial<Part>, as?: string): void => onChange({ ...part, ...change }, as);
  // What was already done is there to be seen.
  const [open] = useState({ turned: rot.some(Boolean), repeated: Boolean(mirror || row || ring), finished: Boolean(sides || bevel || taper !== 1 || lump || glow || sway || light) });
  /** `times`: how it is told, compared with how it is kept. */
  const length = (label: string, value: number, min: number, max: number, keep: (value: number) => Partial<Part>, times = 1): ReactNode => {
    const unit = big ? 1 : 100;
    return <Measure key={label} label={label} unit={big ? 'm' : 'cm'} value={value * times * unit} min={min * unit} max={max * unit} step={big ? 0.1 : 1} onChange={v => set(keep(v / times / unit), label)} />;
  };
  const amount = (label: string, value: number, max: number, keep: (value: number) => Partial<Part>): ReactNode => <Measure key={label} label={label} unit="%" value={value * 100} min={0} max={max * 100} step={5} onChange={v => set(keep(Math.max(0, v / 100)), label)} />;
  const [many = 1, gap = [0, 0, 0]] = row ? [row[0], row.slice(1)] : ring ? [ring[0]] : [];
  return (
    <div className="piece-fields">
      <div className="fields">
        <Select label="Forma" value={shape} options={SHAPES} onChange={next => onChange(reshape(part, next))} />
        <Select label="Material" value={mat} options={STUFF} onChange={next => set({ mat: next })} />
        <div className="field tint">
          <span>Color</span>
          <div>
            <select aria-label="Color" value={own ? 'own' : (color ?? '')} onChange={e => set({ color: e.target.value === 'own' ? MATERIALS[mat].color : e.target.value || undefined })}>{TINTS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            {own && <input type="color" value={color} aria-label="Qué color" onChange={e => set({ color: e.target.value }, 'color')} />}
          </div>
        </div>
      </div>
      {part.pts.length > 0 && <Outline part={part} onChange={pts => set({ pts }, 'pts')} />}
      <div className="fields">
        {sizes.map(([label, times], i) => length(label, now[i], 0, far * 1.25, v => ({ n: now.with(i, Math.max(0.005, v)) }), times))}
        {part.pts.length > 0 && (['Ancho', 'Alto'] as const).map((label, i) => length(label, spanOf(part)[i], 0, far * 1.25, v => ({ pts: stretch(part, i as 0 | 1, v) })))}
        {shape === 'slab' && length('Grosor', part.d, 0, far / 2, d => ({ d: Math.max(0.005, d) }))}
        {shape === 'tube' && length('Grosor al principio', part.r, 0, far / 5, r => ({ r: Math.max(0.003, r), r2: part.r2 ?? part.r }), 2)}
        {shape === 'tube' && length('Grosor al final', part.r2 ?? part.r, 0, far / 5, r2 => ({ r2: Math.max(0, r2) }), 2)}
      </div>
      <h4>Dónde va</h4>
      <div className="fields">
        {length('A la derecha', at[0], -far, far, x => ({ at: [x, at[1], at[2]] }))}
        {length('Altura', at[1], 0, far * 1.25, y => ({ at: [at[0], y, at[2]] }))}
        {length('Hacia delante', at[2], -far, far, z => ({ at: [at[0], at[1], z] }))}
      </div>
      <details open={open.turned}>
        <summary>Girarla</summary>
        <div className="fields">
          {(['Inclinada adelante', 'Como una peonza', 'Tumbada a un lado'] as const).map((label, i) => <Measure key={label} label={label} unit="°" value={rot[i]} min={-180} max={180} step={5} onChange={v => set({ rot: rot.with(i, v) as Part['rot'] }, label)} />)}
        </div>
      </details>
      <details open={open.repeated}>
        <summary>Repetirla</summary>
        <div className="fields">
          <Select label="En espejo" value={mirror} options={MIRRORS} onChange={next => set({ mirror: next })} />
          <Select label="Más veces" value={ring ? 'ring' : row ? 'row' : ''} options={REPEATS} onChange={how => set({ row: how === 'row' ? [Math.max(2, many), big ? 2 : 0.3, 0, 0] : undefined, ring: how === 'ring' ? [Math.max(3, many), big ? 3 : 0.4] : undefined })} />
          {(row || ring) && <Measure label="Cuántas" value={many} min={2} max={24} step={1} onChange={v => { const n = Math.max(1, Math.round(v)); set(ring ? { ring: [n, ring[1]] } : { row: [n, row![1], row![2], row![3]] }, 'many'); }} />}
          {ring && length('Ancho del círculo', ring[1], 0, far * 1.25, r => ({ ring: [ring[0], Math.max(0, r)] }), 2)}
          {row && (['Cada una más a la derecha', 'Cada una más alta', 'Cada una más adelante'] as const).map((label, i) => length(label, gap[i], -far / 2, far / 2, v => ({ row: [row[0], ...gap.with(i, v)] as Part['row'] })))}
        </div>
      </details>
      <details open={open.finished}>
        <summary>Acabado y luz</summary>
        <div className="fields">
          {round && <Select label="Contorno" value={`${sides}`} options={[...new Set([...Object.keys(EDGES).map(Number), sides])].sort((a, b) => a - b).map(n => ({ id: `${n}`, label: EDGES[n] ?? `De ${n} lados` }))} onChange={n => set({ sides: Number(n) })} />}
          {shape === 'box' && length('Cantos redondeados', bevel, 0, big ? 1 : 0.15, v => ({ bevel: Math.max(0, v) }))}
          {shape === 'box' && amount('Ancho de arriba', taper, 2, v => ({ taper: v }))}
          {shape === 'ball' && amount('Irregular', lump, 1, v => ({ lump: Math.min(1, v) }))}
          {amount('Pulido', gloss ?? ('gloss' in MATERIALS[mat] ? (MATERIALS[mat] as { gloss: number }).gloss : 0), 1, v => ({ gloss: Math.min(1, v) }))}
          {amount('Brilla por sí misma', glow, 3, v => ({ glow: v }))}
          {amount('La mueve el viento', sway, 1.5, v => ({ sway: v }))}
        </div>
        <Switch label="Ilumina lo que tiene cerca" hint="Se nota sobre todo de noche" checked={Boolean(light)} onChange={lights => set({ light: lights ? { color: '#ffc27a', power: 1 } : undefined })} />
        {light && (
          <div className="fields">
            {amount('Fuerza de la luz', light.power, 4, v => ({ light: { ...light, power: Math.max(0.1, v) } }))}
            <label className="field"><span>Color de la luz</span><input type="color" value={light.color} onChange={e => set({ light: { ...light, color: e.target.value } }, 'light')} /></label>
          </div>
        )}
      </details>
    </div>
  );
}

const tidy = (value: number): number => Math.round(value * 10) / 10;

/** A number that can be dragged or written. The slider is for what is usual; what is written can go further. */
function Measure({ label, value, min, max, step, unit = '', onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (value: number) => void }): ReactNode {
  const [text, setText] = useState<string | null>(null), shown = tidy(value);
  return (
    <div className="field measure">
      <label>
        <span>{label}</span>
        <input type="number" value={text ?? shown} step={step} onBlur={() => setText(null)} onChange={e => { setText(e.target.value); if (e.target.value !== '' && Number.isFinite(e.target.valueAsNumber)) onChange(e.target.valueAsNumber); }} /><em>{unit}</em>
      </label>
      <input type="range" aria-label={label} min={Math.min(min, shown)} max={Math.max(max, shown)} step={step} value={shown} onChange={e => onChange(Number(e.target.value))} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What is drawn point by point                                         */
/* ------------------------------------------------------------------ */

interface Frame { x: number; y: number; w: number; h: number }

/** What fits all the points with some room around them. */
function frameOf(pts: readonly number[][], both: boolean): Frame {
  const xs = pts.flatMap(p => (both ? [p[0], -p[0]] : [p[0]])), ys = pts.map(p => p[1]), left = Math.min(...xs), top = Math.max(...ys), w = Math.max(...xs) - left, h = top - Math.min(...ys), side = Math.max(w * 0.62, h, 0.1) * 1.35;
  return { x: left + w / 2 - side * 0.8, y: -(top - h / 2) - side / 2, w: side * 1.6, h: side };
}

/** The profile of what is turned, the outline of what is flat or the way of a tube, seen from the front. Its points can be dragged. */
function Outline({ part: { shape, pts }, onChange }: { part: Part; onChange: (pts: number[][]) => void }): ReactNode {
  const svg = useRef<SVGSVGElement>(null), [on, setOn] = useState(0), [held, setHeld] = useState<Frame | null>(null), turned = shape === 'lathe', closed = shape === 'slab', least = closed ? 3 : 2;
  // While something is dragged, the ground does not move under it.
  const frame = held ?? frameOf(pts, turned), dot = frame.h / 34, at = Math.min(on, pts.length - 1), line = pts.map(([x, y]) => `${x},${-y}`).join(' ');
  const move = (e: PointerEvent): void => {
    const now = svg.current, matrix = now?.getScreenCTM();
    if (!held || !now || !matrix) return;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()), round = (v: number): number => Math.round(v * 100) / 100;
    onChange(pts.with(at, [turned ? Math.max(0, round(x)) : round(x), round(-y), ...pts[at].slice(2)]));
  };
  const take = (e: PointerEvent, k: number): void => { svg.current?.setPointerCapture(e.pointerId); setHeld(frame); setOn(k); };
  const between = pts.flatMap((p, k) => (k + 1 < pts.length || closed ? [{ k, p: p.map((v, i) => (v + pts[(k + 1) % pts.length][i]) / 2) }] : []));
  return (
    <div className="outline">
      <svg ref={svg} viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`} style={{ '--dot': `${dot * 0.35}px` } as React.CSSProperties} onPointerMove={move} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)} role="group" aria-label="Puntos de la forma">
        <path className="outline-axis" d={`M0 ${frame.y}V${frame.y + frame.h}M${frame.x} 0H${frame.x + frame.w}`} />
        {turned && <polygon className="outline-body" points={`${line} ${pts.toReversed().map(([x, y]) => `${-x},${-y}`).join(' ')}`} />}
        {closed ? <polygon className="outline-body outline-line" points={line} /> : <polyline className="outline-line" points={line} />}
        {pts.length < 24 && between.map(({ k, p }) => <circle key={`+${k}`} className="outline-more" cx={p[0]} cy={-p[1]} r={dot * 0.7} onPointerDown={e => { onChange([...pts.slice(0, k + 1), p, ...pts.slice(k + 1)]); take(e, k + 1); }}><title>Añadir un punto aquí</title></circle>)}
        {pts.map((p, k) => <circle key={k} className={k === at ? 'outline-dot outline-on' : 'outline-dot'} cx={p[0]} cy={-p[1]} r={dot} onPointerDown={e => take(e, k)} />)}
      </svg>
      <div className="row">
        <p className="hint">{turned ? 'Es medio perfil: al girarlo sale la forma entera. ' : shape === 'tube' ? 'Es su recorrido, visto de frente. ' : ''}Arrastra los puntos grandes, o tira de uno pequeño para añadir otro.</p>
        <Button className="small" disabled={pts.length <= least} onClick={() => { onChange(pts.filter((_, k) => k !== at)); setOn(Math.max(0, at - 1)); }}>Quitar el punto</Button>
      </div>
      {shape === 'tube' && <Measure label="El punto elegido, hacia delante" unit="cm" value={pts[at][2] * 100} min={-150} max={150} step={1} onChange={v => onChange(pts.with(at, [pts[at][0], pts[at][1], v / 100]))} />}
    </div>
  );
}

/** The same thing in the words that an AI would use, to copy it or to bring it from somewhere else. */
function AsText({ lines, onChange }: { lines: readonly string[]; onChange: (parts: Part[]) => void }): ReactNode {
  const [written, setWritten] = useState<string | null>(null), all = lines.join('\n'), read = (text: string): Part[] => partsOf(text.split('\n')).slice(0, MOST);
  // What someone writes stays as they write it, until the pieces change somewhere else.
  const text = written !== null && read(written).map(writePart).join('\n') === all ? written : all, wrong = text.split('\n').flatMap((line, i) => (line.trim() && !partsOf([line]).length ? [i + 1] : []));
  return (
    <details className="as-text">
      <summary>Como texto</summary>
      <p className="hint">Una pieza en cada línea, con las palabras que usa la IA cuando inventa un objeto. Sirve para copiarlo a otro libro.</p>
      <textarea value={text} rows={8} spellCheck={false} aria-label="Las piezas, como texto" onBlur={() => !wrong.length && setWritten(null)} onChange={e => { setWritten(e.target.value); onChange(read(e.target.value)); }} />
      {wrong.length > 0 && <p role="alert">{wrong.length === 1 ? `La línea ${wrong[0]} no se entiende.` : `Las líneas ${wrong.join(', ')} no se entienden.`}</p>}
    </details>
  );
}
