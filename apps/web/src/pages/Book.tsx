/**
 * The programme of a book for whoever directs it: how it is drawn, who is in it, where it happens and what can be
 * watched. It is also the page of a version, which is the same book directed by someone else.
 */
import { ARTS, ids, isPending, isWorking, PROPS, REGISTERS, timeline, type ArtId, type Bible, type BookInfo, type BuildDesign, type ChapterInfo, type Director, type ProviderStatus, type RegisterId, type Take } from '@nv/core';
import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { AgentNews, TokenField } from '../parts/agent.tsx';
import { ContextFields, KeyField, ModelFields } from '../parts/ai.tsx';
import { BuildSheet } from '../parts/BuildSheet.tsx';
import { Button, Icon, IconButton, Progress, Select } from '../parts/controls.tsx';
import { Cover } from '../parts/Cover.tsx';
import { display } from '../parts/designs.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { asCover } from '../parts/picture.ts';
import { Cast, count, NEW, Places, span, Storyboard, useNear } from '../parts/programme.tsx';
import { Still } from '../parts/Still.tsx';
import { Title } from '../parts/Title.tsx';
import { attempt, bookmarks, chooseTake, receive, say, useBook, useScenes, useStore, useVersions } from '../store.ts';
import { editUrl, madeBy, sourceOf, takeLabel } from '../versions.ts';
import { useCoverPainter } from './Home.tsx';

export function BookPage(): ReactNode {
  const { id } = useParams(), book = useBook(id), navigate = useNavigate();
  if (book === undefined) return <div className="page"><TopBar /><Progress label="Abriendo el libro" /></div>;
  if (!book) return <div className="page"><TopBar /><main className="column"><h1>Ese libro ya no está en la biblioteca</h1><Button kind="main" onClick={() => void navigate('/')}>Ver mis libros</Button></main></div>;
  if (book.guest) return <Navigate to={`/publica/${sourceOf(book)}`} replace />;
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
        {bible && <><Cast book={book} bible={bible} /><Places book={book} bible={bible} /><Things book={book} bible={bible} /></>}
        <Sharing book={book} />
        <About book={book} />
      </main>
    </div>
  );
}

/** Null until the settings arrive. */
function useDirector(book: BookInfo): (Director & { status: ProviderStatus | undefined }) | null {
  const app = useStore(s => s.app);
  if (!app) return null;
  const { provider, model, effort, context } = book.director ?? app.settings;
  return { provider, model, effort, context, status: app.providers.find(p => p.id === provider) };
}

/** Those run on a computer at home and read little at a time. */
const isSmall = ({ provider }: Director): boolean => provider === 'lmstudio' || provider.startsWith('custom-');
const wordsOf = (book: BookInfo): number[] => book.chapters.map(c => c.words);

const goToDesk = (): void => document.getElementById(DESK)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
const ToDesk = ({ children }: { children: ReactNode }): ReactNode => <a href={`#${DESK}`} onClick={e => { e.preventDefault(); goToDesk(); }}>{children}</a>;

