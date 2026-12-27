import { useMemo } from 'react';
import type { LightingSpec, StyleTheme } from '@novel-visualizer/shared';

interface Props {
  spec: LightingSpec;
  style: StyleTheme;
}

const LIGHTING_PRESETS: Record<string, { ambient: string; directional: string; ambientIntensity: number }> = {
  dawn: { ambient: '#ffe0b0', directional: '#ff9955', ambientIntensity: 0.7 },
  day: { ambient: '#ffffff', directional: '#fffae6', ambientIntensity: 1.0 },
  dusk: { ambient: '#e08a60', directional: '#ff6b35', ambientIntensity: 0.6 },
  night: { ambient: '#3a3a6e', directional: '#6a6aaa', ambientIntensity: 0.4 },
  mystical: { ambient: '#9070c0', directional: '#d4a3ff', ambientIntensity: 0.65 },
  ominous: { ambient: '#3a1a4e', directional: '#6a3a8a', ambientIntensity: 0.35 },
};

export default function SceneLighting({ spec, style }: Props) {
  const preset = LIGHTING_PRESETS[spec.type] || LIGHTING_PRESETS.day;

  const dirPos = useMemo(() => {
    const angle = (spec.directionalAngle * Math.PI) / 180;
    return [Math.cos(angle) * 8, 8, Math.sin(angle) * 8] as [number, number, number];
  }, [spec.directionalAngle]);

  const intensity = Math.max(spec.intensity, 0.5); // minimum intensity floor

  return (
    <>
      <ambientLight color={preset.ambient} intensity={preset.ambientIntensity * intensity} />
      <directionalLight
        position={dirPos}
        color={preset.directional}
        intensity={intensity * 1.2}
        castShadow
      />
      {/* Fill light from opposite side to reduce harsh shadows */}
      <directionalLight
        position={[-dirPos[0] * 0.5, 4, -dirPos[2] * 0.5]}
        color={preset.ambient}
        intensity={intensity * 0.3}
      />
      <hemisphereLight
        color={preset.directional}
        groundColor={style === 'xinxia' ? '#5a3a1a' : '#1a1a2e'}
        intensity={0.3}
      />
      {style === 'mysterious' && spec.type !== 'day' && (
        <fog attach="fog" args={['#0a0a1a', 12, 30]} />
      )}
    </>
  );
}
