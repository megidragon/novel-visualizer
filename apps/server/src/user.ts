/**
 * npm run user                      who can come in
 * npm run user -- <name>            adds a user, or changes their password
 * npm run user -- --remove <name>   takes a user away
 * npm run user -- --admin <name>    lets them run the application too
 *
 * It can be used while the application is running.
 */
import { mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { Accounts, Refused } from './accounts.ts';
import { LIBRARY_DIR } from './config.ts';

/** Without showing it. When it comes from another program, all that it sends. */
async function password(question: string): Promise<string> {
  if (!process.stdin.isTTY) return (await text(process.stdin)).replace(/^\uFEFF/, '').replace(/\r?\n$/, '');
  process.stdout.write(question);
  const reader = createInterface({ input: process.stdin, output: new Writable({ write: (_, __, done) => done() }), terminal: true });
  reader.on('SIGINT', () => process.exit(130));
  const answer = await reader.question('');
  reader.close();
  process.stdout.write('\n');
  return answer;
}

const args = process.argv.slice(2), removing = args[0] === '--remove', promoting = args[0] === '--admin', name = args.slice(removing || promoting ? 1 : 0).join(' ');
await mkdir(LIBRARY_DIR, { recursive: true });
const accounts = await Accounts.open(LIBRARY_DIR);
try {
  if (!name) {
    const names = accounts.names();
    console.log(names.length ? `Pueden entrar: ${names.map(n => (accounts.isAdmin(n) ? `${n} (administra)` : n)).join(', ')}.` : 'No hay ningún usuario.');
    console.log('Para añadir uno o cambiar su contraseña: npm run user -- nombre\nPara quitarlo: npm run user -- --remove nombre\nPara que también administre: npm run user -- --admin nombre');
  } else if (removing) {
    if (!(await accounts.remove(name))) throw new Refused(400, `No hay ningún usuario que se llame «${name}».`);
    console.log(`«${name}» ya no puede entrar. Sus libros pasan a quien administra la aplicación.`);
  } else if (promoting) {
    if (!(await accounts.promote(name))) throw new Refused(400, `No hay ningún usuario que se llame «${name}».`);
    console.log(`«${name}» administra la aplicación.`);
  } else {
    const first = await password('Contraseña: ');
    if (process.stdin.isTTY && first !== (await password('Otra vez: '))) throw new Refused(400, 'No son iguales. Vuelve a probar.');
    console.log((await accounts.set(name, first)) === 'new' ? `Usuario «${name}» creado.` : `Contraseña de «${name}» cambiada. Se han cerrado sus sesiones.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
