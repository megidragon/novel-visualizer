/** Choosing who directs: the same fields for the whole application and for one book. */
import { EFFORTS, nearestEffort, type Director, type Effort, type ProviderStatus } from '@nv/core';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { saveKey } from '../store.ts';
import { Button, Select } from './controls.tsx';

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
