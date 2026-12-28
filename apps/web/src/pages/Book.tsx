/** The programme of a book: how it is drawn, who is in it, where it happens and what can be watched. */
import { ARTS, ids, isPending, isWorking, REGISTERS, timeline, type ArtId, type Bible, type BookInfo, type ChapterInfo, type CharacterDesign, type Director, type LocationDesign, type ProviderStatus, type RegisterId, type Scene } from '@nv/core';
import { portrait, view } from '@nv/stage/samples';
import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { AgentNews, TokenField } from '../parts/agent.tsx';
import { KeyField, ModelFields } from '../parts/ai.tsx';
import { Button, Icon, IconButton, Progress, Select } from '../parts/controls.tsx';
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

/** Null until the settings arrive. */
function useDirector(book: BookInfo): (Director & { status: ProviderStatus | undefined }) | null {
  const app = useStore(s => s.app);
  if (!app) return null;
  const { provider, model, effort } = book.director ?? app.settings;
  return { provider, model, effort, status: app.providers.find(p => p.id === provider) };
}

function Head({ book }: { book: BookInfo }): ReactNode {
  const navigate = useNavigate(), director = useDirector(book), { bible } = book;
  const done = book.chapters.findIndex(c => c.scenes.length > 0), busy = book.chapters.findIndex(c => c.status === 'queued' || c.status === 'directing'), mark = bookmarks.get(book.id);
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
        ) : busy !== -1 && book.agent ? (
          <div className="head-busy">
            <AgentNews book={book} />
            <Progress value={book.chapters[busy].progress || undefined} label="Dirigiendo" />
            <div className="row"><Button onClick={toDesk}>Ver el token y la documentación</Button><Button kind="quiet" onClick={() => void attempt(api.stop(book.id, busy))}>Parar</Button></div>
          </div>
        ) : busy !== -1 ? (
          <div className="head-busy" role="status">
            <p>{book.surveying ? 'Leyendo una muestra del libro para decidir cómo se ve…' : 'Repartiendo el primer capítulo en escenas…'}</p>
            <Progress value={book.chapters[busy].progress || undefined} label="Dirigiendo" />
            <Button onClick={() => void attempt(api.stop(book.id, busy))}>Parar</Button>
          </div>
        ) : (
          <>
            <div className="row"><Button kind="main" disabled={book.index.progress !== undefined} onClick={() => void attempt(api.direct(book.id, 0))}>Empezar a dirigir</Button></div>
            {director && (
              <p className="head-who">
                {director.provider === 'none' ? 'Sin IA: el motor improvisará con lo que reconozca en el texto.' : director.provider === 'agent' ? 'Dirige tu Claude Code o tu Codex, con tu token.' : `Dirige ${director.status?.label ?? 'una IA que ya no está'}${director.model ? ` (${director.model})` : ''}.`}
                {director.status && !director.status.ready && <strong> {director.status.detail}.</strong>} <a href={`#${DESK}`} onClick={e => { e.preventDefault(); toDesk(); }}>Cambiar</a>
              </p>
            )}
          </>
        )}
      </div>
    </header>
  );
}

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

const DESK = 'quien-dirige';
const toDesk = (): void => document.getElementById(DESK)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

/** Where this list of chapters comes from, and whether it can be trusted. */
function origin({ index, chapters }: BookInfo): string {
  const total = chapters.length, all = total === 1 ? 'un capítulo' : `${count(total)} capítulos`;
  switch (index.from) {
    case 'contents': return `Son los del índice que trae el archivo: ${all}.`;
    case 'headings': return `El archivo no trae índice. Por los títulos del texto, ${total === 1 ? 'parece' : 'parecen'} ${all}.`;
    case 'none': return total === 1 ? 'El archivo no trae índice ni títulos que se reconozcan, así que todo el texto está en un capítulo.' : `El archivo no trae índice ni títulos que se reconozcan, así que el texto está cortado en ${count(total)} partes parecidas.`;
    case 'ai': return `Índice hecho con ${index.by ?? 'IA'}: ${all}.${index.left ? ` Quedaron fuera ${count(index.left)} palabras que no son de la historia.` : ''}`;
    default: return `Se reconocieron al cargar el libro: ${all}.`;
  }
}

