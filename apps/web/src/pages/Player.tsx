/** The performance: the stage fills the window and everything else stays out of the way. */
import { ARTS, ids, standings, type ArtId, type BookInfo, type ChapterInfo, type Scene, type Version } from '@nv/core';
import type { Stage } from '@nv/stage';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { api, audioUrl } from '../api.ts';
import { wayIn } from '../App.tsx';
import { useSize } from '../look/Panel.tsx';
import { SKINS, skinVars, type Skin } from '../look/skins.ts';
import { Button, Icon, IconButton, Progress } from '../parts/controls.tsx';
import { Sound } from '../parts/Sound.tsx';
import { StylePicker } from '../parts/StylePicker.tsx';
import { telling } from '../parts/telling.ts';
import { Title } from '../parts/Title.tsx';
import { Ambience } from '../player/ambience.ts';
import { Hands } from '../player/Hands.tsx';
import { Show } from '../player/show.ts';
import { Speech } from '../player/Speech.tsx';
import { TitleCard } from '../player/TitleCard.tsx';
import { Track } from '../player/Track.tsx';
import { attempt, bookmarks, isOut, useBook, useChoices, usePreferences, useScenes, useStore, useVersions, watchAs } from '../store.ts';
import { live, useStage } from '../theatre.ts';
import { editUrl, labelOf, locate, nameOf, optionsOf, pick, refresh, sourceOf, takeOf, urlOf, watchUrl } from '../versions.ts';
import { useDirecting } from './Public.tsx';

export function Player(): ReactNode {
  const { id = '', n = '1' } = useParams(), [query] = useSearchParams(), asked = Number(query.get('version')) || undefined;
  const book = useBook(id), chapter = Number(n) - 1, info = book?.chapters[chapter];
  // Others may have directed the chapters of a public book too, and anyone may have done it more than once.
  const told = useVersions(book && (book.of || book.published) ? sourceOf(book) : undefined), versions = useMemo(() => refresh(told, book), [told, book]);
  // Whoever chooses a style keeps it from one chapter to the next.
  const [art, setArt] = useState<ArtId | null>(null);
  if (book === undefined) return <div className="player player-dark"><Progress label="Abriendo el libro" /></div>;
  if (!book || !info) return <Missing id={id} />;
  return <Performance key={`${id}/${chapter}/${asked}`} {...{ book, chapter, info, asked, versions, art, setArt }} />;
}

const Missing = ({ id }: { id: string }): ReactNode => {
  const navigate = useNavigate(), out = isOut(useStore(s => s.session)), [source, version] = id.split('~');
  return (
    <div className="player player-dark player-message">
      <h1>Este capítulo no está aquí</h1>
      <p>{version ? 'Quien hizo esta versión puede haberla quitado.' : out ? 'Puede que el libro no sea público. Si es tuyo, entra con tu usuario.' : 'Puede que el libro ya no esté, o que no sea público.'}</p>
      <div className="row">
        <Button kind="main" onClick={() => navigate(version ? `/publica/${source}` : '/')}>{version ? 'Abrir el libro' : 'Ir a la biblioteca'}</Button>
        {out && !version && <Button onClick={() => navigate(wayIn(location.pathname))}>Entrar</Button>}
      </div>
    </div>
  );
};

/** Where the page of a book is, for whoever is looking. */
const pageOf = (book: BookInfo): string => (book.guest ? `/publica/${sourceOf(book)}` : `/libro/${book.id}`);

interface PerformanceProps {
  book: BookInfo;
  chapter: number;
  info: ChapterInfo;
  /** What each one has directed of it. */
  versions: Version[];
  /** The style the reader has chosen, instead of the book's own. */
  art: ArtId | null;
  setArt: (art: ArtId | null) => void;
}

