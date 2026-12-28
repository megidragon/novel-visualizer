/** The cover of a book: its own, a picture from its stage, or good typography. */
import { hash, ids, ARTS, type BookSummary } from '@nv/core';
import type { CSSProperties, ReactNode } from 'react';
import { coverUrl } from '../api.ts';
import { SKINS } from '../look/skins.ts';
import { Title } from './Title.tsx';

/** `src`: a picture that is not saved yet. */
export function Cover({ book, src, className = '' }: { book: Pick<BookSummary, 'id' | 'title' | 'author' | 'cover' | 'art'>; src?: string; className?: string }): ReactNode {
  const url = src ?? coverUrl(book), arts = ids(ARTS), skin = SKINS[book.art ?? arts[hash(book.id) % arts.length]], written = !url || (!src && book.cover?.from === 'stage');
  return (
    <span
      className={`cover ${!url ? 'cover-type' : written ? 'cover-stage' : 'cover-picture'} ${className}`}
      style={{ '--paper': skin.paper, '--ink': skin.ink, '--accent': skin.accent, '--cover-size': `${Math.max(0.5, Math.min(1.35, 26 / Math.max(14, book.title.length))) * (skin.title.size ?? 1)}` } as CSSProperties}
    >
      {url && <img src={url} alt="" loading="lazy" draggable={false} />}
      {written && (
        <span className="cover-text">
          <Title as="b" text={book.title} style={{ fontFamily: skin.title.family, fontWeight: skin.title.weight, fontStyle: skin.title.italic ? 'italic' : undefined, textTransform: skin.title.caps ? 'uppercase' : undefined, letterSpacing: skin.title.tracking }} />
          {book.author && <i>{book.author}</i>}
        </span>
      )}
    </span>
  );
}