/** The AI of this book, its index and how many chapters to direct. */
function Desk({ book }: { book: BookInfo }): ReactNode {
  const director = useDirector(book), providers = useStore(s => s.app?.providers), [amount, setAmount] = useState('5');
  const { index } = book, looking = index.progress !== undefined, working = book.chapters.filter(isWorking).length, pending = book.chapters.filter(isPending).length, first = book.chapters.findIndex(isPending);
  if (!director || !providers) return null;
  const choose = (change: Partial<Director> | null): void => void attempt(api.edit(book.id, { director: change })).then(b => b && receive(b));
  const send = (work: Promise<BookInfo>): void => void attempt(work).then(b => b && receive(b));
  const name = director.status?.label ?? 'esa IA', number = Math.min(pending, Math.max(1, Math.round(Number(amount)) || 1));
  const look = (): void => {
    if (book.chapters.some(c => c.scenes.length) && !confirm(`¿Buscar los capítulos otra vez con ${name}? Los que queden iguales conservan sus escenas y sus voces. El índice de ahora se guarda por si quieres volver a él.`)) return;
    send(api.index(book.id));
  };
  const direct = (event: FormEvent): void => {
    event.preventDefault();
    send(api.directNext(book.id, number));
  };
  return (
    <div className="desk" id={DESK}>
      <div className="desk-ai">
        <h3>Quién dirige este libro</h3>
        <div className="fields">
          <Select label="IA" value={director.provider} options={providers.map(p => ({ id: p.id, label: p.ready ? p.label : `${p.label} (sin configurar)` }))} onChange={provider => choose({ provider })} />
          <ModelFields director={director} status={director.status} onChange={choose} />
        </div>
        {director.status && !director.status.ready && <p className="desk-trouble" role="alert">{director.status.detail}.</p>}
        {director.provider === 'agent' && <TokenField book={book.id} />}
        {book.agent && <div className="desk-agent"><AgentNews book={book} /></div>}
        {!director.status?.ready && <KeyField key={director.provider} status={director.status} />}
        <p className="hint">
          {book.director ? 'Elegida solo para este libro. ' : 'Es la de Ajustes. Lo que cambies aquí vale solo para este libro. '}
          {book.director && <button type="button" className="desk-link" onClick={() => choose(null)}>Usar la de Ajustes</button>}
        </p>
      </div>

      <div className="desk-index">
        <h3>Índice de capítulos</h3>
        <p>{origin(book)}</p>
        {looking ? (
          <div className="desk-looking" role="status">
            <span>Buscando los capítulos con {name}</span>
            <Progress value={index.progress || undefined} label="Buscando los capítulos" />
            <Button onClick={() => send(api.stopAll(book.id))}>Parar</Button>
          </div>
        ) : (
          <div className="row">
            <Button kind={index.from === 'none' ? 'main' : 'plain'} disabled={director.provider === 'none' || working > 0} onClick={look}>{index.from === 'ai' ? 'Rehacerlo con IA' : 'Hacerlo con IA'}</Button>
            {index.undo && <Button kind="quiet" icon="redo" disabled={working > 0} onClick={() => send(api.undoIndex(book.id))}>Volver al anterior</Button>}
          </div>
        )}
        {index.error && !looking && <p className="desk-trouble" role="alert">No se pudo hacer el índice. {index.error}</p>}
        {!looking && (working > 0 ? <p className="hint">Mientras se dirige algún capítulo, el índice no se puede cambiar.</p> : director.provider === 'none' && <p className="hint">Para hacerlo hace falta elegir una IA.</p>)}
      </div>

      <form className="desk-order" onSubmit={direct}>
        {pending > 0 ? (
          <>
            {pending === 1 ? <b>Queda un capítulo por dirigir.</b> : <label>Próximos capítulos <input type="number" inputMode="numeric" min={1} max={pending} value={Number(amount) > pending ? String(pending) : amount} disabled={looking} onChange={e => setAmount(e.target.value)} /></label>}
            <Button kind="main" type="submit" disabled={looking}>Dirigir</Button>
            {number < pending && <Button kind="quiet" disabled={looking} onClick={() => setAmount(String(pending))}>Todos los que faltan ({count(pending)})</Button>}
            <p className="hint">{pending === 1 ? 'Es' : 'Van en orden, desde'} el {first + 1}{book.chapters[first]?.title ? `, «${book.chapters[first].title}»` : ''}.</p>
          </>
        ) : <p>{working ? 'Todos los capítulos están dirigidos o en marcha.' : 'Todos los capítulos están dirigidos.'}</p>}
        {working > 0 && <Button icon="stop" onClick={() => send(api.stopAll(book.id))}>Parar {working === 1 ? 'el que está en marcha' : `los ${count(working)} en marcha`}</Button>}
      </form>
    </div>
  );
}

