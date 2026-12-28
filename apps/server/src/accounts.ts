/**
 * Who can come in. At home, where only this computer reaches the application, nobody is asked anything until
 * there is a user. With a public address somebody has to log in always, even if there are no users yet.
 *
 * Everyone shares the same library. Passwords are never kept, only what scrypt makes of them, and of a session
 * only its digest: whoever reads these files cannot come in with them. The tokens for the agents are the exception,
 * because their owner can see them again, but they only open the counter where agents work.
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
}

interface Session {
  name: string;
  /** The salt of the user when they came in. A new password has another, which ends the sessions of the old one. */
  salt: string;
  until: number;
}

/** Tells the reader what to do about it. */
export class Refused extends Error {
  readonly status: 400 | 401 | 429;
  constructor(status: 400 | 401 | 429, message: string) {
    super(message);
    this.status = status;
  }
}

export const DAYS = 60;
const SESSIONS = 200;
const SHORTEST = 8, LONGEST = 200;
const COST: ScryptOptions = { N: 2 ** 16, r: 8, p: 2, maxmem: 160 * 1024 * 1024 };
/** So that a name nobody has takes as long as one that exists. */
const NOBODY: User = { name: '', salt: randomBytes(16).toString('hex'), hash: randomBytes(32).toString('hex') };

const derive = promisify<string, string, number, ScryptOptions, Buffer>(scrypt);
const digest = (token: string): string => createHash('sha256').update(token).digest('hex');
const same = (a: string, b: string): boolean => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;

export class Accounts {
  private readonly usersFile: string;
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
  private readonly tokensFile: string;
  private changing: Promise<unknown> = Promise.resolve();

  private constructor(folder: string, always: boolean, sessions: [string, Session][]) {
    this.usersFile = path.join(folder, 'users.json');
    this.sessionsFile = path.join(folder, 'sessions.json');
    this.tokensFile = path.join(folder, 'tokens.json');
    this.always = always;
    this.sessions = new Map(sessions);
  }

  static async open(folder: string, always = false): Promise<Accounts> {
    const saved = await read<unknown>(path.join(folder, 'sessions.json'), []);
    return new Accounts(folder, always, Array.isArray(saved) ? (saved as [string, Session][]) : []);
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
    const user = await this.check(this.find(name), password, from), token = randomBytes(32).toString('base64url');
    for (const [key, session] of this.sessions) if (session.until < Date.now()) this.sessions.delete(key);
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
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,39}$/u.test(clean)) throw new Refused(400, 'El nombre puede tener hasta 40 letras, números, espacios, puntos y guiones.');
    checkPassword(password);
    const salt = randomBytes(16).toString('hex'), user: User = { name: old?.name ?? clean, salt, hash: (await this.derived(password, salt)).toString('hex') };
    await this.saveUsers(old ? this.all().map(u => (u.name === old.name ? user : u)) : [...this.all(), user]);
    return old ? 'changed' : 'new';
  }

  async remove(name: string): Promise<boolean> {
    const old = this.find(name);
    if (!old) return false;
    // Whoever takes the name later does not get what was given to this one.
    await this.setToken(old.name, false);
    await this.saveUsers(this.all().filter(u => u !== old));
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

  /** Whether it is the token of someone who can still come in. */
  async admits(token: string | undefined): Promise<boolean> {
    if (!token) return false;
    const sent = Buffer.from(digest(token)), owner = (await this.tokens()).find(([, own]) => timingSafeEqual(Buffer.from(digest(own)), sent))?.[0];
    return owner !== undefined && (owner ? this.names().includes(owner) : !this.required());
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

function checkPassword(password: string): void {
  if (password.length < SHORTEST) throw new Refused(400, `La contraseña tiene que tener ${SHORTEST} caracteres o más.`);
  if (password.length > LONGEST) throw new Refused(400, `La contraseña no puede pasar de ${LONGEST} caracteres.`);
}
