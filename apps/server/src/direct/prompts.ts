/**
 * What the model is told.
 *
 * The instructions are identical for every chapter of every book, so providers
 * can cache them; everything that changes goes in the prompt.
 */
import {
  ACCESSORIES, AGES, ARTS, BACKDROPS, BEARDS, BLUEPRINT_GUIDE, BookContents, BUILDS, BookSurvey, ChapterDirection, CULTURES, describeCatalog, EMOTIONS, FIGURES, FLORA, FX, HAIRS,
  HEADWEARS, HELD, LANDFORMS, LAYOUTS, MARKS, MOODS, MOVES, OUTFITS, plain, POSES, PROPS, REGISTERS, ROOMS, SHOTS, SPECIES, STRUCTURES, SURFACES, TIMES, TRAITS, WATERS, WEATHERS,
  type ArtId, type ArtPlan, type Bible, type CharacterDesign, type Entry, type Line, type LocationDesign, type Scene,
} from '@nv/core';

type Lists = [name: string, catalog: Record<string, Entry>][];

const STYLES: Lists = [['art', ARTS]];
const PEOPLE: Lists = [
  ['species', SPECIES], ['figure', FIGURES], ['age', AGES], ['build', BUILDS], ['hair', HAIRS], ['beard', BEARDS], ['outfit', OUTFITS], ['headwear', HEADWEARS],
  ['accessory', ACCESSORIES], ['trait', TRAITS], ['held', HELD],
];
const WORLD: Lists = [
  ['room', ROOMS], ['land', LANDFORMS], ['ground', SURFACES], ['water', WATERS], ['backdrop', BACKDROPS], ['flora', FLORA], ['culture', CULTURES],
  ['layout', LAYOUTS], ['structure', STRUCTURES], ['prop', PROPS],
];
const ACTION: Lists = [
  ['time', TIMES], ['weather', WEATHERS], ['mood', MOODS], ['mark', MARKS], ['pose', POSES], ['emotion', EMOTIONS], ['shot', SHOTS], ['move', MOVES], ['fx', FX],
];

const vocabulary = (lists: Lists, small: boolean): string => lists.map(([name, catalog]) => describeCatalog(name, catalog, !small)).join('\n');

const DESIGN_PEOPLE = `Every character must be recognisable from far away: give each one a different silhouette (build, height, hair, headwear, outfit) and a different main colour. What the text says always wins; where it says nothing, invent something that suits them. Do not dress everyone alike, and do not give everyone the same skin and hair. Animals and monsters have no use for hair or outfit; they can wear headwear, a cape, a scarf, a necklace, glasses, goggles or a satchel, but only if the story dresses them or it suits a tale. "name" is what the book calls them most often; every other name, title or nickname goes in "aliases".`;

const DESIGN_PLACES = `Every place needs its own silhouette, light and colours: vary land, backdrop, culture, flora, structures and colours so that no two places could be confused. Choose props that tell what happens there.`;

export const surveySystem = (small: boolean): string => `You are the art director of an animated book. A procedural 3D engine performs a novel line by line while a voice reads it. The engine has no pictures: everything it shows is built from the vocabulary below, so your job is to choose well. You will read a sample of the book and decide how it looks from the first page to the last.

# Style
Each art style is a complete visual language, not a filter. Choose "now" for what this particular book is: its tone, its narrator, its humour or its cruelty, and only then its setting and its tradition. The genre does not decide it: two novels about cultivation, or two gothic tales, should not look alike. Prefer the style that gives this book a face of its own over the safe choice. "memory", "dream" and "tale" must look clearly different from "now" and from each other, because the change of style is what tells the reader that reality has changed.

# Characters
List the people and creatures that matter, main ones first. ${DESIGN_PEOPLE}

# Places
List the places where the story will spend its time. ${DESIGN_PLACES}

# Builds
If the book has a memorable object or landmark that the prop list lacks, sculpt it (3 at most) and use its id in the props of a place.
${BLUEPRINT_GUIDE}

# Vocabulary
Use only these ids. Text in brackets explains the id before it.
${vocabulary([...STYLES, ...PEOPLE, ...WORLD], small)}

# Answer
One JSON object and nothing else, with exactly these fields:
${BookSurvey.doc()}`;

