/** Where the chapter is: one segment per scene, as long as it lasts. */
import { timeline, type Scene } from '@nv/core';
import { useMemo, type ReactNode } from 'react';

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

interface TrackProps {
  scenes: readonly Scene[];
  at: { scene: number; beat: number };
  /** There are scenes that have not arrived yet. */
  more?: boolean;
  onGo: (scene: number, beat: number) => void;
}

export function Track({ scenes, at, more = false, onGo }: TrackProps): ReactNode {
  const lines = useMemo(() => scenes.map(scene => timeline(scene)), [scenes]);
  const total = lines.reduce((sum, l) => sum + l.duration, 0), before = lines.slice(0, at.scene).reduce((sum, l) => sum + l.duration, 0) + (lines[at.scene]?.cues[at.beat]?.start ?? 0);
  return (
    <div className="track">
      <div className="track-line">
        {scenes.map((scene, i) => {
          const { cues, duration } = lines[i], done = i < at.scene ? 1 : i > at.scene ? 0 : (cues[at.beat]?.start ?? 0) / duration;
          return (
            <button
              key={scene.id} type="button" style={{ flexGrow: duration }} className={i === at.scene ? 'on' : ''} title={scene.title} aria-label={`Escena ${i + 1}: ${scene.title}`} aria-current={i === at.scene}
              onClick={e => {
                const box = e.currentTarget.getBoundingClientRect(), t = e.detail ? ((e.clientX - box.left) / box.width) * duration : 0;
                onGo(i, Math.max(0, cues.findLastIndex(cue => cue.start <= t)));
              }}
            >
              <i style={{ transform: `scaleX(${done})` }} />
            </button>
          );
        })}
        {more && <span className="track-more" title="Se están dirigiendo más escenas" />}
      </div>
      <span className="track-time">{clock(before)} / {clock(total)}{more ? '…' : ''}</span>
    </div>
  );
}
