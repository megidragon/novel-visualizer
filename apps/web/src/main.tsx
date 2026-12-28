import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { App } from './App.tsx';
import './look/fonts.ts';
import { BookPage } from './pages/Book.tsx';
import { Editor } from './pages/Editor.tsx';
import { Home } from './pages/Home.tsx';
import { Login } from './pages/Login.tsx';
import { Player } from './pages/Player.tsx';
import { PublicBookPage, PublicLibrary } from './pages/Public.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { Workshop } from './pages/Workshop.tsx';
import { isOut, useStore } from './store.ts';
import './styles/base.css';
import './styles/pages.css';
import './styles/player.css';
import './styles/editor.css';

/** What only someone with a user can see. The way in takes its place, and it is still there afterwards. */
const Private = (): ReactNode => (isOut(useStore(s => s.session)) ? <Login /> : <Outlet />);

/** Whoever has no user starts at what others have published. */
function Start(): ReactNode {
  const session = useStore(s => s.session);
  if (!isOut(session)) return <Home />;
  return session?.users ? <Navigate to="/publica" replace /> : <Login />;
}

const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      { path: '/', element: <Start /> },
      { path: '/publica', element: <PublicLibrary /> },
      { path: '/publica/:id', element: <PublicBookPage /> },
      { path: '/ver/:id/:n?', element: <Player /> },
      { path: '/entrar', element: <Login /> },
      {
        element: <Private />,
        children: [
          { path: '/libro/:id', element: <BookPage /> },
          { path: '/editar/:id/:n?', element: <Editor /> },
          { path: '/taller', element: <Workshop /> },
          { path: '/ajustes', element: <SettingsPage /> },
        ],
      },
      { path: '*', element: <Start /> },
    ],
  },
]);

// The app was updated while this page was open, and the pieces it still had to load are gone.
window.addEventListener('vite:preloadError', () => {
  if (Date.now() - Number(sessionStorage.getItem('nv:reloaded')) < 60_000) return;
  sessionStorage.setItem('nv:reloaded', String(Date.now()));
  location.reload();
});

createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
