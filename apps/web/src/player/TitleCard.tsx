/** What a scene is called, written on it before anybody speaks. */
import type { CSSProperties, ReactNode } from 'react';
import { Panel } from '../look/Panel.tsx';
import type { Skin } from '../look/skins.ts';
import { Title } from '../parts/Title.tsx';

export function TitleCard({ skin, title, above, below }: { skin: Skin; title: string; above: string; below: string }): ReactNode {
  const box = skin.narration, bare = box.shape === 'none', [kind = '', color = ''] = box.letters?.split(' ') ?? [];
  return (
    <div className="title-card">
      <Panel box={box} seed={title} className={bare ? `letters-${kind}` : ''} style={{ color: box.color, '--letters': color } as CSSProperties}>
        {above && <small><span>{above}</span></small>}
        <Title as="h2" text={title}><span>{title}</span></Title>
        {below && <small><span>{below}</span></small>}
      </Panel>
    </div>
  );
}
