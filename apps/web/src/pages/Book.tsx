/** The programme of a book: how it is drawn, who is in it, where it happens and what can be watched. */
import { ARTS, ids, REGISTERS, timeline, type ArtId, type Bible, type BookInfo, type ChapterInfo, type CharacterDesign, type LocationDesign, type RegisterId, type Scene } from '@nv/core';
import { portrait, view } from '@nv/stage/samples';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { Button, Icon, IconButton, Progress } from '../parts/controls.tsx';
import { Cover } from '../parts/Cover.tsx';
import { CharacterFields, PlaceFields, Slider } from '../parts/editors.tsx';
import { Preview } from '../parts/Preview.tsx';
import { Still } from '../parts/Still.tsx';
import { telling } from '../parts/telling.ts';
import { Title } from '../parts/Title.tsx';
import { attempt, bookmarks, receive, say, useBook, useScenes, useStore } from '../store.ts';
import { useCoverPainter } from './Home.tsx';

const count = (n: number): string => n.toLocaleString('es');
/** Read aloud, about 150 words a minute. */
const span = (seconds: number): string => {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
};

export function BookPage(): ReactNode {
  const { id } = useParams(), book = useBook(id), navigate = useNavigate();
  if (book === undefined) return <div className="page"><TopBar /><Progress label="Abriendo el libro" /></div>;
  if (!book) return <div className="page"><TopBar /><main className="column"><h1>Ese libro ya no está en la biblioteca</h1><Button kind="main" onClick={() => void navigate('/')}>Ver mis libros</Button></main></div>;
  return <Programme book={book} />;
}

function Programme({ book }: { book: BookInfo }): ReactNode {
  const { bible } = book, skin = SKINS[bible?.arts.now ?? 'watercolor'];
  const firstDone = book.chapters.findIndex(c => c.scenes.length > 0), scenes = useScenes(book.id, Math.max(0, firstDone), book.chapters[firstDone], firstDone !== -1);
  useCoverPainter(book, scenes ?? []);
  return (
    <div className="page" style={skinVars(skin)}>
      <TopBar />
      <main className="programme">
        <Head book={book} />
        {bible && <ArtDirection book={book} bible={bible} />}
        <Chapters book={book} />
        {bible && bible.characters.length > 0 && <Cast book={book} bible={bible} />}
        {bible && bible.places.length > 0 && <Places book={book} bible={bible} />}
        <About book={book} />
      </main>
    </div>
  );
}

const WORKING = new Set(['queued', 'directing', 'voicing']);

function Head({ book }: { book: BookInfo }): ReactNode {
  const navigate = useNavigate(), app = useStore(s => s.app), { bible } = book;
  const done = book.chapters.findIndex(c => c.scenes.length > 0), busy = book.chapters.findIndex(c => c.status === 'queued' || c.status === 'directing'), mark = bookmarks.get(book.id);
  const provider = app?.providers.find(p => p.id === app.settings.provider);
  const start = mark && book.chapters[mark.chapter]?.scenes.length ? mark.chapter : done;
  return (
    <header className="head">
      <Cover book={{ ...book, art: bible?.arts.now ?? null }} className="head-cover" />
      <div>
        <Title key={bible?.arts.now} text={book.title} />
        {book.author && <p className="head-author">{book.author}</p>}
        <p className="head-logline">{bible?.logline || `${count(book.words)} palabras en ${book.chapters.length === 1 ? 'un capítulo' : `${count(book.chapters.length)} capítulos`}. Verla entera llevaría unas ${span((book.words / 150) * 60)}.`}</p>
        {done !== -1 ? (
          <div className="row"><Button kind="main" icon="play" onClick={() => void navigate(`/ver/${book.id}/${start + 1}`)}>{mark && (mark.chapter || mark.scene || mark.beat) ? 'Seguir viendo' : 'Ver desde el principio'}</Button></div>
        ) : busy !== -1 ? (
          <div className="head-busy" role="status">
            <p>{book.surveying ? 'Leyendo una muestra del libro para decidir cómo se ve…' : 'Repartiendo el primer capítulo en escenas…'}</p>
            <Progress value={book.chapters[busy].progress || undefined} label="Dirigiendo" />
            <Button onClick={() => void attempt(api.stop(book.id, busy))}>Parar</Button>
          </div>
        ) : (
          <>
            <div className="row"><Button kind="main" onClick={() => void attempt(api.direct(book.id, 0))}>Empezar a dirigir</Button></div>
            {app && (
              <p className="head-who">
                {app.settings.provider === 'none' ? 'Sin IA: el motor improvisará con lo que reconozca en el texto.' : `Dirige ${PROVIDER_NAMES[app.settings.provider]}${app.settings.model ? ` (${app.settings.model})` : ''}.`}
                {provider && !provider.ready && <strong> {provider.detail}.</strong>} <Link to="/ajustes">Cambiar</Link>
              </p>
            )}
          </>
        )}
      </div>
    </header>
  );
}

