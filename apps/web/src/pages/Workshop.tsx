/** A place to play with everything the stage can do. */
import {
  ARTS, BACKDROPS, CharacterDesign, CULTURES, CULTURE_STYLE, EMOTIONS, FLORA, FX, ids, LANDFORMS, LAYOUTS, LocationDesign, MOODS, POSES, PROPS, randomCharacter, rng, ROOMS, SHOTS, SPECIES, STRUCTURES, SURFACES, TIMES, WATERS, WEATHERS,
  type ArtId, type Bible, type CultureId, type EmotionId, type FxId, type MoodId, type PoseId, type Rng, type Scene, type ShotId, type TimeId, type WeatherId,
} from '@nv/core';
import { STUDIO } from '@nv/stage/samples';
import { useMemo, useState, type ReactNode } from 'react';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { Button, Select } from '../parts/controls.tsx';
import { Bag, CharacterFields, options, PlaceFields } from '../parts/editors.tsx';
import { Preview } from '../parts/Preview.tsx';
import { StylePicker } from '../parts/StylePicker.tsx';

interface Moment { time: TimeId; mood: MoodId; weather: WeatherId[]; pose: PoseId; feel: EmotionId; shot: ShotId; fx: FxId | ''; place: boolean }

const some = <T,>(random: Rng, list: readonly T[], most: number): T[] => {
  const left = [...list], n = Math.floor(random.range(0, most + 0.99));
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
};

function randomPlace(random: Rng, culture: CultureId): LocationDesign {
  const natural = ids(SURFACES), props = Object.keys(PROPS);
  return LocationDesign.parse({
    id: 'lugar', name: 'Un lugar', inside: random.chance(0.3), room: random.pick(ids(ROOMS)), culture, land: random.pick(ids(LANDFORMS)), ground: random.chance(0.7) ? random.pick(natural) : undefined,
    water: random.chance(0.55) ? random.pick(ids(WATERS)) : 'none', backdrop: random.pick(ids(BACKDROPS)), flora: some(random, ids(FLORA), 3), layout: random.pick(ids(LAYOUTS)), structures: some(random, ids(STRUCTURES), 2), ruined: random.chance(0.12),
    props: some(random, props, 4), colors: [random.pick(CULTURE_STYLE[culture].dyes), random.pick(CULTURE_STYLE[culture].dyes), random.pick(CULTURE_STYLE[culture].dyes)],
  });
}

function randomSomeone(random: Rng, culture: CultureId): CharacterDesign {
  const person = randomCharacter(random, culture);
  return { ...person, id: 'alguien', name: 'Alguien', species: random.chance(0.3) ? random.pick(ids(SPECIES)) : 'human', height: Math.round(random.range(0.85, 1.2) * 50) / 50 };
}

const randomMoment = (random: Rng): Moment => ({
  time: random.pick(ids(TIMES)), mood: random.pick(ids(MOODS)), weather: random.chance(0.55) ? [random.pick(ids(WEATHERS))] : [], pose: random.pick(ids(POSES)), feel: random.pick(ids(EMOTIONS)), shot: random.pick(['full', 'wide', 'medium', 'low-angle', 'establishing'] as const), fx: random.chance(0.35) ? random.pick(ids(FX)) : '', place: true,
});

const TABS = { character: 'Personaje', place: 'Lugar', moment: 'Momento' } as const;

