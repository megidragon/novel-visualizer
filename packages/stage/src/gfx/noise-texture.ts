/** Random values for the shaders, 256×256 and seamless. */
import { DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, type IUniform } from 'three';
import { rng } from '@nv/core';

const SIZE = 256;

function paint(): DataTexture {
  const random = rng('noise'), data = new Uint8Array(SIZE * SIZE * 4), at = (x: number, y: number): number => ((y & 255) * SIZE + (x & 255)) * 4;
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = Math.floor(random() * 256);
    data[i * 4 + 2] = Math.floor(random() * 256);
    data[i * 4 + 3] = Math.floor(random() * 256);
  }
  // Green holds the next layer in depth.
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data[at(x, y) + 1] = data[at(x + 37, y + 17)];
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** One uniform for every material. */
export const NOISE: IUniform<DataTexture> = { value: paint() };
