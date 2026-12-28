/** The public library: what others have published, for anyone to watch, and the versions that each one has made. */
import { plain, timeline, type BookInfo, type PublicBook, type Version } from '@nv/core';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { TopBar, wayIn } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { Button, Icon, Progress, Select } from '../parts/controls.tsx';
import { Cover } from '../parts/Cover.tsx';
import { Cast, count, Places, span, Storyboard, useNear } from '../parts/programme.tsx';
import { Title } from '../parts/Title.tsx';
import { attempt, bookmarks, isOut, prefer, receive, useBook, useChoices, usePublished, useScenes, useStore, useVersions, watchAs } from '../store.ts';
import { labelOf, nameOf, optionsOf, pick, refresh, takeOf, urlOf, watchUrl, type Choice } from '../versions.ts';
import { Front, Shelf } from './Home.tsx';

const signed = (owner: string | null): string | undefined => (owner ? `Lo publicó ${owner}.` : undefined);

export function PublicLibrary(): ReactNode {
  const books = usePublished(), [query, setQuery] = useSearchParams(), last = useMemo(() => bookmarks.last(), []);
  if (!books) return <div className="home home-empty"><TopBar /><Progress label="Abriendo la biblioteca pública" /></div>;
  const wanted = query.get('libro') ?? last, front = books.find(b => b.id === wanted) ?? books.find(b => b.scenes > 0) ?? books[0];
  if (!front) return <Nothing />;
  return (
    <Front
      key={front.id} summary={front} page={`/publica/${front.id}`} note={signed(front.owner)} others={front.watchable}
      shelf={<Stacks books={books} front={front.id} choose={id => setQuery({ libro: id }, { replace: true })} />}
    />
  );
}

function Nothing(): ReactNode {
  const out = isOut(useStore(s => s.session)), navigate = useNavigate();
  return (
    <div className="home home-empty" style={skinVars(SKINS.watercolor)}>
      <TopBar />
      <h1>Todavía no hay nada publicado.</h1>
      <p>Aquí aparecen los libros que cada uno decide enseñar, con los capítulos que ha dirigido, para que los vea cualquiera.</p>
      <div className="row"><Button kind="main" onClick={() => void navigate(out ? '/entrar' : '/')}>{out ? 'Entrar' : 'Ir a mis libros'}</Button></div>
    </div>
  );
}

/** From this many on, looking for one is quicker than going along the shelf. */
const MANY = 12;

