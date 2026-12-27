import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ARTS, MARKS, PROPS } from '@nv/core';
import { addDemo } from '../src/demo/index.ts';
import { readScript } from '../src/demo/script.ts';
import { CHAPTERS, DESIGN } from '../src/demo/story.ts';
import { Library } from '../src/library.ts';

test('the sample story is directed exactly as it was written', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nv-demo-'));
  try {
    const library = await Library.open(folder);
    const book = await addDemo(library);
    await library.settle();
    const bible = book.bible;
    assert.ok(bible);
    assert.ok(library.cover(book));
    // Whatever the reader of the script had to guess would be a typo.
    assert.deepEqual(bible.characters.map(c => c.id), DESIGN.characters.map(c => c.id));
    assert.deepEqual(bible.places.map(p => p.id), DESIGN.places.map(p => p.id));
    assert.deepEqual(bible.builds.map(b => b.parts.length), DESIGN.builds.map(b => b.parts.length));
    for (const [i, design] of DESIGN.characters.entries()) {
      for (const [key, value] of Object.entries(design)) {
        if (typeof value === 'string' && !/^#/.test(value) && key !== 'role') assert.equal(bible.characters[i][key as 'hair'], value, `${design.id}.${key}`);
      }
    }
    const known = new Set([...Object.keys(PROPS), ...bible.builds.map(b => b.id)]);
    for (const place of DESIGN.places) for (const prop of place.props) assert.ok(known.has(prop), `${place.id}: ${prop}`);

    const arts = new Set<string>();
    for (const [n, chapter] of CHAPTERS.entries()) {
      const { notes, lines } = readScript(chapter.scenes);
      const scenes = await library.scenes(book, n);
      assert.deepEqual(scenes.map(s => s.title), chapter.scenes.map(s => s.title));
      assert.equal(scenes.reduce((sum, s) => sum + s.beats.length, 0), lines.length);
      for (const [i, scene] of scenes.entries()) {
        const people = new Set(scene.cast.map(c => c.who));
        assert.equal(scene.place, chapter.scenes[i].place);
        assert.equal(scene.mood, chapter.scenes[i].mood, `${scene.title}: mood`);
        assert.equal(scene.time, chapter.scenes[i].time, `${scene.title}: time`);
        for (const cue of notes[i].cues) for (const act of cue.acts) assert.ok(people.has(act.who), `${scene.title}: ${act.who} is not there`);
        for (const actor of scene.cast) assert.ok(Object.hasOwn(MARKS, actor.at));
        arts.add(scene.art ?? bible.arts[scene.register]);
      }
    }
    assert.ok(arts.size >= 9, `${arts.size} of ${Object.keys(ARTS).length} styles`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
