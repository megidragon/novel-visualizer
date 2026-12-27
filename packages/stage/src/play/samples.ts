/** Scenes with nothing but one character or one place, to look at them. They weigh nothing: no 3D code in here. */
import type { Beat, CharacterDesign, FxId, LocationDesign, PoseId, Scene } from '@nv/core';

/** A neutral place to look at one character. */
export const STUDIO = '~studio';

const GLOOMY = new Set<PoseId>(['lie', 'wounded', 'weep', 'meditate']);

type Moment = Partial<Pick<Scene, 'time' | 'mood' | 'weather' | 'place' | 'register' | 'art'>>;

export function portrait(design: CharacterDesign, options: Moment & { shot?: Beat['shot']; pose?: PoseId; feel?: Scene['cast'][number]['feel']; fx?: FxId } = {}): Scene {
  const { pose = 'stand', shot = 'medium', feel = 'neutral', fx, ...moment } = options;
  return {
    id: `portrait-${design.id}-${shot}-${pose}`, chapter: 0, index: 0, title: design.name, place: STUDIO, time: 'morning', weather: [], mood: GLOOMY.has(pose) ? 'melancholic' : 'serene', register: 'now',
    cast: [{ who: design.id, at: 'center', pose, feel, held: design.held }], props: [],
    beats: [{ line: 0, kind: 'n', text: '', shot, on: design.id, move: 'static', acts: [], ...(fx ? { fx: { kind: fx, on: design.id } } : {}) }],
    ...moment,
  };
}

export function view(place: LocationDesign, options: Moment & { shot?: Beat['shot'] } = {}): Scene {
  const { shot = 'establishing', ...moment } = options;
  return {
    id: `view-${place.id}-${shot}`, chapter: 0, index: 0, title: place.name, place: place.id, time: 'afternoon', weather: [], mood: 'serene', register: 'now', cast: [], props: [],
    beats: [{ line: 0, kind: 'n', text: '', shot, move: 'static', acts: [] }],
    ...moment,
  };
}