function Head({ book }: { book: BookInfo }): ReactNode {
  const navigate = useNavigate(), director = useDirector(book), [editing, setEditing] = useState(false), { bible } = book, source = sourceOf(book);
  const done = book.chapters.findIndex(c => c.scenes.length > 0), busy = book.chapters.findIndex(c => c.status === 'queued' || c.status === 'directing'), saved = bookmarks.get(source);
  // It may be in the version of someone else, and this is about this one.
  const mark = saved && (saved.version ?? source) === book.id && book.chapters[saved.chapter]?.scenes.length ? saved : null, start = mark?.chapter ?? done;
  return (
    <header className="head">
      <Cover book={{ ...book, art: bible?.arts.now ?? null }} className="head-cover" />
      <div>
        <Title key={bible?.arts.now} text={book.title} />
        {book.author && <p className="head-author">{book.author}</p>}
        {book.of ? (
          <p className="head-note">Tu versión de <Link to={`/publica/${source}`}>un libro que publicó {book.of.owner ?? 'otra persona'}</Link>. Lo que cambies aquí no toca la suya.</p>
        ) : (
          <Button kind="quiet" icon="tune" className="head-edit" onClick={() => setEditing(true)}>Cambiar el nombre o la portada</Button>
        )}
        {editing && <Label book={book} onClose={() => setEditing(false)} />}
        <p className="head-logline">{bible?.logline || `${count(book.words)} palabras en ${book.chapters.length === 1 ? 'un capítulo' : `${count(book.chapters.length)} capítulos`}. Verla entera llevaría unas ${span((book.words / 150) * 60)}.`}</p>
        {done !== -1 ? (
          <div className="row">
            <Button kind="main" icon="play" onClick={() => void navigate(`/ver/${book.id}/${start + 1}`)}>{mark && (mark.chapter || mark.scene || mark.beat) ? 'Seguir viendo' : book.of ? 'Ver mi versión' : 'Ver desde el principio'}</Button>
            <Link className="button button-plain" to={editUrl(book.id, start)}><Icon id="pencil" size={18} /><span>Editar</span></Link>
          </div>
        ) : busy !== -1 && book.agent ? (
          <div className="head-busy">
            <AgentNews book={book} />
            <Progress value={book.chapters[busy].progress || undefined} label="Dirigiendo" />
            <div className="row"><Button onClick={goToDesk}>Ver el token y la documentación</Button><Button kind="quiet" onClick={() => void attempt(api.stop(book.id, busy))}>Parar</Button></div>
          </div>
        ) : busy !== -1 ? (
          <div className="head-busy" role="status">
            <p>{book.surveying ? 'Leyendo una muestra del libro para decidir cómo se ve…' : book.of ? `Repartiendo el capítulo ${busy + 1} en escenas…` : 'Repartiendo el primer capítulo en escenas…'}</p>
            <Progress value={book.chapters[busy].progress || undefined} label="Dirigiendo" />
            <Button onClick={() => void attempt(api.stop(book.id, busy))}>Parar</Button>
          </div>
        ) : book.of ? (
          <div className="row"><Button kind="main" onClick={goToDesk}>Elegir un capítulo para dirigirlo</Button></div>
        ) : (
          <>
            <div className="row"><Button kind="main" disabled={book.index.progress !== undefined} onClick={() => void attempt(api.direct(book.id, 0))}>Empezar a dirigir</Button><Link className="button button-plain" to={editUrl(book.id, 0)}><Icon id="pencil" size={18} /><span>Dirigirlo a mano</span></Link></div>
            {director && (
              <p className="head-who">
                {director.provider === 'none' ? 'Sin IA: el motor improvisará con lo que reconozca en el texto.' : director.provider === 'agent' ? 'Dirige tu Claude Code o tu Codex, con tu token.' : `Dirige ${director.status?.label ?? 'una IA que ya no está'}${director.model ? ` (${director.model})` : ''}.`}
                {director.status && !director.status.ready && <strong> {director.status.detail}.</strong>} <ToDesk>Cambiar</ToDesk>
              </p>
            )}
          </>
        )}
      </div>
    </header>
  );
}

