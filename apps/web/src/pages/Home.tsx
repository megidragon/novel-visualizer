/** The library: the book in front plays on the stage while the rest wait on the shelf. */
import { type ArtId, type BookInfo, type BookSummary, type Scene } from '@nv/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api, coverUrl } from '../api.ts';
import { TopBar, useUpload } from '../App.tsx';
import { Panel } from '../look/Panel.tsx';
import { SKINS, skinVars, type Box } from '../look/skins.ts';
import { Button, Icon, Progress } from '../parts/controls.tsx';
import { Cover } from '../parts/Cover.tsx';
import { StylePicker } from '../parts/StylePicker.tsx';
import { telling } from '../parts/telling.ts';
import { Title } from '../parts/Title.tsx';
import { attempt, bookmarks, readChapter, receive, useBook, useStore } from '../store.ts';
import { easel, live, useStage } from '../theatre.ts';
import { sourceOf } from '../versions.ts';

export function Home(): ReactNode {
  const books = useStore(s => s.books), [query, setQuery] = useSearchParams();
  const wanted = query.get('libro') ?? bookmarks.last();
  const front = books?.find(b => b.id === wanted) ?? books?.find(b => sourceOf(b) === wanted) ?? books?.find(b => b.scenes > 0) ?? books?.[0];
  if (!books) return <div className="home home-empty"><Progress label="Abriendo la biblioteca" /></div>;
  if (!front) return <Empty />;
  return (
    <Front
      key={front.id} summary={front} page={`/libro/${front.id}`} note={front.of && `Tu versión del libro que publicó ${front.of.owner ?? 'otra persona'}.`}
      shelf={<Shelf label="Tus libros" books={books} front={front.id} choose={id => setQuery({ libro: id }, { replace: true })}><AddBook /></Shelf>}
    />
  );
}

function Empty(): ReactNode {
  const { open } = useUpload();
  return (
    <div className="home home-empty" style={skinVars(SKINS.watercolor)}>
      <TopBar />
      <h1>Trae una novela y mírala.</h1>
      <p>En PDF o en EPUB. La dirige una IA, o la diriges tú, escena a escena, y el escenario la representa línea a línea en el estilo de dibujo que más le va.</p>
      <div className="row">
        <Button kind="main" icon="plus" onClick={open}>Añadir una novela</Button>
        <Button onClick={() => void attempt(api.demo()).then(book => book && receive(book))}>Ver un cuento de muestra</Button>
      </div>
    </div>
  );
}

/** The scenes that can be shown behind the title, starting where the reader left off. */
function useScenery(book: BookInfo | null | undefined): Scene[] {
  const [scenes, setScenes] = useState<Scene[]>([]);
  const done = book?.chapters.flatMap((c, i) => (c.scenes.length ? [i] : [])) ?? [], id = book?.id, source = book ? sourceOf(book) : '', key = done.join();
  useEffect(() => {
    if (!id || !done.length) return;
    let here = true;
    const mark = bookmarks.get(source), first = mark && done.includes(mark.chapter) ? mark.chapter : done[0], order = [first, ...done.filter(n => n !== first)].slice(0, 6);
    void Promise.all(order.map(n => readChapter(id, n, book!.chapters[n]))).then(found => {
      if (!here) return;
      const all = found.flat(), start = Math.max(0, all.findIndex(s => s.chapter === mark?.chapter && s.index === mark.scene));
      setScenes([...all.slice(start), ...all.slice(0, start)]);
    }, () => undefined);
    return () => { here = false; };
  }, [id, key]);
  return scenes;
}

const POSTCARDS = new Set(['establishing', 'wide', 'full', 'low-angle', 'behind']);

interface FrontProps {
  summary: BookSummary;
  /** Where everything about it is. */
  page: string;
  note?: string;
  /** Chapters to watch that somebody else has directed. */
  others?: number;
  shelf: ReactNode;
}