export function Workshop(): ReactNode {
  const [seed, setSeed] = useState(() => `${Date.now()}`);
  const [art, setArt] = useState<ArtId>(() => rng(seed).pick(ids(ARTS)));
  const [start] = useState(() => { const random = rng(`${seed}x`), culture = random.pick(ids(CULTURES)); return { person: randomSomeone(random, culture), place: randomPlace(random, culture), moment: randomMoment(random) }; });
  const [person, setPerson] = useState(start.person), [place, setPlace] = useState(start.place), [moment, setMoment] = useState(start.moment);
  const [tab, setTab] = useState<keyof typeof TABS>('character'), [sheet, setSheet] = useState(false);
  const change = (part: Partial<Moment>): void => setMoment(m => ({ ...m, ...part }));

  const bible = useMemo<Bible>(() => ({ logline: '', genre: '', era: '', arts: { now: 'watercolor', memory: 'pencil', dream: 'mosaic', tale: 'shadow', why: '' }, characters: [person], places: [place], builds: [] }), [person, place]);
  const scene = useMemo<Scene>(() => ({
    id: 'taller', chapter: 0, index: 0, title: '', place: moment.place ? place.id : STUDIO, time: moment.time, weather: moment.weather, mood: moment.mood, register: 'now',
    cast: [{ who: person.id, at: 'center', pose: moment.pose, feel: moment.feel, held: person.held }], props: [],
    beats: [{ line: 0, kind: 'n', text: '', shot: moment.shot, on: moment.shot === 'establishing' || moment.shot === 'wide' ? undefined : person.id, move: 'orbit', acts: [], ...(moment.fx ? { fx: { kind: moment.fx, on: person.id } } : {}) }],
  }), [person, place, moment]);

  const roll = (what: 'all' | keyof typeof TABS): void => {
    const next = `${Math.random()}`, random = rng(next), culture = what === 'all' ? random.pick(ids(CULTURES)) : what === 'character' ? place.culture : random.pick(ids(CULTURES));
    setSeed(next);
    if (what === 'all' || what === 'character') setPerson(randomSomeone(random, culture));
    if (what === 'all' || what === 'place') setPlace(randomPlace(random, culture));
    if (what === 'all' || what === 'moment') setMoment(m => ({ ...randomMoment(random), place: m.place }));
    if (what === 'all' && !sheet) setArt(random.pick(ids(ARTS)));
  };

  return (
    <div className="page workshop" style={skinVars(SKINS[art])}>
      <TopBar />
      <main>
        <Preview bible={bible} scene={scene} art={art} className="workshop-stage">
          <div className="workshop-actions">
            <Button kind="main" icon="dice" onClick={() => roll('all')}>Sorpréndeme</Button>
          </div>
        </Preview>
        <aside>
          <div className="tabs" role="tablist">
            {(Object.keys(TABS) as (keyof typeof TABS)[]).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{TABS[id]}</button>)}
          </div>
          <div className="workshop-form" role="tabpanel">
            <Button icon="dice" onClick={() => roll(tab)}>{{ character: 'Otro personaje', place: 'Otro lugar', moment: 'Otro momento' }[tab]}</Button>
            {tab === 'character' && <CharacterFields value={person} onChange={part => setPerson(p => ({ ...p, ...part }))} />}
            {tab === 'place' && <PlaceFields value={place} onChange={part => setPlace(p => ({ ...p, ...part }))} />}
            {tab === 'moment' && (
              <div className="fields">
                <Select label="Fondo" value={moment.place ? 'place' : 'studio'} options={[{ id: 'place', label: 'El lugar' }, { id: 'studio', label: 'Liso, para ver al personaje' }]} onChange={v => change({ place: v === 'place' })} />
                <Select label="Plano" value={moment.shot} options={options(SHOTS)} onChange={shot => change({ shot })} />
                <Select label="Hora" value={moment.time} options={options(TIMES)} onChange={time => change({ time })} />
                <Select label="Atmósfera" value={moment.mood} options={options(MOODS)} onChange={mood => change({ mood })} />
                <Select label="Pose" value={moment.pose} options={options(POSES)} onChange={pose => change({ pose })} />
                <Select label="Emoción" value={moment.feel} options={options(EMOTIONS)} onChange={feel => change({ feel })} />
                <Select label="Efecto" value={moment.fx} options={[{ id: '' as const, label: 'Ninguno' }, ...options(FX)]} onChange={fx => change({ fx })} />
                <Bag label="Tiempo" value={moment.weather} most={2} options={options(WEATHERS)} onChange={weather => change({ weather })} />
              </div>
            )}
          </div>
        </aside>
        <section className="workshop-styles">
          <div className="row"><h2>{ARTS[art].label}</h2><span className="spread" /><Button aria-pressed={sheet} icon="eye" onClick={() => setSheet(!sheet)}>{sheet ? 'Ver solo los nombres' : 'Ver los dieciséis estilos'}</Button></div>
          <StylePicker value={art} onPick={next => next && setArt(next)} scene={sheet ? { bible, scene, beat: 0 } : undefined} />
        </section>
      </main>
    </div>
  );
}
