import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SkyboxType } from '@novel-visualizer/shared';

interface Props {
  type?: SkyboxType;
  skyColor?: string;
}

interface SkyPreset {
  top: string;
  mid: string;
  bottom: string;
  stars: boolean;
}

const PRESETS: Record<SkyboxType, SkyPreset> = {
  clear_day: { top: '#4a90d9', mid: '#87ceeb', bottom: '#c8e6f0', stars: false },
  sunset: { top: '#1a1a4e', mid: '#d4556b', bottom: '#ff9955', stars: false },
  sunrise: { top: '#2a3a6e', mid: '#e08a60', bottom: '#ffd4a3', stars: false },
  night_stars: { top: '#050510', mid: '#0a0a2a', bottom: '#151530', stars: true },
  overcast: { top: '#6a6a7a', mid: '#8a8a95', bottom: '#a0a0a8', stars: false },
  stormy: { top: '#2a2a35', mid: '#3a3a4a', bottom: '#4a4a55', stars: false },
  mystical_aurora: { top: '#0a0a2e', mid: '#2a1a5e', bottom: '#1a3a4e', stars: true },
  blood_red: { top: '#1a0a0a', mid: '#4a1a1a', bottom: '#6a2020', stars: false },
  moonlit: { top: '#0a0a1e', mid: '#1a1a3e', bottom: '#2a2a4e', stars: true },
};

function inferSkybox(skyColor?: string): SkyboxType {
  if (!skyColor) return 'clear_day';
  const r = parseInt(skyColor.slice(1, 3), 16) || 0;
  const g = parseInt(skyColor.slice(3, 5), 16) || 0;
  const b = parseInt(skyColor.slice(5, 7), 16) || 0;
  const brightness = (r + g + b) / 3;

  if (brightness < 40) return 'night_stars';
  if (brightness < 80) return 'moonlit';
  if (r > 180 && g < 120) return 'sunset';
  if (r > 150 && g > 100 && b < 100) return 'sunrise';
  if (brightness > 180) return 'clear_day';
  return 'overcast';
}

export default function Skybox({ type, skyColor }: Props) {
  const meshRef = useRef<THREE.Mesh>(null);
  const starsRef = useRef<THREE.Points>(null);

  const skyType = type || inferSkybox(skyColor);
  const preset = PRESETS[skyType] || PRESETS.clear_day;

  // Slowly rotate stars
  useFrame((_, delta) => {
    if (starsRef.current) {
      starsRef.current.rotation.y += delta * 0.01;
    }
  });

  return (
    <group>
      {/* Sky sphere with gradient */}
      <mesh ref={meshRef} scale={[-1, 1, 1]}>
        <sphereGeometry args={[80, 32, 16]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          uniforms={{
            topColor: { value: new THREE.Color(preset.top) },
            midColor: { value: new THREE.Color(preset.mid) },
            bottomColor: { value: new THREE.Color(preset.bottom) },
          }}
          vertexShader={`
            varying vec3 vWorldPosition;
            void main() {
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vWorldPosition = worldPos.xyz;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform vec3 topColor;
            uniform vec3 midColor;
            uniform vec3 bottomColor;
            varying vec3 vWorldPosition;
            void main() {
              float h = normalize(vWorldPosition).y;
              vec3 color;
              if (h > 0.0) {
                color = mix(midColor, topColor, h);
              } else {
                color = mix(midColor, bottomColor, -h);
              }
              gl_FragColor = vec4(color, 1.0);
            }
          `}
        />
      </mesh>

      {/* Stars */}
      {preset.stars && (
        <points ref={starsRef}>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              count={200}
              array={(() => {
                const arr = new Float32Array(200 * 3);
                for (let i = 0; i < 200; i++) {
                  const theta = Math.random() * Math.PI * 2;
                  const phi = Math.acos(Math.random() * 0.8 + 0.2); // upper hemisphere
                  const r = 75;
                  arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
                  arr[i * 3 + 1] = r * Math.cos(phi);
                  arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
                }
                return arr;
              })()}
              itemSize={3}
            />
          </bufferGeometry>
          <pointsMaterial
            size={0.4}
            color="#ffffff"
            transparent
            opacity={0.8}
            sizeAttenuation={false}
            depthWrite={false}
          />
        </points>
      )}
    </group>
  );
}