function Performance({ book, chapter, info, asked, versions, art, setArt }: PerformanceProps & { asked: number | undefined }): ReactNode {
  const slot = useRef<HTMLDivElement>(null), choice = useChoices(s => s[sourceOf(book)]);
  // Another take may be finished meanwhile, and nobody wants the chapter to change in the middle.
  const [wanted] = useState(() => asked ?? takeOf(choice, book.id, chapter) ?? info.take), take = info.takes.find(({ id }) => id === wanted)?.id;
  const scenes = useScenes(book.id, chapter, info, true, take), { bible } = book;
  const arts = useMemo(() => [...new Set((scenes ?? []).map(s => art ?? s.art ?? bible?.arts[s.register] ?? 'watercolor'))], [scenes, bible, art]);
  const ready = Boolean(bible && scenes?.length);
  const { stage, progress, failed } = useStage(slot, arts, ready);
  const first = bible?.arts.now ?? 'watercolor';

  return (
    <div className="player" style={skinVars(SKINS[first])}>
      <div ref={slot} className="player-stage" />
      {stage && bible && scenes?.length
        ? <Playing {...{ stage, book, chapter, info, take, versions, scenes, art, setArt }} />
        : <Foyer book={book} chapter={chapter} info={info} versions={versions} loading={ready ? progress : null} failed={failed} />}
    </div>
  );
}

const inWords = (version: Version): string => nameOf(version).replace(/^./, letter => letter.toLowerCase());

/** What there is to see before the curtain goes up. */
function Foyer({ book, chapter, info, versions, loading, failed }: { book: BookInfo; chapter: number; info: ChapterInfo; versions: Version[]; loading: number | null; failed: boolean }): ReactNode {
  const navigate = useNavigate(), working = info.status === 'queued' || info.status === 'directing', idle = !failed && loading === null && !working && !info.scenes.length;
  const other = idle ? pick(versions.filter(v => v.id !== book.id), chapter) : undefined, own = useDirecting(sourceOf(book));
  const say = failed ? 'Este navegador no puede abrir el escenario: necesita WebGL 2.'
    : loading !== null ? 'Preparando el escenario'
      : info.status === 'error' ? info.error
        : book.agent ? (book.agent.seen ? 'Tu agente lo está dirigiendo. Empezará en cuanto haya algo que ver.' : 'Falta tu agente. En la página del libro están el token y la documentación que necesita.')
        : book.surveying ? 'Eligiendo cómo se ve el libro'
          : working ? 'Dirigiendo las primeras escenas. Empezará en cuanto haya algo que ver.'
            : 'Este capítulo todavía no está dirigido.';
  return (
    <div className="foyer">
      <p className="foyer-chapter">{book.title}</p>
      <Title text={info.title || `Capítulo ${chapter + 1}`} />
      <p role="status">{say}</p>
      {!failed && (loading !== null || working) && <Progress value={loading ?? (info.progress || undefined)} label={say ?? ''} />}
      <div className="row">
        {other && <Button kind="main" icon="play" onClick={() => navigate(urlOf(other, chapter), { replace: true })}>Ver {inWords(other.version)}</Button>}
        {idle && (book.guest ? <Button kind={other ? 'plain' : 'main'} onClick={() => own(chapter)}>Dirigir mi versión</Button> : (
          <>
            <Button kind={other ? 'plain' : 'main'} onClick={() => void attempt(api.direct(book.id, chapter))}>{info.status === 'error' ? 'Volver a intentarlo' : 'Dirigir este capítulo'}</Button>
            <Button icon="pencil" onClick={() => navigate(editUrl(book.id, chapter))}>Dirigirlo a mano</Button>
          </>
        ))}
        <Button onClick={() => navigate(pageOf(book))}>Volver al libro</Button>
      </div>
    </div>
  );
}

interface PlayingProps extends PerformanceProps {
  stage: Stage;
  /** Nothing while it is being directed for the first time. */
  take: number | undefined;
  scenes: Scene[];
}

