/**
 * The line at hand as it will be seen. What is on the picture can be taken with the hand: a click on someone opens
 * their card, and their name can be dragged to another place.
 */
import { MARKS, standings, tell, type MarkId, type StageMarkId, type Standing } from '@nv/core';
import type { Stage } from '@nv/stage';
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react';
import { audioUrl } from '../api.ts';
import { useSize } from '../look/Panel.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { Button, IconButton, Progress } from '../parts/controls.tsx';
import { Sound } from '../parts/Sound.tsx';
import { Ambience } from '../player/ambience.ts';
import { Hands } from '../player/Hands.tsx';
import { Show } from '../player/show.ts';
import { Speech } from '../player/Speech.tsx';
import { TitleCard } from '../player/TitleCard.tsx';
import { Track } from '../player/Track.tsx';
import { say, usePreferences } from '../store.ts';
import { live, useStage } from '../theatre.ts';
import { choose, useDesk, useNow, useTable } from './desk.ts';
import { nameOf, present } from './words.ts';

/** `active`: false while the only stage of the page is needed somewhere else. */
export function Picture({ active }: { active: boolean }): ReactNode {
  const { bible, scenes } = useNow(), slot = useRef<HTMLDivElement>(null), [frame, size] = useSize<HTMLDivElement>();
  const arts = useMemo(() => [...new Set(scenes.map(s => s.art ?? bible.arts[s.register]))], [scenes, bible.arts]), { stage, progress, failed } = useStage(slot, arts, active);
  return (
    <div ref={frame} className="picture">
      <div ref={slot} className="picture-stage" />
      {stage && size.width > 0 ? <Playing stage={stage} {...size} /> : (
        <div className="picture-wait">{failed ? <p>Este navegador no puede abrir el escenario: necesita WebGL 2. Puedes seguir editando, pero sin ver la imagen.</p> : <Progress value={progress || undefined} label="Preparando el escenario" />}</div>
      )}
    </div>
  );
}

/** Written on the picture as in the show; while it is still, all the words are there. */
function Playing({ stage, width, height }: { stage: Stage; width: number; height: number }): ReactNode {
  const { book, bible, scenes, s, i, chapter } = useNow(), desk = useDesk(), { draft } = desk, preferences = usePreferences();
  const [show, setShow] = useState<Show | null>(null), ambience = useRef<Ambience | null>(null), latest = useRef(bible);
  latest.current = bible;
  // Each scene with its voice, for as long as it says the same.
  const heard = scenes.map(scene => draft.heard(scene));

  useEffect(() => {
    live.setBook(latest.current);
    stage.operator.returns = true;
    stage.setArt(null);
    const created = new Show({ stage, bible: latest.current, language: book.language, audio: file => audioUrl(book.id, file), onEnd: () => undefined });
    created.tune(usePreferences.getState());
    ambience.current = new Ambience();
    setShow(created);
    useTable.setState({ show: created });
    return () => {
      created.close();
      ambience.current?.close();
      stage.operator.returns = false;
      setShow(null);
      useTable.setState({ show: null });
    };
  }, [stage, book.id, book.language]);

  // First the book, and then what is asked of the stage with it.
  useEffect(() => {
    live.setBook(bible);
    show?.dress(bible);
  }, [show, bible]);
  useEffect(() => {
    show?.revise(heard, s, i);
    const { things } = stage;
    if (show && things.join() !== useTable.getState().things.join()) useTable.setState({ things });
  });
  useEffect(() => show?.tune(preferences), [show, preferences]);

  return show && <Watching {...{ show, stage, ambience, width, height, chapter }} />;
}

interface WatchingProps { show: Show; stage: Stage; ambience: React.RefObject<Ambience | null>; width: number; height: number; chapter: number }

