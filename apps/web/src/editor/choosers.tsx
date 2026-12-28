/** Where each thing is chosen: by looking at it, with the picture of this very moment whenever it can be. */
import {
  amend, ARTS, bring, EMOTIONS, FX, give, guessPeople, guessPlaces, HELD, ids, mainCulture, MOODS, MOST_THINGS, MOVES, plain, POSES, PROPS, SHOTS, standings, tell, TIMES, WEATHERS,
  type CharacterDesign, type Doing, type Entry, type FxId, type LocationDesign, type MoveId, type Scene, type WeatherId,
} from '@nv/core';
import { portrait } from '@nv/stage/samples';
import { useMemo, type ReactNode } from 'react';
import { Button, Icon, IconButton } from '../parts/controls.tsx';
import { display, keepDesign, viewOf } from '../parts/designs.tsx';
import { say } from '../store.ts';
import { choose, openSheet, useDesk, useNow, useTable, type Choosing } from './desk.ts';
import { Face, Floor, Gallery, Tag, type Choice } from './pieces.tsx';
import { aim, forWhom, guesses, heldOf, isPerson, MOOD_HELP, MOVE_HELP, nameOf, personOf, present, SHOT_HELP, thingOf, troubles } from './words.ts';

const FULL = [132, 168] as const, WIDE = [192, 108] as const, SQUARE = [120, 120] as const;
const listed = <K extends string>(catalog: Record<K, Entry>): { id: K; label: string }[] => ids(catalog).map(id => ({ id, label: catalog[id].label }));

function Page({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className="chooser">
      <header><IconButton icon="left" label="Volver" onClick={() => choose(null)} /><h2>{title}</h2><Button kind="main" onClick={() => choose(null)}>Listo</Button></header>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </div>
  );
}