function Playing({ stage, book, chapter, info, take, versions, scenes, art, setArt }: PlayingProps): ReactNode {
  const navigate = useNavigate(), [query] = useSearchParams();
  const bible = book.bible!, preferences = usePreferences(), settings = useStore(s => s.app?.settings);
  const [picking, setPicking] = useState(false);
  const [show, setShow] = useState<Show | null>(null);
  const [frameRef, { width, height }] = useSize<HTMLDivElement>();
  const ambience = useRef<Ambience | null>(null);
  const latest = useRef(scenes);
  latest.current = scenes;

  useEffect(() => {
    live.setBook(bible);
  }, [bible]);

  useEffect(() => {
    live.setBook(bible);
    const source = sourceOf(book), saved = bookmarks.get(source), mark = saved?.chapter === chapter ? saved : null, same = (mark?.version ?? source) === book.id && (!mark?.take || mark.take === take), wanted = Number(query.get('escena')), line = Number(query.get('linea') ?? NaN);
    // Another version says the same lines in other scenes.
    const start = wanted > 0 ? { scene: wanted - 1, beat: Math.max(0, scenes[wanted - 1]?.beats.findIndex(b => b.line === line) ?? 0) }
      : mark && same && mark.scene < scenes.length ? mark : mark && !same && mark.line !== undefined ? locate(scenes, mark.line) : { scene: 0, beat: 0 };
    const created = new Show({ stage, bible, language: book.language, audio: file => audioUrl(book.id, file), onEnd: () => undefined });
    created.scenes = latest.current;
    created.tune(usePreferences.getState());
    stage.operator.returns = true;
    stage.setArt(art);
    created.go(Math.min(start.scene, latest.current.length - 1), start.beat, true);
    ambience.current = new Ambience();
    setShow(created);
    if (navigator.userActivation?.hasBeenActive ?? true) created.play();
    return () => {
      created.close();
      stage.operator.returns = false;
      ambience.current?.close();
      setShow(null);
    };
    // Changes in the bible or the scenes reach the show through the effects below.
  }, [stage, book.id, chapter]);

  // After the stage has them.
  useEffect(() => show?.dress(bible), [show, bible]);
  useEffect(() => show?.update(scenes), [show, scenes]);
  useEffect(() => show?.tune(preferences), [show, preferences]);
  useEffect(() => stage.setArt(art), [stage, art]);

  return (
    <div ref={frameRef} className="player-frame">
      {show && (
        <Watching
          {...{ show, stage, book, chapter, info, take, versions, scenes, art, setArt, picking, setPicking, width, height }} ambience={ambience} leave={() => navigate(pageOf(book))}
          ahead={Boolean(settings?.ahead && !book.guest && !book.of) && (book.director ?? settings)?.provider !== 'agent'}
        />
      )}
    </div>
  );
}

/** True when the reader has not moved for a while. */
function useIdle(active: boolean): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!active) return;
    let timer = 0;
    const wake = (): void => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const;
    for (const name of events) window.addEventListener(name, wake);
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake);
      setIdle(false);
    };
  }, [active]);
  return idle;
}

interface WatchingProps extends PlayingProps {
  show: Show;
  picking: boolean;
  setPicking: (open: boolean) => void;
  ambience: React.RefObject<Ambience | null>;
  ahead: boolean;
  leave: () => void;
  width: number;
  height: number;
}

/** The version of the next chapter that follows this one, and where it is. Whoever directs a book wants to see their own. */
function useNext({ book, versions, chapter }: Pick<PerformanceProps, 'book' | 'versions' | 'chapter'>): { following: BookInfo; onward: string } {
  const source = sourceOf(book), choice = useChoices(s => s[source]), own = !book.guest && !book.of;
  const found = own ? undefined : pick(versions, chapter + 1, choice, book.id), other = useBook(found?.version.id ?? book.id);
  return { following: other ?? book, onward: found && other ? urlOf(found, chapter + 1) : watchUrl(book.id, chapter + 1) };
}

