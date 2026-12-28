import type { ComponentProps, ReactNode } from 'react';

const PATHS = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  back: 'M17 5v14L7.5 12zM5 5h2v14H5z',
  next: 'M7 5v14l9.5-7zM17 5h2v14h-2z',
  close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4L12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  left: 'M14.5 5 16 6.5 10.5 12 16 17.5 14.5 19 7.5 12z',
  right: 'M9.500 5 8 6.500 13.500 12 8 17.500 9.500 19 16.500 12z',
  sound: 'M4 9h4l5-4.500v15L8 15H4zM15.500 8.200a5 5 0 0 1 0 7.600l-1.200-1.500a3 3 0 0 0 0-4.600zM18 5.400a9 9 0 0 1 0 13.200l-1.300-1.500a7 7 0 0 0 0-10.200z',
  mute: 'M4 9h4l5-4.500v15L8 15H4zM16.400 9.500 18 11.100l1.600-1.600 1.200 1.200-1.600 1.600 1.600 1.600-1.200 1.200-1.600-1.600-1.600 1.600-1.200-1.200 1.600-1.600-1.600-1.600z',
  full: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
  brush: 'M19.700 4.300c-1-1-2.500-.7-3.600.4l-6.300 7 2.500 2.500 7-6.300c1.100-1.100 1.400-2.600.4-3.600zM8.600 13c-2 0-3.200 1.300-3.400 3.200-.1 1.300-.8 2.200-2 2.600 1.500 1.100 3.600 1.300 5.300.6 1.600-.7 2.600-2.100 2.500-3.900z',
  dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3.500 4A1.500 1.500 0 1 0 8.500 10a1.500 1.500 0 0 0 0-3zm7 7a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM12 10.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM15.500 7a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm-7 7a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z',
  tune: 'M4 6h9v2H4zM17 6h3v2h-3zM14 4h2v6h-2zM4 16h3v2H4zM11 16h9v2h-9zM8 14h2v6H8z',
  eye: 'M12 5.500c4.600 0 8 3.700 9.500 6.500-1.500 2.800-4.900 6.500-9.500 6.500S4 14.800 2.500 12C4 9.200 7.400 5.500 12 5.500zm0 3a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  /** The same eye, crossed out. */
  hidden: 'M12 5.500c4.600 0 8 3.700 9.500 6.500-1.500 2.800-4.900 6.500-9.500 6.500S4 14.800 2.500 12C4 9.200 7.400 5.500 12 5.500zm0 3a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM4.400 3 21 19.600 19.600 21 3 4.400z',
  copy: 'M8 3h12v13H8zm2 2v9h8V5zM4 8h2v11h9v2H4z',
  check: 'M9.500 15.600 18.600 6.500 20 7.900 9.500 18.400 4 12.900 5.400 11.500z',
  trash: 'M9 4h6l1 2h4v2H4V6h4zM6 10h12l-1 10H7z',
  redo: 'M12 5a7 7 0 1 1-6.700 5h2.100A5 5 0 1 0 12 7v3.500L7 6.200 12 2z',
  stop: 'M6 6h12v12H6z',
  undo: 'M9.500 4v4H14a5.500 5.500 0 0 1 0 11H8v-2h6a3.500 3.500 0 0 0 0-7H9.500v4L4 9z',
  again: 'M14.500 4v4H10a5.500 5.500 0 0 0 0 11h6v-2h-6a3.500 3.500 0 0 1 0-7h4.500v4L20 9z',
  pencil: 'M16.600 3.400 20.600 7.400 9 19H5v-4zM16.600 6.200 7 15.800V17h1.200L17.800 7.400z',
  camera: 'M3 7h11a1.500 1.500 0 0 1 1.500 1.500v1.900L21 7.500v9l-5.500-2.900v1.900A1.500 1.500 0 0 1 14 17H3a1.500 1.500 0 0 1-1.500-1.500v-7A1.500 1.500 0 0 1 3 7z',
  spark: 'M11 2.500 13 9l6.500 2-6.500 2-2 6.500L9 13l-6.500-2L9 9zM18.500 14.500l.9 2.600 2.600.9-2.600.9-.9 2.600-.9-2.600-2.600-.9 2.600-.9z',
  person: 'M12 3.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 13c4.400 0 7.500 2.600 7.500 6v1.500h-15V19c0-3.400 3.100-6 7.500-6z',
  leave: 'M4 4h8v2H6v12h6v2H4zM15 7.500 19.500 12 15 16.500l-1.400-1.400 2.100-2.100H9v-2h6.700l-2.100-2.100z',
  enter: 'M12 4h8v16h-8v-2h6V6h-6zM10.500 7.500 15 12l-4.500 4.500-1.400-1.400 2.100-2.100H4v-2h7.200L9.100 8.900z',
  cut: 'M4 5h16v2H4zM4 17h16v2H4zM3 11h3v2H3zM8 11h3v2H8zM13 11h3v2h-3zM18 11h3v2h-3z',
  split: 'M4 6h7v2H4zM13 6h7v2h-7zM4 11h7v2H4zM13 16h7v2h-7zM11.500 9.500h1v5h-1zM13 11h7v2h-7zM4 16h7v2H4z',
  join: 'M4 5h16v3H4zM4 16h16v3H4zM11 9.500h2v2h2.500L12 15l-3.500-3.500H11z',
  help: 'M12 2.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19zM12 4.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM11 15.500h2v2h-2zM12 6.500c2 0 3.500 1.300 3.500 3.100 0 2.300-2.500 2.400-2.500 4.400h-2c0-2.900 2.500-3.200 2.500-4.500 0-.6-.6-1.100-1.500-1.100s-1.600.6-1.600 1.500h-2c0-2 1.500-3.400 3.600-3.400z',
  warn: 'M12 3 22 20.500H2zM11 10v5h2v-5zM11 16.500v2h2v-2z',
  more: 'M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM19 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  quiet: 'M5 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM19 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z',
  tag: 'M3 4h8.500L21 13.500 13.500 21 4 11.500V4zM7.500 6.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z',
  up: 'M12 7.500 19 14.500 17.500 16 12 10.500 6.500 16 5 14.500z',
  down: 'M12 16.500 5 9.500 6.500 8 12 13.500 17.500 8 19 9.500z',
} as const;
export type IconId = keyof typeof PATHS;

