/** Everything that happens at one line: who is there and how, what the camera does and what else there is to see. */
import {
  already, amend, automate, bring, EMOTIONS, enter, expel, FX, give, HELD, leave, MARKS, MOVES, POSES, recast, retake, SHOTS, standings, track, unsay, type Doing, type Standing,
} from '@nv/core';
import type { ReactNode } from 'react';
import { Button, Icon, IconButton, Switch } from '../parts/controls.tsx';
import { choose, openSheet, useDesk, useNow, useTable } from './desk.ts';
import { Face, Pills, Section, Setting, Tag } from './pieces.tsx';
import { forWhom, guesses, heldOf, nameOf, PAIRS, personOf, present, subjectOf, troubles, type Trouble } from './words.ts';

export function LineSide(): ReactNode {
  const { many } = useNow();
  return many > 1 ? <Several /> : <><Notices /><People /><Camera /><Effect /></>;
}

/* ------------------------------------------------------------------ */
/* Something worth a look                                               */
/* ------------------------------------------------------------------ */

function Notices(): ReactNode {
  const { bible, scene, i, beat, opening, lines } = useNow(), desk = useDesk(), all = troubles(scene, i, bible);
  if (!all.length) return null;
  const ways = ({ kind, who }: Trouble): ReactNode => {
    switch (kind) {
      case 'voiceless': {
        const found = guesses(scene, lines, bible), one = found.get(i);
        return <>{one && <Button onClick={() => desk.scene(s => give(s, [i], one))}>Es {nameOf(bible, one)}</Button>}<Button onClick={() => choose({ what: 'speaker' })}>Elegir</Button>{found.size > 1 && <Button onClick={() => desk.recognize()} title="Por lo que dice el texto y, donde no lo dice, por turnos">Averiguar los {found.size} de la escena</Button>}</>;
      }
      case 'unseen': case 'blind': return <><Button onClick={() => desk.scene(s => bring(s, i, who!, undefined, opening))}>Que entre</Button>{kind === 'blind' && <Button onClick={() => desk.scene(s => automate(s, [i]))}>Cámara automática</Button>}</>;
      case 'alone': return <Button onClick={() => (present(scene, i).length || beat.auto ? choose({ what: PAIRS.has(beat.shot) ? 'shot' : 'subject' }) : choose({ what: 'person' }))}>{PAIRS.has(beat.shot) ? 'Elegir otro plano' : 'Elegir a quién'}</Button>;
    }
  };
  return <div className="troubles">{all.map(t => <div key={t.kind} role="status"><p><Icon id="warn" size={17} />{t.text}</p><div className="row">{ways(t)}</div></div>)}</div>;
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

const KEYS = ['at', 'pose', 'feel', 'held'] as const;

function People(): ReactNode {
  const { bible, scene, i, beat, opening } = useNow(), desk = useDesk(), chosen = useTable(s => s.who);
  const all = standings(scene, i), here = all.filter(p => p.at !== 'offstage'), away = all.filter(p => p.at === 'offstage'), before = track(scene)[i];
  // The card of whoever speaks is the one that is wanted most of the times.
  const open = chosen === null || here.some(p => p.who === chosen) ? chosen : (here.find(p => p.who === beat.who) ?? (here.length === 1 ? here[0] : undefined))?.who;
  const comes = (who: string): boolean => track(scene).slice(i + 2).some(now => now.find(p => p.who === who)?.at !== 'offstage');
  return (
    <Section title="Quién está" aside={<Button icon="plus" className="small" onClick={() => choose({ what: 'person' })}>Añadir</Button>}>
      {i === 0 && scene.cast.length > 0 && (
        <div className="opening">
          <Pills label="Cuándo" value={opening ? 'before' : 'during'} options={[{ id: 'before', label: 'Al empezar' }, { id: 'during', label: 'Durante la línea' }]} onChange={when => useTable.setState({ opening: when === 'before' })} />
          <p className="hint">{opening ? 'Lo que pongas ya está así cuando se ve la escena.' : 'Lo que pongas ocurre a la vista: quien llega, entra andando.'}</p>
        </div>
      )}
      {here.map(p => <Person key={p.who} is={p} was={before.find(b => b.who === p.who)!} open={open === p.who} />)}
      {!here.length && <p className="hint">{away.length ? 'Ahora mismo no hay nadie en el escenario.' : 'El escenario está vacío. Añade a quien salga en la escena.'}</p>}
      {away.length > 0 && (
        <div className="away">
          <p>No {away.length === 1 ? 'está' : 'están'} ahora</p>
          {away.map(({ who }) => {
            const later = comes(who);
            return (
              <div key={who}>
                <Face bible={bible} who={who} size={28} /><span>{nameOf(bible, who)}{later && <small>Entra más tarde</small>}</span>
                <Button className="small" icon="enter" onClick={() => { desk.scene(s => (opening && later ? already(s, who) : bring(s, i, who, undefined, opening))); useTable.setState({ who }); }}>{opening ? 'Que esté' : 'Entra aquí'}</Button>
                <IconButton icon="close" size={16} label={`Quitar a ${nameOf(bible, who)} de la escena`} onClick={() => desk.scene(s => expel(s, who))} />
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Person({ is, was, open }: { is: Standing; was: Standing; open: boolean }): ReactNode {
  const { bible, i, opening, scene } = useNow(), desk = useDesk(), { who } = is, design = personOf(bible, who), name = nameOf(bible, who), entering = was.at === 'offstage', first = i === 0 && opening;
  const said: Record<(typeof KEYS)[number], string> = { at: MARKS[is.at].label, pose: forWhom(POSES[is.pose].label, design), feel: forWhom(EMOTIONS[is.feel].label, design), held: HELD[heldOf(bible, is)].label };
  const changes = (key: keyof Doing): boolean => (key === 'at' ? is.at !== was.at : key === 'held' ? heldOf(bible, is) !== heldOf(bible, was) : is[key] !== was[key]), any = KEYS.some(changes);
  return (
    <article className={`person ${open ? 'person-open' : ''} ${any ? 'person-changed' : ''}`}>
      <button type="button" className="person-head" aria-expanded={open} onClick={() => useTable.setState({ who: open ? null : who })}>
        <Face bible={bible} who={who} size={44} />
        <span><b>{name}</b><small>{entering && !first ? 'Entra. ' : ''}{[said.at, said.pose, is.feel !== 'neutral' && said.feel, heldOf(bible, is) !== 'none' && said.held].filter(Boolean).join(' · ')}</small></span>
        <Icon id={open ? 'up' : 'down'} size={18} />
      </button>
      {open && (
        <>
          <div className="settings-grid">
            <Setting label="Dónde" value={said.at} changed={changes('at')} undo={() => desk.scene(s => unsay(s, i, who, 'at'))} onOpen={() => choose({ what: 'at', who })} />
            <Setting label="Postura" value={said.pose} changed={changes('pose')} undo={() => desk.scene(s => unsay(s, i, who, 'pose'))} onOpen={() => choose({ what: 'pose', who })} />
            <Setting label="Emoción" value={said.feel} changed={changes('feel')} undo={() => desk.scene(s => unsay(s, i, who, 'feel'))} onOpen={() => choose({ what: 'feel', who })} />
            <Setting label="En la mano" value={said.held} changed={changes('held')} undo={() => desk.scene(s => unsay(s, i, who, 'held'))} onOpen={() => choose({ what: 'held', who })} />
          </div>
          <div className="person-actions">
            {!entering && i > 0 && <button type="button" onClick={() => desk.scene(s => enter(s, i, who))} title="Hasta esta línea no está, y aquí entra">Que entre aquí</button>}
            {!entering && <button type="button" onClick={() => desk.scene(s => leave(s, i, who, first))}>{first ? 'Que no esté todavía' : 'Que salga aquí'}</button>}
            {entering && !first && <button type="button" onClick={() => desk.scene(s => unsay(s, i, who, 'at'))}>Que no entre</button>}
            <button type="button" onClick={() => openSheet({ kind: 'characters', id: who })}>Editar su aspecto</button>
            <Swap who={who} />
            <button type="button" onClick={() => desk.scene(s => expel(s, who))} title="De toda la escena. Lo que dice se sigue oyendo">Quitar de la escena</button>
          </div>
          {scene.beats.length > 1 && !first && any && <p className="hint">Así sigue hasta que lo cambies en otra línea.</p>}
        </>
      )}
    </article>
  );
}

/** Someone else in their place, with everything they do and say in the scene. */
function Swap({ who }: { who: string }): ReactNode {
  const { bible, scene } = useNow(), desk = useDesk(), others = bible.characters.filter(c => !scene.cast.some(p => p.who === c.id));
  if (!others.length) return null;
  return (
    <label className="swap">Cambiar por…
      <select value="" aria-label={`Cambiar a ${nameOf(bible, who)} por otra persona`} onChange={e => { const by = e.target.value; desk.scene(s => recast(s, who, by)); useTable.setState({ who: by }); }}>
        <option value="">Cambiar por…</option>
        {others.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

function Camera(): ReactNode {
  const { bible, scene, i, beat } = useNow(), desk = useDesk(), auto = Boolean(beat.auto), pair = PAIRS.has(beat.shot) && present(scene, i).length > 1;
  return (
    <Section title="Cámara" className="camera">
      <Switch label="Automática" hint={auto ? 'La elige la aplicación, y cambia con lo que pase.' : 'La has elegido tú.'} checked={auto} onChange={on => desk.camera(on)} />
      <div className="settings-grid">
        <Setting label="Plano" value={SHOTS[beat.shot].label} onOpen={() => choose({ what: 'shot' })} />
        <Setting label="A quién mira" value={beat.on ? subjectOf(bible, beat.on) : 'Al escenario'} onOpen={() => choose({ what: 'subject' })} />
        {pair && <Setting label={beat.shot === 'over-shoulder' ? 'Por encima de' : 'Junto a'} value={beat.with ? subjectOf(bible, beat.with) : 'Con quien hable'} onOpen={() => choose({ what: 'partner' })} />}
        <Setting label="Movimiento" value={MOVES[beat.move].label} onOpen={() => choose({ what: 'move' })} />
      </div>
      <Button icon="dice" className="small" onClick={() => desk.scene(s => retake(s, [i]))} title={auto ? 'Otra cámara elegida al azar' : 'El mismo plano desde otro sitio'}>{auto ? 'Otra propuesta' : 'Otro ángulo'}</Button>
    </Section>
  );
}

function Effect(): ReactNode {
  const { bible, beat, i } = useNow(), desk = useDesk(), { fx } = beat;
  return (
    <Section title="Efecto">
      <div className="settings-grid">
        <Setting label="Qué se ve" value={fx ? FX[fx.kind].label : 'Ninguno'} changed={Boolean(fx)} undo={() => desk.scene(s => amend(s, [i], { fx: undefined }))} onOpen={() => choose({ what: 'effect' })} />
        {fx && <Setting label="Dónde" value={fx.on ? subjectOf(bible, fx.on) : 'Donde toque'} onOpen={() => choose({ what: 'effect-on' })} />}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Many lines at once                                                   */
/* ------------------------------------------------------------------ */

function Several(): ReactNode {
  const { bible, scenes, picked, many } = useNow(), desk = useDesk(), beats = picked.flatMap(({ s, which }) => which.map(i => scenes[s].beats[i])), one = <T,>(values: T[]): T | undefined => (values.every(v => v === values[0]) ? values[0] : undefined);
  const speaker = one(beats.map(b => b.who)), shot = one(beats.map(b => b.shot)), move = one(beats.map(b => b.move)), auto = beats.every(b => b.auto);
  const people = [...new Set(picked.flatMap(({ s }) => scenes[s].cast.map(c => c.who)))];
  return (
    <>
      <p className="several">{many} líneas elegidas. Lo que cambies aquí cambia en todas.</p>
      <Section title="Quién las dice">
        <div className="tags">
          {people.map(who => <Tag key={who} on={speaker === who} face={who} bible={bible} onClick={() => desk.lines((s, which) => give(s, which, who))}>{nameOf(bible, who)}</Tag>)}
          <Tag on={beats.every(b => !b.who)} onClick={() => desk.lines((s, which) => amend(s, which, { who: undefined }))}>El narrador</Tag>
          <Tag onClick={() => choose({ what: 'speaker' })}>Otra persona…</Tag>
        </div>
      </Section>
      <Section title="Cámara" className="camera">
        <Switch label="Automática" hint="Que la aplicación elija la de cada línea." checked={auto} onChange={on => desk.camera(on)} />
        <div className="settings-grid">
          <Setting label="Plano" value={shot ? SHOTS[shot].label : 'Varios'} onOpen={() => choose({ what: 'shot' })} />
          <Setting label="Movimiento" value={move ? MOVES[move].label : 'Varios'} onOpen={() => choose({ what: 'move' })} />
        </div>
        <Button icon="dice" className="small" onClick={() => desk.lines((s, which) => retake(s, which))}>{auto ? 'Otras propuestas' : 'Otros ángulos'}</Button>
      </Section>
      <SeveralActions />
    </>
  );
}

function SeveralActions(): ReactNode {
  const { picked, scenes } = useNow(), desk = useDesk(), [{ s, which }] = picked, inside = picked.length === 1 && which.length < scenes[s].beats.length;
  return (
    <Section title="Con estas líneas">
      <div className="actions">
        {inside && <Button icon="cut" onClick={() => desk.apart()}>Hacer una escena con ellas</Button>}
        <Button icon="hidden" onClick={() => desk.omit()}>No mostrarlas</Button>
        <Button kind="quiet" onClick={() => desk.draft.go(desk.now.beat.line)}>Elegir solo una</Button>
      </div>
    </Section>
  );
}
