/** Puts the sample story in the library, already directed: something to watch before choosing any AI. */
import { readFile } from 'node:fs/promises';
import { ArtPlan, BuildDesign, CharacterDesign, LocationDesign, toScenes, type BookInfo } from '@nv/core';
import { adopt, emptyBible } from '../direct/bible.ts';
import type { Library } from '../library.ts';
import type { Producer } from '../producer.ts';
import { readScript } from './script.ts';
import { AUTHOR, CHAPTERS, DESIGN, TITLE } from './story.ts';

export async function addDemo(library: Library, owner: string | null = null): Promise<BookInfo> {
  const chapters = CHAPTERS.map(({ title, scenes }) => ({ title, ...readScript(scenes) }));
  const book = await library.addLines({ title: TITLE, author: AUTHOR, language: 'es', chapters, index: 'contents' }, 'demo', undefined, owner);
  const bible = { ...emptyBible(), logline: DESIGN.logline, genre: DESIGN.genre, era: DESIGN.era, arts: ArtPlan.parse(DESIGN.arts) };
  adopt(bible, {
    newCharacters: DESIGN.characters.map(character => CharacterDesign.parse(character)),
    newPlaces: DESIGN.places.map(place => LocationDesign.parse(place)),
    newBuilds: DESIGN.builds.map(build => BuildDesign.parse(build)),
  });
  book.bible = bible;
  // Painted by the stage itself. It is here so that there is something to look at from the first second.
  await library.setCover(book, 'stage', 'image/webp', await readFile(new URL('./cover.webp', import.meta.url)));
  for (const [chapter, { lines, notes, arts }] of chapters.entries()) {
    const scenes = toScenes(lines, notes, bible, { chapter, firstIndex: 0, start: 0, end: lines.length });
    scenes.forEach((scene, i) => {
      if (arts[i]) scene.art = arts[i];
    });
    await library.saveScenes(book, chapter, scenes);
    book.chapters[chapter].status = 'ready';
  }
  return book;
}

/** Finds the sample story of someone, or brings it back, and gives it a voice. */
export async function openDemo(library: Library, producer: Producer, owner: string | null = null, owns = (whose: string | null): boolean => whose === owner): Promise<BookInfo> {
  const book = library.all().find(b => b.format === 'demo' && !b.of && owns(b.owner)) ?? (await addDemo(library, owner));
  void (async () => {
    for (const chapter of book.chapters.keys()) await producer.voice(book, chapter);
  })();
  return book;
}