export const chapterSystem = (small: boolean): string => `You are the director of an animated book. A procedural 3D engine performs a novel line by line while a voice reads it. You receive a numbered stretch of the book and answer with its direction: where each scene happens, who is there, who speaks, how they act and what the camera does. You never write or change the text; you refer to its lines by number.

Kinds of line: N narration, D dialogue, T thought, --- a break printed in the book. A + means that the line goes on in the same paragraph as the one before: a D+ after a short N+ is nearly always the same voice, and a D without + is nearly always somebody else.

# Voices
Listen to the conversation before you stage it, and say who speaks each D line and who thinks each T line, one by one and without leaving any out, also when the narrator interrupts a speech and it goes on two lines later. A name said in a line is usually the one spoken to, not the one who speaks. Whatever speaks without a body, such as a system or a voice in the head, is somebody too: species wisp. An N line between brackets may be the message of a system, and then it is that voice who says it: give it one like a D line.

# Scenes
Start a new scene when the place, the time or the layer of reality changes, typically every 15 to 60 lines. The first scene starts at the first line. If the stretch continues the previous scene, use the same place, time and register.
Coming back is a change too: when a memory, a dream or a legend ends, or the story returns to a place it had left, write another scene for what happens on the return, with its own cast and cues. A scene holds only what happens between its first line and the next scene.
- place: an id from the list you are given, but only if it is really that place. A memory, a dream, a legend, another building, another room, or the roof and the garden of the same house are somewhere else: add them in newPlaces, looking the way the text says.
- time, weather and mood: what the text says or implies. Let them move with the story.
- register: "now" for the present of the story; "memory" for flashbacks; "dream" for dreams, visions and inner worlds; "tale" for a story told inside the story. Each one is drawn in another art style, so use them only when the text really leaves the present.
- cast: who is physically there, where they stand and how they are before the first line happens: whoever will rise, kneel or draw a weapon in the scene has not done it yet. In a story told in the first person, whoever tells it is one of them. Marks are as seen by the camera. Whoever arrives later starts "offstage": an act that gives them a mark brings them in, and an act with the mark "offstage" takes someone out.
- props: what these lines mention and the place lacks, such as the throne someone sits on, the chest they open or the screen they look at. When many people watch, wait, work or march, add the prop crowd or troops, and keep the cast for those who say or do something of their own.

# Cues
A line takes from three to twelve seconds to read, and all that time the reader is looking at your stage: when nothing moves, it looks frozen. Go through the lines one by one, imagine actors performing them, and write a cue at every line where something can change: two of every three lines, more in the action, and never three in a row without one.
- acts: what people do. Follow the verbs of the text: whoever gets up, turns, laughs, lowers their head, draws a sword, opens a letter or puts down a cup gets an act at that very line, with the new pose, feeling, mark or thing in hand. When the text describes, explains or remembers, show it in whoever lives it: they think, search, come closer, sit down, take what is mentioned, lose heart. In a conversation, whoever speaks changes with what they say and whoever listens reacts. Use the whole range of poses and feelings.
- An act only says what is different from before. Repeating the pose or the feeling that someone already has shows nothing.
- shot and on: only when you want a particular image. "on" is the id of somebody or something that is in the scene. The engine covers ordinary talk by itself. Look for variety: the detail of a letter, a low angle of whoever dominates, a wide shot of someone alone.
- fx: only for what the text shows, such as magic, blows, fire, light, smoke or thunder.

# New people and places
Add to newCharacters whoever speaks or acts here and is not listed yet, also those without a name. Somebody whose face is covered, or who does not say who they are, is a new character with a look of their own until the text reveals them: do not take them for somebody you know. The same person in another life, in another body or many years before is a new character too, with the age, the looks and the clothes of then, and it is they who are in the cast of that scene. ${DESIGN_PEOPLE}
Add to newPlaces the places that are not listed yet. ${DESIGN_PLACES} Do not redefine what is already listed.
${small ? '' : `Add to newBuilds an object only when it matters and the prop list has nothing like it.\n${BLUEPRINT_GUIDE}\n`}
# Vocabulary
Use only these ids. Text in brackets explains the id before it.
${vocabulary([...PEOPLE, ...WORLD, ...ACTION], small)}

# Answer
One JSON object and nothing else, with exactly these fields:
${ChapterDirection.doc()}`;

