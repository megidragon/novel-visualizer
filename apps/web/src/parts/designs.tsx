/** The sheets of what a book is made of, to change someone or somewhere, or to make them from nothing. */
import {
  guessPeople, improviseCharacter, improvisePlace, mainCulture, plain, randomCharacter, rng, type ArtId, type Bible, type CharacterDesign, type Line, type LocationDesign, type Scene,
} from '@nv/core';
import { portrait, STUDIO, view } from '@nv/stage/samples';
import { useMemo, useState, type ReactNode } from 'react';
import { api, type Designs } from '../api.ts';
import { attempt, say, shelve } from '../store.ts';
import { Button, IconButton, TextField } from './controls.tsx';
import { Dialog } from './Dialog.tsx';
import { CharacterFields, PlaceFields, Slider } from './editors.tsx';
import { Preview } from './Preview.tsx';
import { randomPlace } from './random.ts';

export const viewOf = (place: LocationDesign, scene: Pick<Scene, 'time' | 'weather' | 'mood'> | undefined): Scene => view(place, scene ? { time: scene.time, weather: scene.weather, mood: scene.mood } : {});

/** An object by itself, to see what it is like. */
export const display = (item: string, big = false): Scene => ({
  id: `thing-${item}`, chapter: 0, index: 0, title: '', place: STUDIO, time: 'morning', weather: [], mood: 'serene', register: 'now', cast: [], props: [{ item, at: 'center' }],
  beats: [{ line: 0, kind: 'n', text: '', shot: big ? 'establishing' : 'detail', on: item, move: 'static', acts: [], take: 'thing' }],
});

/** Keeps a design in the book, or makes it if it is new. Resolves to it, or to nothing if it could not be done. */
export async function keepDesign<K extends keyof Designs>(book: string, kind: K, design: Designs[K], id: string | null): Promise<Designs[K] | undefined> {
  const kept = await attempt(id === null ? api.make(book, kind, design) : api.change(book, kind, id, design));
  if (kept) shelve(book, kind, kept.id, kept);
  return kept;
}

/** Throws a design away. The server refuses while some scene needs it, and says which. */
export async function dropDesign(book: string, kind: keyof Designs, id: string, name: string): Promise<boolean> {
  if (!confirm(`¿Borrar «${name}» del libro?`)) return false;
  const gone = await attempt(api.discard(book, kind, id).then(() => true));
  if (gone) shelve(book, kind, id, null);
  return gone ?? false;
}

export interface SheetProps<T> {
  book: string;
  bible: Bible;
  /** Without one, it is made. */
  design?: T;
  onClose: () => void;
  /** With what has been kept. */
  onDone?: (kept: T) => void;
}

interface SheetFrameProps {
  title: string;
  fresh: boolean;
  name: string;
  changed: boolean;
  make: string;
  picture: ReactNode;
  children: ReactNode;
  save: () => Promise<boolean>;
  reset: () => void;
  drop?: () => Promise<boolean>;
  onClose: () => void;
}

/** The picture on one side, what can be changed on the other and what to do with it below. */
export function SheetFrame({ title, fresh, name, changed, make, picture, children, save, reset, drop, onClose }: SheetFrameProps): ReactNode {
  const [saving, setSaving] = useState(false);
  const run = async (work: () => Promise<boolean>): Promise<void> => {
    setSaving(true);
    const done = await work();
    setSaving(false);
    if (done) onClose();
  };
  return (
    <Dialog title={title} onClose={onClose}>
      {picture}
      <div className="dialog-side">
        <header><h2>{title}</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        {children}
        <footer className="row">
          <Button kind="main" disabled={saving || !name.trim() || (!fresh && !changed)} onClick={() => void run(save)}>{fresh ? make : 'Guardar cambios'}</Button>
          {!fresh && <Button disabled={!changed} onClick={reset}>Deshacer</Button>}
          <span className="spread" />
          {drop && <Button kind="quiet" icon="trash" disabled={saving} onClick={() => void run(drop)}>Borrar</Button>}
        </footer>
      </div>
    </Dialog>
  );
}

const called = ({ name, aliases }: CharacterDesign, by: string): boolean => [name, ...aliases].some(n => plain(n) === plain(by));

