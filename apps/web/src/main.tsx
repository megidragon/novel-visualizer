import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { App } from './App.tsx';
import './look/fonts.ts';
import { BookPage } from './pages/Book.tsx';
import { Editor } from './pages/Editor.tsx';
import { Home } from './pages/Home.tsx';
import { Player } from './pages/Player.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { Workshop } from './pages/Workshop.tsx';
import './styles/base.css';
import './styles/pages.css';
import './styles/player.css';
import './styles/editor.css';

const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/libro/:id', element: <BookPage /> },
      { path: '/ver/:id/:n?', element: <Player /> },
      { path: '/editar/:id/:n?', element: <Editor /> },
      { path: '/taller', element: <Workshop /> },
      { path: '/ajustes', element: <SettingsPage /> },
      { path: '*', element: <Home /> },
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
