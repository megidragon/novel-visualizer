/**
 * Who can come in. At home, where only this computer reaches the application, nobody is asked anything until
 * there is a user. With a public address somebody has to log in always, even if there are no users yet.
 *
 * Each user has their own books, settings and keys. One of them runs the application: the programs and the keys
 * of this computer are theirs, and so is what belongs to nobody. Passwords are never kept, only what scrypt makes of them,
 * and of a session only its digest: whoever reads these files cannot come in with them. The tokens for the agents are the
 * exception, because their owner can see them again, but they only open the counter where agents work.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { read, save } from './disk.ts';

interface User {
  name: string;
  salt: string;
  hash: string;
  /** Runs the application. If it says so of nobody, it is the first one. */
  admin?: true;
}

interface Session {
  name: string;
  /** The salt of the user when they came in. A new password has another, which ends the sessions of the old one. */
  salt: string;
  until: number;
}

/** Tells the reader what to do about it. */
export class Refused extends Error {
  readonly status: 400 | 401 | 403 | 409 | 413 | 429 | 507;
  constructor(status: Refused['status'], message: string) {
    super(message);
    this.status = status;
  }
}

export const DAYS = 60;
/** In all, and of the same user: nobody can throw the others out by coming in again and again. */
const SESSIONS = 5000, EACH = 10;
const USERS = 1000;
/** Accounts from the same place in a day. */
const JOINS = 4;
const SHORTEST = 8, LONGEST = 200;
const COST: ScryptOptions = { N: 2 ** 16, r: 8, p: 2, maxmem: 160 * 1024 * 1024 };
/** So that a name nobody has takes as long as one that exists. */
const NOBODY: User = { name: '', salt: randomBytes(16).toString('hex'), hash: randomBytes(32).toString('hex') };

const derive = promisify<string, string, number, ScryptOptions, Buffer>(scrypt);
const digest = (token: string): string => createHash('sha256').update(token).digest('hex');
const same = (a: string, b: string): boolean => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;

export class Accounts {
  private readonly usersFile: string;
  private readonly doorFile: string;
  private readonly sessionsFile: string;
  /** With a public address, no users means that nobody comes in. */
  private readonly always: boolean;
  private users: User[] = [];
  private seen = '';
  private broken = false;
  private readonly sessions: Map<string, Session>;
  private readonly failures = new Map<string, { times: number; until: number }>();
  private hashing: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private readonly joined = new Map<string, number[]>();
  /** Whether anyone can create an account. */
  signUp: boolean;
  private readonly tokensFile: string;
  private changing: Promise<unknown> = Promise.resolve();

  private constructor(folder: string, always: boolean, sessions: [string, Session][], signUp: boolean) {
    this.signUp = signUp;
    this.usersFile = path.join(folder, 'users.json');
    this.doorFile = path.join(folder, 'door.json');
    this.sessionsFile = path.join(folder, 'sessions.json');
    this.tokensFile = path.join(folder, 'tokens.json');
    this.always = always;
    this.sessions = new Map(sessions);
  }

  static async open(folder: string, always = false): Promise<Accounts> {
    const saved = await read<unknown>(path.join(folder, 'sessions.json'), []);
    const door = await read<{ signUp?: unknown } | null>(path.join(folder, 'door.json'), null);
    return new Accounts(folder, always, Array.isArray(saved) ? (saved as [string, Session][]) : [], door?.signUp === true);
  }

  /** The command that adds users writes the same file, so it is read again whenever it changes. */
  private all(): User[] {
    let now = '';
    try {
      const { mtimeMs, size } = statSync(this.usersFile);
      now = `${mtimeMs}/${size}`;
    } catch { /* There are no users. */ }
    if (now === this.seen) return this.users;
    this.seen = now;
    this.broken = false;
    this.users = [];
    if (now) {
      try {
        this.users = JSON.parse(readFileSync(this.usersFile, 'utf8')) as User[];
      } catch {
        // Someone wanted it closed.
        this.broken = true;
      }
    }
    return this.users;
  }

  names(): string[] {
    return this.all().map(u => u.name);
  }

  exists(name: string): boolean {
    return this.all().some(u => u.name === name);
  }

  isAdmin(name: string): boolean {
    const all = this.all();
    return (all.some(u => u.admin) ? all.filter(u => u.admin) : all.slice(0, 1)).some(u => u.name === name);
  }

  /** Whose settings and keys direct the books of someone: their own or, when null, those of whoever runs this. */
  seat(owner: string | null): string | null {
    return owner !== null && (this.broken || this.exists(owner)) && !this.isAdmin(owner) ? owner : null;
  }

