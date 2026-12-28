/** Starts everything on one port: the API and the web app. */
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { getRequestListener } from '@hono/node-server';
import { Accounts } from './accounts.ts';
import { bestProvider, openModel } from './ai/index.ts';
import { createApi } from './api.ts';
import { Choices } from './choices.ts';
import { envProvider, HOST, LIBRARY_DIR, PORT, PUBLIC_HOST, WEB_DIR } from './config.ts';
import { openDemo } from './demo/index.ts';
import { save } from './disk.ts';
import { sendFile } from './files.ts';
import { Keys } from './keys.ts';
import { Library } from './library.ts';
import { Producer } from './producer.ts';
import { openRecorder } from './voices/index.ts';

// Recording voices keeps several cores busy. The browser that is drawing the show goes first.
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  // Some systems do not allow it, and nothing depends on it.
}

const production = process.argv.includes('--production');
const settingsFile = path.join(LIBRARY_DIR, 'settings.json');

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

/** The built app, with every unknown address answered by the page itself. */
function builtApp(): Handler {
  const dist = path.join(WEB_DIR, 'dist');
  if (!existsSync(path.join(dist, 'index.html'))) {
    console.error('Falta compilar la aplicación web. Ejecuta «npm run build» y vuelve a probar, o usa «npm run dev».');
    process.exit(1);
  }
  return getRequestListener(async request => {
    const { pathname } = new URL(request.url);
    const file = path.join(dist, path.normalize(decodeURIComponent(pathname)));
    const inside = file.startsWith(dist + path.sep), asset = pathname.startsWith('/assets/');
    return (
      (inside && (await sendFile(file, request, asset ? 'public, max-age=31536000, immutable' : 'no-cache'))) ||
      (!asset && (await sendFile(path.join(dist, 'index.html'), request, 'no-cache'))) ||
      new Response('No encontrado', { status: 404 })
    );
  });
}

const library = await Library.open(LIBRARY_DIR), keys = await Keys.open(LIBRARY_DIR);
// The sample story comes only once: whoever deletes it does not want it back.
const firstTime = !existsSync(settingsFile) && !library.list().length;
const [recorder, settings, accounts] = await Promise.all([openRecorder(), Choices.open(LIBRARY_DIR, async () => envProvider ?? bestProvider()), Accounts.open(LIBRARY_DIR, Boolean(PUBLIC_HOST))]);
const producer = new Producer({ library, recorder, settings: seat => settings.get(seat), seat: owner => accounts.seat(owner), open: (chosen, seat) => openModel(chosen, keys.ring(seat)) });
const api = getRequestListener(createApi({ library, producer, recorder, settings, accounts, keys }).fetch);
if (firstTime) {
  await save(settingsFile, '{}');
  await openDemo(library, producer);
}

let web: Handler = (_, response) => void response.end();
const server = createServer((request, response) => (request.url?.startsWith('/api/') ? void api(request, response) : web(request, response)));

if (production) web = builtApp();
else {
  const { createServer: createVite } = await import('vite');
  // Read natively: the temporary copy Vite makes otherwise would restart `node --watch` for ever.
  const vite = await createVite({ configFile: path.join(WEB_DIR, 'vite.config.ts'), configLoader: 'native', root: WEB_DIR, server: { middlewareMode: true, ws: { server } }, appType: 'spa' });
  web = (request, response) => vite.middlewares(request, response);
}

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado. Cierra el otro programa o cambia PORT en el archivo .env.` : error);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`\n  Novel Visualizer: http://localhost:${PORT}\n`);
  if (accounts.required() && !accounts.names().length) console.log('  Nadie puede entrar todavía. Crea un usuario con «npm run user -- nombre».\n');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void library.settle().finally(() => process.exit(0));
  });
}
