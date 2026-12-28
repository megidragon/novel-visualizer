/** Everything that lasts for a whole scene: where and when, who takes part and what there is around them. */
import { ARTS, automate, expel, MARKS, MOODS, MOST_PEOPLE, MOST_THINGS, REGISTERS, retake, TIMES, track, WEATHERS, type RegisterId } from '@nv/core';
import type { ReactNode } from 'react';
import { Button, IconButton, TextField } from '../parts/controls.tsx';
import { choose, openSheet, useDesk, useNow, useTable } from './desk.ts';
import { Face, Pills, Section, Setting } from './pieces.tsx';
import { guesses, lower, nameOf, plural, REGISTER_HELP, thingOf } from './words.ts';

const LAYERS: Record<RegisterId, string> = { now: 'Ahora', memory: 'Recuerdo', dream: 'Sueño', tale: 'Cuento' };

export function SceneSide(): ReactNode {
  const { bible, scenes, scene, s, lines } = useNow(), desk = useDesk(), { cast, props, beats } = scene, place = bible.places.find(p => p.id === scene.place), own = bible.arts[scene.register], all = track(scene);
  const { size: nameless } = guesses(scene, lines, bible), every = [...beats.keys()];
  /** When someone is seen for the first time. */
  const comes = (who: string): string => {
    const k = all.findIndex(now => now.find(p => p.who === who)?.at !== 'offstage');
    return k === 0 ? 'Desde el principio' : k === -1 ? 'No llega a entrar' : `Entra en la línea ${k}`;
  };
  return (
    <>
      <Section title={`Escena ${s + 1}`}>
        <TextField label="Título" value={scene.title} maxLength={80} placeholder={place?.name} onChange={e => { const title = e.target.value; desk.scene(now => ({ ...now, title }), { as: `title:${scene.id}` }); }} />
        <div className="settings-grid">
          <Setting label="Escenario" value={place?.name ?? 'Ninguno'} onOpen={() => choose({ what: 'place' })} />
          <Setting label="Hora" value={TIMES[scene.time].label} onOpen={() => choose({ what: 'time' })} />
          <Setting label="Tiempo" value={scene.weather.map((w, k) => (k ? lower(WEATHERS[w].label) : WEATHERS[w].label)).join(' y ') || WEATHERS.clear.label} onOpen={() => choose({ what: 'weather' })} />
          <Setting label="Atmósfera" value={MOODS[scene.mood].label} onOpen={() => choose({ what: 'mood' })} />
        </div>
      </Section>

      <Section title="Qué es para la historia">
        <Pills label="Qué es para la historia" value={scene.register} options={(Object.keys(REGISTERS) as RegisterId[]).map(id => ({ id, label: LAYERS[id], hint: REGISTER_HELP[id] }))} onChange={register => desk.scene(now => ({ ...now, register }))} />
        <p className="hint">{REGISTER_HELP[scene.register]}</p>
        <Setting label="Estilo de dibujo" value={scene.art && scene.art !== own ? ARTS[scene.art].label : `El del libro: ${ARTS[own].label}`} changed={Boolean(scene.art && scene.art !== own)} undo={() => desk.scene(({ art: _, ...now }) => now)} onOpen={() => choose({ what: 'art' })} />
      </Section>

      <Section title="Personajes" aside={<Button icon="plus" className="small" disabled={cast.length >= MOST_PEOPLE} onClick={() => { desk.draft.go(beats[0].line); choose({ what: 'person' }); }}>Añadir</Button>}>
        <ul className="rows">
          {cast.map(({ who }) => (
            <li key={who}>
              <button type="button" title="Ver qué hace" onClick={() => { const k = all.findIndex(now => now.find(p => p.who === who)?.at !== 'offstage'); desk.draft.go(beats[Math.max(0, k - 1)].line); useTable.setState({ who, tab: 'line' }); }}><Face bible={bible} who={who} size={34} /><span><b>{nameOf(bible, who)}</b><small>{comes(who)}</small></span></button>
              <IconButton icon="close" size={16} label={`Quitar a ${nameOf(bible, who)} de la escena`} onClick={() => desk.scene(now => expel(now, who))} />
            </li>
          ))}
        </ul>
        {!cast.length && <p className="hint">No hay nadie todavía.</p>}
        {nameless > 0 && (
          <div className="told">
            <p>{nameless === 1 ? 'Hay un diálogo sin nombre, y el texto da a entender de quién es.' : `Hay ${nameless} diálogos sin nombre, y el texto da a entender de quién son.`}</p>
            <Button className="small" icon="spark" onClick={() => desk.recognize()}>Averiguar quién habla</Button>
          </div>
        )}
      </Section>

      <Section title="Objetos" aside={<Button icon="plus" className="small" onClick={() => choose({ what: 'thing' })}>{props.length >= MOST_THINGS ? 'Cambiar' : 'Añadir'}</Button>}>
        <ul className="rows">
          {props.map(({ item, at }) => (
            <li key={item}>
              <button type="button" title="Cambiar de sitio" onClick={() => choose({ what: 'thing-at', item })}><span><b>{thingOf(bible, item)}</b><small>{MARKS[at].label}</small></span></button>
              {bible.builds.some(b => b.id === item) && <IconButton icon="pencil" size={16} label={`Cambiar cómo es: ${thingOf(bible, item)}`} onClick={() => openSheet({ kind: 'builds', id: item })} />}
              <IconButton icon="close" size={16} label={`Quitar: ${thingOf(bible, item)}`} onClick={() => desk.scene(now => ({ ...now, props: now.props.filter(p => p.item !== item) }))} />
            </li>
          ))}
        </ul>
        {!props.length && <p className="hint">Solo los que ya tiene el escenario.</p>}
      </Section>

      <Section title={`Sus ${plural(beats.length, 'línea', 'líneas')}`}>
        <div className="actions">
          <Button icon="camera" disabled={beats.every(b => b.auto)} onClick={() => desk.scene(now => automate(now, every))}>Que la aplicación elija las cámaras</Button>
          <Button icon="dice" disabled={!beats.some(b => b.auto)} title="Solo cambian las que no has elegido tú" onClick={() => desk.scene(now => retake(now, every.filter(k => now.beats[k].auto)))}>Otra propuesta de cámaras</Button>
          {s > 0 && <Button icon="join" onClick={() => desk.join(s - 1)}>Unir con la escena anterior</Button>}
          {s + 1 < scenes.length && <Button icon="join" onClick={() => desk.join(s)}>Unir con la escena siguiente</Button>}
        </div>
      </Section>
    </>
  );
}