function Watching({ show, stage, book, chapter, info, take, versions, scenes, art, setArt, picking, setPicking, ambience, ahead, leave, width, height }: WatchingProps): ReactNode {
  const navigate = useNavigate(), preferences = usePreferences();
  const state = useSyncExternalStore(show.subscribe, show.snapshot);
  const bible = book.bible!, scene = scenes[state.scene] ?? scenes[scenes.length - 1], beat = scene.beats[Math.min(state.beat, scene.beats.length - 1)];
  const own = scene.art ?? bible.arts[scene.register], drawn = art ?? own, skin = SKINS[drawn];
  const source = sourceOf(book), { following, onward } = useNext({ book, versions, chapter }), next = following.chapters[chapter + 1];
  // What is watched is finished as soon as there is one take, even if another one is being made.
  const more = !info.takes.length && (info.status === 'directing' || info.status === 'queued'), half = info.status === 'error';
  const place = bible.places.find(p => p.id === scene.place);
  const said = useCallback(() => show.said, [show]);
  // The styles show the moment at which they were opened, or the best one of the scenes that follow.
  const [sample, setSample] = useState({ scene, beat: state.beat });
  useEffect(() => { if (picking) setSample(old => (old.scene.id === scene.id ? old : { scene, beat: telling(scene) })); }, [picking, scene]);
  // Whoever looks around keeps the camera until the next shot.
  const [free, setFree] = useState(false), giveBack = useCallback(() => { stage.operator.release(); setFree(false); }, [stage]);
  useEffect(() => setFree(stage.operator.wandering), [stage, state.scene, state.beat]);
  // The controls go away only while there is something to watch.
  const idle = useIdle(state.playing && !picking && !state.ended), [begun, setBegun] = useState(false);
  useEffect(() => { if (state.playing) setBegun(true); }, [state.playing]);

  useEffect(() => bookmarks.set(source, { chapter, scene: state.scene, beat: state.beat, version: book.id, take, line: beat.line }), [source, book.id, take, chapter, state.scene, state.beat, beat.line]);

  // While one chapter is watched, the next one is being made, unless someone has to go and call an agent for it. Whoever directs by hand has not asked anybody for that.
  useEffect(() => {
    if (ahead && !info.hand && state.playing && next?.status === 'idle' && !next.scenes.length && !more) void api.direct(book.id, chapter + 1).catch(() => undefined);
  }, [ahead, info.hand, state.playing, next, more, book.id, chapter]);

  const forward = Boolean(state.ended && !more && !half && next?.scenes.length);
  useEffect(() => {
    if (!forward) return;
    const timer = setTimeout(() => {
      bookmarks.set(source, { chapter: chapter + 1, scene: 0, beat: 0, version: following.id });
      navigate(onward, { replace: true });
    }, 2600);
    return () => clearTimeout(timer);
  }, [forward, source, following.id, onward, chapter, navigate]);

  useEffect(() => {
    ambience.current?.set(scene, place, state.playing ? preferences.ambience * Math.min(1, preferences.volume) : 0);
  }, [ambience, scene, place, state.playing, preferences.ambience, preferences.volume]);
  useEffect(() => {
    if (beat.fx && state.playing) ambience.current?.strike(beat.fx.kind);
  }, [ambience, beat, state.playing]);

  // Only whoever directs a book can change it.
  const edit = useCallback(() => { if (!book.guest) void navigate(editUrl(book.id, chapter, take === info.take ? undefined : take, { scene: state.scene, line: beat.line })); }, [navigate, book.id, book.guest, chapter, take, info.take, state.scene, beat.line]);
  const cycle = useCallback((by: number) => {
    const all = ids(ARTS);
    setArt(all[(all.indexOf(drawn) + by + all.length) % all.length]);
  }, [drawn, setArt]);

  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey || event.altKey) return;
      const actions: Record<string, () => void> = {
        ' ': () => show.toggle(), k: () => show.toggle(), ArrowRight: () => (event.shiftKey ? show.nextScene() : show.step(1)), ArrowLeft: () => (event.shiftKey ? show.go(Math.max(0, state.scene - 1)) : show.step(-1)),
        e: () => cycle(event.shiftKey ? -1 : 1), o: () => setArt(null), f: () => toggleFull(), c: giveBack, m: edit,
        Escape: () => (picking ? setPicking(false) : leave()),
      };
      const act = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!act || (event.key === ' ' && event.target instanceof HTMLButtonElement)) return;
      event.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [show, state.scene, picking, setPicking, leave, cycle, setArt, giveBack, edit]);

  const phone = width < 720, bottom = picking ? Math.min(height * 0.46, 330) : idle ? (phone ? 34 : 46) : phone ? 112 : 104;

  return (
    <div className={`watching ${idle ? 'player-idle' : ''}`} style={skinVars(skin)}>
      <Hands stage={stage} onTap={() => show.toggle()} onDouble={toggleFull} onFree={() => setFree(true)} />
      {width > 0 && begun && !state.opening && !state.ended && beat.text && (
        <Speech key={`${scene.id}/${state.beat}/${drawn}`} {...{ stage, scene, beat, bible, skin, said, width, height, bottom }} size={preferences.size} feeling={standings(scene, state.beat).find(c => c.who === beat.who)?.feel} />
      )}
      {state.opening && begun && <TitleCard key={scene.id} skin={skin} title={scene.title} above={state.scene === 0 ? info.title || `Capítulo ${chapter + 1}` : ''} below={place && place.name !== scene.title ? place.name : ''} />}
      {state.ended && <Interval {...{ book, following, onward, chapter, info, versions, more, half, forward, skin, leave }} again={() => { show.go(0); show.play(); }} />}

      {!begun && !state.ended && <button type="button" className="curtain" onClick={() => show.play()} aria-label="Empezar"><span><Icon id="play" size={52} /></span></button>}

      <header className="player-top">
        <button type="button" className="player-back" onClick={leave}><Icon id="left" /><span>{book.title}</span></button>
        <span className="player-where">{info.title || `Capítulo ${chapter + 1}`}<em>{scene.title}</em></span>
        <Versions book={book} chapter={chapter} take={take} versions={versions} />
      </header>

      <footer className="player-bottom">
        {picking && <div className="player-styles"><StylePicker value={art} own={own} onPick={setArt} scene={{ bible, ...sample }} /></div>}
        <Track scenes={scenes} at={state} more={more} onGo={(at, line) => show.go(at, line)} />
        <div className="player-buttons">
          <IconButton icon="back" label="Línea anterior (←)" onClick={() => show.step(-1)} />
          <IconButton icon={state.playing ? 'pause' : 'play'} label={state.playing ? 'Pausa (espacio)' : 'Reproducir (espacio)'} size={28} className="player-play" onClick={() => show.toggle()} />
          <IconButton icon="next" label="Línea siguiente (→)" onClick={() => show.step(1)} />
          <Sound />
          <span className="spread" />
          {free && <Button className="hands-back" icon="eye" title="Volver a la cámara del director (C)" onClick={giveBack}>Cámara del director</Button>}
          <button type="button" className={`player-style ${picking ? 'on' : ''}`} aria-expanded={picking} onClick={() => { setSample({ scene, beat: scene.beats.indexOf(beat) }); setPicking(!picking); }} title="Cambiar el estilo de dibujo (E)">
            <Icon id="brush" /><span style={{ fontFamily: skin.title.family, fontWeight: skin.title.weight }}>{ARTS[drawn].label}</span>
          </button>
          {!book.guest && <IconButton icon="pencil" label="Cambiar este momento a mano (M)" onClick={edit} />}
          <Reading />
          <IconButton icon="full" label="Pantalla completa (F)" onClick={toggleFull} />
        </div>
      </footer>
    </div>
  );
}