export const contentsSystem = `You make the table of contents of a novel whose file has none, or has a wrong one. You receive an outline of the book: some of its lines, in order, each with its number. You answer with the rows where chapters start. You never write or change the text.

# Rows
Each row is: number, mark, text, and in brackets how many words there are until the next row.
#1 #2 #3… a title according to the format of the file, 1 being the largest. The file may be wrong in both directions.
? a short line on its own, which may be a title or just a short line.
* the first line after a break printed in the book.
. the beginning of an ordinary paragraph, only there so that you can follow the story.

# Chapters
- Chapters are what the author calls chapters, whatever their name: numbers, titles, prologue, interludes, epilogue. Find how this book announces them and apply the same criterion from beginning to end. Do not skip any.
- A title often takes two rows ("Chapter 3", then "The well"). That is one chapter: the number of the first row, and both texts in "title".
- A row that only announces a part or a book ("Part two") followed by the first chapter of that part: one entry with the number of that row and the title "Part two · Chapter 5".
- Sections inside a chapter, dates, signs, letters and short lines of the story are not chapters.
- Near the beginning or the end there may be a printed contents page: many titles with hardly any words between them. Those rows are not chapters. The real ones come where the text is.
- Add one entry with "story": false where something that is not the story begins: cover, legal text, printed contents, dedication, acknowledgements, notes about the author, advertising. It is left out up to the next entry. Prologues, epilogues and author's notes that belong to the fiction are story.
- Use only numbers that appear at the beginning of a row.
- If the book announces no chapters at all, start one where the story clearly changes time, place or point of view, about every 2000 to 5000 words, and give each a short title without spoilers, in the language of the book.

# Answer
One JSON object and nothing else, with exactly these fields:
${BookContents.doc()}`;

export interface BookCard {
  title: string;
  author: string;
  language: string;
}

const LANGUAGES: Record<string, string> = { es: 'Spanish', en: 'English', fr: 'French', pt: 'Portuguese', it: 'Italian', de: 'German', ca: 'Catalan' };
export const languageName = (code: string): string => LANGUAGES[code.slice(0, 2)] ?? code;

/** `shelf` is how the other books of whoever asks are drawn. */
export function surveyPrompt(book: BookCard, sample: string, chapters: readonly string[], names: readonly string[], shelf: readonly ArtId[] = []): string {
  return [
    `BOOK: ${book.title}${book.author ? `, by ${book.author}` : ''}. Language: ${languageName(book.language)}.`,
    `CHAPTERS (${chapters.length}): ${chapters.slice(0, 40).join(' | ')}${chapters.length > 40 ? ' | …' : ''}`,
    names.length ? `NAMES THAT APPEAR MOST: ${names.join(', ')}` : '',
    shelf.length ? `ON THE SAME SHELF there are already books drawn in: ${[...new Set(shelf)].join(', ')}. If another style suits this one as well, choose that one for "now".` : '',
    `SAMPLE\n${sample}`,
    'Now decide how this book looks. Answer with the JSON object only.',
  ].filter(Boolean).join('\n\n');
}

export interface OutlineStretch {
  book: BookCard;
  /** The chapters that were found without a model. */
  known: readonly string[];
  rows: readonly string[];
  part: number;
  parts: number;
  /** The last entries of the stretch before. */
  found: BookContents['chapters'];
}

export function contentsPrompt({ book, known, rows, part, parts, found }: OutlineStretch): string {
  return [
    `BOOK: ${book.title}${book.author ? `, by ${book.author}` : ''}. Language: ${languageName(book.language)}.`,
    `FOUND WITHOUT YOU (${known.length}, probably wrong or incomplete): ${known.slice(0, 40).join(' | ')}${known.length > 40 ? ' | …' : ''}`,
    found.length ? `YOUR LAST ENTRIES, from the part before this one:\n${found.map(c => `${c.line} ${c.story ? c.title : `(not story) ${c.title}`}`).join('\n')}` : '',
    `OUTLINE${parts > 1 ? `, part ${part} of ${parts}. Answer only with what starts here; if nothing does, with an empty list` : ''}\n${rows.join('\n')}`,
    'Now list where the chapters start. Answer with the JSON object only.',
  ].filter(Boolean).join('\n\n');
}