export function Front({ summary, page, note, others = 0, shelf }: FrontProps): ReactNode {
  const navigate = useNavigate(), book = useBook(summary.id), scenery = useScenery(book), slot = useRef<HTMLDivElement>(null);
  const [art, setArt] = useState<ArtId | null>(null), [turn, setTurn] = useState(0);
  const bible = book?.bible, scene = scenery[turn % Math.max(1, scenery.length)];
  const arts = useMemo(() => (bible && scene ? [scene.art ?? bible.arts[scene.register]] : ['watercolor' as const]), [bible, scene]);
  const { stage, progress, failed } = useStage(slot, arts, Boolean(bible && scene));
  const skin = SKINS[art ?? bible?.arts.now ?? summary.art ?? 'watercolor'];
  const own = scene && bible ? (scene.art ?? bible.arts[scene.register]) : undefined;

  // The other styles get ready while the first one is being looked at.
  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(() => void stage.prepare([...new Set(scenery.map(s => s.art ?? bible!.arts[s.register]))]), 2500);
    return () => clearTimeout(timer);
  }, [stage, scenery, bible]);

  useEffect(() => {
    if (!stage || !bible || !scene) return;
    live.setBook(bible);
    stage.voice = 0;
    stage.enter(scene, 0);
    stage.beat(0, 9);
    const good = scene.beats.flatMap((b, i) => (i > 0 && POSTCARDS.has(b.shot) ? [i] : [])), second = good[Math.floor(good.length / 2)];
    const timers = [second ? setTimeout(() => stage.beat(second, 9), 8200) : 0, setTimeout(() => setTurn(t => t + 1), second ? 16_500 : 10_000)];
    return () => timers.forEach(clearTimeout);
  }, [stage, bible, scene]);
  useEffect(() => stage?.setArt(art), [stage, art]);
  useCoverPainter(book, scenery);

  const box: Box = skin.narration.shape === 'none' ? { shape: 'rect', fill: `${skin.paper}f2`, color: skin.ink } : { ...skin.narration, fill: skin.paper, color: skin.ink };
  const watching = summary.scenes > 0, source = sourceOf(summary), mark = bookmarks.get(source), going = mark && (mark.chapter > 0 || mark.scene > 0 || mark.beat > 0);
  // Whoever was watching the version of someone else goes on with it.
  const version = mark?.version && mark.version !== summary.id && !summary.of ? mark.version : summary.id, first = Math.max(0, book?.chapters.findIndex(c => c.scenes.length > 0) ?? 0);
  const chapter = mark && (version !== summary.id || !book || book.chapters[mark.chapter]?.scenes.length) ? mark.chapter : first, poster = coverUrl(summary);

  return (
    <div className={`home ${watching && !failed ? '' : 'home-still'}`} style={skinVars(skin)}>
      {watching && poster && <div className="home-stage home-poster on"><img src={poster} alt="" /></div>}
      <div ref={slot} className={`home-stage ${stage ? 'on' : ''}`} />
      <TopBar floating />
      <main className="front">
        {!watching && <Cover book={summary} className="front-cover" />}
        <Panel box={box} seed={summary.id} className="front-panel" style={{ color: skin.ink }}>
          <Title key={art} text={summary.title} />
          {summary.author && <p className="front-author">{summary.author}</p>}
          {bible?.logline && <p className="front-logline">{bible.logline}</p>}
          {!watching && <p className="front-logline">{others ? `${others === 1 ? 'Un capítulo' : `${others} capítulos`} para ver.` : `${summary.chapters === 1 ? 'Un capítulo' : `${summary.chapters} capítulos`} sin dirigir todavía.`}</p>}
          {note && <p className="front-note">{note}</p>}
          <div className="row">
            {watching && <Button kind="main" icon="play" onClick={() => void navigate(`/ver/${version}/${chapter + 1}`)}>{going ? 'Seguir viendo' : 'Ver'}</Button>}
            <Button kind={watching ? 'plain' : 'main'} onClick={() => void navigate(page)}>Abrir el libro</Button>
          </div>
          {watching && !stage && !failed && <Progress value={progress || undefined} label="Preparando el escenario" />}
        </Panel>
      </main>
      <footer className="home-bottom">
        {watching && !failed && (
          <div className="repaint">
            <p>Vuelve a dibujarlo en</p>
            <StylePicker value={art} own={own} onPick={setArt} />
          </div>
        )}
        {shelf}
      </footer>
    </div>
  );
}

function AddBook(): ReactNode {
  const { open } = useUpload();
  return <li><button type="button" className="shelf-add" onClick={open}><Icon id="plus" size={26} /><span>Añadir PDF o EPUB</span></button></li>;
}

export function Shelf({ label, books, front, choose, children }: { label: string; books: readonly BookSummary[]; front: string; choose: (id: string) => void; children?: ReactNode }): ReactNode {
  return (
    <ul className="shelf" aria-label={label}>
      {books.map(book => (
        <li key={book.id}>
          <button type="button" className={book.id === front ? 'on' : ''} aria-current={book.id === front} aria-label={book.title} title={book.title} onClick={() => choose(book.id)}><Cover book={book} /></button>
        </li>
      ))}
      {children}
    </ul>
  );
}

/** Books without a cover get one from their own stage. */
export function useCoverPainter(book: BookInfo | null | undefined, scenes: readonly Scene[]): void {
  const id = book?.id, bible = book?.bible, bare = book !== null && book !== undefined && !book.cover && !book.guest && !book.of, scene = scenes.find(s => bible && (s.art ?? bible.arts[s.register]) === bible.arts.now && s.cast.length > 0) ?? scenes[0];
  useEffect(() => {
    if (!id || !bible || !bare || !scene) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      const url = await easel.picture({ bible, scene, beat: telling(scene), art: bible.arts.now, width: 480, height: 440 }, abort.signal);
      if (url && !abort.signal.aborted) await api.setCover(id, await (await fetch(url)).blob()).catch(() => undefined);
    }, 3500);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, bible, bare, scene]);
}