/** The ways in which this chapter has been directed, when it is more than one. Another one goes on at the same line. */
function Versions({ book, chapter, take, versions }: { book: BookInfo; chapter: number; take: number | undefined; versions: Version[] }): ReactNode {
  const navigate = useNavigate(), options = optionsOf(versions, chapter), now = options.find(o => o.version.id === book.id && o.take?.id === take) ?? options.find(o => o.version.id === book.id);
  if (options.length < 2 || !now) return null;
  const change = (key: string): void => {
    const to = options.find(o => o.key === key)!;
    watchAs(sourceOf(book), to, chapter);
    navigate(watchUrl(to.version.id, chapter, to.take?.id), { replace: true });
  };
  return (
    <select className="player-version" aria-label="Versión de este capítulo" title="Versión de este capítulo" value={now.key} onChange={e => change(e.target.value)}>
      {options.map(o => <option key={o.key} value={o.key}>{labelOf(o, options.every(({ version }) => version.id === book.id))}</option>)}
    </select>
  );
}

function toggleFull(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}

interface IntervalProps {
  book: BookInfo;
  /** The version that the next chapter is from, and where it is watched. */
  following: BookInfo;
  onward: string;
  chapter: number;
  info: ChapterInfo;
  versions: Version[];
  /** The rest of the chapter is being directed. */
  more: boolean;
  /** Directing it failed, and what follows is missing. */
  half: boolean;
  /** The next chapter is about to begin. */
  forward: boolean;
  skin: Skin;
  leave: () => void;
  again: () => void;
}