const PROVIDER_NAMES: Record<string, string> = { 'claude-cli': 'Claude Code', 'claude-api': 'Claude', openrouter: 'OpenRouter', lmstudio: 'LM Studio', none: 'nadie' };

const LAYERS: Record<RegisterId, string> = { now: 'La historia', memory: 'Los recuerdos', dream: 'Los sueños', tale: 'Los cuentos dentro del cuento' };

function ArtDirection({ book, bible }: { book: BookInfo; bible: Bible }): ReactNode {
  const set = (register: RegisterId, art: ArtId): void => void attempt(api.edit(book.id, { arts: { [register]: art } })).then(b => b && receive(b));
  return (
    <section className="arts" aria-label="Dirección de arte">
      {(Object.keys(REGISTERS) as RegisterId[]).map(register => {
        const art = bible.arts[register], { paper, ink, title } = SKINS[art];
        return (
          <label key={register} style={{ background: paper, color: ink }}>
            <span>{LAYERS[register]}</span>
            <select value={art} onChange={e => set(register, e.target.value as ArtId)} style={{ fontFamily: title.family, fontWeight: title.weight, fontStyle: title.italic ? 'italic' : undefined, textTransform: title.caps ? 'uppercase' : undefined }}>
              {ids(ARTS).map(id => <option key={id} value={id}>{ARTS[id].label}</option>)}
            </select>
          </label>
        );
      })}
      {bible.arts.why && <p>{bible.arts.why}</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Chapters                                                             */
/* ------------------------------------------------------------------ */

function Chapters({ book }: { book: BookInfo }): ReactNode {
  const records = useStore(s => Boolean(s.app?.settings.voices && s.app.voices.some(v => v.language === book.language.slice(0, 2))));
  return (
    <section>
      <h2>Capítulos</h2>
      <ol className="chapters">
        {book.chapters.map((info, n) => <Chapter key={n} book={book.id} bible={book.bible} n={n} info={info} started={Boolean(book.bible)} records={records} news={`${info.status}/${info.progress ?? ''}/${info.edition}/${info.error ?? ''}/${info.notice ?? ''}`} />)}
      </ol>
    </section>
  );
}

/** Long novels have hundreds of chapters and an event arrives several times a second: only what changed is drawn again. */
const Chapter = memo(function Chapter({ book, bible, n, info, started, records }: { book: string; bible: Bible | null; n: number; info: ChapterInfo; started: boolean; records: boolean; news: string }): ReactNode {
  const ref = useRef<HTMLLIElement>(null), near = useNear(ref), directed = info.scenes.length > 0;
  const scenes = useScenes(book, n, info, near && directed), { status } = info, name = info.title || `Capítulo ${n + 1}`;
  const length = scenes ? scenes.reduce((sum, s) => sum + timeline(s).duration, 0) : (info.words / 150) * 60;
  const direct = (again = false): void => void attempt(api.direct(book, n, again));
  return (
    <li ref={ref} className="chapter">
      <div className="chapter-line">
        <span className="chapter-number">{n + 1}</span>
        <h3>{directed ? <Link to={`/ver/${book}/${n + 1}`}>{name}</Link> : name}</h3>
        <p>{directed && `${info.scenes.length} ${info.scenes.length === 1 ? 'escena' : 'escenas'}, `}{span(length)}</p>
        <div className="row">
          {status === 'idle' && <Button onClick={() => direct()}>Dirigir</Button>}
          {status === 'error' && <Button onClick={() => direct(directed)}>Reintentar</Button>}
          {(status === 'queued' || status === 'directing') && <IconButton icon="stop" label={status === 'queued' ? 'Quitar de la cola' : 'Parar'} onClick={() => void attempt(api.stop(book, n))} />}
          {status === 'ready' && records && info.voiced < info.scenes.length && <Button onClick={() => void attempt(api.voice(book, n))}>Grabar voces</Button>}
          {status === 'ready' && directed && <IconButton icon="redo" label="Dirigir de nuevo" onClick={() => { if (confirm(`¿Dirigir de nuevo «${name}»? Se perderán sus escenas y sus voces actuales.`)) direct(true); }} />}
          {directed && <Link className="icon-button chapter-play" to={`/ver/${book}/${n + 1}`} aria-label={`Ver ${name}`} title="Ver"><Icon id="play" /></Link>}
        </div>
      </div>
      {WORKING.has(status) && (
        <div className="chapter-work" role="status">
          <span>{status === 'queued' ? 'En cola' : status === 'voicing' ? `Grabando voces: ${info.voiced} de ${info.scenes.length}` : !started ? 'Decidiendo cómo se ve el libro' : 'Dirigiendo'}</span>
          {status !== 'queued' && <Progress value={info.progress || undefined} label={name} />}
        </div>
      )}
      {info.error && status === 'error' && <p className="chapter-error" role="alert">{info.error}</p>}
      {info.notice && status !== 'error' && <p className="chapter-notice">{info.notice}</p>}
      {bible && directed && <Storyboard book={book} n={n} bible={bible} scenes={scenes} expected={info.scenes.length} />}
    </li>
  );
}, (a, b) => a.news === b.news && a.bible === b.bible && a.started === b.started && a.records === b.records);

function useNear(ref: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && setNear(true), { rootMargin: '400px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

function Storyboard({ book, n, bible, scenes, expected }: { book: string; n: number; bible: Bible; scenes: Scene[] | null; expected: number }): ReactNode {
  return (
    <ol className="board">
      {scenes ? scenes.map((scene, i) => (
        <li key={scene.id}>
          <Link to={`/ver/${book}/${n + 1}?escena=${i + 1}`} title={`Ver desde «${scene.title}»`}>
            <Still bible={bible} scene={scene} beat={telling(scene)} art={scene.art ?? bible.arts[scene.register]} width={288} height={162} />
            <span>{scene.title}</span>
          </Link>
        </li>
      )) : Array.from({ length: Math.min(8, expected) }, (_, i) => <li key={i}><div className="still" style={{ aspectRatio: '288 / 162' }} /></li>)}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Cast and places                                                      */
/* ------------------------------------------------------------------ */

const ONCE = 24;

function Cast({ book, bible }: { book: BookInfo; bible: Bible }): ReactNode {
  const [editing, setEditing] = useState<string | null>(null), [all, setAll] = useState(false);
  const shown = all ? bible.characters : bible.characters.slice(0, ONCE), who = bible.characters.find(c => c.id === editing);
  return (
    <section>
      <h2>Reparto</h2>
      <ul className="cast">
        {shown.map(c => <li key={c.id}><Portrait bible={bible} design={c} onOpen={() => setEditing(c.id)} /></li>)}
      </ul>
      {shown.length < bible.characters.length && <Button onClick={() => setAll(true)}>Ver los {bible.characters.length}</Button>}
      {who && <CharacterEditor key={who.id} book={book.id} bible={bible} design={who} onClose={() => setEditing(null)} />}
    </section>
  );
}

const Portrait = memo(function Portrait({ bible, design, onOpen }: { bible: Bible; design: CharacterDesign; onOpen: () => void }): ReactNode {
  const scene = useMemo(() => portrait(design), [design]);
  return (
    <button type="button" onClick={onOpen}>
      <Still bible={bible} scene={scene} art={bible.arts.now} width={220} height={280} />
      <b>{design.name}</b>
      {design.role && <small>{design.role}</small>}
    </button>
  );
}, (a, b) => a.design === b.design && a.bible.arts.now === b.bible.arts.now);

/** The scene where each place is first seen. */
function useSightings(book: BookInfo, places: readonly LocationDesign[]): Record<string, Scene | undefined> {
  const [seen, setSeen] = useState<Record<string, Scene | undefined>>({});
  const done = book.chapters.flatMap((c, n) => (c.scenes.length > 0 && c.status !== 'directing' ? [n] : [])).slice(0, 40);
  useEffect(() => {
    let here = true;
    void (async () => {
      const found: Record<string, Scene | undefined> = {};
      for (const n of done) {
        if (!here || places.every(p => found[p.id])) return;
        for (const scene of (await api.chapter(book.id, n).catch(() => null))?.scenes ?? []) found[scene.place] ??= scene;
        if (here) setSeen({ ...found });
      }
    })();
    return () => { here = false; };
  }, [book.id, done.join(), places.length]);
  return seen;
}

function Places({ book, bible }: { book: BookInfo; bible: Bible }): ReactNode {
  const [editing, setEditing] = useState<string | null>(null), [all, setAll] = useState(false), seen = useSightings(book, bible.places);
  const shown = all ? bible.places : bible.places.slice(0, ONCE), place = bible.places.find(p => p.id === editing);
  return (
    <section>
      <h2>Escenarios</h2>
      <ul className="places">
        {shown.map(p => <li key={p.id}><PlaceCard bible={bible} design={p} scene={seen[p.id]} onOpen={() => setEditing(p.id)} /></li>)}
      </ul>
      {shown.length < bible.places.length && <Button onClick={() => setAll(true)}>Ver los {bible.places.length}</Button>}
      {place && <PlaceEditor key={place.id} book={book.id} bible={bible} design={place} scene={seen[place.id]} onClose={() => setEditing(null)} />}
    </section>
  );
}

const viewOf = (place: LocationDesign, scene: Scene | undefined): Scene => view(place, scene ? { time: scene.time, weather: scene.weather, mood: scene.mood } : {});

const PlaceCard = memo(function PlaceCard({ bible, design, scene, onOpen }: { bible: Bible; design: LocationDesign; scene: Scene | undefined; onOpen: () => void }): ReactNode {
  const picture = useMemo(() => viewOf(design, scene), [design, scene?.id]);
  return (
    <button type="button" onClick={onOpen}>
      <Still bible={bible} scene={picture} art={scene?.art ?? bible.arts[scene?.register ?? 'now']} width={384} height={240} />
      <b>{design.name}</b>
    </button>
  );
}, (a, b) => a.design === b.design && a.scene?.id === b.scene?.id && a.bible.arts === b.bible.arts);

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onClose={onClose} onPointerDown={e => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}

function CharacterEditor({ book, bible, design, onClose }: { book: string; bible: Bible; design: CharacterDesign; onClose: () => void }): ReactNode {
  const [draft, setDraft] = useState(design), [saving, setSaving] = useState(false);
  const world = useMemo(() => ({ ...bible, characters: [draft] }), [bible, draft]), scene = useMemo(() => portrait(draft, { shot: 'full' }), [draft]);
  const save = async (): Promise<void> => {
    setSaving(true);
    if (await attempt(api.character(book, design.id, draft))) { say(`${draft.name} se verá así en todas sus escenas.`); onClose(); }
    setSaving(false);
  };
  return (
    <Dialog title={design.name} onClose={onClose}>
      <Preview bible={world} scene={scene} art={bible.arts.now} />
      <div className="dialog-side">
        <header><h2>{design.name}</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        {design.role && <p>{design.role}</p>}
        <CharacterFields value={draft} onChange={change => setDraft(d => ({ ...d, ...change }))} />
        <div className="fields">
          <Slider label="Voz: grave o aguda" value={draft.pitch} min={-1} max={1} step={0.1} onChange={pitch => setDraft(d => ({ ...d, pitch }))} />
          <Slider label="Voz: pausada o rápida" value={draft.pace} min={-1} max={1} step={0.1} onChange={pace => setDraft(d => ({ ...d, pace }))} />
        </div>
        <footer className="row"><Button kind="main" disabled={saving || draft === design} onClick={() => void save()}>Guardar cambios</Button><Button onClick={() => setDraft(design)} disabled={draft === design}>Deshacer</Button></footer>
      </div>
    </Dialog>
  );
}

function PlaceEditor({ book, bible, design, scene, onClose }: { book: string; bible: Bible; design: LocationDesign; scene: Scene | undefined; onClose: () => void }): ReactNode {
  const [draft, setDraft] = useState(design), [saving, setSaving] = useState(false);
  const world = useMemo(() => ({ ...bible, places: [draft] }), [bible, draft]), picture = useMemo(() => viewOf(draft, scene), [draft, scene]);
  const save = async (): Promise<void> => {
    setSaving(true);
    if (await attempt(api.place(book, design.id, draft))) { say(`${draft.name} se verá así en todas sus escenas.`); onClose(); }
    setSaving(false);
  };
  return (
    <Dialog title={design.name} onClose={onClose}>
      <Preview bible={world} scene={picture} art={scene?.art ?? bible.arts[scene?.register ?? 'now']} />
      <div className="dialog-side">
        <header><h2>{design.name}</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        <PlaceFields value={draft} builds={bible.builds} onChange={change => setDraft(d => ({ ...d, ...change }))} />
        <footer className="row"><Button kind="main" disabled={saving || draft === design} onClick={() => void save()}>Guardar cambios</Button><Button onClick={() => setDraft(design)} disabled={draft === design}>Deshacer</Button></footer>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function About({ book }: { book: BookInfo }): ReactNode {
  const navigate = useNavigate(), voices = useStore(s => s.app?.voices), speaks = voices?.find(v => v.language === book.language.slice(0, 2)), { usage } = book;
  const remove = async (): Promise<void> => {
    if (!confirm(`¿Borrar «${book.title}» con sus escenas y sus voces? No se puede deshacer. El archivo original no se toca.`)) return;
    await attempt(api.remove(book.id));
    void navigate('/');
  };
  return (
    <section className="about">
      {speaks && (
        <fieldset>
          <legend>Quién narra</legend>
          {(['low', 'high'] as const).map(v => (
            <label key={v}><input type="radio" name="narrator" checked={book.narrator === v} onChange={() => void attempt(api.edit(book.id, { narrator: v })).then(b => { if (b) { receive(b); if (b.chapters.some(c => c.voiced)) say('Las voces de los capítulos dirigidos se están grabando otra vez.'); } })} />{v === 'low' ? 'Una voz grave' : 'Una voz aguda'}</label>
          ))}
        </fieldset>
      )}
      <p>
        {count(book.words)} palabras, {{ pdf: 'leídas de un PDF', epub: 'leídas de un EPUB', text: 'leídas de un archivo de texto', demo: 'escritas para esta aplicación' }[book.format]}.
        {usage.calls > 0 && ` Dirigirlo ha costado ${count(usage.calls)} ${usage.calls === 1 ? 'consulta' : 'consultas'} a la IA: ${count(usage.input)} tokens leídos y ${count(usage.output)} escritos.`}
        {voices && !speaks && ' No hay una voz instalada para su idioma: leerá la del navegador.'}
      </p>
      <Button kind="quiet" icon="trash" onClick={() => void remove()}>Borrar el libro</Button>
    </section>
  );
}
