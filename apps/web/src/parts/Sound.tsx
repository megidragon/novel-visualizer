import type { ReactNode } from 'react';
import { usePreferences } from '../store.ts';
import { IconButton } from './controls.tsx';

export function Sound(): ReactNode {
  const { volume } = usePreferences();
  return (
    <div className="sound">
      <IconButton icon={volume > 0 ? 'sound' : 'mute'} label={volume > 0 ? 'Silenciar' : 'Activar el sonido'} onClick={() => usePreferences.setState({ volume: volume > 0 ? 0 : 1 })} />
      <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volumen" onChange={e => usePreferences.setState({ volume: Number(e.target.value) })} />
    </div>
  );
}
