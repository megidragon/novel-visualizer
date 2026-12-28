/** Working with the agent of the reader: their token, how to use it, and how the agent is getting on. */
import type { BookInfo } from '@nv/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { api } from '../api.ts';
import { attempt, useStore } from '../store.ts';
import { Button, IconButton } from './controls.tsx';

/** Undefined until the server says, and null when there is none. It belongs to whoever is in. */
const useToken = create<{ of?: string | null; token?: string | null }>(() => ({}));

/** Hidden until asked for, and it can be copied at any time. `manage` adds what is only done in the settings. */
export function TokenField({ book, manage = false }: { book?: string; manage?: boolean }): ReactNode {
  const user = useStore(s => s.session?.user ?? null), known = useToken(), token = known.of === user ? known.token : undefined;
  const [shown, setShown] = useState(false), [copied, setCopied] = useState(false), [working, setWorking] = useState(false), input = useRef<HTMLInputElement>(null);
  const take = async (work: Promise<{ token: string | null }>): Promise<void> => {
    setWorking(true);
    const answer = await attempt(work);
    setWorking(false);
    if (answer) useToken.setState({ of: user, token: answer.token });
  };
  useEffect(() => void take(api.token()), [user]);
  const copy = async (): Promise<void> => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      // Without permission, or without HTTPS, the old way still works, but not with what is hidden.
      const field = input.current;
      if (!field) return;
      field.type = 'text';
      field.select();
      const done = document.execCommand('copy');
      field.type = shown ? 'text' : 'password';
      if (!done) return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  if (token === undefined) return null;
  return (
    <div className="token">
      {token ? (
        <div className="field">
          <span>Tu token secreto</span>
          <div className="token-line">
            {/* Not a password of this site: the browser should not offer to keep it. */}
            <input ref={input} type={shown ? 'text' : 'password'} aria-label="Tu token secreto" value={token} readOnly autoComplete="off" data-1p-ignore data-lpignore="true" spellCheck={false} onFocus={e => e.target.select()} />
            <IconButton icon={shown ? 'hidden' : 'eye'} label={shown ? 'Ocultar el token' : 'Mostrar el token'} aria-pressed={shown} onClick={() => setShown(!shown)} />
            <IconButton icon={copied ? 'check' : 'copy'} label={copied ? 'Copiado' : 'Copiar el token'} onClick={() => void copy()} />
          </div>
        </div>
      ) : <p>Todavía no tienes token.</p>}
      <div className="row">
        {!token && <Button kind="main" disabled={working} onClick={() => void take(api.makeToken())}>Generar mi token</Button>}
        <a className="button button-plain" href={`/api/manual${book ? `?book=${encodeURIComponent(book)}` : ''}`} download><span>Descargar la documentación (.md)</span></a>
        {token && manage && <Button kind="quiet" icon="redo" disabled={working} onClick={() => { if (confirm('¿Generar otro token? El de ahora dejará de valer, también para los agentes que lo estén usando.')) void take(api.makeToken()); }}>Generar otro</Button>}
        {token && manage && <Button kind="quiet" icon="trash" disabled={working} onClick={() => { if (confirm('¿Anular tu token? Los agentes que lo usen dejarán de poder entrar.')) void take(api.dropToken()); }}>Anularlo</Button>}
      </div>
      <span className="unseen" role="status">{copied ? 'Token copiado' : ''}</span>
    </div>
  );
}

const ago = (seen: string): string => {
  const minutes = Math.floor((Date.now() - Date.parse(seen)) / 60_000);
  return minutes < 1 ? 'hace un momento' : minutes < 60 ? `hace ${minutes} min` : `hace más de ${minutes < 120 ? 'una hora' : `${Math.floor(minutes / 60)} horas`}`;
};

/** While the book waits for an agent. */
export function AgentNews({ book: { title, agent } }: { book: BookInfo }): ReactNode {
  const [, tick] = useState(0), waiting = Boolean(agent);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => tick(n => n + 1), 30_000);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!agent) return null;
  return agent.seen
    ? <p role="status"><b>Tu agente está en ello.</b> Vino por última vez {ago(agent.seen)}. Si lo has cerrado, vuelve a pedírselo y seguirá donde iba.</p>
    : <p role="status"><b>Falta tu agente.</b> Dale la documentación y tu token, y pídele: «Dirige los capítulos pendientes de {title}».</p>;
}
