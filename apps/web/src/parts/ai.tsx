/** Choosing who directs: the same fields for the whole application and for one book. */
import { EFFORTS, MOST_CONTEXT, nearestEffort, type Context, type Director, type Effort, type ProviderStatus } from '@nv/core';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { saveKey } from '../store.ts';
import { Button, Select } from './controls.tsx';
import { roughly, weight } from './weight.ts';

const LEVELS: Record<Effort, string> = { low: 'Bajo: más rápido y barato', medium: 'Medio', high: 'Alto: piensa más cada escena' };

/** Which model of that AI, and how much it thinks. */
export function ModelFields({ director, status, onChange }: { director: Director; status: ProviderStatus | undefined; onChange: (change: Partial<Director>) => void }): ReactNode {
  if (director.provider === 'none' || director.provider === 'agent' || !status) return null;
  // Not every model has the three levels, and what is shown is what it is going to do.
  const has = status.efforts?.[director.model || status.models[0]] ?? EFFORTS, effort = status.effort ? nearestEffort(director.effort, has) : null;
  return (
    <>
      <ModelName key={`${director.provider}/${director.model}`} value={director.model} models={status.models} usual={director.provider === 'lmstudio' ? 'El que esté cargado' : status.models[0] ? `El habitual: ${status.models[0]}` : 'El habitual de ese programa'} onChange={model => onChange({ model })} />
      {effort && <Select label="Esfuerzo" value={effort} options={has.map(id => ({ id, label: LEVELS[id] }))} onChange={effort => onChange({ effort })} />}
    </>
  );
}

const CONTEXTS = [
  { id: 'least', label: 'Lo justo: fichas y la última escena', context: null },
  { id: 'chapter', label: 'El capítulo entero y un resumen de lo anterior', context: { before: 0, after: 0 } },
  { id: 'near', label: 'Además, 2 capítulos antes y 1 después', context: { before: 2, after: 1 } },
  { id: 'wide', label: 'Además, 10 capítulos antes y 3 después', context: { before: 10, after: 3 } },
] as const;
type ContextId = (typeof CONTEXTS)[number]['id'] | 'own';

/**
 * How much of the story goes with each chapter, so that whoever directs it knows what has happened and what is
 * coming. `chapter` is the one to count with, by the words that each one has.
 */
export function ContextFields({ value, chapter, small = false, onChange }: { value: Context | null; chapter?: { n: number; words: readonly number[] }; small?: boolean; onChange: (context: Context | null) => void }): ReactNode {
  const same = (a: Context | null, b: Context | null): boolean => a?.before === b?.before && a?.after === b?.after;
  // The numbers that someone has written stay in sight, even when they are those of one of the others.
  const [typed, setTyped] = useState<Context | null>(null), known = CONTEXTS.find(({ context }) => same(context, value)), own = value !== null && (!known || same(typed, value));
  const write = (context: Context): void => {
    setTyped(context);
    onChange(context);
  };
  const choose = (id: ContextId): void => {
    if (id === 'own') return write(value ?? { before: 1, after: 0 });
    setTyped(null);
    onChange(CONTEXTS.find(c => c.id === id)!.context);
  };
  const more = value && chapter ? weight(chapter.words, chapter.n, value, small) : 0;
  return (
    <div className="context">
      <Select<ContextId> label="Contexto de la historia" value={own ? 'own' : known!.id} options={[...CONTEXTS, { id: 'own' as const, label: 'A medida' }]} onChange={choose} />
      {own && (
        <div className="context-own">
          <Amount label="Capítulos enteros antes" value={value.before} most={MOST_CONTEXT.before} onChange={before => write({ ...value, before })} />
          <Amount label="Y después" value={value.after} most={MOST_CONTEXT.after} onChange={after => write({ ...value, after })} />
        </div>
      )}
      <p className="hint">
        {value ? 'Con más contexto entiende mejor quién es quién y qué pasa, pero gasta más. Lo que no quepa en el modelo se queda fuera.' : 'No sabe qué pasó antes ni qué viene después. Es lo que menos gasta.'}
        {more > 0 && chapter && ` Para el capítulo ${chapter.n + 1} son unos ${roughly(more)} tokens más de lectura.`}
      </p>
    </div>
  );
}