function Stacks({ books, front, choose }: { books: PublicBook[]; front: string; choose: (id: string) => void }): ReactNode {
  const [text, setText] = useState(''), looking = plain(useDeferredValue(text));
  const found = useMemo(() => (looking ? books.filter(b => plain(`${b.title} ${b.author} ${b.owner ?? ''}`).includes(looking)) : books), [books, looking]);
  return (
    <>
      {books.length > MANY && (
        <label className="stacks-search"><span>Buscar</span><input type="search" value={text} placeholder="Título, autor o quién lo publicó" onChange={e => setText(e.target.value)} /></label>
      )}
      <Shelf label="Libros publicados" books={found} front={front} choose={choose}>{!found.length && <li className="stacks-none">No hay ninguno con ese nombre.</li>}</Shelf>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* One book                                                             */
/* ------------------------------------------------------------------ */

export function PublicBookPage(): ReactNode {
  const { id = '' } = useParams(), book = useBook(id), out = isOut(useStore(s => s.session)), navigate = useNavigate();
  if (book === undefined) return <div className="page"><TopBar /><Progress label="Abriendo el libro" /></div>;
  if (!book) {
    return (
      <div className="page"><TopBar />
        <main className="column missing">
          <h1>Este libro no está en la biblioteca pública</h1>
          <p>Puede que quien lo publicó lo haya quitado.{out && ' Si es tuyo, entra con tu usuario.'}</p>
          <div className="row"><Button kind="main" onClick={() => void navigate('/publica')}>Ver los que hay</Button>{out && <Button onClick={() => void navigate(wayIn(`/libro/${id}`))}>Entrar</Button>}</div>
        </main>
      </div>
    );
  }
  if (book.of) return <Navigate to={`/publica/${book.of.id}`} replace />;
  if (!book.published) return <Navigate to={`/libro/${id}`} replace />;
  return <PublicProgramme key={id} book={book} />;
}

/** Takes someone to their own version of a book, ready to direct that chapter, or to the way in if they have no user. */
export function useDirecting(source: string): (chapter?: number) => void {
  const out = isOut(useStore(s => s.session)), navigate = useNavigate();
  return chapter => {
    const place = chapter === undefined ? '' : `#capitulo-${chapter + 1}`;
    if (out) return void navigate(wayIn(`/publica/${source}${place}`));
    void attempt(api.ownVersion(source)).then(book => {
      if (!book) return;
      receive(book);
      void navigate(`/libro/${book.id}${chapter === undefined ? '' : `?capitulo=${chapter + 1}`}#quien-dirige`);
    });
  };
}

function PublicProgramme({ book }: { book: BookInfo }): ReactNode {
  const told = useVersions(book.id), own = useStore(s => s.open[told?.find(v => v.mine && !v.original)?.id ?? '']), choice = useChoices(s => s[book.id]), { hash } = useLocation(), direct = useDirecting(book.id);
  // Until the server tells who else has directed it there is only this one, and what is open is the newest.
  const versions = useMemo(() => refresh(refresh(told, book), own), [told, book, own]);
  const preferred = versions.find(v => v.id === choice?.all) ?? versions[0], shown = useBook(preferred.id) ?? book, bible = shown.bible ?? book.bible, skin = SKINS[bible?.arts.now ?? 'watercolor'];
  const there = new Set(versions.flatMap(v => Object.keys(v.chapters).map(Number))), watchable = [...book.chapters.keys()].filter(n => there.has(n)), rest = [...book.chapters.keys()].filter(n => !there.has(n));
  // Whoever went to log in comes back to the chapter that they wanted to direct.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' }); }, [hash]);
  return (
    <div className="page" style={skinVars(skin)}>
      <TopBar />
      <main className="programme">
        <PublicHead book={book} logline={bible?.logline} versions={versions} watchable={watchable} choice={choice} direct={direct} />
        <section>
          <h2>Capítulos</h2>
          {versions.length > 1 && (
            <div className="versions">
              <Select
                label="Versión que prefieres ver" value={preferred.id} onChange={id => prefer(book.id, id)}
                options={versions.map(v => ({ id: v.id, label: `${nameOf(v)}${v.original && v.by ? ', que lo publicó' : ''} (${count(Object.keys(v.chapters).length)})` }))}
              />
              <p className="hint">Si no tiene un capítulo, verás el de otra persona. También puedes elegir capítulo a capítulo.</p>
            </div>
          )}
          {watchable.length > 0 && (
            <ol className="chapters">
              {watchable.map(n => <PublicChapter key={n} source={book.id} n={n} title={book.chapters[n].title} versions={versions} choice={choice} direct={book.guest ? direct : undefined} />)}
            </ol>
          )}
          {rest.length > 0 && <Undirected book={book} list={rest} open={!watchable.length || rest.some(n => hash === `#capitulo-${n + 1}`)} direct={book.guest ? direct : undefined} />}
        </section>
        {bible && bible.characters.length > 0 && <Cast fixed book={shown} bible={bible} />}
        {bible && bible.places.length > 0 && <Places fixed book={shown} bible={bible} />}
      </main>
    </div>
  );
}

interface HeadProps {
  book: BookInfo;
  logline: string | undefined;
  versions: readonly Version[];
  watchable: readonly number[];
  choice: Choice | undefined;
  direct: (chapter?: number) => void;
}

function PublicHead({ book, logline, versions, watchable, choice, direct }: HeadProps): ReactNode {
  const navigate = useNavigate(), mark = bookmarks.get(book.id), mine = versions.find(v => v.mine);
  const left = mark && versions.find(v => v.id === (mark.version ?? book.id) && mark.chapter in v.chapters), going = left && (mark.chapter || mark.scene || mark.beat);
  // Whoever left something halfway goes on with it, even if another version was chosen for the rest.
  const start = left ? mark.chapter : watchable[0], first = left ? undefined : pick(versions, start, choice), link = left ? watchUrl(left.id, start, takeOf(choice, left.id, start)) : first && urlOf(first, start);
  return (
    <header className="head">
      <Cover book={{ ...book, art: book.bible?.arts.now ?? null }} className="head-cover" />
      <div>
        <Title key={book.bible?.arts.now} text={book.title} />
        {book.author && <p className="head-author">{book.author}</p>}
        <p className="head-note">{signed(book.owner)} {watchable.length === 0 ? 'Aún no hay ningún capítulo que ver.' : `${watchable.length === 1 ? 'Un capítulo' : `${count(watchable.length)} capítulos`} para ver, de ${count(book.chapters.length)}.`}</p>
        <p className="head-logline">{logline}</p>
        <div className="row">
          {link && <Button kind="main" icon="play" onClick={() => void navigate(link)}>{going ? 'Seguir viendo' : 'Ver desde el principio'}</Button>}
          {book.guest ? <Button onClick={() => (mine ? void navigate(`/libro/${mine.id}`) : direct())}>{mine ? 'Abrir mi versión' : 'Dirigir mi versión'}</Button> : <Button onClick={() => void navigate(`/libro/${book.id}`)}>Abrirlo en mi biblioteca</Button>}
        </div>
      </div>
    </header>
  );
}

interface PublicChapterProps {
  source: string;
  n: number;
  title: string;
  versions: readonly Version[];
  choice: Choice | undefined;
  direct: ((chapter: number) => void) | undefined;
}

function PublicChapter({ source, n, title, versions, choice, direct }: PublicChapterProps): ReactNode {
  const ref = useRef<HTMLLIElement>(null), near = useNear(ref), options = optionsOf(versions, n), option = pick(versions, n, choice)!, { version, take } = option, other = take && take.id !== version.takes[n].now ? take.id : undefined;
  const book = useBook(near ? version.id : undefined), info = book?.chapters[n], scenes = useScenes(version.id, n, info, near, take?.id), name = title || `Capítulo ${n + 1}`, link = urlOf(option, n), alone = options.every(o => o.version === version);
  return (
    <li ref={ref} id={`capitulo-${n + 1}`} className="chapter">
      <div className="chapter-line">
        <span className="chapter-number">{n + 1}</span>
        <h3><Link to={link}>{name}</Link></h3>
        <p>{scenes && `${scenes.length} ${scenes.length === 1 ? 'escena' : 'escenas'}, ${span(scenes.reduce((sum, s) => sum + timeline(s).duration, 0))}`}</p>
        <div className="row">
          {options.length > 1 && (
            <select className="chapter-version" aria-label={`Versión de «${name}»`} value={option.key} onChange={e => watchAs(source, options.find(o => o.key === e.target.value)!, n)}>
              {options.map(o => <option key={o.key} value={o.key}>{labelOf(o, alone)}</option>)}
            </select>
          )}
          {direct && <Button kind="quiet" onClick={() => direct(n)}>{versions.some(v => v.mine && n in v.chapters) ? 'Abrir mi versión' : 'Dirigir mi versión'}</Button>}
          <Link className="icon-button chapter-play" to={link} aria-label={`Ver ${name}`} title="Ver"><Icon id="play" /></Link>
        </div>
      </div>
      {info && (info.status === 'directing' || info.status === 'queued') && <div className="chapter-work" role="status"><span>{info.takes.length ? 'Se está dirigiendo otra versión' : 'Se está dirigiendo'}</span><Progress value={info.progress || undefined} label={name} /></div>}
      {info?.error && <p className="chapter-notice">{info.error}</p>}
      {book?.bible ? <Storyboard book={version.id} n={n} bible={book.bible} scenes={scenes} expected={info?.scenes.length ?? 0} take={other} /> : <ol className="board"><li><div className="still" style={{ aspectRatio: '288 / 162' }} /></li></ol>}
    </li>
  );
}

/** They are not what someone comes for, and there may be hundreds. */
const Undirected = memo(function Undirected({ book, list, open, direct }: { book: BookInfo; list: number[]; open: boolean; direct: ((chapter: number) => void) | undefined }): ReactNode {
  const [shown, setShown] = useState(open);
  return (
    <details className="undirected" open={shown} onToggle={e => setShown(e.currentTarget.open)}>
      <summary>{list.length === 1 ? 'Queda un capítulo sin dirigir' : `Quedan ${count(list.length)} capítulos sin dirigir`}</summary>
      {shown && (
        <ol className="chapters">
          {list.map(n => (
            <li key={n} id={`capitulo-${n + 1}`} className="chapter">
              <div className="chapter-line">
                <span className="chapter-number">{n + 1}</span>
                <h3>{book.chapters[n].title || `Capítulo ${n + 1}`}</h3>
                <p>{span((book.chapters[n].words / 150) * 60)}</p>
                <div className="row">{direct && <Button onClick={() => direct(n)}>Dirigir</Button>}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}, (a, b) => a.list.join() === b.list.join() && a.open === b.open && a.book.chapters === b.book.chapters);
