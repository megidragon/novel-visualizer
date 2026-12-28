/** A picture painted by the stage, asked for only when it is about to be seen. */
import { ARTS, type ArtId, type Bible, type Scene } from '@nv/core';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SKINS } from '../look/skins.ts';
import { easel } from '../theatre.ts';

export interface StillProps {
  bible: Bible;
  scene: Scene;
  beat?: number;
  art: ArtId;
  width: number;
  height: number;
  alt?: string;
  /** What is read when pointing at it: the style it is drawn in, unless it says something else or nothing (null). */
  title?: string | null;
  className?: string;
  eager?: boolean;
  /** Other pictures come first. */
  late?: boolean;
}

export function Still({ bible, scene, beat = 0, art, width, height, alt = '', title = alt ? null : ARTS[art].label, className = '', eager = false, late = false }: StillProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  // What has been seen before does not need to appear little by little.
  const [seen] = useState(() => easel.glance({ bible, scene, beat, art, width, height })), [url, setUrl] = useState(seen);
  const [near, setNear] = useState(eager);

  // What nobody is looking at does not have to be up to date.
  useEffect(() => {
    const element = ref.current;
    if (eager || !element) return;
    const observer = new IntersectionObserver(entries => setNear(entries[entries.length - 1].isIntersecting), { rootMargin: '240px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [eager]);

  useEffect(() => {
    if (!near) return;
    const abort = new AbortController();
    // The old picture stays until the new one is dry.
    void easel.picture({ bible, scene, beat, art, width, height }, abort.signal, late).then(found => !abort.signal.aborted && setUrl(found));
    return () => abort.abort();
  }, [near, late, bible, scene, beat, art, width, height]);

  return (
    <div ref={ref} className={`still ${url ? 'still-ready' : ''} ${seen ? 'still-seen' : ''} ${className}`} style={{ '--still': SKINS[art].paper, aspectRatio: `${width} / ${height}` } as CSSProperties} title={title ?? undefined}>
      {url && <img src={url} alt={alt} width={width} height={height} draggable={false} />}
    </div>
  );
}
