/** Where a person directs a chapter: its text on one side, how it looks in the middle and what can be changed on the other. */
import { amend, give, retake, type BookInfo, type ChapterContent, type ChapterInfo } from '@nv/core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { Chooser } from '../editor/choosers.tsx';
import { choose, clearTable, Desk, DeskContext, NowContext, openSheet, pickedIn, useDesk, useNow, useTable, type Now, type Tab } from '../editor/desk.ts';
import { Draft, find } from '../editor/draft.ts';
import { Help } from '../editor/Help.tsx';
import { LineSide } from '../editor/LineSide.tsx';
import { Picture, Transport } from '../editor/Picture.tsx';
import { SceneSide } from '../editor/SceneSide.tsx';
import { Script } from '../editor/Script.tsx';
import { Words } from '../editor/Words.tsx';
import { plural, troubles, voicesOf } from '../editor/words.ts';
import { SKINS, skinVars } from '../look/skins.ts';
import { AgentNews } from '../parts/agent.tsx';
import { BuildSheet } from '../parts/BuildSheet.tsx';
import { Button, Icon, IconButton, Progress } from '../parts/controls.tsx';
import { CharacterSheet, PlaceSheet } from '../parts/designs.tsx';
import { Menu } from '../parts/Menu.tsx';
import { Title } from '../parts/Title.tsx';
import { attempt, chooseTake, directAgain, receive, say, useBook, useStore } from '../store.ts';
import { takeLabel, watchUrl } from '../versions.ts';

export function Editor(): ReactNode {
  const { id = '', n = '1' } = useParams(), book = useBook(id), chapter = Number(n) - 1, info = book?.chapters[chapter];
  if (book === undefined) return <div className="door"><Progress label="Abriendo el libro" /></div>;
  if (!book || !info) return <div className="door"><h1>Este capítulo no existe</h1><Link className="button button-main" to={book ? `/libro/${id}` : '/'}>Volver</Link></div>;
  return <Door key={`${id}/${chapter}/${book.index.edition}`} {...{ book, chapter, info }} />;
}

interface DoorProps { book: BookInfo; chapter: number; info: ChapterInfo }

/** What there is before there is something to edit. */
function Door({ book, chapter, info }: DoorProps): ReactNode {
  const [query, setQuery] = useSearchParams(), asked = Number(query.get('version')) || undefined, busy = info.status === 'queued' || info.status === 'directing';
  // Another version of a chapter that has some is only waited for by whoever has asked for it here. Then this is the one they had.
  const [content, setContent] = useState<ChapterContent | null>(null), [left, setLeft] = useState<number | null>(null), open = Boolean(content?.scenes.length && book.bible), working = busy && (left !== null || !info.takes.length);
  // Once it is open, the draft is who listens to the news.
  useEffect(() => {
    if (open || working) return;
    let here = true;
    void attempt(api.chapter(book.id, chapter, asked)).then(found => here && found && setContent(found));
    return () => { here = false; };
  }, [open, working, book.id, chapter, info.edition, asked]);
  useEffect(() => {
    if (busy || left === null) return;
    setLeft(null);
    if (info.notice) say(info.notice, 'error');
  }, [busy, left, info.notice]);
  /** Opens a take, or waits for a new one when they give up theirs. */
  const turn = (take: number | undefined, mine: number | null = null): void => {
    setLeft(mine);
    setContent(null);
    setQuery(take ? { version: `${take}` } : {}, { replace: true });
  };
  if (open) return <Room key={content!.take} {...{ book, chapter, info }} content={content!} onTurn={turn} />;
  const name = info.title || `Capítulo ${chapter + 1}`;
  return (
    <div className="door" style={skinVars(SKINS[book.bible?.arts.now ?? 'watercolor'])}>
      <Link className="door-back" to={`/libro/${book.id}`}><Icon id="left" />{book.title}</Link>
      {working ? (
        <>
          <Title text={name} />
          {book.agent ? <><AgentNews book={book} /><p>Podrás cambiarlo aquí en cuanto termine. El token y la documentación están en la <Link to={`/libro/${book.id}`}>página del libro</Link>.</p></>
            : <p role="status">{book.surveying ? 'Una IA está decidiendo cómo se ve el libro.' : `Una IA está dirigiendo ${left ? 'otra versión de ' : ''}este capítulo.`} Podrás cambiarl{left ? 'a' : 'o'} en cuanto termine.</p>}
          {left && <p>La tuya se queda como está, y puedes seguir con ella mientras tanto.</p>}
          <Progress value={info.progress || undefined} label="Dirigiendo" />
          <div className="row">
            {left && <Button kind="main" onClick={() => turn(left)}>Seguir con la mía</Button>}
            <Button onClick={() => void attempt(api.stop(book.id, chapter))}>Parar</Button>
          </div>
        </>
      ) : !content ? <Progress label="Abriendo el capítulo" /> : <Start {...{ book, chapter, info, name }} onReady={setContent} />}
    </div>
  );
}