export const Icon = ({ id, size = 20 }: { id: IconId; size?: number }): ReactNode => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={PATHS[id]} /></svg>
);

export function Button({ kind = 'plain', icon, children, className = '', ...rest }: ComponentProps<'button'> & { kind?: 'main' | 'plain' | 'quiet'; icon?: IconId }): ReactNode {
  return (
    <button type="button" className={`button button-${kind} ${className}`} {...rest}>
      {icon && <Icon id={icon} size={18} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export const IconButton = ({ icon, label, size, className = '', ...rest }: ComponentProps<'button'> & { icon: IconId; label: string; size?: number }): ReactNode => (
  <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...rest}><Icon id={icon} size={size} /></button>
);

/** `value` from 0 to 1; without it, it just says that something is going on. */
export const Progress = ({ value, label }: { value?: number; label: string }): ReactNode => (
  <div className={`progress ${value === undefined ? 'progress-idle' : ''}`} role="progressbar" aria-label={label} aria-valuenow={value === undefined ? undefined : Math.round(value * 100)}>
    <i style={value === undefined ? undefined : { transform: `scaleX(${Math.max(0.02, value)})` }} />
  </div>
);

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (value: T) => void }): ReactNode {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value as T)}>
        {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}

export const TextField = ({ label, hint, ...rest }: Omit<ComponentProps<'input'>, 'type'> & { label: string; hint?: string }): ReactNode => (
  <label className="field"><span>{label}</span><input type="text" autoComplete="off" {...rest} />{hint && <small>{hint}</small>}</label>
);

export const Switch = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }): ReactNode => (
  <label className="switch">
    <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
  </label>
);
