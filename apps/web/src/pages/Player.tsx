/** The performance: the stage fills the window and everything else stays out of the way. */
import { ARTS, ids, timeline, type ArtId, type BookInfo, type ChapterInfo, type Scene } from '@nv/core';
import type { Stage } from '@nv/stage';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { api, audioUrl } from '../api.ts';
import { Panel, useSize } from '../look/Panel.tsx';
import { SKINS, skinVars, type Skin } from '../look/skins.ts';
import { Button, Icon, IconButton, Progress } from '../parts/controls.tsx';
import { StylePicker } from '../parts/StylePicker.tsx';
import { telling } from '../parts/telling.ts';
import { Title } from '../parts/Title.tsx';
import { Ambience } from '../player/ambience.ts';
import { Show } from '../player/show.ts';
import { Speech } from '../player/Speech.tsx';
import { attempt, bookmarks, useBook, usePreferences, useScenes, useStore } from '../store.ts';
import { live, useStage } from '../theatre.ts';

export function Player(): ReactNode {
  const { id = '', n = '1' } = useParams();
  const book = useBook(id), chapter = Number(n) - 1, info = book?.chapters[chapter];
  // Whoever chooses a style keeps it from one chapter to the next.
  const [art, setArt] = useState<ArtId | null>(null);
  if (book === undefined) return <div className="player player-dark"><Progress label="Abriendo el libro" /></div>;
  if (!book || !info) return <Missing />;
  return <Performance key={`${id}/${chapter}`} {...{ book, chapter, info, art, setArt }} />;
}

const Missing = (): ReactNode => {
  const navigate = useNavigate();
  return (
    <div className="player player-dark player-message">
      <h1>Este capítulo no existe</h1>
      <Button kind="main" onClick={() => navigate('/')}>Volver a la biblioteca</Button>
    </div>
  );
};

interface PerformanceProps {
  book: BookInfo;
  chapter: number;
  info: ChapterInfo;
  /** The style the reader has chosen, instead of the book's own. */
  art: ArtId | null;
  setArt: (art: ArtId | null) => void;
}

function Performance({ book, chapter, info, art, setArt }: PerformanceProps): ReactNode {
  const slot = useRef<HTMLDivElement>(null);
  const scenes = useScenes(book.id, chapter, info), { bible } = book;
  const arts = useMemo(() => [...new Set((scenes ?? []).map(s => art ?? s.art ?? bible?.arts[s.register] ?? 'watercolor'))], [scenes, bible, art]);
  const ready = Boolean(bible && scenes?.length);
  const { stage, progress, failed } = useStage(slot, arts, ready);
  const first = bible?.arts.now ?? 'watercolor';

  return (
    <div className="player" style={skinVars(SKINS[first])}>
      <div ref={slot} className="player-stage" />
      {stage && bible && scenes?.length
        ? <Playing {...{ stage, book, chapter, info, scenes, art, setArt }} />
        : <Foyer book={book} chapter={chapter} info={info} loading={ready ? progress : null} failed={failed} />}
    </div>
  );
}

/** What there is to see before the curtain goes up. */
function Foyer({ book, chapter, info, loading, failed }: { book: BookInfo; chapter: number; info: ChapterInfo; loading: number | null; failed: boolean }): ReactNode {
  const navigate = useNavigate(), working = info.status === 'queued' || info.status === 'directing';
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
        {!failed && loading === null && !working && <Button kind="main" onClick={() => void attempt(api.direct(book.id, chapter))}>{info.status === 'error' ? 'Volver a intentarlo' : 'Dirigir este capítulo'}</Button>}
        <Button onClick={() => navigate(`/libro/${book.id}`)}>Volver al libro</Button>
      </div>
    </div>
  );
}

function feelings(scene: Scene, beat: number, who: string | undefined): string | undefined {
  if (!who) return undefined;
  let feel: string | undefined = scene.cast.find(c => c.who === who)?.feel;
  for (let i = 0; i <= beat; i++) for (const act of scene.beats[i]?.acts ?? []) if (act.who === who && act.feel) feel = act.feel;
  return feel;
}

interface PlayingProps extends PerformanceProps {
  stage: Stage;
  scenes: Scene[];
}

