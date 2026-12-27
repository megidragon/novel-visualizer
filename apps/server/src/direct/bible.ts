/** Grows the visual bible of a book without ever changing how something already looks. */
import {
  CULTURE_STYLE, findCharacter, guessWorld, improviseCharacter, improvisePlace, parseParts, plain, rng, slugify, type Bible, type BookSurvey, type ChapterDirection, type CultureId, type Line,
  type SpeciesId,
} from '@nv/core';

/** The species that wear clothes. */
const DRESSED: readonly SpeciesId[] = ['human', 'robot', 'golem', 'skeleton', 'ghost'];

export const emptyBible = (): Bible => ({
  logline: '', genre: '', era: '', arts: { now: 'watercolor', memory: 'pencil', dream: 'papercut', tale: 'shadow', why: '' }, characters: [], places: [], builds: [],
});

function unique(id: string, taken: { id: string }[]): string {
  const base = id || 'x';
  let candidate = base;
  for (let n = 2; taken.some(t => t.id === candidate); n++) candidate = `${base}-${n}`;
  return candidate;
}

/** The culture most of the book happens in, for whatever has to be improvised. */
export function mainCulture(bible: Bible, sample = ''): CultureId {
  const votes = new Map<CultureId, number>();
  for (const place of bible.places) votes.set(place.culture, (votes.get(place.culture) ?? 0) + 1);
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : guessWorld(sample).culture;
}

export function adopt(bible: Bible, news: Pick<ChapterDirection, 'newCharacters' | 'newPlaces' | 'newBuilds'>): void {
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
    if (known) {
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

const NOBODY = new Set(['narrator', 'narrador', 'narradora', 'unknown', 'desconocido', 'none', 'nadie', 'nobody', 'everyone', 'todos', 'all', 'null', 'n-a', 'na', 'camera', 'reader', 'lector']);

/** Models sometimes mention people and places they forgot to describe. They get a look anyway. */
export function fillGaps(bible: Bible, direction: ChapterDirection, lines: readonly Line[], spanish: boolean): void {
  const culture = mainCulture(bible, lines.map(l => l.text).join(' '));
  for (const scene of direction.scenes) {
    for (const reference of [...scene.cast.map(c => c.who), ...scene.voices.map(v => v.who)]) {
      if (!reference || NOBODY.has(reference) || findCharacter(bible, reference)) continue;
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
