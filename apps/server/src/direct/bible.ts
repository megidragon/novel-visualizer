/** Grows the visual bible of a book without ever changing how something already looks. */
import {
  CULTURE_STYLE, findCharacter, improviseCharacter, improvisePlace, mainCulture, parseParts, plain, rightHeights, rng, slugify, type Bible, type BookSurvey, type ChapterDirection, type Line, type SpeciesId,
} from '@nv/core';

/** The species that wear clothes. */
const DRESSED: readonly SpeciesId[] = ['human', 'robot', 'golem', 'skeleton', 'ghost'];

export const emptyBible = (): Bible => ({
  logline: '', genre: '', era: '', arts: { now: 'watercolor', memory: 'pencil', dream: 'papercut', tale: 'shadow', why: '' }, characters: [], places: [], builds: [],
});

export function unique(id: string, taken: readonly { id: string }[]): string {
  const base = id || 'x';
  let candidate = base;
  for (let n = 2; taken.some(t => t.id === candidate); n++) candidate = `${base}-${n}`;
  return candidate;
}

/**
 * The man someone was in another life, or the girl she used to be, answers to a name that is already taken as an alias.
 * It is a person of its own if they appear only outside the present of the story, and never next to the one that has the name.
 */
function anotherLife(id: string, known: string, scenes: ChapterDirection['scenes']): boolean {
  const own = scenes.filter(s => [...s.cast, ...s.voices].some(c => c.who === id));
  return own.length > 0 && own.every(s => s.register !== 'now' && !s.cast.some(c => c.who === known));
}

export function adopt(bible: Bible, news: Pick<ChapterDirection, 'newCharacters' | 'newPlaces' | 'newBuilds'> & Partial<Pick<ChapterDirection, 'scenes'>>): void {
  rightHeights(news.newCharacters);
  for (const build of news.newBuilds) {
    // A sculpture nobody can parse would leave a hole in the scene.
    if (!build.name || !parseParts(build.parts).length) continue;
    const id = build.id || slugify(build.name);
    if (!bible.builds.some(b => b.id === id)) bible.builds.push({ ...build, id });
  }
  for (const character of news.newCharacters) {
    if (!character.name && !character.id) continue;
    const name = character.name || character.id;
    const known = bible.characters.find(c => c.id === character.id || [c.name, ...c.aliases].some(n => plain(n) === plain(name)));
    if (known && character.id && known.id !== character.id && plain(known.name) !== plain(name) && anotherLife(character.id, known.id, news.scenes ?? [])) {
      known.aliases = known.aliases.filter(alias => plain(alias) !== plain(name));
    } else if (known) {
      // The same person under another name: remember the name, keep the looks.
      for (const alias of [name, ...character.aliases]) {
        if (known.aliases.length < 8 && ![known.name, ...known.aliases].some(n => plain(n) === plain(alias))) known.aliases.push(alias);
      }
      continue;
    }
    // Beasts without colours wear their own fur; whoever wears clothes gets some that the others do not have.
    if (!character.colors.length && DRESSED.includes(character.species)) character.colors = rng(name).shuffle(CULTURE_STYLE[mainCulture(bible)].dyes).slice(0, 3);
    bible.characters.push({ ...character, name, id: unique(character.id || slugify(name), bible.characters) });
  }
  for (const place of news.newPlaces) {
    if (!place.name && !place.id) continue;
    const id = place.id || slugify(place.name);
    if (bible.places.some(p => p.id === id || (place.name && plain(p.name) === plain(place.name)))) continue;
    bible.places.push({ ...place, name: place.name || id, id });
  }
}

export function fromSurvey(survey: BookSurvey): Bible {
  const bible: Bible = { ...emptyBible(), logline: survey.logline, genre: survey.genre, era: survey.era, arts: survey.arts };
  adopt(bible, { newCharacters: survey.characters, newPlaces: survey.places, newBuilds: survey.builds });
  return bible;
}

/** What has been found about a book that someone began to direct in the meantime: what they use stays as it is. */
export function enrich(bible: Bible, found: Bible): Bible {
  adopt(bible, { newCharacters: found.characters, newPlaces: found.places, newBuilds: found.builds });
  for (const key of ['logline', 'genre', 'era'] as const) bible[key] ||= found[key];
  return bible;
}

const NOBODY = new Set(['narrator', 'narrador', 'narradora', 'unknown', 'desconocido', 'none', 'nadie', 'nobody', 'everyone', 'todos', 'all', 'null', 'n-a', 'na', 'camera', 'reader', 'lector']);

/** The letters of a name and nothing else. */
const letters = (name: string): string => plain(name).replace(/[^\p{L}\p{N}]+/gu, '');

/** One letter more, one less or one changed. */
function slip(a: string, b: string): boolean {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (a === b || short.length < 4 || long.length - short.length > 1) return false;
  let head = 0, tail = 0;
  while (head < short.length && short[head] === long[head]) head++;
  while (tail < short.length - head && short.at(-1 - tail) === long.at(-1 - tail)) tail++;
  return long.length - head - tail === 1;
}

/** Models sometimes mention people and places they forgot to describe. They get a look anyway. */
export function fillGaps(bible: Bible, direction: ChapterDirection, lines: readonly Line[], spanish: boolean): void {
  const text = lines.map(l => l.text).join(' '), culture = mainCulture(bible, text), said = letters(text);
  for (const scene of direction.scenes) {
    for (const reference of [...scene.cast.map(c => c.who), ...scene.voices.map(v => v.who)]) {
      if (!reference || NOBODY.has(reference) || findCharacter(bible, reference)) continue;
      // A name the chapter never says and that is one letter away from a known one is that one, badly spelt.
      const meant = said.includes(letters(reference)) ? undefined : bible.characters.find(c => [c.id, c.name].some(n => slip(letters(n), letters(reference))));
      if (meant) { meant.aliases.push(reference); continue; }
      const name = reference.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
      bible.characters.push({ ...improviseCharacter(name, culture), id: unique(reference, bible.characters) });
    }
  }
  direction.scenes.forEach((scene, i) => {
    if (bible.places.some(p => p.id === scene.place || slugify(p.name) === scene.place)) return;
    const until = direction.scenes[i + 1]?.from ?? lines.length;
    const place = improvisePlace(`${scene.place.replaceAll('-', ' ')} ${scene.title} ${lines.slice(Math.max(0, scene.from), until).map(l => l.text).join(' ')}`, culture, spanish);
    const known = bible.places.find(p => p.id === place.id);
    if (!known) bible.places.push(place);
    scene.place = place.id;
  });
}