/** An empty page is the hardest one, so there are several ways to begin. */
function Start({ book, chapter, info, name, onReady }: DoorProps & { name: string; onReady: (content: ChapterContent) => void }): ReactNode {
  const [busy, setBusy] = useState(false), director = useStore(s => s.app?.providers.find(p => p.id === (book.director ?? s.app!.settings).provider));
  const begin = async (how: 'auto' | 'blank'): Promise<void> => {
    setBusy(true);
    const content = await attempt(api.draft(book.id, chapter, how).then(async made => {
      // The people and places of the book may have been found just now.
      receive(await api.book(book.id));
      return made;
    }));
    setBusy(false);
    if (content) onReady(content);
  };
  const ai = director && director.id !== 'none' ? director : null, mine = ai?.id === 'agent';
  return (
    <>
      <Title text={name} />
      <p>Este capítulo todavía no está dirigido. {plural(info.lines, 'línea', 'líneas')} de texto esperan a que decidas cómo se ven. ¿Por dónde quieres empezar?</p>
      <div className="ways">
        <button type="button" className="way way-main" disabled={busy} onClick={() => void begin('auto')}>
          <Icon id="spark" size={30} /><b>Con un borrador</b>
          <span>La aplicación reparte el texto en escenas, reconoce a quien habla y pone las cámaras. Es inmediato y no usa ninguna IA. Después cambias lo que quieras.</span><em>Lo más cómodo</em>
        </button>
        <button type="button" className="way" disabled={busy} onClick={() => void begin('blank')}>
          <Icon id="pencil" size={30} /><b>Desde cero</b>
          <span>Todo el texto en una sola escena y el escenario vacío. Tú decides dónde ocurre, quién sale y cuándo se cambia de escena.</span>
        </button>
        {ai && (
          <button type="button" className="way" disabled={busy || !ai.ready} onClick={() => void attempt(api.direct(book.id, chapter))}>
            <Icon id="camera" size={30} /><b>{mine ? 'Que lo dirija tu agente' : 'Que lo dirija la IA'}</b>
            <span>{!ai.ready ? `${ai.label} está sin configurar. ${ai.detail}.` : `${mine ? 'Tu Claude Code o tu Codex' : ai.label} dirige el capítulo entero, y cuando termine lo retocas aquí.${mine ? ' Se lo tienes que pedir tú.' : ''}`}</span>
          </button>
        )}
      </div>
      {busy && <Progress label="Preparando el capítulo" />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The room                                                            */
/* ------------------------------------------------------------------ */

/** Opens another take of the chapter: the one that is watched if none is said, once it is there. `mine` is the one they leave to wait for it. */
type Turn = (take?: number, mine?: number) => void;

function Room({ book, chapter, info, content, onTurn }: DoorProps & { content: ChapterContent; onTurn: Turn }): ReactNode {
  const bible = book.bible!, latest = useRef(bible), [query] = useSearchParams();
  latest.current = bible;
  const [desk] = useState(() => {
    const draft = new Draft({ content, bible: () => latest.current, save: (scenes, base, take) => api.keepScenes(book.id, chapter, scenes, base, take), load: take => api.chapter(book.id, chapter, take) });
    const scene = draft.state.scenes[Number(query.get('escena')) - 1], line = query.get('linea');
    if (line !== null || scene) draft.go(line !== null && Number.isFinite(Number(line)) ? Number(line) : scene.beats[0].line);
    return new Desk(draft, () => latest.current);
  }), { draft } = desk;
  const state = useSyncExternalStore(draft.subscribe, draft.snapshot), atStart = useTable(t => t.opening), sheet = useTable(t => t.sheet), tab = useTable(t => t.tab);
  const now = useMemo((): Now => {
    const { scenes, cursor, anchor } = state, { s, i } = find(scenes, cursor), picked = pickedIn(scenes, cursor, anchor);
    return { book, bible, chapter, lines: draft.lines, scenes, s, i, scene: scenes[s], beat: scenes[s].beats[i], picked, many: picked.reduce((sum, p) => sum + p.which.length, 0), opening: atStart && i === 0 };
  }, [book, bible, chapter, draft, state, atStart]);

  useEffect(() => void draft.hear(info.edition), [draft, info.edition]);
  // Each scene is asked again how it opens.
  useEffect(() => useTable.setState({ opening: true }), [state.cursor]);
  useEffect(() => {
    clearTable();
    // Whoever looks at something else does not have to think about what they left here.
    const away = (): void => { if (document.hidden) void draft.flush(); };
    const leave = (e: BeforeUnloadEvent): void => { if (draft.unsaved) { void draft.flush(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('beforeunload', leave);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('beforeunload', leave);
      void draft.flush();
    };
  }, [draft]);
  useStuck(draft);
  useKeys(desk);

  return (
    <DeskContext value={desk}>
      <NowContext value={now}>
        <div className="editor" data-tab={tab} style={skinVars(SKINS[bible.arts.now])}>
          <Bar info={info} onTurn={onTurn} />
          <div className="editor-script"><Welcome /><Script /></div>
          <main className="editor-center">
            <Picture active={!sheet || sheet.kind === 'help'} />
            <Transport />
            <Tabs />
            <div className="editor-words" onPointerDownCapture={still} onFocusCapture={still}><Words /></div>
          </main>
          <Side />
          <Sheets />
        </div>
      </NowContext>
    </DeskContext>
  );
}

/** What is being changed must not go on to the next line in the middle of it. */
const still = (): void => useTable.getState().show?.pause();

/** Nobody leaves without knowing that something could not be saved. */
function useStuck(draft: Draft): void {
  const blocker = useBlocker(() => draft.unsaved && ['offline', 'busy', 'changed'].includes(draft.state.saving));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (confirm(LOSE)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
}

const LOSE = 'Tus últimos cambios no se han podido guardar y se perderán. ¿Salir de todos modos?';

function Bar({ info, onTurn }: { info: ChapterInfo; onTurn: Turn }): ReactNode {
  const { book, bible, chapter, scenes, s, beat } = useNow(), { draft } = useDesk(), { undo, redo, saving } = useSyncExternalStore(draft.subscribe, draft.snapshot), navigate = useNavigate();
  const wrong = useMemo(() => scenes.reduce((sum, scene) => sum + scene.beats.reduce((some, _, i) => some + troubles(scene, i, bible).length, 0), 0), [scenes, bible]);
  const name = info.title || `Capítulo ${chapter + 1}`, director = useStore(st => st.app?.providers.find(p => p.id === (book.director ?? st.app!.settings).provider));
  const watch = async (): Promise<void> => {
    await draft.flush();
    void navigate(watchUrl(book.id, chapter, draft.take === info.take ? undefined : draft.take, { scene: s, line: beat.line }));
  };
  const restart = async (how: 'auto' | 'blank'): Promise<void> => {
    await draft.flush();
    const made = await attempt(api.draft(book.id, chapter, how, true));
    if (made) draft.restart(made);
  };
  /** Nobody goes to another version without knowing that something of this one could not be saved. */
  const settled = async (): Promise<boolean> => {
    await draft.flush();
    return !draft.unsaved || confirm(LOSE);
  };
  const direct = async (): Promise<void> => {
    if (!confirm(`¿Dirigir «${name}» con ${director?.label ?? 'la IA'}? Se guardará como otra versión, y la tuya se queda como está.`) || !(await settled())) return;
    if (await directAgain(book.id, chapter)) onTurn(undefined, draft.take);
  };
  const change = async (take: number): Promise<void> => {
    if ((await settled()) && (await chooseTake(book.id, chapter, take))) onTurn();
  };
  return (
    <header className="editor-bar">
      <Link className="editor-back" to={`/libro/${book.id}`} title="Volver al libro"><Icon id="left" /><span><b>{name}</b><small>{book.title}</small></span></Link>
      <Saving saving={saving} />
      {info.takes.length > 1 && (
        <select className="editor-version" aria-label="Versión de este capítulo" title="Versión de este capítulo. La que elijas es también la que se ve" value={draft.take} onChange={e => void change(Number(e.target.value))}>
          {info.takes.map(take => <option key={take.id} value={take.id}>{takeLabel(take)}</option>)}
          {!info.takes.some(({ id }) => id === draft.take) && <option value={draft.take}>{`Versión ${draft.take}: borrada`}</option>}
        </select>
      )}
      <Another info={info} />
      <span className="spread" />
      <IconButton icon="undo" label="Deshacer (Ctrl+Z)" disabled={!undo} onClick={() => draft.undo()} />
      <IconButton icon="again" label="Rehacer (Ctrl+Y)" disabled={!redo} onClick={() => draft.redo()} />
      {wrong > 0 && <Button className="small editor-wrong" icon="warn" title="Cosas que quizá no querías" onClick={() => { choose({ what: 'troubles' }); useTable.setState({ tab: 'line' }); }}>{plural(wrong, 'aviso', 'avisos')}</Button>}
      <Voices info={info} take={draft.take} />
      <Menu
        label="Empezar otra versión" icon="redo" actions={[
          { icon: 'spark', label: 'Con un borrador', hint: 'Escenas, voces y cámaras elegidas por la aplicación', run: () => void restart('auto') },
          { icon: 'pencil', label: 'Desde cero', hint: 'Una sola escena, sin nadie', run: () => void restart('blank') },
          director && director.id !== 'none' && { icon: 'camera', label: 'Que lo dirija la IA', hint: director.ready ? director.label : `${director.label}: sin configurar`, disabled: !director.ready, run: () => void direct() },
        ]}
      />
      <IconButton icon="help" label="Cómo funciona (?)" onClick={() => openSheet({ kind: 'help' })} />
      <Button kind="main" icon="play" onClick={() => void watch()}>Ver capítulo</Button>
      {saving === 'changed' && (
        <div className="editor-news" role="alert">
          <p>Este capítulo ha cambiado en otra ventana mientras lo editabas aquí. ¿Con cuál te quedas?</p>
          <Button onClick={() => void attempt(draft.settle('mine'))}>Con lo de aquí</Button><Button onClick={() => void attempt(draft.settle('theirs'))}>Con lo de la otra ventana</Button>
        </div>
      )}
      {saving === 'busy' && (
        <div className="editor-news" role="alert">
          <p>Una IA está dirigiendo este capítulo, así que tus cambios no se pueden guardar.</p>
          <Button onClick={() => void attempt(api.stop(book.id, chapter)).then(() => draft.flush())}>Parar la IA y guardar lo mío</Button>
        </div>
      )}
    </header>
  );
}

const SAYS = { saved: 'Guardado', waiting: 'Guardando…', saving: 'Guardando…', offline: 'Sin conexión. Se guardará cuando vuelva.', busy: 'Sin guardar', changed: 'Sin guardar' } as const;
const Saving = ({ saving }: { saving: keyof typeof SAYS }): ReactNode => <span className={`editor-saving saving-${saving}`} role="status">{saving === 'saved' ? <Icon id="check" size={16} /> : <i />}{SAYS[saving]}</span>;

function Voices({ info, take }: { info: ChapterInfo; take: number }): ReactNode {
  const { book, chapter } = useNow(), { draft } = useDesk(), able = useStore(s => s.app?.voices.some(v => v.language === book.language.slice(0, 2))), { status } = info;
  const { voiced, scenes: length } = info.takes.find(t => t.id === take) ?? { voiced: info.voiced, scenes: info.scenes.length };
  if (!able || status === 'queued' || status === 'directing') return null;
  if (status === 'voicing') return <span className="editor-voices" role="status">Grabando voces: {voiced} de {length}</span>;
  if (voiced >= length) return null;
  return <Button className="small" icon="sound" title="Graba las escenas que no tienen voz. Mientras tanto se oye la del navegador" onClick={() => void draft.flush().then(() => attempt(api.voice(book.id, chapter, draft.take)))}>Grabar voces</Button>;
}

/** Whoever goes on with what they have open is told how the version that an AI is making goes. */
function Another({ info }: { info: ChapterInfo }): ReactNode {
  const { status, takes, notice } = info, busy = status === 'queued' || status === 'directing', last = takes.at(-1)?.id ?? 0, before = useRef<number | null>(null);
  useEffect(() => {
    if (busy) before.current ??= last;
    else if (before.current !== null) {
      if (last > before.current) say(`La versión ${last} ya está lista, y es la que se ve. Arriba puedes cambiar de una a otra.`);
      else if (notice) say(notice, 'error');
      before.current = null;
    }
  }, [busy, last, notice]);
  return busy ? <span className="editor-voices" role="status">Una IA dirige otra versión</span> : null;
}

const SEEN = 'nv:editor';

/** The first steps, until they are not needed. */
function Welcome(): ReactNode {
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN) !== null);
  if (seen) return null;
  return (
    <div className="welcome">
      <p><b>Elige una línea y cambia lo que se ve en ella.</b> Todo se guarda solo y se puede deshacer.</p>
      <Button className="small" onClick={() => openSheet({ kind: 'help' })}>Cómo funciona</Button>
      <IconButton icon="close" label="No volver a mostrar" size={16} onClick={() => { localStorage.setItem(SEEN, '1'); setSeen(true); }} />
    </div>
  );
}

const TABS: readonly { id: Tab; label: string }[] = [{ id: 'script', label: 'Guion' }, { id: 'line', label: 'Línea' }, { id: 'scene', label: 'Escena' }];

/** Only for narrow windows, where one thing at a time fits and the whole page is what moves. */
function Tabs(): ReactNode {
  const tab = useTable(t => t.tab), turn = useTable(t => (t.choosing ? 'chooser' : t.tab)), box = useRef<HTMLDivElement>(null), now = useRef(turn), places = useRef(new Map<string, number>());
  useEffect(() => {
    const keep = (): void => void places.current.set(now.current, scrollY);
    window.addEventListener('scroll', keep, { passive: true });
    return () => window.removeEventListener('scroll', keep);
  }, []);
  // What is opened is read from its beginning; whoever goes back finds things where they were.
  useLayoutEffect(() => {
    const before = now.current, start = document.querySelector<HTMLElement>('.editor-bar')?.offsetHeight ?? 0;
    now.current = turn;
    if (before === turn || !box.current?.offsetParent) return;
    window.scrollTo(0, before === 'chooser' || turn === 'script' ? places.current.get(turn) ?? 0 : Math.min(scrollY, start));
    if (turn === 'script') document.querySelector('.line-on')?.scrollIntoView({ block: 'nearest' });
  }, [turn]);
  return <div ref={box} className="tabs editor-tabs" role="tablist">{TABS.map(t => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => useTable.setState({ tab: t.id, choosing: null })}>{t.label}</button>)}</div>;
}

function Side(): ReactNode {
  const { tab, choosing } = useTable(), { many, scene } = useNow(), shown = tab === 'scene' ? 'scene' : 'line', body = useRef<HTMLDivElement>(null);
  // Whoever it was about may not be in this scene.
  const lost = Boolean(choosing && 'who' in choosing && !scene.cast.some(c => c.who === choosing.who)) || Boolean(choosing?.what === 'thing-at' && !scene.props.some(p => p.item === choosing.item));
  useEffect(() => { if (lost) choose(null); }, [lost]);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [shown]);
  return (
    <aside className="side" onPointerDownCapture={still} aria-label="Lo que se puede cambiar">
      <div className="side-form" hidden={Boolean(choosing && !lost)}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={shown === 'line'} onClick={() => useTable.setState({ tab: 'line' })}>{many > 1 ? `${many} líneas` : 'Línea'}</button>
          <button type="button" role="tab" aria-selected={shown === 'scene'} onClick={() => useTable.setState({ tab: 'scene' })}>Escena</button>
        </div>
        <div ref={body} className="side-body">{shown === 'scene' ? <SceneSide /> : <LineSide />}</div>
      </div>
      {choosing && !lost && <Chooser choosing={choosing} />}
    </aside>
  );
}

/** The windows that open over the editor. */
function Sheets(): ReactNode {
  const sheet = useTable(t => t.sheet), { book, bible, scene, scenes, lines } = useNow(), text = useMemo(() => scene.beats.map(b => b.text).join(' '), [scene.beats]), close = (): void => openSheet(null);
  if (!sheet) return null;
  if (sheet.kind === 'help') return <Help onClose={close} />;
  const { id, then } = sheet, done = (kept: { id: string; name: string }): void => { if (id === null) then?.(kept); };
  if (sheet.kind === 'builds') return <BuildSheet key={id} book={book.id} bible={bible} design={bible.builds.find(b => b.id === id)} onClose={close} onDone={done} />;
  if (sheet.kind === 'characters') return <CharacterSheet key={id} book={book.id} bible={bible} design={bible.characters.find(c => c.id === id)} name={sheet.name} lines={lines} onClose={close} onDone={done} />;
  const seen = scenes.find(s => s.place === id) ?? scene;
  return <PlaceSheet key={id} book={book.id} bible={bible} design={bible.places.find(p => p.id === id)} scene={seen} art={seen.art ?? bible.arts[seen.register]} text={text} onClose={close} onDone={done} />;
}

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

function useKeys(desk: Desk): void {
  useEffect(() => {
    const { draft } = desk;
    /** A button that was clicked keeps the focus, and nobody expects the space bar to click it again. */
    let mouse = false;
    const point = (): void => { mouse = true; };
    const press = (e: KeyboardEvent): void => {
      const { sheet, choosing, show } = useTable.getState(), { target } = e, on = target instanceof HTMLElement ? target : document.body;
      if (e.key === 'Tab') mouse = false;
      if (sheet || e.altKey || e.defaultPrevented) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, writing = on.matches('textarea, select, input:not([type="range"], [type="checkbox"])');
      if (e.ctrlKey || e.metaKey) {
        const act = { z: () => (e.shiftKey ? draft.redo() : draft.undo()), y: () => draft.redo(), s: () => void draft.flush() }[key];
        if (!act || on.matches('[type="search"]')) return;
        e.preventDefault();
        return act();
      }
      if (writing) {
        if (key === 'Escape') on.blur();
        return;
      }
      const slides = on.matches('[type="range"]'), { scene, i, beat, many } = { ...desk.now, many: desk.picked.reduce((sum, p) => sum + p.which.length, 0) };
      const speak = (who: string | undefined): void => void desk.lines((now, which) => (who ? give(now, which, who) : amend(now, which, { who: undefined })));
      const actions: Record<string, () => void> = {
        ' ': () => { on.blur(); show?.toggle(); }, r: () => show?.repeat(), PageDown: () => desk.stepScene(1), PageUp: () => desk.stepScene(-1),
        e: () => document.getElementById('line-text')?.focus(), n: () => { if (i > 0) desk.cut(); }, d: () => desk.divide(), s: () => desk.silence(), a: () => desk.camera(!beat.auto), o: () => void desk.lines((now, which) => retake(now, which)),
        Delete: () => desk.omit(), Backspace: () => desk.omit(), '?': () => openSheet({ kind: 'help' }), 0: () => speak(undefined),
        Escape: () => { if (choosing) choose(null); else if (many > 1) draft.go(beat.line); else show?.pause(); },
        ...(!slides && { ArrowDown: () => desk.step(1, e.shiftKey), ArrowRight: () => desk.step(1, e.shiftKey), ArrowUp: () => desk.step(-1, e.shiftKey), ArrowLeft: () => desk.step(-1, e.shiftKey) }),
      };
      if (/^[1-8]$/.test(key)) actions[key] = () => { const who = voicesOf(scene, draft.lines, desk.bible)[Number(key) - 1]; if (who) speak(who); };
      const act = actions[key];
      if (!act || (key === ' ' && on instanceof HTMLButtonElement && !mouse)) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('pointerdown', point);
    window.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('pointerdown', point);
      window.removeEventListener('keydown', press);
    };
  }, [desk]);
}