export function Chooser({ choosing }: { choosing: Choosing }): ReactNode {
  switch (choosing.what) {
    case 'at': return <Where who={choosing.who} />;
    case 'pose': case 'feel': case 'held': return <Acting key={`${choosing.what}/${choosing.who}`} what={choosing.what} who={choosing.who} />;
    case 'speaker': case 'person': return <People key={choosing.what} what={choosing.what} />;
    case 'shot': return <Shot />;
    case 'subject': case 'effect-on': return <Subject key={choosing.what} what={choosing.what} />;
    case 'partner': return <Partner />;
    case 'move': return <Move />;
    case 'effect': return <Effect />;
    case 'place': return <Place />;
    case 'time': case 'weather': case 'mood': return <Air key={choosing.what} what={choosing.what} />;
    case 'art': return <Style />;
    case 'thing': return <Thing />;
    case 'thing-at': return <ThingAt item={choosing.item} />;
    case 'troubles': return <Troubles />;
  }
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

/** Changes how someone is from the line at hand on, or how they are when the scene opens. */
export function useActing(): (who: string, doing: Doing) => void {
  const desk = useDesk(), { opening } = useNow();
  return (who, doing) => void desk.scene((scene, i) => tell(scene, i, who, doing, opening));
}

function Where({ who }: { who: string }): ReactNode {
  const { bible, scene, i } = useNow(), act = useActing(), all = standings(scene, i);
  return (
    <Page title={`Dónde está ${nameOf(bible, who)}`} hint="El escenario visto desde arriba. También puedes arrastrar su nombre sobre la imagen.">
      <Floor value={all.find(p => p.who === who)?.at} people={all} bible={bible} onPick={at => act(who, { at })} />
    </Page>
  );
}

function Acting({ what, who }: { what: 'pose' | 'feel' | 'held'; who: string }): ReactNode {
  const { bible, scene, i } = useNow(), act = useActing(), design = personOf(bible, who), is = standings(scene, i).find(p => p.who === who);
  const feel = is?.feel ?? 'neutral', held = is ? heldOf(bible, is) : 'none';
  // While one thing is being tried, the others do not change: the pictures would be painted all over again.
  const choices = useMemo((): Choice[] => {
    if (!design) return [];
    const like = (options: Parameters<typeof portrait>[1], hand = held): Scene => { const made = portrait(design, options); return { ...made, cast: [{ ...made.cast[0], held: hand }] }; };
    if (what === 'pose') return listed(POSES).map(({ id, label }) => ({ id, label: forWhom(label, design), scene: like({ shot: 'full', pose: id, feel }) }));
    if (what === 'feel') return listed(EMOTIONS).map(({ id, label }) => ({ id, label: forWhom(label, design), scene: like({ shot: 'close', feel: id }) }));
    return listed(HELD).map(({ id, label }) => ({ id, label, scene: like({ shot: 'full' }, id) }));
  }, [design, what, what === 'pose' && feel, what !== 'held' && held]);
  const name = nameOf(bible, who), title = { pose: `Postura de ${name}`, feel: `Emoción de ${name}`, held: `Qué lleva ${name}` }[what];
  return (
    <Page title={title}>
      <Gallery label={title} value={what === 'pose' ? is?.pose : what === 'feel' ? feel : held} choices={choices} bible={bible} size={what === 'feel' ? SQUARE : FULL} onPick={id => act(who, { [what]: id })} />
    </Page>
  );
}

const PersonRow = ({ design, note, onPick, onEdit }: { design: CharacterDesign; note?: string; onPick: () => void; onEdit: () => void }): ReactNode => {
  const { bible } = useNow();
  return (
    <li className="person-row">
      <button type="button" onClick={onPick}><Face bible={bible} who={design.id} size={44} /><span><b>{design.name}</b>{(note || design.role) && <small>{note || design.role}</small>}</span></button>
      <IconButton icon="pencil" label={`Editar el aspecto de ${design.name}`} size={18} onClick={onEdit} />
    </li>
  );
};

/** Someone for the scene, or someone to say a line: those of the book, those the text talks about and those who do not exist yet. */
function People({ what }: { what: 'speaker' | 'person' }): ReactNode {
  const { book, bible, scene, i, lines, many, opening } = useNow(), desk = useDesk(), here = new Set(present(scene, i).map(p => p.who));
  const said = useMemo(() => ` ${plain(scene.beats.map(b => b.text).join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ')} `, [scene.beats]);
  const named = (c: CharacterDesign): boolean => [c.name, ...c.aliases].some(n => said.includes(` ${plain(n)} `));
  const culture = useMemo(() => mainCulture(bible, lines.map(l => l.text).join(' ')), [bible.places, lines]);
  const unknown = useMemo(() => guessPeople(lines, culture, book.language.startsWith('es'), bible.characters, 8), [lines, culture, book.language, bible.characters]);
  const take = (id: string): void => {
    const done = what === 'speaker' ? desk.lines((s, which) => give(s, which, id)) || true : desk.scene((s, k) => bring(s, k, id, undefined, opening));
    if (!done) say('En una escena caben ocho personajes. Quita a alguien, o empieza otra escena.');
    useTable.setState({ who: id, choosing: null });
  };
  const make = async (design: CharacterDesign): Promise<void> => {
    const kept = await keepDesign(book.id, 'characters', design, null);
    if (!kept) return;
    say(`${kept.name} tiene el aspecto que da a entender el texto. Puedes cambiarlo cuando quieras.`);
    take(kept.id);
  };
  const all = [...bible.characters].filter(c => what === 'speaker' || !here.has(c.id)).sort((a, b) => Number(named(b)) - Number(named(a)));
  return (
    <Page title={what === 'speaker' ? '¿Quién habla?' : 'Añadir a la escena'}>
      <Button icon="plus" onClick={() => openSheet({ kind: 'characters', id: null, then: made => take(made.id) })}>Personaje nuevo</Button>
      {unknown.length > 0 && (
        <div className="told">
          <p>El capítulo habla de {unknown.length === 1 ? 'alguien que no está' : 'gente que no está'} en el reparto:</p>
          <div className="tags">{unknown.map(c => <Tag key={c.name} icon="plus" title={c.role || undefined} onClick={() => void make(c)}>{c.name}</Tag>)}</div>
        </div>
      )}
      <ul className="people-list">
        {what === 'speaker' && <li className="person-row"><button type="button" onClick={() => { desk.lines((s, which) => amend(s, which, { who: undefined })); choose(null); }}><span className="face face-none"><Icon id="sound" size={20} /></span><span><b>El narrador</b><small>{many > 1 ? 'Nadie de la escena' : 'O no se sabe quién'}</small></span></button></li>}
        {all.map(c => <PersonRow key={c.id} design={c} note={named(c) ? `Sale en el texto de esta escena${c.role ? `. ${c.role}` : ''}` : undefined} onPick={() => take(c.id)} onEdit={() => openSheet({ kind: 'characters', id: c.id })} />)}
      </ul>
      {!all.length && <p className="hint">{bible.characters.length ? 'Ya están todos los del libro.' : 'El libro todavía no tiene personajes.'}</p>}
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

/** The scene as it is now, for as long as what is being chosen is only that: a gallery that repaints itself at every click would be of no use. */
function useMoment(): { scene: Scene; i: number } {
  const { scene, i } = useNow(), beat = scene.beats[i];
  const key = JSON.stringify([scene.id, scene.place, scene.time, scene.weather, scene.mood, scene.register, scene.art, scene.props, standings(scene, i), beat.line, beat.who]);
  return useMemo(() => ({ scene, i }), [key]);
}

function Shot(): ReactNode {
  const { bible, scene, i, beat, many } = useNow(), desk = useDesk(), moment = useMoment();
  const choices = useMemo((): Choice[] => listed(SHOTS).map(({ id, label }) => ({ id, label, hint: SHOT_HELP[id], scene: amend(moment.scene, [moment.i], { fx: undefined, move: 'static', ...aim(moment.scene, moment.i, id, bible) }), beat: moment.i })), [moment, bible, beat.on, beat.with]);
  return (
    <Page title="Plano" hint={many > 1 ? 'Se pone en todas las líneas elegidas.' : SHOT_HELP[beat.shot]}>
      <Gallery label="Plano" value={beat.shot} choices={choices} bible={bible} size={WIDE} columns={2} onPick={shot => (many > 1 ? desk.lines((s, which) => which.reduce((now, k) => amend(now, [k], aim(now, k, shot as typeof beat.shot, bible)), s)) : desk.scene(() => amend(scene, [i], aim(scene, i, shot as typeof beat.shot, bible))))} />
    </Page>
  );
}

/** A person of the scene, or a thing of the place. */
function Subject({ what }: { what: 'subject' | 'effect-on' }): ReactNode {
  const { bible, scene, i, beat } = useNow(), desk = useDesk(), things = useTable(s => s.things), moment = useMoment(), people = present(scene, i), effect = what === 'effect-on', now = effect ? beat.fx?.on : beat.on;
  const choices = useMemo((): Choice[] => things.map(id => ({ id, label: thingOf(bible, id), scene: amend(moment.scene, [moment.i], { shot: 'detail', on: id, move: 'static', fx: undefined }), beat: moment.i })).sort((a, b) => a.label.localeCompare(b.label, 'es')), [things, bible, moment]);
  const pick = (id: string | undefined): void => {
    desk.scene((s, k) => {
      const { shot, fx } = s.beats[k];
      if (effect) return amend(s, [k], { fx: fx && { kind: fx.kind, ...(id && { on: id }) } });
      // Of an object there is only one kind of close-up.
      return amend(s, [k], { on: id, with: undefined, ...(id && !isPerson(bible, id) && !['establishing', 'wide', 'top-down', 'low-angle', 'high-angle'].includes(shot) && { shot: 'detail' }) });
    });
    choose(null);
  };
  return (
    <Page title={effect ? 'Dónde ocurre' : 'A quién mira la cámara'}>
      <ul className="people-list">
        {people.map(({ who }) => <li key={who} className="person-row"><button type="button" aria-pressed={now === who} onClick={() => pick(who)}><Face bible={bible} who={who} size={40} /><span><b>{nameOf(bible, who)}</b></span></button></li>)}
        <li className="person-row"><button type="button" aria-pressed={!now} onClick={() => pick(undefined)}><span className="face face-none"><Icon id="eye" size={20} /></span><span><b>{effect ? 'Donde toque' : 'A nadie en concreto'}</b><small>{effect ? 'En quien habla, o en el centro del escenario' : 'Al escenario entero'}</small></span></button></li>
      </ul>
      {choices.length > 0 && <><h3>Objetos y edificios</h3><Gallery label="Objetos y edificios" value={now} choices={choices} bible={bible} size={WIDE} columns={2} onPick={pick} /></>}
    </Page>
  );
}

function Partner(): ReactNode {
  const { bible, scene, i, beat } = useNow(), desk = useDesk(), pick = (other: string | undefined): void => { desk.scene((s, k) => amend(s, [k], { with: other })); choose(null); };
  return (
    <Page title="Con quién sale" hint={beat.shot === 'over-shoulder' ? 'La cámara se pone detrás de esta persona.' : undefined}>
      <ul className="people-list">
        <li className="person-row"><button type="button" aria-pressed={!beat.with} onClick={() => pick(undefined)}><span className="face face-none"><Icon id="spark" size={20} /></span><span><b>Con quien hable</b><small>Se elige según la conversación</small></span></button></li>
        {present(scene, i).filter(p => p.who !== beat.on).map(({ who }) => <li key={who} className="person-row"><button type="button" aria-pressed={beat.with === who} onClick={() => pick(who)}><Face bible={bible} who={who} size={40} /><span><b>{nameOf(bible, who)}</b></span></button></li>)}
      </ul>
    </Page>
  );
}

/** A little picture that moves like the camera would. */
export const MoveDemo = ({ id }: { id: MoveId }): ReactNode => <span className={`move move-${id}`} aria-hidden="true"><i /><b /></span>;

function Move(): ReactNode {
  const { bible, beat } = useNow(), desk = useDesk(), choices = useMemo((): Choice<MoveId>[] => ids(MOVES).map(id => ({ id, label: MOVES[id].label, hint: MOVE_HELP[id], icon: <MoveDemo id={id} /> })), []);
  return (
    <Page title="Movimiento de la cámara" hint={MOVE_HELP[beat.move]}>
      <Gallery label="Movimiento" value={beat.move} choices={choices} bible={bible} onPick={move => desk.lines((s, which) => amend(s, which, { move }))} />
    </Page>
  );
}

function Effect(): ReactNode {
  const { bible, beat } = useNow(), desk = useDesk(), moment = useMoment();
  const choices = useMemo((): Choice[] => {
    const { scene, i } = moment, { on, who } = scene.beats[i], shot = scene.beats[i].shot, near = shot === 'close' || shot === 'extreme-close' || shot === 'detail' || shot === 'profile';
    // An effect fills more than a face.
    return [{ id: '', label: 'Ninguno', scene: amend(scene, [i], { fx: undefined, move: 'static', ...(near && { shot: 'medium' }) }), beat: i }, ...listed(FX).map(({ id, label }) => ({ id, label, scene: amend(scene, [i], { fx: { kind: id, on: scene.beats[i].fx?.on ?? on ?? who }, move: 'static', ...(near && { shot: 'medium' }) }), beat: i }))];
  }, [moment]);
  return (
    <Page title="Efecto" hint="Ocurre cuando empieza la línea.">
      <Gallery label="Efecto" value={beat.fx?.kind ?? ''} choices={choices} bible={bible} size={WIDE} columns={2} onPick={kind => desk.scene((s, k) => amend(s, [k], { fx: kind ? { kind: kind as FxId, ...(s.beats[k].fx?.on && { on: s.beats[k].fx!.on }) } : undefined }))} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* The scene                                                           */
/* ------------------------------------------------------------------ */

function Place(): ReactNode {
  const { book, bible, scene, lines } = useNow(), desk = useDesk(), { time, weather, mood } = scene, set = (place: string, name = desk.placeName(place)): void => void desk.scene(s => ({ ...s, place, title: s.title === '' || bible.places.some(p => p.name === s.title) ? name : s.title }));
  const choices = useMemo(() => bible.places.map((p): Choice => ({ id: p.id, label: p.name, scene: viewOf(p, { time, weather, mood }), art: scene.art ?? bible.arts[scene.register] })), [bible.places, bible.arts, time, weather, mood, scene.art, scene.register]);
  const culture = useMemo(() => mainCulture(bible, lines.map(l => l.text).join(' ')), [bible.places, lines]);
  const told = useMemo(() => guessPlaces(scene.beats.map(b => b.text).join(' '), culture, book.language.startsWith('es'), bible.places), [scene.beats, culture, book.language, bible.places]);
  const make = async (design: LocationDesign): Promise<void> => {
    const kept = await keepDesign(book.id, 'places', design, null);
    if (!kept) return;
    say(`«${kept.name}» está amueblado como da a entender el texto. Puedes cambiarlo cuando quieras.`);
    set(kept.id, kept.name);
  };
  return (
    <Page title="Escenario">
      <div className="row">
        <Button icon="plus" onClick={() => openSheet({ kind: 'places', id: null, then: made => set(made.id, made.name) })}>Escenario nuevo</Button>
        <Button icon="pencil" onClick={() => openSheet({ kind: 'places', id: scene.place })}>Editar este</Button>
      </div>
      {told.length > 0 && (
        <div className="told">
          <p>El texto de esta escena nombra {told.length === 1 ? 'un sitio que no está' : 'sitios que no están'} entre los escenarios:</p>
          <div className="tags">{told.map(p => <Tag key={p.id} icon="plus" onClick={() => void make(p)}>{p.name}</Tag>)}</div>
        </div>
      )}
      <Gallery label="Escenario" value={scene.place} choices={choices} bible={bible} size={WIDE} columns={2} onPick={id => set(id)} />
    </Page>
  );
}

/** The hour, the weather or the mood: what the light of the scene is made of. */
function Air({ what }: { what: 'time' | 'weather' | 'mood' }): ReactNode {
  const title = { time: 'Hora', weather: 'Tiempo', mood: 'Atmósfera' }[what];
  const { bible, scene } = useNow(), desk = useDesk(), place = bible.places.find(p => p.id === scene.place), { time, weather, mood } = scene, art = scene.art ?? bible.arts[scene.register];
  const choices = useMemo((): Choice[] => {
    const look = (part: Partial<Pick<Scene, 'time' | 'weather' | 'mood'>>): Scene | undefined => place && viewOf(place, { time, weather, mood, ...part });
    if (what === 'time') return listed(TIMES).map(c => ({ ...c, art, scene: look({ time: c.id }) }));
    if (what === 'mood') return listed(MOODS).map(c => ({ ...c, art, hint: MOOD_HELP[c.id], scene: look({ mood: c.id }) }));
    return listed(WEATHERS).map(c => ({ ...c, art, scene: look({ weather: c.id === 'clear' ? [] : [c.id] }) }));
  }, [what, place, art, what !== 'time' && time, what !== 'weather' && weather, what !== 'mood' && mood]);
  const pick = (id: string): void => void desk.scene(s => {
    if (what !== 'weather') return { ...s, [what]: id };
    if (id === 'clear') return { ...s, weather: [] };
    const has = s.weather.includes(id as WeatherId);
    // Two at most: the last one takes the place of the one before.
    return { ...s, weather: has ? s.weather.filter(w => w !== id) : [...s.weather.slice(-1), id as WeatherId] };
  });
  return (
    <Page title={title} hint={what === 'weather' ? `Puedes juntar dos, como nieve y niebla. ${place?.inside ? 'En un interior, la lluvia, la nieve y la niebla se quedan fuera: cambia la luz, y la lluvia se oye.' : 'Las brasas, las luciérnagas y los destellos se ven mejor de noche.'}` : what === 'mood' ? 'Cambia la luz, los colores y cómo se mueve la cámara.' : undefined}>
      <Gallery label={title} value={what === 'weather' ? (weather.length ? weather : ['clear']) : scene[what]} choices={choices} bible={bible} size={WIDE} columns={2} onPick={pick} />
    </Page>
  );
}

function Style(): ReactNode {
  const { bible, scene } = useNow(), desk = useDesk(), moment = useMoment(), own = bible.arts[scene.register];
  const choices = useMemo((): Choice[] => {
    const look = { scene: { ...moment.scene, art: undefined }, beat: moment.i };
    return [{ id: '', label: `El del libro: ${ARTS[own].label}`, art: own, ...look }, ...listed(ARTS).filter(a => a.id !== own).map(a => ({ ...a, art: a.id, ...look }))];
  }, [moment, own]);
  return (
    <Page title="Estilo de dibujo" hint="Solo para esta escena. El de todo el libro se cambia en su página.">
      <Gallery label="Estilo de dibujo" value={scene.art && scene.art !== own ? scene.art : ''} choices={choices} bible={bible} size={WIDE} columns={2} onPick={art => desk.scene(({ art: _, ...s }) => (art ? { ...s, art: art as NonNullable<Scene['art']> } : s))} />
    </Page>
  );
}

const STORE = Object.entries(PROPS).map(([id, { label }]) => ({ id, label, scene: display(id) })).sort((a, b) => a.label.localeCompare(b.label, 'es'));

function Thing(): ReactNode {
  const { bible, scene } = useNow(), desk = useDesk(), full = scene.props.length >= MOST_THINGS;
  const choices = useMemo((): Choice[] => [...bible.builds.map(b => ({ id: b.id, label: b.name, scene: display(b.id, b.kind === 'landmark') })), ...STORE], [bible.builds]);
  const add = (item: string): void => void desk.scene(s => {
    if (s.props.some(p => p.item === item)) return { ...s, props: s.props.filter(p => p.item !== item) };
    if (s.props.length >= MOST_THINGS) return s;
    const taken = [...s.props.map(p => p.at), ...s.cast.map(c => c.at)];
    return { ...s, props: [...s.props, { item, at: (['back-left', 'back-right', 'far-left', 'far-right', 'back', 'front-left', 'front-right'] as const).find(m => !taken.includes(m)) ?? 'back-left' }] };
  });
  return (
    <Page title="Objetos de la escena" hint={full ? 'Caben seis: quita alguno para poner otro.' : 'Pulsa un objeto para ponerlo o quitarlo. Los del escenario no hace falta añadirlos.'}>
      <Button icon="plus" onClick={() => openSheet({ kind: 'builds', id: null, then: made => add(made.id) })}>Objeto nuevo</Button>
      <Gallery label="Objetos" value={scene.props.map(p => p.item)} choices={choices} bible={bible} size={SQUARE} onPick={add} />
    </Page>
  );
}

function ThingAt({ item }: { item: string }): ReactNode {
  const { bible, scene, i } = useNow(), desk = useDesk(), name = thingOf(bible, item);
  return (
    <Page title={`Dónde está: ${name}`} hint="Queda junto a quien esté en ese sitio, un poco por detrás.">
      <Floor value={scene.props.find(p => p.item === item)?.at} people={standings(scene, i)} bible={bible} apart={false} onPick={at => desk.scene(s => ({ ...s, props: s.props.map(p => (p.item === item ? { ...p, at } : p)) }))} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */

function Troubles(): ReactNode {
  const { bible, scenes, lines } = useNow(), desk = useDesk(), nameless = scenes.reduce((sum, scene) => sum + guesses(scene, lines, bible).size, 0);
  const all = scenes.flatMap(scene => scene.beats.flatMap((beat, i) => troubles(scene, i, bible).map(t => ({ ...t, beat }))));
  return (
    <Page title="Avisos" hint="El capítulo se puede ver igual. Son cosas que quizá no querías.">
      {nameless > 1 && (
        <div className="told">
          <p>{nameless} diálogos no tienen nombre. El texto da a entender de quién son.</p>
          <Button className="small" icon="spark" onClick={() => desk.recognize(true)}>Averiguar quién habla</Button>
        </div>
      )}
      <ul className="trouble-list">
        {all.map(({ kind, text, beat }) => <li key={`${beat.line}/${kind}`}><button type="button" onClick={() => { desk.draft.go(beat.line); choose(null); useTable.setState({ tab: 'line' }); }}><b>{text}</b><span>{beat.text}</span></button></li>)}
      </ul>
      {!all.length && <p>No queda ninguno.</p>}
    </Page>
  );
}
