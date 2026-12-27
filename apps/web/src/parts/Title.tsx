/** A title that shrinks until its longest word fits: a word cut in two spoils it. */
import { createElement, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/** Any smaller and it would be hard to read: from here on a very long word may be cut. */
const SMALLEST = 0.45;

interface TitleProps {
  text: string;
  as?: 'h1' | 'h2' | 'b';
  style?: CSSProperties;
  /** What to draw, when it is more than the text. */
  children?: ReactNode;
}

export function Title({ text, as = 'h1', style, children = text }: TitleProps): ReactNode {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const title = ref.current;
    if (!title) return;
    let width = 0, height = 0;
    const fit = (): void => {
      title.style.removeProperty('--fit');
      // First the room there is, and then its words whole: they could push the walls.
      const room = title.clientWidth;
      title.style.overflowWrap = 'normal';
      const over = title.scrollWidth / Math.max(1, room);
      title.style.overflowWrap = '';
      if (over > 1) title.style.setProperty('--fit', Math.max(SMALLEST, 0.985 / over).toFixed(3));
      width = title.clientWidth;
      height = title.clientHeight;
    };
    fit();
    const observer = new ResizeObserver(() => {
      if (title.clientWidth !== width || title.clientHeight !== height) fit();
    });
    observer.observe(title);
    // Until the typeface arrives the letters have the width of another one.
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [text, as, style?.fontFamily]);
  return createElement(as, { ref, style }, children);
}
