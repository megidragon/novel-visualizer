/** What can be done with something, out of the way until it is asked for. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, IconButton, type IconId } from './controls.tsx';

export interface Action {
  icon: IconId;
  label: string;
  hint?: string;
  disabled?: boolean;
  run: () => void;
}

export function Menu({ label, icon = 'more', actions, className = '' }: { label: string; icon?: IconId; actions: readonly (Action | false | null | undefined)[]; className?: string }): ReactNode {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event): void => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    // Before the page takes it for something else.
    const press = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    window.addEventListener('pointerdown', away);
    window.addEventListener('focusin', away);
    window.addEventListener('keydown', press, true);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('focusin', away);
      window.removeEventListener('keydown', press, true);
    };
  }, [open]);
  const shown = actions.filter(a => a !== false && a != null) as Action[];
  return (
    <div ref={ref} className={`menu ${className}`}>
      <IconButton icon={icon} label={label} size={20} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="menu-list" role="menu" aria-label={label}>
          {shown.map(({ icon: own, label: name, hint, disabled, run }) => (
            <button key={name} type="button" role="menuitem" disabled={disabled} onClick={() => { setOpen(false); run(); }}><Icon id={own} size={18} /><span>{name}{hint && <small>{hint}</small>}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}