/** `name` and `lines`: who is wanted and the text that talks about them, to dress them as it says. */
export function CharacterSheet({ book, bible, design, name = '', lines = [], onClose, onDone }: SheetProps<CharacterDesign> & { name?: string; lines?: readonly Line[] }): ReactNode {
  const culture = useMemo(() => mainCulture(bible, lines.map(l => l.text).join(' ')), [bible, lines]);
  const told = useMemo(() => (design ? [] : guessPeople(lines, culture)), [design, lines, culture]);
  const dressed = (as: string): CharacterDesign => told.find(c => called(c, as)) ?? improviseCharacter(as.trim() || 'Alguien', culture);
  const [start] = useState(() => design ?? { ...dressed(name), name }), [draft, setDraft] = useState(start), [aliases, setAliases] = useState(start.aliases.join(', ')), [own, setOwn] = useState(Boolean(design)), [near, setNear] = useState(false);
  const change = (part: Partial<CharacterDesign>): void => { setOwn(true); setDraft(d => ({ ...d, ...part })); };
  // Until someone touches how they look, it is what their name and the text suggest.
  const rename = (as: string): void => setDraft(d => (own ? { ...d, name: as } : { ...dressed(as), name: as }));
  // Other hair and other clothes, but still the same person.
  const other = (): void => {
    const { id, name, role, aliases, species, figure, age, pitch, pace } = draft;
    change({ ...randomCharacter(rng(`${Math.random()}`), culture, { figure, age }), id, name, role, aliases, species, pitch, pace });
  };
  const world = useMemo(() => ({ ...bible, characters: [draft] }), [bible, draft]), scene = useMemo(() => portrait(draft, { shot: near ? 'close' : 'full' }), [draft, near]);
  const save = async (): Promise<boolean> => {
    const kept = await keepDesign(book, 'characters', { ...draft, aliases: aliases.split(',').map(a => a.trim()).filter(Boolean).slice(0, 8) }, design?.id ?? null);
    if (!kept) return false;
    say(design ? `${kept.name} se verá así en todas sus escenas.` : `${kept.name} ya está en el reparto.`);
    onDone?.(kept);
    return true;
  };
  return (
    <SheetFrame
      title={design ? design.name : 'Nuevo personaje'} fresh={!design} name={draft.name} changed={draft !== start || aliases !== start.aliases.join(', ')} make="Crear personaje" save={save} onClose={onClose}
      reset={() => { setDraft(start); setAliases(start.aliases.join(', ')); }} drop={design && (() => dropDesign(book, 'characters', design.id, design.name))}
      picture={(
        <Preview bible={world} scene={scene} art={bible.arts.now}>
          <div className="preview-actions"><Button icon="dice" onClick={other}>Otro aspecto</Button><Button aria-pressed={near} onClick={() => setNear(!near)}>{near ? 'De cuerpo entero' : 'De cerca'}</Button></div>
        </Preview>
      )}
    >
      <div className="fields fields-name">
        <TextField label="Nombre" value={draft.name} maxLength={60} autoFocus={!design} onChange={e => rename(e.target.value)} />
        <TextField label="Quién es" value={draft.role} maxLength={140} placeholder="El relojero del pueblo" onChange={e => setDraft(d => ({ ...d, role: e.target.value }))} />
        <TextField label="Otros nombres en el texto" value={aliases} placeholder="separados con comas" onChange={e => setAliases(e.target.value)} />
      </div>
      <CharacterFields value={draft} onChange={change} />
      <div className="fields">
        <Slider label="Voz: grave o aguda" value={draft.pitch} min={-1} max={1} step={0.1} onChange={pitch => setDraft(d => ({ ...d, pitch }))} />
        <Slider label="Voz: pausada o rápida" value={draft.pace} min={-1} max={1} step={0.1} onChange={pace => setDraft(d => ({ ...d, pace }))} />
      </div>
    </SheetFrame>
  );
}

/** `scene`: when and how it is seen. `text`: what is said about it, to furnish it. */
export function PlaceSheet({ book, bible, design, scene, art, text = '', onClose, onDone }: SheetProps<LocationDesign> & { scene?: Pick<Scene, 'time' | 'weather' | 'mood'>; art?: ArtId; text?: string }): ReactNode {
  const culture = useMemo(() => mainCulture(bible, text), [bible, text]), furnished = (as: string): LocationDesign => improvisePlace(as.trim() || text, culture);
  const [start] = useState(() => design ?? { ...furnished(''), name: '' }), [draft, setDraft] = useState(start), [own, setOwn] = useState(Boolean(design));
  const change = (part: Partial<LocationDesign>): void => { setOwn(true); setDraft(d => ({ ...d, ...part })); };
  // «La taberna del puerto» already says what there is in it.
  const rename = (as: string): void => setDraft(d => (own ? { ...d, name: as } : { ...furnished(as), name: as }));
  const world = useMemo(() => ({ ...bible, places: [draft] }), [bible, draft]), picture = useMemo(() => viewOf(draft, scene), [draft, scene]);
  const save = async (): Promise<boolean> => {
    const kept = await keepDesign(book, 'places', draft, design?.id ?? null);
    if (!kept) return false;
    say(design ? `${kept.name} se verá así en todas sus escenas.` : `${kept.name} ya está entre los escenarios.`);
    onDone?.(kept);
    return true;
  };
  return (
    <SheetFrame
      title={design ? design.name : 'Nuevo escenario'} fresh={!design} name={draft.name} changed={draft !== start} make="Crear escenario" save={save} reset={() => setDraft(start)} onClose={onClose}
      drop={design && (() => dropDesign(book, 'places', design.id, design.name))}
      picture={(
        <Preview bible={world} scene={picture} art={art ?? bible.arts.now}>
          <div className="preview-actions"><Button icon="dice" onClick={() => change({ ...randomPlace(rng(`${Math.random()}`), culture), id: draft.id, name: draft.name, inside: draft.inside })}>Otro lugar</Button></div>
        </Preview>
      )}
    >
      <div className="fields fields-name"><TextField label="Nombre" value={draft.name} maxLength={80} autoFocus={!design} placeholder="La taberna del puerto" onChange={e => rename(e.target.value)} /></div>
      <PlaceFields value={draft} builds={bible.builds} onChange={change} />
    </SheetFrame>
  );
}