  async setSignUp(open: boolean): Promise<void> {
    this.signUp = open;
    await save(this.doorFile, JSON.stringify({ signUp: open }));
  }

  required(): boolean {
    return this.all().length > 0 || this.always || this.broken;
  }

  private find(name: string): User | undefined {
    return this.all().find(u => same(u.name, name.trim()));
  }

  /** The name of who has this session, if it is still good. */
  who(token: string | undefined): string | null {
    const session = token ? this.sessions.get(digest(token)) : undefined;
    if (!session || session.until < Date.now()) return null;
    return this.all().some(u => u.name === session.name && u.salt === session.salt) ? session.name : null;
  }

  allows(token: string | undefined): boolean {
    return !this.required() || this.who(token) !== null;
  }

  /** One at a time: each one takes memory and most of a core, and anyone can ask for it. */
  private async derived(password: string, salt: string): Promise<Buffer> {
    if (this.waiting >= 12) throw new Refused(429, 'Hay demasiada gente entrando a la vez. Vuelve a probar en un momento.');
    this.waiting++;
    const work = this.hashing.then(() => derive(password.normalize('NFC').slice(0, LONGEST), salt, 32, COST));
    this.hashing = work.catch(() => undefined);
    try {
      return await work;
    } finally {
      this.waiting--;
    }
  }

  /** Five free attempts from the same place. Then each one makes the next wait longer, up to a quarter of an hour. */
  private async check(user: User | undefined, password: string, from: string): Promise<User> {
    const now = Date.now(), before = this.failures.get(from);
    if (before && before.until > now) throw new Refused(429, `Demasiados intentos. Vuelve a probar ${before.until - now > 60_000 ? `en ${Math.ceil((before.until - now) / 60_000)} minutos` : 'en un minuto'}.`);
    // Counted before knowing, so that many at once do not slip through.
    const times = (before && now - before.until < 3600_000 ? before.times : 0) + 1;
    this.failures.delete(from);
    this.failures.set(from, { times, until: times < 5 ? now : now + Math.min(15, 2 ** (times - 5)) * 60_000 });
    if (this.failures.size > 5000) this.failures.delete(this.failures.keys().next().value!);
    const { salt, hash } = user ?? NOBODY, right = timingSafeEqual(await this.derived(password, salt), Buffer.from(hash, 'hex'));
    if (!user || !right) throw new Refused(401, 'El usuario o la contraseña no son correctos.');
    this.failures.delete(from);
    return user;
  }

  /** Resolves to the secret that the browser will keep. */
  async enter(name: string, password: string, from: string): Promise<{ name: string; token: string }> {
    return this.admit(await this.check(this.find(name), password, from));
  }

  /** Someone creates their own account. `taken` tells the names that still have something here, though nobody uses them. */
  async join(name: string, password: string, from: string, taken: (name: string) => boolean): Promise<{ name: string; token: string }> {
    if (!this.signUp || !this.required()) throw new Refused(403, 'Aquí las cuentas solo las crea quien administra la aplicación.');
    const clean = name.trim(), now = Date.now(), before = (this.joined.get(from) ?? []).filter(at => now - at < 86_400_000);
    checkName(clean);
    checkPassword(password);
    if (this.find(clean) || taken(clean)) throw new Refused(409, 'Ese nombre ya está cogido. Prueba con otro.');
    if (before.length >= JOINS || this.all().length >= USERS) throw new Refused(429, 'Desde aquí ya se han creado varias cuentas hoy. Vuelve a probar mañana.');
    this.joined.delete(from);
    this.joined.set(from, [...before, now]);
    if (this.joined.size > 5000) this.joined.delete(this.joined.keys().next().value!);
    return this.admit(await this.put(clean, password, true));
  }

  private async admit(user: User): Promise<{ name: string; token: string }> {
    const token = randomBytes(32).toString('base64url');
    for (const [key, session] of this.sessions) if (session.until < Date.now()) this.sessions.delete(key);
    const own = [...this.sessions].filter(([, session]) => session.name === user.name);
    for (const [key] of own.slice(0, Math.max(0, own.length - EACH + 1))) this.sessions.delete(key);
    if (this.sessions.size >= SESSIONS) this.sessions.delete(this.sessions.keys().next().value!);
    this.sessions.set(digest(token), { name: user.name, salt: user.salt, until: Date.now() + DAYS * 86_400_000 });
    await this.saveSessions();
    return { name: user.name, token };
  }

  async leave(token: string | undefined): Promise<void> {
    if (token && this.sessions.delete(digest(token))) await this.saveSessions();
  }

