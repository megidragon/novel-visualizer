/** Several people may have directed the same chapter, and each of them more than once: which one is watched, and how each one is called. */
import type { BookInfo, Effort, Scene, Take, Version } from '@nv/core';

/** What a reader prefers of a book: whose version for all of it and, for some chapters, one that may also say which take, as in `id@2`. */
export interface Choice {
  all?: string;
  chapters?: Record<number, string>;
}

/** One of the ways in which a chapter can be watched. */
export interface Option {
  /** How the choice of a reader is written down. */
  key: string;
  version: Version;
  /** Only when whoever directed the chapter has done it more than once. */
  take?: Version['takes'][number]['all'][number];
}

/** Every way of watching a chapter. Those of its owner go first. */
export const optionsOf = (versions: readonly Version[], chapter: number): Option[] =>
  versions.filter(version => chapter in version.chapters).flatMap((version): Option[] => version.takes[chapter]?.all.map(take => ({ key: `${version.id}@${take.id}`, version, take })) ?? [{ key: version.id, version }]);

/**
 * The one to watch. What was chosen for that chapter comes first, then the version that is being watched, then the
 * one preferred for the whole book, and then whoever has it. Of each version, the take that its author prefers.
 */
export function pick(versions: readonly Version[], chapter: number, choice?: Choice, watching?: string): Option | undefined {
  const options = optionsOf(versions, chapter), first = options[0];
  const usual = (id: string): Option | undefined => options.find(({ version, take }) => version.id === id && (!take || take.id === version.takes[chapter].now));
  for (const key of [choice?.chapters?.[chapter], watching, choice?.all]) {
    const found = key && (options.find(option => option.key === key) ?? usual(key.split('@')[0]));
    if (found) return found;
  }
  return first && usual(first.version.id);
}

/** The take of that version that a reader wants to watch, unless it is up to its author. */
export function takeOf(choice: Choice | undefined, version: string, chapter: number): number | undefined {
  const [id, take] = choice?.chapters?.[chapter]?.split('@') ?? [];
  return id === version ? Number(take) || undefined : undefined;
}

/** The scene and the line of a chapter that someone goes to. */
interface Moment { scene: number; line: number }
const urlTo = (page: string, id: string, chapter: number, take?: number, moment?: Moment): string => {
  const query = new URLSearchParams({ ...(take && { version: `${take}` }), ...(moment && { escena: `${moment.scene + 1}`, linea: `${moment.line}` }) }).toString();
  return `/${page}/${id}/${chapter + 1}${query && `?${query}`}`;
};
/** A take is only named when it is not the one that would be seen without saying anything. */
export const watchUrl = (id: string, chapter: number, take?: number, moment?: Moment): string => urlTo('ver', id, chapter, take, moment);
export const editUrl = (id: string, chapter: number, take?: number, moment?: Moment): string => urlTo('editar', id, chapter, take, moment);
export const urlOf = ({ version, take }: Option, chapter: number): string => watchUrl(version.id, chapter, take && take.id !== version.takes[chapter].now ? take.id : undefined);

/** What is known of a book by having it open, as the server tells it of the others. */
export const asVersion = (book: BookInfo): Version => ({
  id: book.id, by: book.owner, original: !book.of, mine: !book.guest, published: book.published !== null, stamp: 0, busy: false,
  chapters: Object.fromEntries(book.chapters.flatMap((c, n) => (c.scenes.length ? [[n, c.edition]] : []))),
  takes: Object.fromEntries(book.chapters.flatMap((c, n) => (c.takes.length > 1 ? [[n, { now: c.take, all: c.takes }]] : []))),
});

/** The versions, with what is newer in a book that is open. */
export function refresh(versions: readonly Version[] | undefined, book: BookInfo | null | undefined): Version[] {
  if (!book) return [...(versions ?? [])];
  const now = asVersion(book);
  if (!versions?.some(v => v.id === now.id)) return [...(versions ?? []), now];
  return versions.map(v => (v.id === now.id ? { ...v, chapters: now.chapters, takes: now.takes } : v));
}

/** The public book that something belongs to. */
export const sourceOf = (book: Pick<BookInfo, 'id' | 'of'>): string => book.of?.id ?? book.id;

export const nameOf = ({ by, mine, original, published }: Version): string => (mine ? `La tuya${published || original ? '' : ' (oculta)'}` : by ? `La de ${by}` : original ? 'La original' : 'Otra');

const LEVELS: Record<Effort, string> = { low: 'esfuerzo bajo', medium: 'esfuerzo medio', high: 'esfuerzo alto' };

/** Which model directed it, without the company that made it, or whether someone did it. Of the oldest ones nothing is known. */
export const madeBy = ({ at, by, effort, hand }: Pick<Take, 'at' | 'by' | 'effort' | 'hand'>): string =>
  (by ? [by.split('/').at(-1), effort && LEVELS[effort], hand && 'retocada a mano'].filter(Boolean).join(', ') : hand ? 'a mano' : at ? 'sin IA' : '');

/** For whoever has nobody else to tell it apart from. */
export function takeLabel(take: Pick<Take, 'id' | 'at' | 'by' | 'effort' | 'hand'>, first = 'Versión'): string {
  const how = madeBy(take);
  return `${first} ${take.id}${how && `: ${how}`}`;
}

/** `alone`: there is nobody else to tell it apart from. */
export function labelOf({ version, take }: Option, alone = false): string {
  return take ? takeLabel(take, alone ? undefined : `${nameOf(version)}, versión`) : nameOf(version);
}

/** Where a line of the text is said. The text is the same in every version, however it is directed. */
export function locate(scenes: readonly Scene[], line: number): { scene: number; beat: number } {
  let found = { scene: 0, beat: 0 };
  scenes.forEach(({ beats }, scene) => beats.forEach((beat, i) => { if (beat.line <= line) found = { scene, beat: i }; }));
  return found;
}