function Playing({ stage, book, chapter, info, scenes, art, setArt }: PlayingProps): ReactNode {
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
    const mark = bookmarks.get(book.id), wanted = Number(query.get('escena'));
    const start = wanted > 0 ? { scene: wanted - 1, beat: 0 } : mark?.chapter === chapter && mark.scene < scenes.length ? mark : { scene: 0, beat: 0 };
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
      {show && <Watching {...{ show, stage, book, chapter, info, scenes, art, setArt, picking, setPicking, width, height }} ambience={ambience} ahead={Boolean(settings?.ahead) && (book.director ?? settings)?.provider !== 'agent'} leave={() => navigate(`/libro/${book.id}`)} />}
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

function Watching({ show, stage, book, chapter, info, scenes, art, setArt, picking, setPicking, ambience, ahead, leave, width, height }: WatchingProps): ReactNode {
  const navigate = useNavigate(), preferences = usePreferences();
  const state = useSyncExternalStore(show.subscribe, show.snapshot);
  const bible = book.bible!, scene = scenes[state.scene] ?? scenes[scenes.length - 1], beat = scene.beats[Math.min(state.beat, scene.beats.length - 1)];
  const own = scene.art ?? bible.arts[scene.register], drawn = art ?? own, skin = SKINS[drawn];
  const next = book.chapters[chapter + 1], more = info.status === 'directing' || info.status === 'queued', half = info.status === 'error';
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

  useEffect(() => bookmarks.set(book.id, { chapter, scene: state.scene, beat: state.beat }), [book.id, chapter, state.scene, state.beat]);

  // While one chapter is watched, the next one is being made, unless someone has to go and call an agent for it.
  useEffect(() => {
    if (ahead && state.playing && next?.status === 'idle' && !next.scenes.length && !more) void api.direct(book.id, chapter + 1).catch(() => undefined);
  }, [ahead, state.playing, next, more, book.id, chapter]);

  const forward = Boolean(state.ended && !more && !half && next?.scenes.length);
  useEffect(() => {
    if (!forward) return;
    const timer = setTimeout(() => {
      bookmarks.set(book.id, { chapter: chapter + 1, scene: 0, beat: 0 });
      navigate(`/ver/${book.id}/${chapter + 2}`, { replace: true });
    }, 2600);
    return () => clearTimeout(timer);
  }, [forward, book.id, chapter, navigate]);

  useEffect(() => {
    ambience.current?.set(scene, place, state.playing ? preferences.ambience * Math.min(1, preferences.volume) : 0);
  }, [ambience, scene, place, state.playing, preferences.ambience, preferences.volume]);
  useEffect(() => {
    if (beat.fx && state.playing) ambience.current?.strike(beat.fx.kind);
  }, [ambience, beat, state.playing]);

  const cycle = useCallback((by: number) => {
    const all = ids(ARTS);
    setArt(all[(all.indexOf(drawn) + by + all.length) % all.length]);
  }, [drawn, setArt]);

  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return;
      const actions: Record<string, () => void> = {
        ' ': () => show.toggle(), k: () => show.toggle(), ArrowRight: () => (event.shiftKey ? show.nextScene() : show.step(1)), ArrowLeft: () => (event.shiftKey ? show.go(Math.max(0, state.scene - 1)) : show.step(-1)),
        e: () => cycle(event.shiftKey ? -1 : 1), o: () => setArt(null), f: () => toggleFull(), c: giveBack,
        Escape: () => (picking ? setPicking(false) : leave()),
      };
      const act = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!act || (event.key === ' ' && event.target instanceof HTMLButtonElement)) return;
      event.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [show, state.scene, picking, setPicking, leave, cycle, setArt, giveBack]);

  const phone = width < 720, bottom = picking ? Math.min(height * 0.46, 330) : idle ? (phone ? 34 : 46) : phone ? 112 : 104;

  return (
    <div className={`watching ${idle ? 'player-idle' : ''}`} style={skinVars(skin)}>
      <Hands stage={stage} onTap={() => show.toggle()} onFree={() => setFree(true)} />
      {width > 0 && begun && !state.opening && !state.ended && beat.text && (
        <Speech key={`${scene.id}/${state.beat}/${drawn}`} {...{ stage, scene, beat, bible, skin, said, width, height, bottom }} size={preferences.size} feeling={feelings(scene, state.beat, beat.who)} />
      )}
      {state.opening && begun && <TitleCard key={scene.id} skin={skin} title={scene.title} above={state.scene === 0 ? info.title || `Capítulo ${chapter + 1}` : ''} below={place && place.name !== scene.title ? place.name : ''} />}
      {state.ended && <Interval {...{ book, chapter, info, more, half, forward, skin, leave }} again={() => { show.go(0); show.play(); }} />}

      {!begun && <button type="button" className="curtain" onClick={() => show.play()} aria-label="Empezar"><span><Icon id="play" size={52} /></span></button>}

      <header className="player-top">
        <button type="button" className="player-back" onClick={leave}><Icon id="left" /><span>{book.title}</span></button>
        <span className="player-where">{info.title || `Capítulo ${chapter + 1}`}<em>{scene.title}</em></span>
      </header>

      <footer className="player-bottom">
        {picking && <div className="player-styles"><StylePicker value={art} own={own} onPick={setArt} scene={{ bible, ...sample }} /></div>}
        <Track show={show} scenes={scenes} at={state} more={more} />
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
          <Reading />
          <IconButton icon="full" label="Pantalla completa (F)" onClick={toggleFull} />
        </div>
      </footer>
    </div>
  );
}

function toggleFull(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}