function Interval({ book, following, onward, chapter, info, versions, more, half, forward, skin, leave, again }: IntervalProps): ReactNode {
  const navigate = useNavigate(), next = following.chapters[chapter + 1], making = next && (next.status === 'directing' || next.status === 'queued'), own = useDirecting(sourceOf(book));
  // Whoever has not directed the next one yet may want to see what others have made of it.
  const other = next && !next.scenes.length ? pick(versions.filter(v => v.id !== following.id), chapter + 1) : undefined;
  const go = (url: string): void => void navigate(url, { replace: true });
  return (
    <div className="interval" style={{ color: skin.ink, background: skin.paper }}>
      {more ? (
        <><h2>La siguiente escena se está dirigiendo</h2><Progress value={info.progress} label="Dirigiendo" /></>
      ) : half ? (
        <>
          <h2>Este capítulo se quedó a medias</h2><p role="alert">{info.error}</p>
          <div className="row">
            {!book.guest ? <Button kind="main" onClick={() => void attempt(api.direct(book.id, chapter, true))}>Volver a dirigirlo</Button> : next?.scenes.length ? <Button kind="main" onClick={() => go(onward)}>Seguir con el siguiente</Button> : null}
            <Button onClick={leave}>Volver al libro</Button>
          </div>
        </>
      ) : !next ? (
        <><h2>Fin</h2><div className="row"><Button kind="main" onClick={leave}>Volver al libro</Button><Button onClick={again}>Ver este capítulo otra vez</Button></div></>
      ) : forward ? (
        <><p>A continuación</p><h2>{next.title || `Capítulo ${chapter + 2}`}</h2></>
      ) : making ? (
        <><p>Se está dirigiendo</p><h2>{next.title || `Capítulo ${chapter + 2}`}</h2><Progress value={next.progress || undefined} label="Dirigiendo el capítulo siguiente" /><div className="row"><Button onClick={leave}>Volver al libro</Button></div></>
      ) : (
        <>
          <p>A continuación</p><h2>{next.title || `Capítulo ${chapter + 2}`}</h2>
          {next.error ? <p role="alert">{next.error}</p> : book.guest && <p>Todavía no lo ha dirigido nadie.</p>}
          <div className="row">
            {other && <Button kind="main" icon="play" onClick={() => go(urlOf(other, chapter + 1))}>Ver {inWords(other.version)}</Button>}
            {book.guest ? <Button kind={other ? 'plain' : 'main'} onClick={() => own(chapter + 1)}>Dirigir mi versión</Button> : (
              <>
                <Button kind={other ? 'plain' : 'main'} onClick={() => void attempt(api.direct(book.id, chapter + 1))}>Dirigir este capítulo</Button>
                <Button icon="pencil" onClick={() => navigate(editUrl(book.id, chapter + 1))}>Dirigirlo a mano</Button>
              </>
            )}
            <Button onClick={leave}>Volver al libro</Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Size of the text, speed and ambience. */
function Reading(): ReactNode {
  const { size, rate, ambience } = usePreferences(), [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: globalThis.PointerEvent): void => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div ref={ref} className="reading">
      <IconButton icon="tune" label="Texto, ritmo y ambiente" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="reading-panel">
          <label>Tamaño del texto<input type="range" min="0.75" max="1.6" step="0.05" value={size} onChange={e => usePreferences.setState({ size: Number(e.target.value) })} /></label>
          <label>Ritmo<output>{rate.toFixed(2).replace('.', ',')}×</output><input type="range" min="0.7" max="1.8" step="0.05" value={rate} onChange={e => usePreferences.setState({ rate: Number(e.target.value) })} /></label>
          <label>Sonido ambiente<input type="range" min="0" max="1" step="0.05" value={ambience} onChange={e => usePreferences.setState({ ambience: Number(e.target.value) })} /></label>
        </div>
      )}
    </div>
  );
}
