import type { CustomProvider } from '@nv/core';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { TopBar } from '../App.tsx';
import { SKINS, skinVars } from '../look/skins.ts';
import { TokenField } from '../parts/agent.tsx';
import { ContextFields, KeyField, ModelFields } from '../parts/ai.tsx';
import { Button, Progress, Switch } from '../parts/controls.tsx';
import { api } from '../api.ts';
import { attempt, come, refreshState, removeProvider, saveProvider, saveSettings, say, useStore } from '../store.ts';

const LANGUAGE = new Intl.DisplayNames('es', { type: 'language' });
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function SettingsPage(): ReactNode {
  const app = useStore(s => s.app), admin = useStore(s => s.session?.admin ?? false), [checking, setChecking] = useState(false), [form, setForm] = useState<CustomProvider | 'new' | null>(null);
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
          {!form && <div className="fields"><ModelFields director={settings} status={current} onChange={change => void saveSettings(change)} />{settings.provider !== 'none' && <ContextFields value={settings.context} onChange={context => void saveSettings({ context })} />}</div>}
          {!form && <KeyField key={settings.provider} status={current} />}
          {form ? <OwnProvider key={form === 'new' ? form : form.id} value={form === 'new' ? null : form} onClose={() => setForm(null)} /> : (
            <div className="row">
              {admin && <Button icon="plus" onClick={() => setForm('new')}>Añadir un proveedor</Button>}
              <Button disabled={checking} onClick={() => void check()}>{checking ? 'Comprobando…' : 'Volver a comprobar'}</Button>
              {own && <Button kind="quiet" icon="tune" onClick={() => setForm(own)}>Cambiar {own.name}</Button>}
              {own && <Button kind="quiet" icon="trash" onClick={() => { if (confirm(`¿Quitar «${own.name}»? Los libros que lo usan pasarán a la IA de Ajustes.`)) void removeProvider(own.id); }}>Quitarlo</Button>}
            </div>
          )}
        </section>

        <section>
          <h2>Tu token para agentes</h2>
          <p>Con él, tu Claude Code, tu Codex u otro agente dirige capítulos desde tu equipo, con tu plan. Elige «{providers.find(p => p.id === 'agent')?.label}» aquí o en un libro, y dale a tu agente el token y la documentación.</p>
          <TokenField manage />
          <p className="hint">Es solo tuyo y sirve para todos los libros que dirija un agente. No abre los ajustes ni las claves. No lo compartas: si alguien lo ha visto, genera otro. Con esta opción, los capítulos no se dirigen por delante.</p>
        </section>

        <section>
          <h2>Al ver un libro</h2>
          <Switch label="Dirigir por delante" hint="Mientras ves un capítulo, la IA va preparando el siguiente. No lo hace si el que ves está dirigido a mano." checked={settings.ahead} onChange={ahead => void saveSettings({ ahead })} />
          <Switch label="Grabar las voces" hint="Cada personaje recibe la suya. Sin esto, lee el navegador." checked={settings.voices} onChange={on => void saveSettings({ voices: on })} />
        </section>

        <section>
          <h2>Voces instaladas</h2>
          {voices.length ? (
            <ul className="voices">{voices.map(v => <li key={v.name}><b>{capital(LANGUAGE.of(v.language) ?? v.language)}:</b> {v.name}, {v.speakers === 1 ? 'un timbre' : `${v.speakers} timbres`}</li>)}</ul>
          ) : <p>No hay ninguna.</p>}
          {admin && <p className="hint">Para añadir más, deja cualquier voz de Piper (el <code>.onnx</code> y su <code>.onnx.json</code>) en la carpeta <code>models</code> y reinicia la aplicación. Cuantos más timbres, más variado será el reparto.</p>}
        </section>

        <SignUp />
        <Account />
      </main>
    </div>
  );
}

/** Whoever runs the application decides whether others can come in by themselves. */
function SignUp(): ReactNode {
  const session = useStore(s => s.session);
  if (!session?.user || !session.admin) return null;
  return (
    <section>
      <h2>Quién puede entrar</h2>
      <Switch
        label="Cualquiera puede crear una cuenta" checked={session.signUp} onChange={open => void attempt(api.setSignUp(open)).then(now => now && come(now))}
        hint="Hace falta para que otros añadan sus versiones. Cada cuenta tiene sus libros, y usa su propia clave de IA o su propio agente: nadie gasta lo tuyo."
      />
      <p className="hint">Para ver los libros publicados no hace falta cuenta. También puedes crear tú los usuarios con <code>npm run user -- nombre</code> en la terminal del servidor.</p>
    </section>
  );
}

/** Only where someone has to log in. */
function Account(): ReactNode {
  const user = useStore(s => s.session?.user), [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [draft, setDraft] = useState({ now: '', next: '', again: '' });
  if (!user) return null;
  const close = (): void => { setDraft({ now: '', next: '', again: '' }); setOpen(false); };
  const change = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (draft.next !== draft.again) return say('Las dos contraseñas nuevas no son iguales.', 'error');
    setSaving(true);
    const session = await attempt(api.changePassword(draft.now, draft.next));
    setSaving(false);
    if (!session) return;
    come(session);
    close();
    say('Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.');
  };
  const field = (key: keyof typeof draft, label: string): ReactNode => (
    <label className="field"><span>{label}</span><input type="password" value={draft[key]} required minLength={key === 'now' ? undefined : 8} autoComplete={key === 'now' ? 'current-password' : 'new-password'} autoFocus={key === 'now'} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} /></label>
  );
  return (
    <section>
      <h2>Tu cuenta</h2>
      <p>Has entrado como <b>{user}</b>.</p>
      {open ? (
        <form className="own" onSubmit={e => void change(e)}>
          <input type="text" name="username" value={user} autoComplete="username" readOnly hidden />
          <div className="fields">{field('now', 'Contraseña de ahora')}{field('next', 'Contraseña nueva')}{field('again', 'Repite la nueva')}</div>
          <p className="hint">Ocho caracteres o más. Una frase de varias palabras es fácil de recordar y difícil de adivinar.</p>
          <div className="row"><Button kind="main" type="submit" disabled={saving}>{saving ? 'Cambiando…' : 'Cambiarla'}</Button><Button onClick={close}>Cancelar</Button></div>
        </form>
      ) : (
        <div className="row"><Button onClick={() => void attempt(api.leave()).then(session => session && come(session))}>Cerrar sesión</Button><Button onClick={() => setOpen(true)}>Cambiar la contraseña</Button></div>
      )}
    </section>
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
      <p className="hint">Vale cualquier servicio compatible con la API de OpenAI, en internet o en tu red, como Ollama. Si pide clave, podrás escribirla después de añadirlo.</p>
      <div className="row"><Button kind="main" type="submit" disabled={saving}>{value ? 'Guardar cambios' : 'Añadir y usar'}</Button><Button onClick={onClose}>Cancelar</Button></div>
    </form>
  );
}
