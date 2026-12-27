/** Choosing who directs: the same fields for the whole application and for one book. */
import { EFFORTS, nearestEffort, type Director, type Effort, type ProviderStatus } from '@nv/core';
import { useId, useState, type ReactNode } from 'react';
import { Select } from './controls.tsx';

const LEVELS: Record<Effort, string> = { low: 'Bajo: más rápido y barato', medium: 'Medio', high: 'Alto: piensa más cada escena' };

/** Which model of that AI, and how much it thinks. */
export function ModelFields({ director, status, onChange }: { director: Director; status: ProviderStatus | undefined; onChange: (change: Partial<Director>) => void }): ReactNode {
  if (director.provider === 'none' || !status) return null;
  // Not every model has the three levels, and what is shown is what it is going to do.
  const has = status.efforts?.[director.model || status.models[0]] ?? EFFORTS, effort = status.effort ? nearestEffort(director.effort, has) : null;
  return (
    <>
      <ModelName key={`${director.provider}/${director.model}`} value={director.model} models={status.models} usual={director.provider === 'lmstudio' ? 'El que esté cargado' : status.models[0] ? `El habitual: ${status.models[0]}` : 'El habitual de ese programa'} onChange={model => onChange({ model })} />
      {effort && <Select label="Esfuerzo" value={effort} options={has.map(id => ({ id, label: LEVELS[id] }))} onChange={effort => onChange({ effort })} />}
    </>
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