function Watching({ show, stage, ambience, width, height, chapter }: WatchingProps): ReactNode {
  const { book, bible, beat: chosen } = useNow(), { draft } = useDesk(), { volume, ambience: level } = usePreferences();
  const state = useSyncExternalStore(show.subscribe, show.snapshot), scene = show.scene, beat = show.beat, [free, setFree] = useState(false);
  const said = useCallback(() => (show.state.playing ? show.said : 1), [show]);
  // Whoever plays it takes the script along.
  useEffect(() => {
    if (state.playing && show.beat) draft.go(show.beat.line);
  }, [show, draft, state.scene, state.beat, state.playing]);
  useEffect(() => setFree(stage.operator.wandering), [stage, state]);
  const place = scene && bible.places.find(p => p.id === scene.place), sounding = state.playing ? level * Math.min(1, volume) : 0;
  useEffect(() => { if (scene) ambience.current?.set(scene, place, sounding); }, [ambience, scene, place, sounding]);
  useEffect(() => { if (beat?.fx && state.playing) ambience.current?.strike(beat.fx.kind); }, [ambience, beat, state.playing]);
  if (!scene || !beat) return null;

  const art = scene.art ?? bible.arts[scene.register], skin = SKINS[art], opening = state.playing && state.opening;
  const tap = (x: number, y: number): void => {
    const who = bodyAt(stage, scene.cast.map(c => c.who), x / width, y / height);
    useTable.setState(who ? { who, tab: 'line', choosing: null } : { tab: 'scene', choosing: null });
  };
  return (
    <div className="picture-over" style={skinVars(skin)}>
      <Hands stage={stage} onTap={tap} onFree={() => setFree(true)} />
      {beat.text && !opening && !state.ended && <Speech key={`${scene.id}/${beat.line}/${art}`} {...{ stage, scene, beat, bible, skin, said, width, height }} size={1} bottom={Math.max(10, height * 0.035)} feeling={standings(scene, state.beat).find(c => c.who === beat.who)?.feel} />}
      {opening && <TitleCard key={scene.id} skin={skin} title={scene.title} above={state.scene === 0 ? book.chapters[chapter].title || `Capítulo ${chapter + 1}` : ''} below={place && place.name !== scene.title ? place.name : ''} />}
      {!state.playing && chosen.line === beat.line && <Names stage={stage} width={width} height={height} />}
      {free && <Button className="hands-back" icon="eye" onClick={() => { stage.operator.release(); setFree(false); }}>Volver a la cámara</Button>}
    </div>
  );
}

