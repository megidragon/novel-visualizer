import type { CustomProvider } from '@nv/core';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { ModelFields } from '../parts/ai.tsx';
import { Button, Progress, Switch } from '../parts/controls.tsx';
import { refreshState, removeProvider, saveProvider, saveSettings, useStore } from '../store.ts';

const LANGUAGE = new Intl.DisplayNames('es', { type: 'language' });
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function SettingsPage(): ReactNode {
  const app = useStore(s => s.app), [checking, setChecking] = useState(false), [form, setForm] = useState<CustomProvider | 'new' | null>(null);
  useEffect(() => void refreshState(), []);
  const check = async (): Promise<void> => {
    setChecking(true);
    await refreshState();
    setChecking(false);
  };
  if (!app) return <div className="page"><TopBar /><Progress label="Cargando los ajustes" /></div>;
  const { settings, providers, voices } = app, current = providers.find(p => p.id === settings.provider), own = settings.custom.find(p => p.id === settings.provider);
  return (
    <div className="page" style={skinVars(SKINS.watercolor)}>
      <TopBar />
      <main className="column settings">
        <h1>Ajustes</h1>

        <section>
          <h2>Quién dirige</h2>
          <p>La IA lee cada capítulo y decide lugares, personajes, planos y voces. No escribe ni cambia el texto de la novela. Esta es la de todos los libros, y en la página de cada uno puedes elegir otra solo para él.</p>
          <div className="providers" role="radiogroup" aria-label="Proveedor de IA">
            {providers.map(({ id, label, hint, ready, detail }) => (
              <label key={id} className={settings.provider === id ? 'on' : ''}>
                <input type="radio" name="provider" checked={settings.provider === id} onChange={() => { setForm(null); void saveSettings({ provider: id }); }} />
                <span><b>{label}</b><small>{hint}</small></span>
                <em className={ready ? 'ready' : ''}>{ready ? 'Listo' : detail}</em>
              </label>
            ))}
          </div>
          {!form && <div className="fields"><ModelFields director={settings} status={current} onChange={change => void saveSettings(change)} /></div>}
          {form ? <OwnProvider key={form === 'new' ? form : form.id} value={form === 'new' ? null : form} onClose={() => setForm(null)} /> : (
            <div className="row">
              <Button icon="plus" onClick={() => setForm('new')}>Añadir un proveedor</Button>
              <Button disabled={checking} onClick={() => void check()}>{checking ? 'Comprobando…' : 'Volver a comprobar'}</Button>
              {own && <Button kind="quiet" icon="tune" onClick={() => setForm(own)}>Cambiar {own.name}</Button>}
              {own && <Button kind="quiet" icon="trash" onClick={() => { if (confirm(`¿Quitar «${own.name}»? Los libros que lo usan pasarán a la IA de Ajustes.`)) void removeProvider(own.id); }}>Quitarlo</Button>}
            </div>
          )}
          <p className="hint">Las claves se escriben en el archivo <code>.env</code> del proyecto, y al volver a comprobar ya valen. El navegador nunca las recibe.</p>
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

/** A service that is not in the list. Once saved, it directs. */
function OwnProvider({ value, onClose }: { value: CustomProvider | null; onClose: () => void }): ReactNode {
  const [draft, setDraft] = useState({ name: value?.name ?? '', url: value?.url ?? '', model: value?.model ?? '' }), [saving, setSaving] = useState(false);
  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setSaving(true);
    const settings = await saveProvider({ ...draft, ...(value ? { id: value.id } : {}) });
    setSaving(false);
    if (!settings) return;
    if (!value) await saveSettings({ provider: settings.custom[settings.custom.length - 1].id });
    onClose();
  };
  const field = (key: keyof typeof draft, label: string, example: string): ReactNode => (
    <label className="field">
      <span>{label}</span>
      <input value={draft[key]} placeholder={example} required spellCheck={false} autoComplete="off" autoFocus={key === 'name'} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} />
    </label>
  );
  return (
    <form className="own" onSubmit={e => void save(e)}>
      <div className="fields">
        {field('name', 'Nombre', 'Mi servidor')}
        {field('url', 'Dirección del servicio', 'https://ejemplo.com/v1')}
        {field('model', 'Modelo', 'El nombre que le da ese servicio')}
      </div>
      <p className="hint">Vale cualquier servicio compatible con la API de OpenAI, en internet o en tu red, como Ollama. Si pide clave, al guardarlo verás con qué nombre escribirla en <code>.env</code>.</p>
      <div className="row"><Button kind="main" type="submit" disabled={saving}>{value ? 'Guardar cambios' : 'Añadir y usar'}</Button><Button onClick={onClose}>Cancelar</Button></div>
    </form>
  );
}
