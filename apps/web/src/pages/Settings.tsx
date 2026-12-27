import { PROVIDERS, type Effort, type ProviderId } from '@nv/core';
import { useEffect, useState, type ReactNode } from 'react';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { Button, Progress, Select, Switch } from '../parts/controls.tsx';
import { refreshState, saveSettings, useStore } from '../store.ts';

const EFFORTS: { id: Effort; label: string }[] = [{ id: 'low', label: 'Bajo: más rápido y barato' }, { id: 'medium', label: 'Medio' }, { id: 'high', label: 'Alto: piensa más cada escena' }];
const LANGUAGE = new Intl.DisplayNames('es', { type: 'language' });
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function SettingsPage(): ReactNode {
  const app = useStore(s => s.app), [checking, setChecking] = useState(false);
  useEffect(() => void refreshState(), []);
  const check = async (): Promise<void> => {
    setChecking(true);
    await refreshState();
    setChecking(false);
  };
  if (!app) return <div className="page"><TopBar /><Progress label="Cargando los ajustes" /></div>;
  const { settings, providers, voices } = app, current = providers.find(p => p.id === settings.provider);
  return (
    <div className="page" style={skinVars(SKINS.watercolor)}>
      <TopBar />
      <main className="column settings">
        <h1>Ajustes</h1>

        <section>
          <h2>Quién dirige</h2>
          <p>La IA lee cada capítulo y decide lugares, personajes, planos y voces. No escribe ni cambia el texto de la novela.</p>
          <div className="providers" role="radiogroup" aria-label="Proveedor de IA">
            {(Object.keys(PROVIDERS) as ProviderId[]).map(id => {
              const status = providers.find(p => p.id === id);
              return (
                <label key={id} className={settings.provider === id ? 'on' : ''}>
                  <input type="radio" name="provider" checked={settings.provider === id} onChange={() => void saveSettings({ provider: id })} />
                  <span><b>{PROVIDERS[id].label}</b><small>{PROVIDERS[id].hint}</small></span>
                  <em className={status?.ready ? 'ready' : ''}>{status?.ready ? 'Listo' : status?.detail}</em>
                </label>
              );
            })}
          </div>
          <div className="row"><Button disabled={checking} onClick={() => void check()}>{checking ? 'Comprobando…' : 'Volver a comprobar'}</Button></div>
          {settings.provider !== 'none' && (
            <div className="fields">
              <Model key={settings.provider} value={settings.model} models={current?.models ?? []} usual={settings.provider === 'lmstudio' ? 'El que esté cargado' : `El recomendado: ${current?.models[0] ?? ''}`} />
              {settings.provider.startsWith('claude') && <Select label="Esfuerzo" value={settings.effort} options={EFFORTS} onChange={effort => void saveSettings({ effort })} />}
            </div>
          )}
          <p className="hint">Las claves se escriben en el archivo <code>.env</code> del proyecto. El navegador nunca las recibe.</p>
        </section>

        <section>
          <h2>Al ver un libro</h2>
          <Switch label="Dirigir por delante" hint="Mientras ves un capítulo, el siguiente se va preparando." checked={settings.ahead} onChange={ahead => void saveSettings({ ahead })} />
          <Switch label="Grabar las voces" hint="Cada personaje recibe la suya. Sin esto, lee el navegador." checked={settings.voices} onChange={on => void saveSettings({ voices: on })} />
        </section>

        <section>
          <h2>Voces instaladas</h2>
          {voices.length ? (
            <ul className="voices">{voices.map(v => <li key={v.name}><b>{capital(LANGUAGE.of(v.language) ?? v.language)}:</b> {v.name}, {v.speakers === 1 ? 'un timbre' : `${v.speakers} timbres`}</li>)}</ul>
          ) : <p>No hay ninguna.</p>}
          <p className="hint">Para añadir más, deja cualquier voz de Piper (el <code>.onnx</code> y su <code>.onnx.json</code>) en la carpeta <code>models</code> y reinicia la aplicación. Cuantos más timbres, más variado será el reparto.</p>
        </section>
      </main>
    </div>
  );
}

function Model({ value, models, usual }: { value: string; models: string[]; usual: string }): ReactNode {
  const [text, setText] = useState(value);
  return (
    <label className="field">
      <span>Modelo</span>
      <input list="models" value={text} placeholder={usual} onChange={e => setText(e.target.value)} onBlur={() => text !== value && void saveSettings({ model: text })} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
      <datalist id="models">{models.map(m => <option key={m} value={m} />)}</datalist>
    </label>
  );
}