/** Saved when it is left, like the model. */
function Amount({ label, value, most, onChange }: { label: string; value: number; most: number; onChange: (value: number) => void }): ReactNode {
  const [text, setText] = useState(String(value)), [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }
  const leave = (): void => {
    const number = Math.min(most, Math.max(0, Math.round(Number(text)) || 0));
    setText(String(number));
    if (number !== value) onChange(number);
  };
  return (
    <label className="field"><span>{label}</span><input type="number" inputMode="numeric" min={0} max={most} value={text} onChange={e => setText(e.target.value)} onBlur={leave} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); leave(); } }} /></label>
  );
}

/** Where each one gives its keys. */
const SHOPS: Partial<Record<string, string>> = { openrouter: 'https://openrouter.ai/settings/keys', 'claude-api': 'https://platform.claude.com/settings/keys' };

/** The key of a service that needs one. It is written here and never comes back: what is shown is whether there is one. */
export function KeyField({ status }: { status: ProviderStatus | undefined }): ReactNode {
  const [key, setKey] = useState(''), [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [trouble, setTrouble] = useState('');
  if (!status?.key) return null;
  const { id, label, ready, key: { from } } = status, shop = SHOPS[id];
  const send = async (value: string | null): Promise<void> => {
    setSaving(true);
    const wrong = await saveKey(id, value);
    setSaving(false);
    setTrouble(wrong);
    if (wrong) return;
    setKey('');
    setOpen(false);
  };
  if (from && !open) {
    return (
      <div className="key">
        <p>{from === 'page' ? `La clave de ${label} está guardada en el servidor.` : `La clave de ${label} es la del archivo .env.`}</p>
        <div className="row">
          <Button onClick={() => setOpen(true)}>{from === 'page' ? 'Cambiar la clave' : 'Usar otra clave'}</Button>
          {from === 'page' && <Button kind="quiet" icon="trash" disabled={saving} onClick={() => { if (confirm(`¿Borrar la clave de ${label}?`)) void send(null); }}>Borrarla</Button>}
        </div>
      </div>
    );
  }
  return (
    <form className="key" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(key); }}>
      <label className="field">
        <span>Clave de {label}{id === 'lmstudio' || id.startsWith('custom-') ? ', si la pide' : ready ? ', si no quieres usar tu sesión' : ''}</span>
        {/* Not a password of this site: the browser should neither fill it in nor offer to keep it. */}
        <input type="password" value={key} required placeholder="Pégala aquí" autoComplete="new-password" data-1p-ignore data-lpignore="true" spellCheck={false} onChange={e => setKey(e.target.value)} />
      </label>
      {trouble && <p role="alert">{trouble}</p>}
      <div className="row">
        <Button kind="main" type="submit" disabled={saving || !key.trim()}>{saving ? 'Comprobando…' : 'Guardar la clave'}</Button>
        {open && <Button onClick={() => { setKey(''); setTrouble(''); setOpen(false); }}>Cancelar</Button>}
      </div>
      <p className="hint">Se guarda en el servidor y no se vuelve a mostrar.{shop && <> La consigues en <a href={shop} target="_blank" rel="noreferrer">{new URL(shop).host}</a>.</>}</p>
    </form>
  );
}

/** Saved when it is left: every letter would be another model. */
function ModelName({ value, models, usual, onChange }: { value: string; models: string[]; usual: string; onChange: (model: string) => void }): ReactNode {
  const [text, setText] = useState(value), list = useId();
  return (
    <label className="field">
      <span>Modelo: elige uno o escribe otro</span>
      <input list={list} value={text} placeholder={usual} spellCheck={false} autoComplete="off" onChange={e => setText(e.target.value)} onBlur={() => text.trim() !== value && onChange(text.trim())} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
      <datalist id={list}>{models.map(m => <option key={m} value={m} />)}</datalist>
    </label>
  );
}
