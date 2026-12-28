/** The pieces of the programme of a book that are the same for its owner and for whoever comes to watch it. */
import type { Bible, BookInfo, CharacterDesign, LocationDesign, Scene } from '@nv/core';
import { portrait } from '@nv/stage/samples';
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { readChapter } from '../store.ts';
import { Button } from './controls.tsx';
import { CharacterSheet, PlaceSheet, viewOf } from './designs.tsx';
import { Still } from './Still.tsx';
import { telling } from './telling.ts';

export const count = (n: number): string => n.toLocaleString('es');
/** Read aloud, about 150 words a minute. */
export const span = (seconds: number): string => {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
};

export function useNear(ref: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && setNear(true), { rootMargin: '400px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

/** `take`: the scenes are not those that are watched by default. */
export function Storyboard({ book, n, bible, scenes, expected, take }: { book: string; n: number; bible: Bible; scenes: Scene[] | null; expected: number; take?: number }): ReactNode {
  return (
    <ol className="board">
      {scenes ? scenes.map((scene, i) => (
        <li key={scene.id}>
          <Link to={`/ver/${book}/${n + 1}?escena=${i + 1}${take ? `&version=${take}` : ''}`} title={`Ver desde «${scene.title}»`}>
            <Still bible={bible} scene={scene} beat={telling(scene)} art={scene.art ?? bible.arts[scene.register]} width={288} height={162} />
            <span>{scene.title}</span>
          </Link>
        </li>
      )) : Array.from({ length: Math.min(8, expected) }, (_, i) => <li key={i}><div className="still" style={{ aspectRatio: '288 / 162' }} /></li>)}
    </ol>
  );
}

const ONCE = 24;
/** What is being edited does not exist yet. */
export const NEW = '';

const Head = ({ title, make, onMake }: { title: string; make: string; onMake?: () => void }): ReactNode =>
  (onMake ? <header className="shelf-head"><h2>{title}</h2><Button icon="plus" onClick={onMake}>{make}</Button></header> : <h2>{title}</h2>);

/** `fixed`: it can only be looked at. */
export function Cast({ book, bible, fixed = false }: { book: BookInfo; bible: Bible; fixed?: boolean }): ReactNode {
  const [editing, setEditing] = useState<string | null>(null), [all, setAll] = useState(false);
  const shown = all ? bible.characters : bible.characters.slice(0, ONCE), who = bible.characters.find(c => c.id === editing);
  return (
    <section>
      <Head title="Reparto" make="Nuevo personaje" onMake={fixed ? undefined : () => setEditing(NEW)} />
      {!shown.length && <p className="hint">Todavía no hay nadie. Aparecerán al dirigir los capítulos, y también puedes crearlos tú.</p>}
      <ul className="cast">
        {shown.map(c => <li key={c.id}><Portrait bible={bible} design={c} onOpen={fixed ? undefined : () => setEditing(c.id)} /></li>)}
      </ul>
      {shown.length < bible.characters.length && <Button onClick={() => setAll(true)}>Ver los {bible.characters.length}</Button>}
      {(who || editing === NEW) && <CharacterSheet key={editing} book={book.id} bible={bible} design={who} onClose={() => setEditing(null)} />}
    </section>
  );
}

const Open = ({ onOpen, children }: { onOpen?: () => void; children: ReactNode }): ReactNode => (onOpen ? <button type="button" onClick={onOpen}>{children}</button> : <div>{children}</div>);

const Portrait = memo(function Portrait({ bible, design, onOpen }: { bible: Bible; design: CharacterDesign; onOpen?: () => void }): ReactNode {
  const scene = useMemo(() => portrait(design), [design]);
  return (
    <Open onOpen={onOpen}>
      <Still bible={bible} scene={scene} art={bible.arts.now} width={220} height={280} />
      <b>{design.name}</b>
      {design.role && <small>{design.role}</small>}
    </Open>
  );
}, (a, b) => a.design === b.design && a.bible.arts.now === b.bible.arts.now);

/** The scene where each place is first seen. */
function useSightings(book: BookInfo, places: readonly LocationDesign[]): Record<string, Scene | undefined> {
  const [seen, setSeen] = useState<Record<string, Scene | undefined>>({});
  const done = book.chapters.flatMap((c, n) => (c.scenes.length > 0 && c.status !== 'directing' ? [n] : [])).slice(0, 40);
  useEffect(() => {
    let here = true;
    void (async () => {
      const found: Record<string, Scene | undefined> = {};
      for (const n of done) {
        if (!here || places.every(p => found[p.id])) return;
        for (const scene of await readChapter(book.id, n, book.chapters[n]).catch(() => [])) found[scene.place] ??= scene;
        if (here) setSeen({ ...found });
      }
    })();
    return () => { here = false; };
  }, [book.id, done.join(), places.length]);
  return seen;
}

export function Places({ book, bible, fixed = false }: { book: BookInfo; bible: Bible; fixed?: boolean }): ReactNode {
  const [editing, setEditing] = useState<string | null>(null), [all, setAll] = useState(false), seen = useSightings(book, bible.places);
  const shown = all ? bible.places : bible.places.slice(0, ONCE), place = bible.places.find(p => p.id === editing);
  return (
    <section>
      <Head title="Escenarios" make="Nuevo escenario" onMake={fixed ? undefined : () => setEditing(NEW)} />
      {!shown.length && <p className="hint">Todavía no hay ninguno. Aparecerán al dirigir los capítulos, y también puedes crearlos tú.</p>}
      <ul className="places">
        {shown.map(p => <li key={p.id}><PlaceCard bible={bible} design={p} scene={seen[p.id]} onOpen={fixed ? undefined : () => setEditing(p.id)} /></li>)}
      </ul>
      {shown.length < bible.places.length && <Button onClick={() => setAll(true)}>Ver los {bible.places.length}</Button>}
      {(place || editing === NEW) && <PlaceSheet key={editing} book={book.id} bible={bible} design={place} scene={place && seen[place.id]} art={place && (seen[place.id]?.art ?? bible.arts[seen[place.id]?.register ?? 'now'])} onClose={() => setEditing(null)} />}
    </section>
  );
}

const PlaceCard = memo(function PlaceCard({ bible, design, scene, onOpen }: { bible: Bible; design: LocationDesign; scene: Scene | undefined; onOpen?: () => void }): ReactNode {
  const picture = useMemo(() => viewOf(design, scene), [design, scene?.id]);
  return (
    <Open onOpen={onOpen}>
      <Still bible={bible} scene={picture} art={scene?.art ?? bible.arts[scene?.register ?? 'now']} width={384} height={240} />
      <b>{design.name}</b>
    </Open>
  );
}, (a, b) => a.design === b.design && a.scene?.id === b.scene?.id && a.bible.arts === b.bible.arts);