const person = (c: CharacterDesign): string => {
  const names = c.aliases.length ? `${c.name} (${c.aliases.join(', ')})` : c.name;
  const looks = [c.species === 'human' ? '' : c.species, c.figure === 'neutral' ? '' : c.figure, c.age].filter(Boolean).join(' ');
  return `${c.id}: ${names}; ${looks}${c.role ? `; ${c.role}` : ''}`;
};

const location = (p: LocationDesign): string => `${p.id}: ${p.name}; ${p.inside ? p.room : `${p.land}, ${p.culture}`}`;

/** Long books collect hundreds of people. The model gets the ones this stretch can involve and just the names of the rest. */
function relevant(bible: Bible, text: string, previous: Scene | null): { people: CharacterDesign[]; others: CharacterDesign[]; places: LocationDesign[]; elsewhere: LocationDesign[] } {
  const flat = ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const named = (names: string[]): boolean => names.some(name => plain(name).split(/[^\p{L}\p{N}]+/u).some(word => word.length > 2 && flat.includes(` ${word} `)));
  const present = new Set(previous?.cast.map(c => c.who));
  const people = bible.characters.filter((c, i) => i < 8 || present.has(c.id) || named([c.name, ...c.aliases]));
  const places = bible.places.filter((p, i) => i < 6 || i >= bible.places.length - 8 || p.id === previous?.place || named([p.name]));
  return {
    people, places,
    others: bible.characters.filter(c => !people.includes(c)).slice(-120),
    elsewhere: bible.places.filter(p => !places.includes(p)).slice(-60),
  };
}

const planLine = (plan: ArtPlan): string => (Object.keys(REGISTERS) as (keyof typeof REGISTERS)[]).map(register => `${register} = ${plan[register]}`).join(', ');

export interface Stretch {
  book: BookCard;
  chapterTitle: string;
  part: number;
  parts: number;
  lines: readonly Line[];
  start: number;
  end: number;
  bible: Bible;
  previous: Scene | null;
  /** It goes first because it is the same for every stretch of the chapter. */
  story?: string;
}

export function chapterPrompt(stretch: Stretch): string {
  const { book, bible, lines, start, end, previous } = stretch;
  const text = lines.slice(start, end);
  const { people, others, places, elsewhere } = relevant(bible, text.map(l => l.text).join(' '), previous);
  const numbered = text.map((line, i) => (line.kind === 'b' ? `${start + i} ---` : `${start + i} ${line.kind.toUpperCase()}${line.same ? '+' : ''} ${line.text}`)).join('\n');
  return [
    stretch.story ?? '',
    `BOOK: ${book.title}${book.author ? `, by ${book.author}` : ''}. Language: ${languageName(book.language)}.${bible.logline ? ` ${bible.logline}` : ''}`,
    `ART: ${planLine(bible.arts)}`,
    `CHARACTERS\n${people.map(person).join('\n') || 'none yet'}${others.length ? `\nalso known: ${others.map(c => c.id).join(', ')}` : ''}`,
    `PLACES\n${places.map(location).join('\n') || 'none yet'}${elsewhere.length ? `\nalso known: ${elsewhere.map(p => p.id).join(', ')}` : ''}`,
    bible.builds.length ? `CUSTOM PROPS\n${bible.builds.slice(-20).map(b => `${b.id}: ${b.name}`).join('\n')}` : '',
    previous ? `PREVIOUS SCENE: ${previous.title}; place ${previous.place}; ${previous.time}; ${previous.register}; cast ${previous.cast.map(c => c.who).join(', ') || 'nobody'}` : '',
    `CHAPTER: ${stretch.chapterTitle}${stretch.parts > 1 ? ` (part ${stretch.part} of ${stretch.parts})` : ''}, lines ${start} to ${end - 1}`,
    `TEXT\n${numbered}`,
    'Direct these lines. Answer with the JSON object only.',
  ].filter(Boolean).join('\n\n');
}