  /** Changes the password of whoever has this session and closes all the others. */
  async change(token: string | undefined, password: string, next: string, from: string): Promise<{ name: string; token: string }> {
    const name = this.who(token);
    if (!name) throw new Refused(401, 'Entra con tu usuario.');
    checkPassword(next);
    try {
      await this.check(this.find(name), password, from);
    } catch (error) {
      throw error instanceof Refused && error.status === 401 ? new Refused(400, 'La contraseña de ahora no es esa.') : error;
    }
    await this.set(name, next);
    return this.enter(name, next, from);
  }

  /** Creates a user, or gives another password to one that exists. */
  async set(name: string, password: string): Promise<'new' | 'changed'> {
    const clean = name.trim(), old = this.find(clean);
    checkName(clean);
    checkPassword(password);
    await this.put(clean, password);
    return old ? 'changed' : 'new';
  }

  private async put(name: string, password: string, onlyNew = false): Promise<User> {
    const salt = randomBytes(16).toString('hex'), hash = (await this.derived(password, salt)).toString('hex'), old = this.find(name), all = this.all();
    // Two people may have asked for the same name at once.
    if (old && onlyNew) throw new Refused(409, 'Ese nombre ya está cogido. Prueba con otro.');
    const user: User = { name: old?.name ?? name, salt, hash, ...((old ? old.admin : !all.length) && { admin: true }) };
    await this.saveUsers(old ? all.map(u => (u.name === old.name ? user : u)) : [...all, user]);
    return user;
  }

  async remove(name: string): Promise<boolean> {
    const old = this.find(name), all = this.all();
    if (!old) return false;
    // Somebody would find themselves in charge without anyone having decided it.
    if (all.length > 1 && this.isAdmin(old.name) && !all.some(u => u !== old && u.admin)) throw new Refused(400, `«${old.name}» es quien administra la aplicación. Antes, dale ese permiso a otra persona: npm run user -- --admin nombre`);
    // Whoever takes the name later does not get what was given to this one.
    await this.setToken(old.name, false);
    await this.saveUsers(this.all().filter(u => u.name !== old.name));
    return true;
  }

  /** Lets someone else run the application too. */
  async promote(name: string): Promise<boolean> {
    const chosen = this.find(name), all = this.all();
    if (!chosen) return false;
    await this.saveUsers(all.map(u => (u === chosen || this.isAdmin(u.name) ? { ...u, admin: true } : u)));
    return true;
  }

  /** Read every time, because the command that takes users away writes it too. */
  private async tokens(): Promise<[name: string, token: string][]> {
    const saved = await read<unknown>(this.tokensFile, []);
    return Array.isArray(saved) ? (saved as [string, string][]) : [];
  }

  /** What the agent of this user brings to come in. At home, where there are no users, the name is empty. */
  async token(name: string): Promise<string | null> {
    return (await this.tokens()).find(([owner]) => owner === name)?.[1] ?? null;
  }

  /** Makes another one, and the one before is worth nothing, or only takes it away. */
  setToken(name: string, make = true): Promise<string | null> {
    const work = this.changing.then(async () => {
      const token = make ? `nv_${randomBytes(32).toString('base64url')}` : null, all = await this.tokens(), others = all.filter(([owner]) => owner !== name);
      if (token || others.length < all.length) await save(this.tokensFile, JSON.stringify(token ? [...others, [name, token]] : others, null, 2), 0o600);
      return token;
    });
    this.changing = work.catch(() => undefined);
    return work;
  }

  /** Whose token it is, when they can still come in. At home the name is empty, and nobody's is null. */
  async bearer(token: string | undefined): Promise<string | null> {
    if (!token) return null;
    const sent = Buffer.from(digest(token)), owner = (await this.tokens()).find(([, own]) => timingSafeEqual(Buffer.from(digest(own)), sent))?.[0];
    return owner !== undefined && (owner ? this.exists(owner) : !this.required()) ? owner : null;
  }

  private async saveUsers(users: User[]): Promise<void> {
    if (this.broken) throw new Error(`No se puede leer ${this.usersFile}. Arréglalo o bórralo.`);
    await save(this.usersFile, JSON.stringify(users, null, 2), 0o600);
    this.seen = '';
  }

  private saveSessions(): Promise<void> {
    return save(this.sessionsFile, JSON.stringify([...this.sessions]), 0o600);
  }
}

function checkName(name: string): void {
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,39}$/u.test(name)) throw new Refused(400, 'El nombre puede tener hasta 40 letras, números, espacios, puntos y guiones.');
}

function checkPassword(password: string): void {
  if (password.length < SHORTEST) throw new Refused(400, `La contraseña tiene que tener ${SHORTEST} caracteres o más.`);
  if (password.length > LONGEST) throw new Refused(400, `La contraseña no puede pasar de ${LONGEST} caracteres.`);
}