/** Whoever is at a point of the picture; the one it is nearest to when there are several. In fractions of it. */
function bodyAt(stage: Stage, people: readonly string[], x: number, y: number): string | undefined {
  let best: string | undefined, least = 1;
  for (const who of people) {
    const body = stage.outline(who);
    if (!body?.visible && !(body && body.feet > 0 && body.top < 1)) continue;
    const off = Math.abs(body.x - x) / Math.max(0.02, body.half * 1.25);
    if (off < least && y > body.top - 0.03 && y < body.feet + 0.03) { least = off; best = who; }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

const TAG = 26;

/** Everyone's name at their feet, that follows them and can be taken somewhere else. */
const Names = memo(function Names({ stage, width, height }: { stage: Stage; width: number; height: number }): ReactNode {
  const { bible, scene, i, opening } = useNow(), desk = useDesk(), chosen = useTable(t => t.who), box = useRef<HTMLDivElement>(null);
  const people = present(scene, i), [drag, setDrag] = useState<{ who: string; to: StageMarkId | null } | null>(null), start = useRef<{ x: number; y: number } | null>(null);

  // Everybody moves, and so does the camera.
  useEffect(() => {
    let frame = 0;
    const follow = (): void => {
      frame = requestAnimationFrame(follow);
      const root = box.current;
      if (!root) return;
      // The words come first.
      const area = root.getBoundingClientRect(), words = root.parentElement?.querySelector('.speech')?.getBoundingClientRect(), placed = words ? [{ x: words.x - area.x, y: words.y - area.y, w: words.width, h: words.height }] : [];
      for (const tag of root.querySelectorAll<HTMLElement>('[data-who]')) {
        const body = stage.outline(tag.dataset.who!), seen = Boolean(body && body.x > -0.05 && body.x < 1.05 && body.top < 1 && body.feet > 0);
        tag.classList.toggle('off', !seen);
        if (!body || !seen) continue;
        const w = tag.offsetWidth, x = Math.max(4, Math.min(width - w - 4, body.x * width - w / 2));
        let y = Math.max(4, Math.min(height - TAG - 6, body.feet * height + 4));
        while (y > 4 && placed.some(p => y < p.y + p.h + 3 && p.y < y + TAG + 3 && x < p.x + p.w + 4 && p.x < x + w + 4)) y -= 3;
        placed.push({ x, y, w, h: TAG });
        tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
      const dots = root.querySelectorAll<HTMLElement>('[data-mark]');
      if (!dots.length) return;
      const marks = new Map(stage.marks().map(m => [m.id as string, m]));
      for (const dot of dots) {
        const at = marks.get(dot.dataset.mark!);
        dot.classList.toggle('off', !at?.visible);
        if (at) dot.style.transform = `translate(${(at.x * width).toFixed(1)}px, ${(at.y * height).toFixed(1)}px)`;
      }
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [stage, width, height]);

  const nearest = (e: PointerEvent): StageMarkId | null => {
    const area = box.current!.getBoundingClientRect(), x = e.clientX - area.left, y = e.clientY - area.top;
    let best: StageMarkId | null = null, least = width * 0.14;
    for (const mark of stage.marks()) {
      const far = Math.hypot(mark.x * width - x, (mark.y * height - y) * 1.6);
      if (mark.visible && far < least) { least = far; best = mark.id; }
    }
    return best;
  };
  const move = (e: PointerEvent, who: string): void => {
    const from = start.current;
    if (!from || (!drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5)) return;
    const to = nearest(e);
    if (drag?.to !== to || !drag) setDrag({ who, to });
  };
  const drop = (is: Standing): void => {
    start.current = null;
    if (!drag) return useTable.setState({ who: is.who, tab: 'line', choosing: null });
    setDrag(null);
    if (drag.to && drag.to !== is.at) put(is, drag.to);
    // Close to a face there is nowhere to go.
    else if (!drag.to && stage.marks().filter(m => m.visible).length < 3) { say('En este plano casi no se ve el suelo. Elige el sitio en el mapa.'); useTable.setState({ who: is.who, tab: 'line' }); choose({ what: 'at', who: is.who }); }
  };
  const put = (is: Standing, at: MarkId): void => {
    useTable.setState({ who: is.who });
    desk.scene((now, k) => {
      const other = present(now, k).find(p => p.at === at && p.who !== is.who), moved = tell(now, k, is.who, { at }, opening);
      // Two people in the same place change theirs.
      return other ? tell(moved, k, other.who, { at: is.at }, opening) : moved;
    });
  };
  return (
    <div ref={box} className={`names ${drag ? 'names-drag' : ''}`}>
      {drag && (Object.keys(MARKS) as MarkId[]).filter(id => id !== 'offstage').map(id => <i key={id} data-mark={id} className={`dot ${drag.to === id ? 'dot-on' : ''}`}><span>{MARKS[id].label}</span></i>)}
      {people.map(is => (
        <button
          key={is.who} type="button" data-who={is.who} className={`name-tag ${chosen === is.who ? 'on' : ''} ${drag?.who === is.who ? 'name-held' : ''}`} title="Pulsa para ver qué hace, o arrastra para cambiar de sitio"
          onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => move(e, is.who)} onPointerUp={() => drop(is)} onPointerCancel={() => { start.current = null; setDrag(null); }}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); useTable.setState({ who: is.who, tab: 'line', choosing: null }); } }}
        >
          {nameOf(bible, is.who)}
        </button>
      ))}
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

const QUIET = { scene: 0, beat: 0, playing: false } as const, never = (): (() => void) => () => undefined;

export function Transport(): ReactNode {
  const { scenes, s, i } = useNow(), desk = useDesk(), show = useTable(t => t.show);
  const { playing } = useSyncExternalStore(show?.subscribe ?? never, () => show?.state ?? QUIET);
  return (
    <div className="transport">
      <IconButton icon="back" label="Línea anterior (←)" onClick={() => desk.step(-1)} />
      <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pausa (espacio)' : 'Ver desde aquí (espacio)'} size={28} className="player-play" disabled={!show} onClick={() => show?.toggle()} />
      <IconButton icon="next" label="Línea siguiente (→)" onClick={() => desk.step(1)} />
      <IconButton icon="redo" label="Ver solo esta línea (R)" disabled={!show} onClick={() => show?.repeat()} />
      <Track scenes={scenes.map(scene => desk.draft.heard(scene))} at={{ scene: s, beat: i }} onGo={(to, line) => desk.draft.go(scenes[to].beats[line].line)} />
      <Sound />
    </div>
  );
}
