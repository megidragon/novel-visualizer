/** Forms made out of the visual vocabulary: anything the director can choose, a person can change. */
import {
  ACCESSORIES, AGES, BACKDROPS, BEARDS, BUILDS, CULTURES, FIGURES, FLORA, HAIRS, HEADWEARS, HELD, ids, LANDFORMS, LAYOUTS, OUTFITS, PROPS, ROOMS, SPECIES, STRUCTURES, SURFACES, TRAITS, WATERS,
  type CharacterDesign, type Entry, type LocationDesign,
} from '@nv/core';
import type { ReactNode } from 'react';
import { Select } from './controls.tsx';

export const options = <K extends string>(catalog: Record<K, Entry>): { id: K; label: string }[] => ids(catalog).map(id => ({ id, label: catalog[id].label }));
const sorted = <K extends string>(catalog: Record<K, Entry>): { id: K; label: string }[] => options(catalog).sort((a, b) => a.label.localeCompare(b.label, 'es'));

const PROP_OPTIONS = Object.entries(PROPS).map(([id, prop]) => ({ id, label: prop.label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));

/** A short list the reader can add to and take from. */
export function Bag<T extends string>({ label, value, options, most, onChange }: { label: string; value: readonly T[]; options: readonly { id: T; label: string }[]; most: number; onChange: (value: T[]) => void }): ReactNode {
  const name = (id: T): string => options.find(o => o.id === id)?.label ?? id;
  return (
    <div className="field bag" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {value.map((id, i) => <button key={`${id}${i}`} type="button" className="chip" title={`Quitar ${name(id).toLowerCase()}`} onClick={() => onChange(value.filter((_, k) => k !== i))}>{name(id)}<i aria-hidden="true">×</i></button>)}
        {value.length < most && (
          <select value="" aria-label={`Añadir a ${label.toLowerCase()}`} onChange={e => e.target.value && onChange([...value, e.target.value as T])}>
            <option value="">Añadir…</option>
            {options.filter(o => !value.includes(o.id)).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

export function Colors({ label, value, most, onChange }: { label: string; value: readonly string[]; most: number; onChange: (value: string[]) => void }): ReactNode {
  return (
    <div className="field colors" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {value.map((color, i) => <input key={i} type="color" value={color} aria-label={`${label} ${i + 1}`} onChange={e => onChange(value.map((c, k) => (k === i ? e.target.value : c)))} />)}
        {value.length < most && <button type="button" className="chip" onClick={() => onChange([...value, '#c9a45a'])}>Añadir</button>}
      </div>
    </div>
  );
}

export const Slider = ({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }): ReactNode => (
  <label className="field"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} /></label>
);

const PEOPLE = new Set(['human', 'robot', 'golem', 'skeleton']);

export function CharacterFields({ value: c, onChange }: { value: CharacterDesign; onChange: (change: Partial<CharacterDesign>) => void }): ReactNode {
  const person = PEOPLE.has(c.species), human = c.species === 'human';
  return (
    <div className="fields">
      <Select label="Especie" value={c.species} options={options(SPECIES)} onChange={species => onChange({ species })} />
      <Select label="Edad" value={c.age} options={options(AGES)} onChange={age => onChange({ age })} />
      <Select label="Figura" value={c.figure} options={options(FIGURES)} onChange={figure => onChange({ figure })} />
      <Select label="Complexión" value={c.build} options={options(BUILDS)} onChange={build => onChange({ build })} />
      <Slider label="Estatura" value={c.height} min={0.4} max={2.4} step={0.02} onChange={height => onChange({ height })} />
      <Colors label={person ? 'Colores de la ropa' : 'Colores'} value={c.colors} most={3} onChange={colors => onChange({ colors })} />
      {human && <Select label="Peinado" value={c.hair} options={options(HAIRS)} onChange={hair => onChange({ hair })} />}
      {human && <Select label="Barba" value={c.beard} options={options(BEARDS)} onChange={beard => onChange({ beard })} />}
      {human && <Colors label="Piel, pelo y ojos" value={[c.skin, c.hairColor, c.eyes]} most={3} onChange={([skin, hairColor, eyes]) => onChange({ skin, hairColor, eyes })} />}
      {!human && <Colors label="Ojos" value={[c.eyes]} most={1} onChange={([eyes]) => onChange({ eyes })} />}
      {person && <Select label="Ropa" value={c.outfit} options={sorted(OUTFITS)} onChange={outfit => onChange({ outfit })} />}
      <Select label="En la cabeza" value={c.headwear} options={options(HEADWEARS)} onChange={headwear => onChange({ headwear })} />
      {person && <Select label="En la mano" value={c.held} options={options(HELD)} onChange={held => onChange({ held })} />}
      <Bag label="Complementos" value={c.accessories} most={3} options={options(ACCESSORIES)} onChange={accessories => onChange({ accessories })} />
      <Bag label="Rasgos" value={c.traits} most={4} options={options(TRAITS)} onChange={traits => onChange({ traits })} />
    </div>
  );
}

export function PlaceFields({ value: p, builds = [], onChange }: { value: LocationDesign; builds?: { id: string; name: string }[]; onChange: (change: Partial<LocationDesign>) => void }): ReactNode {
  const things = [...builds.map(b => ({ id: b.id, label: b.name })), ...PROP_OPTIONS];
  return (
    <div className="fields">
      <Select label="Es" value={p.inside ? 'in' : 'out'} options={[{ id: 'out', label: 'Un exterior' }, { id: 'in', label: 'Un interior' }]} onChange={v => onChange({ inside: v === 'in' })} />
      <Select label="Cultura" value={p.culture} options={options(CULTURES)} onChange={culture => onChange({ culture })} />
      {p.inside && <Select label="Estancia" value={p.room} options={sorted(ROOMS)} onChange={room => onChange({ room })} />}
      {!p.inside && <Select label="Relieve" value={p.land} options={options(LANDFORMS)} onChange={land => onChange({ land })} />}
      <Select label="Suelo" value={p.ground ?? ''} options={[{ id: '', label: 'El natural' }, ...options(SURFACES)]} onChange={ground => onChange({ ground: ground || undefined })} />
      {!p.inside && <Select label="Agua" value={p.water} options={options(WATERS)} onChange={water => onChange({ water })} />}
      <Select label="Horizonte" value={p.backdrop} options={options(BACKDROPS)} onChange={backdrop => onChange({ backdrop })} />
      {!p.inside && <Select label="Trazado" value={p.layout} options={options(LAYOUTS)} onChange={layout => onChange({ layout })} />}
      <Select label="Estado" value={p.ruined ? 'ruin' : 'whole'} options={[{ id: 'whole', label: 'Entero' }, { id: 'ruin', label: 'En ruinas' }]} onChange={v => onChange({ ruined: v === 'ruin' })} />
      <Colors label="Colores" value={p.colors} most={4} onChange={colors => onChange({ colors })} />
      {!p.inside && <Bag label="Edificios" value={p.structures} most={4} options={sorted(STRUCTURES)} onChange={structures => onChange({ structures })} />}
      {!p.inside && <Bag label="Plantas" value={p.flora} most={4} options={options(FLORA)} onChange={flora => onChange({ flora })} />}
      <Bag label="Objetos" value={p.props} most={10} options={things} onChange={props => onChange({ props })} />
    </div>
  );
}