/** Drag to look around, wheel or pinch to come closer, tap to pause, double tap for the full screen. */
function Hands({ stage, onTap, onFree }: { stage: Stage; onTap: () => void; onFree: () => void }): ReactNode {
  const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), tap = useRef(0);
  useEffect(() => () => clearTimeout(tap.current), []);
  const down = (e: PointerEvent): void => {
    if (!fingers.current.size) moved.current = 0;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent): void => {
    const all = fingers.current, last = all.get(e.pointerId), now = { x: e.clientX, y: e.clientY };
    if (!last) return;
    const dx = now.x - last.x, dy = now.y - last.y, other = [...all].find(([id]) => id !== e.pointerId)?.[1], { operator } = stage;
    all.set(e.pointerId, now);
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (moved.current < 6) return;
    operator.held = true;
    if (other) operator.zoom(Math.hypot(last.x - other.x, last.y - other.y) / Math.max(1, Math.hypot(now.x - other.x, now.y - other.y)));
    else operator.look(dx, dy);
    onFree();
  };
  const up = (e: PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    stage.operator.held = false;
    clearTimeout(tap.current);
    if (moved.current < 6) tap.current = window.setTimeout(onTap, 190);
  };
  return (
    <div
      className="hands" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={e => { moved.current = 99; up(e); }}
      onWheel={e => { stage.operator.zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1); onFree(); }} onDoubleClick={() => { clearTimeout(tap.current); toggleFull(); }}
    />
  );
}

function TitleCard({ skin, title, above, below }: { skin: Skin; title: string; above: string; below: string }): ReactNode {
  const box = skin.narration, bare = box.shape === 'none', [kind = '', color = ''] = box.letters?.split(' ') ?? [];
  return (
    <div className="title-card">
      <Panel box={box} seed={title} className={bare ? `letters-${kind}` : ''} style={{ color: box.color, '--letters': color } as CSSProperties}>
        {above && <small><span>{above}</span></small>}
        <Title as="h2" text={title}><span>{title}</span></Title>
        {below && <small><span>{below}</span></small>}
      </Panel>
    </div>
  );
}

interface IntervalProps {
  book: BookInfo;
  chapter: number;
  info: ChapterInfo;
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

function Interval({ book, chapter, info, more, half, forward, skin, leave, again }: IntervalProps): ReactNode {
  const next = book.chapters[chapter + 1], making = next && (next.status === 'directing' || next.status === 'queued');
  return (
    <div className="interval" style={{ color: skin.ink, background: skin.paper }}>
      {more ? (
        <><h2>La siguiente escena se está dirigiendo</h2><Progress value={info.progress} label="Dirigiendo" /></>
      ) : half ? (
        <>
          <h2>Este capítulo se quedó a medias</h2><p role="alert">{info.error}</p>
          <div className="row"><Button kind="main" onClick={() => void attempt(api.direct(book.id, chapter, true))}>Volver a dirigirlo</Button><Button onClick={leave}>Volver al libro</Button></div>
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
          {next.error && <p role="alert">{next.error}</p>}
          <div className="row"><Button kind="main" onClick={() => void attempt(api.direct(book.id, chapter + 1))}>Dirigir este capítulo</Button><Button onClick={leave}>Volver al libro</Button></div>
        </>
      )}
    </div>
  );
}

/** One segment per scene, as long as it lasts. */
function Track({ show, scenes, at, more }: { show: Show; scenes: Scene[]; at: { scene: number; beat: number }; more: boolean }): ReactNode {
  const lines = useMemo(() => scenes.map(scene => timeline(scene)), [scenes]);
  const total = lines.reduce((sum, l) => sum + l.duration, 0), before = lines.slice(0, at.scene).reduce((sum, l) => sum + l.duration, 0) + (lines[at.scene]?.cues[at.beat]?.start ?? 0);
  return (
    <div className="track">
      <div className="track-line">
        {scenes.map((scene, i) => {
          const { cues, duration } = lines[i], done = i < at.scene ? 1 : i > at.scene ? 0 : (cues[at.beat]?.start ?? 0) / duration;
          return (
            <button
              key={scene.id} type="button" style={{ flexGrow: duration }} className={i === at.scene ? 'on' : ''} title={scene.title} aria-label={`Escena ${i + 1}: ${scene.title}`} aria-current={i === at.scene}
              onClick={e => {
                const box = e.currentTarget.getBoundingClientRect(), t = e.detail ? ((e.clientX - box.left) / box.width) * duration : 0;
                show.go(i, Math.max(0, cues.findLastIndex(cue => cue.start <= t)));
              }}
            >
              <i style={{ transform: `scaleX(${done})` }} />
            </button>
          );
        })}
        {more && <span className="track-more" title="Se están dirigiendo más escenas" />}
      </div>
      <span className="track-time">{clock(before)} / {clock(total)}{more ? '…' : ''}</span>
    </div>
  );
}

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function Sound(): ReactNode {
  const { volume } = usePreferences();
  return (
    <div className="sound">
      <IconButton icon={volume > 0 ? 'sound' : 'mute'} label={volume > 0 ? 'Silenciar' : 'Activar el sonido'} onClick={() => usePreferences.setState({ volume: volume > 0 ? 0 : 1 })} />
      <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volumen" onChange={e => usePreferences.setState({ volume: Number(e.target.value) })} />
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
