/** What is said at the line at hand, by whom and for how long. */
import { amend, give, isPiece, LONGEST_PAUSE, pass, readingTime, SILENCE, type LineKind } from '@nv/core';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '../parts/controls.tsx';
import { Menu } from '../parts/Menu.tsx';
import { choose, useDesk, useNow, useTable } from './desk.ts';
import { Pills, Tag } from './pieces.tsx';
import { guesses, nameOf, present, seconds, voicesOf } from './words.ts';

const KINDS = [
  { id: 'n', label: 'Narración', hint: 'La cuenta el narrador, o un personaje con su voz' },
  { id: 'd', label: 'Diálogo', hint: 'Alguien lo dice en voz alta: sale en un bocadillo y mueve los labios' },
  { id: 't', label: 'Pensamiento', hint: 'Alguien lo piensa y nadie más lo oye' },
] as const;
const ASK: Record<LineKind, string> = { n: '¿Quién lo cuenta?', d: '¿Quién habla?', t: '¿Quién lo piensa?', b: '' };

export function Words(): ReactNode {
  const { bible, scene, scenes, s, i, beat, lines, many } = useNow(), desk = useDesk(), area = useRef<HTMLTextAreaElement>(null);
  const { kind, text, who, hold } = beat, { text: written } = lines[Math.floor(beat.line)], whole = beat.line % 1 === 0 && !isPiece(scene, i), before = i > 0 && isPiece(scene, i - 1);
  // Nearly always it is the narrator who tells it.
  const quiet = !text, people = kind === 'n' ? (who ? [who] : []) : voicesOf(scene, lines, bible), unknown = kind === 'd' && !who, guess = unknown ? guesses(scene, lines, bible).get(i) : undefined;

  // As tall as what it says, however wide it is.
  useEffect(() => {
    const box = area.current;
    if (!box) return;
    let wide = -1;
    const fit = (): void => {
      if (box.clientWidth === wide) return;
      box.style.height = 'auto';
      box.style.height = `${box.scrollHeight + 2}px`;
      wide = box.clientWidth;
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    return () => watch.disconnect();
  }, [text, beat.line]);

  const turn = (next: LineKind): void => {
    if (next === kind) return;
    desk.scene((now, k) => {
      const here = present(now, k), turned = amend(now, [k], { kind: next, ...(next === 'n' && { who: undefined }) });
      // With only one person there, it is not hard to know who speaks.
      return next !== 'n' && !who && here.length === 1 ? give(turned, [k], here[0].who) : turned;
    });
  };
  const say = (by: string | undefined): void => { desk.scene((now, k) => give(now, [k], by)); if (by) useTable.setState({ who: by }); };
  const wait = (pause: number): void => void desk.scene((now, k) => amend(now, [k], { hold: pause || undefined }), { as: `hold:${beat.line}` });

  if (many > 1) return null;
  return (
    <section className="words" aria-label="Lo que se oye">
      <div className={`words-who ${quiet ? 'words-off' : ''}`}>
        <Pills label="Qué es" value={kind === 'b' ? null : kind} options={KINDS} onChange={turn} />
        <div className={`tags ${unknown && !quiet ? 'tags-wanted' : ''}`} role="group" aria-label={ASK[kind]}>
          <span>{ASK[kind]}</span>
          {kind === 'n' && <Tag on={!who} onClick={() => say(undefined)}>El narrador</Tag>}
          {people.map(id => <Tag key={id} on={who === id} face={id} bible={bible} className={guess === id ? 'tag-guess' : ''} title={guess === id ? 'Es quien da a entender el texto' : undefined} onClick={() => say(who === id ? undefined : id)}>{nameOf(bible, id)}</Tag>)}
          {who && !people.includes(who) && <Tag on face={who} bible={bible} onClick={() => say(undefined)}>{nameOf(bible, who)}</Tag>}
          <Tag onClick={() => { choose({ what: 'speaker' }); useTable.setState({ tab: 'line' }); }}>{kind === 'n' ? 'Un personaje…' : people.length ? 'Otra persona…' : 'Elegir…'}</Tag>
        </div>
      </div>
      <textarea
        ref={area} id="line-text" value={text} rows={1} maxLength={4000} aria-label="Texto de la línea" placeholder="Nadie dice nada: solo se ve la imagen. Lo que escribas aquí se oirá." spellCheck
        onChange={e => {
          const next = e.target.value.replace(/\n/g, ' ');
          // What a silence lasted is no longer anything once something is said in it.
          desk.scene((now, k) => amend(now, [k], { text: next, ...(quiet && next && { hold: undefined }) }), { as: `text:${beat.line}` });
        }}
      />
      <div className="words-tools">
        <label className="words-hold">
          <span>{quiet ? 'Dura' : 'Silencio después'}</span>
          <input type="range" min={quiet ? 0.5 : 0} max={LONGEST_PAUSE} step={0.5} value={hold ?? (quiet ? SILENCE : 0)} onChange={e => wait(Number(e.target.value))} />
          <output>{seconds(hold ?? (quiet ? SILENCE : 0))}</output>
        </label>
        {whole && text !== written && <Button className="small" icon="undo" onClick={() => desk.scene((now, k) => amend(now, [k], { text: written, ...(quiet && { hold: undefined }) }))}>Volver al texto del libro</Button>}
        {!quiet && <Button className="small" icon="split" title="Cada mitad podrá tener su propia imagen. Se corta donde tengas el cursor, o por el medio (D)" onClick={() => { const { selectionStart: at = 0 } = area.current ?? {}; desk.divide(at > 0 && at < text.length ? at : undefined); }}>Dividir en dos</Button>}
        {(before || isPiece(scene, i)) && !quiet && <Button className="small" icon="join" onClick={() => desk.unite(before ? i - 1 : i)}>Juntar con la {before ? 'anterior' : 'siguiente'}</Button>}
        <Button className="small" icon="quiet" title="Unos segundos de imagen sin que nadie diga nada" onClick={() => desk.silence()}>Añadir un momento sin palabras</Button>
        <Menu
          label="Más cosas que hacer con esta línea" actions={[
            i > 0 && { icon: 'cut', label: 'Empezar otra escena aquí', hint: 'Para cambiar de lugar o de hora (N)', run: () => desk.cut() },
            s > 0 && { icon: 'up', label: i > 0 ? 'Pasar a la escena anterior, con las de arriba' : 'Pasar a la escena anterior', run: () => void desk.draft.edit(all => pass(all, s, i, 'previous')) },
            s + 1 < scenes.length && { icon: 'down', label: i + 1 < scene.beats.length ? 'Pasar a la escena siguiente, con las de abajo' : 'Pasar a la escena siguiente', run: () => void desk.draft.edit(all => pass(all, s, i, 'next')) },
            { icon: 'hidden', label: beat.line % 1 ? 'Quitar este trozo' : 'No mostrar esta línea', hint: beat.line % 1 ? '(Supr)' : 'Se queda en el guion por si la quieres recuperar (Supr)', run: () => desk.omit() },
          ]}
        />
        {!quiet && <small className="words-time">Unos {seconds(Math.round(readingTime(text)))}</small>}
      </div>
    </section>
  );
}