/** What the book is called and what it looks like on the shelf. */
function Label({ book, onClose }: { book: BookInfo; onClose: () => void }): ReactNode {
  const [title, setTitle] = useState(book.title), [author, setAuthor] = useState(book.author), [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null), [saving, setSaving] = useState(false);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);
  const choose = (): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0], blob = file && (await asCover(file));
      if (blob) setPicture({ blob, url: URL.createObjectURL(blob) });
      else if (file) say('Esa imagen no se puede abrir. Prueba con un JPG, un PNG o un WebP.', 'error');
    };
    input.click();
  };
  const fresh = async (): Promise<void> => {
    const now = await attempt(api.book(book.id));
    if (now) receive(now);
  };
  const back = async (): Promise<void> => {
    setSaving(true);
    if ((await attempt(api.dropCover(book.id))) !== undefined) await fresh();
    setSaving(false);
  };
  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setSaving(true);
    const kept = !picture || (await attempt(api.chooseCover(book.id, picture.blob))), named = kept && (await attempt(api.edit(book.id, { title, author })));
    setSaving(false);
    if (!named) return;
    receive(named);
    onClose();
  };
  return (
    <Dialog className="dialog dialog-small" title="Nombre y portada" onClose={onClose}>
      <form className="dialog-side" onSubmit={e => void save(e)}>
        <header><h2>Nombre y portada</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        <div className="label">
          <Cover book={{ ...book, title: title || book.title, author, art: book.bible?.arts.now ?? null }} src={picture?.url} />
          <div>
            <label className="field"><span>Título</span><input value={title} required maxLength={200} onChange={e => setTitle(e.target.value)} /></label>
            <label className="field"><span>Autor</span><input value={author} maxLength={200} onChange={e => setAuthor(e.target.value)} /></label>
            <Button onClick={choose}>Elegir otra portada</Button>
            {picture ? <Button kind="quiet" icon="redo" onClick={() => setPicture(null)}>Dejar la de ahora</Button>
              : book.cover?.from === 'own' && <Button kind="quiet" icon="redo" disabled={saving} onClick={() => void back()}>{book.cover.was === 'book' ? 'Volver a la que traía el libro' : 'Quitar la mía'}</Button>}
          </div>
        </div>
        {book.published && <p className="hint">Se verá también así en la biblioteca pública.</p>}
        <footer className="row"><Button kind="main" type="submit" disabled={saving || !title.trim()}>{saving ? 'Guardando…' : 'Guardar'}</Button><Button onClick={onClose}>Cancelar</Button></footer>
      </form>
    </Dialog>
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

const asOption = ({ id, label, ready }: ProviderStatus): { id: ProviderStatus['id']; label: string } => ({ id, label: ready ? label : `${label} (sin configurar)` });

/** How many chapters can wait at once for whoever does not run the application. */
const TURN = 20;

/** The AI of this book, its index and how many chapters to direct. */
function Desk({ book }: { book: BookInfo }): ReactNode {
  const director = useDirector(book), providers = useStore(s => s.app?.providers), admin = useStore(s => s.session?.admin), [amount, setAmount] = useState('5'), [picked, setPicked] = useState<number>(), { hash } = useLocation(), known = Boolean(director && providers);
  const { index } = book, looking = index.progress !== undefined, working = book.chapters.filter(isWorking).length, pending = book.chapters.filter(isPending).length, first = book.chapters.findIndex(isPending);
  // Whoever comes to direct a chapter starts by choosing who does it.
  useEffect(() => { if (known && hash === `#${DESK}`) document.getElementById(DESK)?.scrollIntoView({ block: 'center' }); }, [known, hash]);
  if (!director || !providers) return null;
  const choose = (change: Partial<Director> | null): void => void attempt(api.edit(book.id, { director: change })).then(b => b && receive(b));
  const send = (work: Promise<BookInfo>): void => void attempt(work).then(b => b && receive(b));
  const most = admin ? pending : Math.min(pending, TURN), name = director.status?.label ?? 'esa IA', number = Math.min(most, Math.max(1, Math.round(Number(amount)) || 1));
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
        <h3>{book.of ? 'Quién dirige tu versión' : 'Quién dirige este libro'}</h3>
        <div className="fields">
          <Select label="IA" value={director.provider} options={providers.map(asOption)} onChange={provider => choose({ provider })} />
          <ModelFields director={director} status={director.status} onChange={choose} />
          {director.provider !== 'none' && <ContextFields value={director.context} chapter={{ n: picked ?? Math.max(0, first), words: wordsOf(book) }} small={isSmall(director)} onChange={context => choose({ context })} />}
        </div>
        {director.provider === 'none' && <p className="desk-none">Sin IA, el motor improvisa con lo que reconoce en el texto. Elige una para que lo dirija de verdad.</p>}
        {director.status && !director.status.ready && <p className="desk-trouble" role="alert">{director.status.detail}.</p>}
        {(director.provider === 'agent' || book.agent) && <TokenField book={book.id} />}
        {book.agent && <div className="desk-agent"><AgentNews book={book} /></div>}
        {!director.status?.ready && <KeyField key={director.provider} status={director.status} />}
        <p className="hint">
          {book.director ? 'Elegida solo para este libro. ' : 'Es la de Ajustes. Lo que cambies aquí vale solo para este libro. '}
          {book.director && <button type="button" className="desk-link" onClick={() => choose(null)}>Usar la de Ajustes</button>}
        </p>
      </div>

      {book.of ? <PickChapter book={book} onPick={setPicked} /> : <div className="desk-index">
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
      </div>}

      {(!book.of || working > 0) && <form className="desk-order" onSubmit={direct}>
        {book.of ? null : pending > 0 ? (
          <>
            {pending === 1 ? <b>Queda un capítulo por dirigir.</b> : <label>Próximos capítulos <input type="number" inputMode="numeric" min={1} max={most} value={Number(amount) > most ? String(most) : amount} disabled={looking} onChange={e => setAmount(e.target.value)} /></label>}
            <Button kind="main" type="submit" disabled={looking}>Dirigir</Button>
            {number < most && <Button kind="quiet" disabled={looking} onClick={() => setAmount(String(most))}>{most < pending ? `Los ${most} que caben a la vez` : `Todos los que faltan (${count(pending)})`}</Button>}
            <p className="hint">{pending === 1 ? 'Es' : 'Van en orden, desde'} el {first + 1}{book.chapters[first]?.title ? `, «${book.chapters[first].title}»` : ''}.</p>
          </>
        ) : <p>{working ? 'Todos los capítulos están dirigidos o en marcha.' : 'Todos los capítulos están dirigidos.'}</p>}
        {working > 0 && <Button icon="stop" onClick={() => send(api.stopAll(book.id))}>Parar {working === 1 ? 'el que está en marcha' : `los ${count(working)} en marcha`}</Button>}
      </form>}
    </div>
  );
}

