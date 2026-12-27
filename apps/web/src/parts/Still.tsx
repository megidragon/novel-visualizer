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
  className?: string;
  eager?: boolean;
}

export function Still({ bible, scene, beat = 0, art, width, height, alt = '', className = '', eager = false }: StillProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [near, setNear] = useState(eager);

  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && setNear(true), { rootMargin: '240px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    const abort = new AbortController();
    // The old picture stays until the new one is dry.
    void easel.picture({ bible, scene, beat, art, width, height }, abort.signal).then(found => !abort.signal.aborted && setUrl(found));
    return () => abort.abort();
  }, [near, bible, scene, beat, art, width, height]);

  return (
    <div ref={ref} className={`still ${url ? 'still-ready' : ''} ${className}`} style={{ '--still': SKINS[art].paper, aspectRatio: `${width} / ${height}` } as CSSProperties} title={alt ? undefined : ARTS[art].label}>
      {url && <img src={url} alt={alt} width={width} height={height} draggable={false} />}
    </div>
  );
}
