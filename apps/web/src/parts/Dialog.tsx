import { useEffect, useRef, type ReactNode } from 'react';

/** A window over the page. Escape and a click outside close it. */
export function Dialog({ title, className = 'dialog', children, onClose }: { title: string; className?: string; children: ReactNode; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className={className} aria-label={title} onClose={onClose} onPointerDown={e => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