/** In a version, which chapters are directed is up to each one. */
function PickChapter({ book, onPick }: { book: BookInfo; onPick: (chapter: number) => void }): ReactNode {
  const [query] = useSearchParams(), asked = Number(query.get('capitulo')), total = book.chapters.length;
  const [text, setText] = useState(() => String(asked >= 1 && asked <= total ? asked : Math.max(0, book.chapters.findIndex(isPending)) + 1)), n = Math.min(total, Math.max(1, Math.round(Number(text)) || 1)) - 1;
  const info = book.chapters[n], working = isWorking(info), done = info.scenes.length > 0, again = done && !working, [redoing, setRedoing] = useState(false);
  useEffect(() => onPick(n), [n, onPick]);
  const direct = (event: FormEvent): void => {
    event.preventDefault();
    setText(String(n + 1));
    if (again) setRedoing(true);
    else void attempt(api.direct(book.id, n));
  };
  return (
    <>
      <form className="desk-index" onSubmit={direct}>
        <h3>Qué capítulo</h3>
        <p>Dirige los que quieras, en el orden que quieras. En los demás se seguirá viendo lo que haya de otros.</p>
        <div className="desk-pick">
          <label className="field"><span>Capítulo, de 1 a {count(total)}</span><input type="number" inputMode="numeric" min={1} max={total} value={text} onChange={e => setText(e.target.value)} onBlur={() => setText(String(n + 1))} /></label>
          <b>{info.title || `Capítulo ${n + 1}`}</b>
        </div>
        <div className="row">
          <Button kind="main" type="submit" disabled={working}>{working ? 'En marcha' : again ? 'Dirigirlo de nuevo' : 'Dirigirlo a mi manera'}</Button>
          {(!working || done) && <Link className="button button-plain" to={editUrl(book.id, n)}><Icon id="pencil" size={18} /><span>{done ? 'Editarlo' : 'A mano'}</span></Link>}
        </div>
      </form>
      {redoing && <Again book={book.id} n={n} onClose={() => setRedoing(false)} />}
    </>
  );
}

