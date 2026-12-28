/** What every page shares: the connection with the server, notices, and books dropped on the window. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from './api.ts';
import { IconButton, Progress } from './parts/controls.tsx';
import { connect, dismiss, isOut, knock, receive, say, useStore } from './store.ts';

export function App(): ReactNode {
  const session = useStore(s => s.session), inside = session !== null && !isOut(session);
  useEffect(() => void knock(), []);
  useEffect(() => (inside ? connect() : undefined), [inside]);
  if (!inside) return <div className="app">{session ? <Outlet /> : <div className="home home-empty"><Progress label="Abriendo" /></div>}<Notices /></div>;
  return (
    <DropZone>
      <Outlet />
      <Notices />
    </DropZone>
  );
}

function Notices(): ReactNode {
  const notices = useStore(s => s.notices), online = useStore(s => s.online);
  return (
    <div className="notices" aria-live="polite">
      {!online && <div className="notice notice-error"><p>Se perdió la conexión con el servidor. Reconectando…</p></div>}
      {notices.map(n => (
        <div key={n.id} className={`notice notice-${n.tone}`} role={n.tone === 'error' ? 'alert' : undefined}>
          <p>{n.text}</p><IconButton icon="close" label="Cerrar" size={16} onClick={() => dismiss(n.id)} />
        </div>
      ))}
    </div>
  );
}

export function TopBar({ floating = false }: { floating?: boolean }): ReactNode {
  const session = useStore(s => s.session), out = isOut(session), { pathname } = useLocation();
  return (
    <header className={`topbar ${floating ? 'topbar-floating' : ''}`}>
      <NavLink to="/" className="brand" aria-label="Novel Visualizer, biblioteca">Novel Visualizer</NavLink>
      <nav aria-label="Principal">
        {!out && <NavLink to="/" end>Biblioteca</NavLink>}
        {/* Without users there is nobody to publish for. */}
        {session?.required && <NavLink to="/publica">{out ? 'Biblioteca pública' : 'Pública'}</NavLink>}
        {!out && <NavLink to="/taller">Taller</NavLink>}
        {!out && <NavLink to="/ajustes">Ajustes</NavLink>}
        {out && <Link to={wayIn(pathname)}>Entrar</Link>}
      </nav>
    </header>
  );
}

/** The way in, and back to where someone was. Whoever comes from the shelf goes to their own. */
export const wayIn = (from: string): string => (from === '/' || from === '/publica' ? '/entrar' : `/entrar?de=${encodeURIComponent(from)}`);

const READABLE = '.pdf,.epub,.txt,.md,application/pdf,application/epub+zip';

/** Adds a novel; `open` shows the file dialog. */
export function useUpload(): { upload: (file: File) => Promise<void>; open: () => void } {
  const navigate = useNavigate();
  const upload = async (file: File): Promise<void> => {
    if (uploading.name) return say('Ya se está leyendo un libro. Espera a que termine.');
    uploading.set(file.name);
    try {
      const book = await api.upload(file);
      receive(book);
      void navigate(`/libro/${book.id}`);
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      uploading.set(null);
    }
  };
  return {
    upload,
    open: () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = READABLE;
      input.onchange = () => { const file = input.files?.[0]; if (file) void upload(file); };
      input.click();
    },
  };
}

/** The file being read, for whoever wants to show it. */
const uploading = {
  name: null as string | null,
  listeners: new Set<(name: string | null) => void>(),
  set(name: string | null) {
    this.name = name;
    for (const listener of this.listeners) listener(name);
  },
};

function DropZone({ children }: { children: ReactNode }): ReactNode {
  const { upload } = useUpload(), [over, setOver] = useState(false), [reading, setReading] = useState<string | null>(null), depth = useRef(0);
  useEffect(() => {
    uploading.listeners.add(setReading);
    return () => { uploading.listeners.delete(setReading); };
  }, []);
  const files = (e: React.DragEvent): boolean => e.dataTransfer.types.includes('Files');
  return (
    <div
      className="app"
      onDragEnter={e => { if (files(e)) { e.preventDefault(); depth.current++; setOver(true); } }}
      onDragOver={e => { if (files(e)) e.preventDefault(); }}
      onDragLeave={() => { if (--depth.current <= 0) { depth.current = 0; setOver(false); } }}
      onDrop={e => { if (!files(e)) return; e.preventDefault(); depth.current = 0; setOver(false); const file = e.dataTransfer.files[0]; if (file) void upload(file); }}
    >
      {children}
      {over && <div className="drop"><p>Suelta aquí la novela</p><small>PDF o EPUB</small></div>}
      {reading && <div className="drop drop-reading" role="status"><p>Leyendo «{reading}»</p><Progress label="Leyendo el libro" /></div>}
    </div>
  );
}