function Chapters({ book }: { book: BookInfo }): ReactNode {
  const records = useStore(s => Boolean(s.app?.settings.voices && s.app.voices.some(v => v.language === book.language.slice(0, 2))));
  const { edition, progress } = book.index;
  return (
    <section>
      <h2>Capítulos</h2>
      {book.format !== 'demo' && <Desk book={book} />}
      <ol className="chapters">
        {book.chapters.map((info, n) => <Chapter key={`${edition}/${n}`} locked={progress !== undefined} book={book.id} bible={book.bible} n={n} info={info} started={Boolean(book.bible)} records={records} news={`${info.status}/${info.progress ?? ''}/${info.edition}/${info.error ?? ''}/${info.notice ?? ''}`} />)}
      </ol>
    </section>
  );
}

/** Long novels have hundreds of chapters and an event arrives several times a second: only what changed is drawn again. */
const Chapter = memo(function Chapter({ book, bible, n, info, started, records, locked }: { book: string; bible: Bible | null; n: number; info: ChapterInfo; started: boolean; records: boolean; locked: boolean; news: string }): ReactNode {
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
          {status === 'idle' && <Button disabled={locked} onClick={() => direct()}>Dirigir</Button>}
          {status === 'error' && <Button disabled={locked} onClick={() => direct(directed)}>Reintentar</Button>}
          {(status === 'queued' || status === 'directing') && <IconButton icon="stop" label={status === 'queued' ? 'Quitar de la cola' : 'Parar'} onClick={() => void attempt(api.stop(book, n))} />}
          {status === 'ready' && records && info.voiced < info.scenes.length && <Button disabled={locked} onClick={() => void attempt(api.voice(book, n))}>Grabar voces</Button>}
          {status === 'ready' && directed && <IconButton icon="redo" label="Dirigir de nuevo" disabled={locked} onClick={() => { if (confirm(`¿Dirigir de nuevo «${name}»? Se perderán sus escenas y sus voces actuales.`)) direct(true); }} />}
          {directed && <Link className="icon-button chapter-play" to={`/ver/${book}/${n + 1}`} aria-label={`Ver ${name}`} title="Ver"><Icon id="play" /></Link>}
        </div>
      </div>
      {isWorking(info) && (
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
}, (a, b) => a.news === b.news && a.bible === b.bible && a.started === b.started && a.records === b.records && a.locked === b.locked);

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
            <label key={v}><input type="radio" name="narrator" checked={book.narrator === v} disabled={book.index.progress !== undefined} onChange={() => void attempt(api.edit(book.id, { narrator: v })).then(b => { if (b) { receive(b); if (b.chapters.some(c => c.voiced)) say('Las voces de los capítulos dirigidos se están grabando otra vez.'); } })} />{v === 'low' ? 'Una voz grave' : 'Una voz aguda'}</label>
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