/** Directing a chapter again: with another AI, or with more of the story if that was what it lacked. */
function Again({ book: id, n, onClose }: { book: string; n: number; onClose: () => void }): ReactNode {
  const book = useStore(s => s.open[id])!, usual = useDirector(book), providers = useStore(s => s.app?.providers), [change, setChange] = useState<Partial<Director>>({}), info = book.chapters[n];
  if (!usual || !providers) return null;
  const { status: _, ...known } = usual, director: Director = { ...known, ...change }, status = providers.find(p => p.id === director.provider);
  const choose = (more: Partial<Director>): void => setChange(old => ({ ...old, ...more }));
  const direct = (event: FormEvent): void => {
    event.preventDefault();
    void attempt(api.direct(id, n, true, director));
    onClose();
  };
  return (
    <Dialog className="dialog dialog-small" title="Dirigir de nuevo" onClose={onClose}>
      <form className="dialog-side" onSubmit={direct}>
        <header><h2>Dirigir de nuevo</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        <p>{info.takes.length ? `«${info.title || `Capítulo ${n + 1}`}» conserva lo que ya tiene${info.hand ? ', también lo que has hecho a mano' : ''}. Lo nuevo se guarda como otra versión, que será la que se vea cuando esté lista, y podrás elegir entre ellas.` : 'Se quedó a medias. Se dirige otra vez desde el principio.'}</p>
        <div className="fields">
          {/* Another service has other models. */}
          <Select label="IA" value={director.provider} options={providers.map(asOption)} onChange={provider => choose({ provider, model: '' })} />
          <ModelFields director={director} status={status} onChange={choose} />
        </div>
        {status && !status.ready && <p className="desk-trouble" role="alert">{status.detail}. Se configura en <button type="button" className="desk-link" onClick={() => { onClose(); goToDesk(); }}>Quién dirige</button>.</p>}
        {director.provider !== 'none' && <ContextFields value={director.context} chapter={{ n, words: wordsOf(book) }} small={isSmall(director)} onChange={context => choose({ context })} />}
        <p className="hint">{director.provider !== 'none' && 'Si confundió personajes o no entendió la escena, dale más contexto. '}Lo que elijas aquí vale solo para esta vez.</p>
        <footer className="row"><Button kind="main" type="submit">Dirigir de nuevo</Button><Button onClick={onClose}>Cancelar</Button></footer>
      </form>
    </Dialog>
  );
}

function Chapters({ book }: { book: BookInfo }): ReactNode {
  const records = useStore(s => Boolean(s.app?.settings.voices && s.app.voices.some(v => v.language === book.language.slice(0, 2))));
  const { edition, progress } = book.index;
  return (
    <section>
      <h2>Capítulos</h2>
      {(book.format !== 'demo' || book.of) && <Desk book={book} />}
      <ol className="chapters">
        {book.chapters.map((info, n) => <Chapter key={`${edition}/${n}`} locked={progress !== undefined} version={Boolean(book.of)} book={book.id} bible={book.bible} n={n} info={info} started={Boolean(book.bible)} records={records} news={[info.status, info.progress, info.edition, info.error, info.notice, info.take, ...info.takes.map(t => t.id)].join('/')} />)}
      </ol>
    </section>
  );
}

export const dollars = (cost: number): string => `${cost.toLocaleString('es', { maximumSignificantDigits: 2 })} $`;
const lasting = (seconds: number): string => (seconds < 90 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.round(seconds / 60)} min`);

/** Who directed what is watched, what it was given and what it cost. */
function made(take: Take): string {
  if (!take.at) return '';
  const { by, context, usage, seconds } = take;
  if (!by) return take.hand ? 'Dirigido a mano.' : 'Dirigido sin IA.';
  const chapters = (n: number, where: string): string => (n ? `${count(n)} ${n === 1 ? 'capítulo' : 'capítulos'} ${where}` : '');
  const story = !context ? '' : `, con ${[chapters(context.before, 'antes'), chapters(context.after, 'después')].filter(Boolean).join(' y ') || 'el capítulo entero y un resumen'}`;
  const cost = usage ? `: ${count(usage.input)} tokens leídos y ${count(usage.output)} escritos${seconds ? ` en ${lasting(seconds)}` : ''}${usage.cost ? `, ${dollars(usage.cost)}` : ''}` : '';
  return `Dirigido por ${madeBy({ ...take, hand: undefined })}${story}${cost}.`;
}

/** Long novels have hundreds of chapters and an event arrives several times a second: only what changed is drawn again. */
const Chapter = memo(function Chapter({ book, bible, n, info, started, records, locked, version }: { book: string; bible: Bible | null; n: number; info: ChapterInfo; started: boolean; records: boolean; locked: boolean; version: boolean; news: string }): ReactNode {
  const ref = useRef<HTMLLIElement>(null), near = useNear(ref), directed = info.scenes.length > 0;
  const scenes = useScenes(book, n, info, near && directed), { status } = info, name = info.title || `Capítulo ${n + 1}`;
  const length = scenes ? scenes.reduce((sum, s) => sum + timeline(s).duration, 0) : (info.words / 150) * 60;
  const direct = (again = false): void => void attempt(api.direct(book, n, again)), editor = editUrl(book, n), [redoing, setRedoing] = useState(false), { takes, take } = info, several = takes.length > 1, now = takes.find(t => t.id === take);
  const drop = (): void => {
    if (confirm(several ? `¿Borrar la versión ${take} de «${name}»?${now?.hand ? ' Tiene cosas hechas a mano.' : ''} Se pierden sus escenas y sus voces, y se verá otra de las que quedan.` : `¿Quitar «${name}» de tu versión? Se borran las escenas y las voces que le has hecho.`)) void attempt(api.dropTake(book, n, take));
  };
  return (
    <li ref={ref} className="chapter">
      <div className="chapter-line">
        <span className="chapter-number">{n + 1}</span>
        <h3>{directed ? <Link to={`/ver/${book}/${n + 1}`}>{name}</Link> : name}</h3>
        <p>{directed && `${info.scenes.length} ${info.scenes.length === 1 ? 'escena' : 'escenas'}, `}{span(length)}{info.hand && (now?.by ? ', retocado a mano' : ', a mano')}</p>
        <div className="row">
          {several && (
            <select className="chapter-version" aria-label={`Versión de «${name}» que se ve`} title="Versión que se ve" value={take} disabled={locked} onChange={e => void chooseTake(book, n, Number(e.target.value))}>
              {takes.map(t => <option key={t.id} value={t.id}>{takeLabel(t)}</option>)}
            </select>
          )}
          {status === 'idle' && <Button disabled={locked} onClick={() => direct()}>Dirigir</Button>}
          {status === 'error' && <Button disabled={locked} onClick={() => direct(directed)}>Reintentar</Button>}
          {!directed && (status === 'idle' || status === 'error') && <Link className="button button-plain" to={editor} title="Decidir tú quién habla, dónde ocurre y cómo se ve"><Icon id="pencil" size={18} /><span>A mano</span></Link>}
          {(status === 'queued' || status === 'directing') && <IconButton icon="stop" label={status === 'queued' ? 'Quitar de la cola' : 'Parar'} onClick={() => void attempt(api.stop(book, n))} />}
          {status === 'ready' && records && info.voiced < info.scenes.length && <Button disabled={locked} onClick={() => void attempt(api.voice(book, n))}>Grabar voces</Button>}
          {status === 'ready' && directed && <IconButton icon="redo" label="Dirigir de nuevo" disabled={locked} onClick={() => setRedoing(true)} />}
          {(several || version) && directed && !isWorking(info) && <IconButton icon="trash" label={several ? 'Borrar esta versión' : 'Quitar de mi versión'} disabled={locked} onClick={drop} />}
          {directed && (now || !isWorking(info)) && <Link className="icon-button" to={editor} aria-label={`Editar ${name}`} title="Editar a mano"><Icon id="pencil" /></Link>}
          {directed && <Link className="icon-button chapter-play" to={`/ver/${book}/${n + 1}`} aria-label={`Ver ${name}`} title="Ver"><Icon id="play" /></Link>}
        </div>
      </div>
      {isWorking(info) && (
        <div className="chapter-work" role="status">
          <span>{status === 'queued' ? 'En cola' : status === 'voicing' ? `Grabando voces: ${info.voiced} de ${info.scenes.length}` : !started ? 'Decidiendo cómo se ve el libro' : takes.length ? 'Dirigiendo otra versión' : 'Dirigiendo'}</span>
          {status !== 'queued' && <Progress value={info.progress || undefined} label={name} />}
        </div>
      )}
      {info.error && status === 'error' && <p className="chapter-error" role="alert">{info.error}</p>}
      {info.notice && status !== 'error' && <p className="chapter-notice">{info.notice}</p>}
      {now?.at && <p className="chapter-made">{made(now)}</p>}
      {bible && directed && <Storyboard book={book} n={n} bible={bible} scenes={scenes} expected={info.scenes.length} />}
      {redoing && <Again book={book} n={n} onClose={() => setRedoing(false)} />}
    </li>
  );
}, (a, b) => a.news === b.news && a.bible === b.bible && a.started === b.started && a.records === b.records && a.locked === b.locked);

/* ------------------------------------------------------------------ */

const DAY = new Intl.DateTimeFormat('es', { dateStyle: 'long' });

/** Whether others can see it, and what they have made of it. Without users there is nobody to show it to. */
function Sharing({ book }: { book: BookInfo }): ReactNode {
  const user = useStore(s => s.session?.user), open = book.published !== null, versions = useVersions(open && !book.of ? book.id : undefined)?.filter(v => !v.original), [saving, setSaving] = useState(false);
  if (!user) return null;
  const set = async (on: boolean): Promise<void> => {
    setSaving(true);
    const now = await attempt(api.publish(book.id, on));
    setSaving(false);
    if (now) receive(now);
  };
  if (book.of) {
    return (
      <section className="sharing">
        <h2>Tu versión</h2>
        <p>{open ? `Cualquiera puede verla en la biblioteca pública, con tu nombre de usuario (${user}), desde que diriges el primer capítulo.` : 'Está oculta. Solo la ves tú.'}</p>
        <div className="row"><Button disabled={saving} onClick={() => void set(!open)}>{open ? 'Ocultarla' : 'Mostrarla a todos'}</Button></div>
      </section>
    );
  }
  const link = `${location.origin}/publica/${book.id}`, done = book.chapters.filter(c => c.scenes.length).length;
  const copy = (): void => void navigator.clipboard.writeText(link).then(() => say('Enlace copiado.'), () => say(`Copia este enlace: ${link}`));
  const drop = async (id: string, by: string | null): Promise<void> => {
    if (!confirm(`¿Borrar la versión de ${by ?? 'esta persona'}? Perderá las escenas y las voces que ha hecho, y no se puede deshacer.`)) return;
    if ((await attempt(api.remove(id).then(() => true)))) useStore.setState(s => ({ versions: { ...s.versions, [book.id]: s.versions[book.id]?.filter(v => v.id !== id) } }));
  };
  return (
    <section className="sharing">
      <h2>Biblioteca pública</h2>
      {open ? (
        <>
          <p>Publicado desde el {DAY.format(new Date(book.published!))}. {done ? 'Los capítulos que dirijas a partir de ahora también se verán.' : 'Aparecerá algo que ver en cuanto dirijas el primer capítulo.'}</p>
          <div className="row">
            <Link className="button button-main" to={`/publica/${book.id}`}><span>Ver cómo lo ven los demás</span></Link>
            <Button onClick={copy}>Copiar el enlace</Button>
            <Button kind="quiet" disabled={saving} onClick={() => { if (!versions?.length || confirm('¿Quitarlo de la biblioteca pública? Las versiones de otros dejarán de verse, y volverán si lo publicas otra vez.')) void set(false); }}>Quitarlo de la biblioteca pública</Button>
          </div>
          {versions && versions.length > 0 && (
            <>
              <h3>Versiones de otros</h3>
              <ul className="sharing-others">
                {versions.map(({ id, by, chapters }) => {
                  const mine = Object.keys(chapters).map(Number);
                  return (
                    <li key={id}>
                      <b>{by ?? 'Alguien que ya no está'}</b>
                      <span>{mine.length === 1 ? `Capítulo ${mine[0] + 1}` : `${count(mine.length)} capítulos`}</span>
                      {mine.length > 0 && <Link className="icon-button chapter-play" to={`/ver/${id}/${mine[0] + 1}`} aria-label={`Ver la versión de ${by ?? 'esta persona'}`} title="Ver"><Icon id="play" /></Link>}
                      <IconButton icon="trash" label={`Borrar la versión de ${by ?? 'esta persona'}`} onClick={() => void drop(id, by)} />
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <p>Si lo publicas, cualquiera podrá ver los capítulos que has dirigido y los que dirijas después, sin entrar con un usuario. Quien tenga cuenta podrá añadir su propia versión de cada capítulo, con su IA. Se verá tu nombre de usuario ({user}), y puedes quitarlo cuando quieras.</p>
          <p className="hint">Publica solo libros que puedas compartir: tuyos, de dominio público o con permiso.</p>
          <div className="row"><Button disabled={saving} onClick={() => void set(true)}>Publicar este libro</Button></div>
        </>
      )}
    </section>
  );
}

/** The objects that only this book has. */
function Things({ book, bible }: { book: BookInfo; bible: Bible }): ReactNode {
  const [editing, setEditing] = useState<string | null>(null), { builds } = bible, thing = builds.find(b => b.id === editing);
  return (
    <section>
      <header className="shelf-head"><h2>Objetos propios</h2><Button icon="plus" onClick={() => setEditing(NEW)}>Nuevo objeto</Button></header>
      {!builds.length && <p className="hint">Los escenarios ya disponen de {Object.keys(PROPS).length} objetos. Aquí van los que solo existen en este libro, y se construyen con piezas sencillas.</p>}
      <ul className="cast">
        {builds.map(b => <li key={b.id}><ThingCard bible={bible} design={b} onOpen={() => setEditing(b.id)} /></li>)}
      </ul>
      {(thing || editing === NEW) && <BuildSheet key={editing} book={book.id} bible={bible} design={thing} onClose={() => setEditing(null)} />}
    </section>
  );
}

const ThingCard = memo(function ThingCard({ bible, design, onOpen }: { bible: Bible; design: BuildDesign; onOpen: () => void }): ReactNode {
  const scene = useMemo(() => display(design.id, design.kind === 'landmark'), [design]);
  return (
    <button type="button" onClick={onOpen}>
      <Still bible={bible} scene={scene} art={bible.arts.now} width={220} height={220} />
      <b>{design.name}</b>
    </button>
  );
}, (a, b) => a.design === b.design && a.bible.arts.now === b.bible.arts.now);

/* ------------------------------------------------------------------ */

function About({ book }: { book: BookInfo }): ReactNode {
  const navigate = useNavigate(), voices = useStore(s => s.app?.voices), speaks = voices?.find(v => v.language === book.language.slice(0, 2)), { usage } = book;
  const remove = async (): Promise<void> => {
    const others = useStore.getState().versions[book.id]?.some(v => !v.original);
    if (!confirm(book.of ? '¿Borrar tu versión con todas sus escenas y sus voces? No se puede deshacer. El libro sigue en la biblioteca pública.' : `¿Borrar «${book.title}» con sus escenas y sus voces? No se puede deshacer. El archivo original no se toca.${others ? ' También se borran las versiones que han hecho otros.' : ''}`)) return;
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
      <Button kind="quiet" icon="trash" onClick={() => void remove()}>{book.of ? 'Borrar mi versión' : 'Borrar el libro'}</Button>
    </section>
  );
}
