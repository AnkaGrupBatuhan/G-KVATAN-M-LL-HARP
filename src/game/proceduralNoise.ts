/**
 * Deterministic procedural noise & Sobel normal / cavity AO heightfield builders.
 * Pure TypeScript (zero DOM/Three.js dependencies) for fast startup & unit testing.
 */

export function hash2d(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Tileable periodic value noise on [0, period) so generated textures wrap seamlessly.
 */
export function tileableNoise2d(x: number, y: number, period: number): number {
  const p = Math.max(1, Math.floor(period));
  const ix0 = ((Math.floor(x) % p) + p) % p;
  const iy0 = ((Math.floor(y) % p) + p) % p;
  const ix1 = (ix0 + 1) % p;
  const iy1 = (iy0 + 1) % p;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix0, iy0);
  const b = hash2d(ix1, iy0);
  const c = hash2d(ix0, iy1);
  const d = hash2d(ix1, iy1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2d(x: number, y: number, octaves = 4, lacunarity = 2.02, gain = 0.5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2d(x * freq, y * freq) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0.5;
}

export function tileableFbm2d(u: number, v: number, baseFreq = 8, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise2d(u * freq, v * freq, freq) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

export function ridgedFbm2d(u: number, v: number, baseFreq = 6, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = tileableNoise2d(u * freq, v * freq, freq);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

export interface HeightfieldPbrMaps {
  normalData: Uint8Array;
  aoData: Uint8Array;
  dispData: Uint8Array;
}

/**
 * Converts a [0, 1] scalar heightfield (size x size) into:
 * - Tangent-space RGB Normal map via wrapped 3x3 Sobel filter
 * - Cavity Ambient Occlusion map via multi-radius neighborhood height delta
 * - Grayscale Displacement map
 */
export function computeNormalAndAoFromHeight(
  heights: Float32Array,
  size: number,
  normalStrength = 2.4,
  aoContrast = 2.2,
): HeightfieldPbrMaps {
  const count = size * size;
  const normalData = new Uint8Array(count * 4);
  const aoData = new Uint8Array(count * 4);
  const dispData = new Uint8Array(count * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const hC = sample(x, y);

      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // 3x3 Sobel gradient
      const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dY = bl + 2 * bc + br - (tl + 2 * tc + tr);

      let nx = -dX * normalStrength;
      let ny = -dY * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      normalData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Multi-radius cavity AO (compares local height against 1px + 3px surrounding ring)
      const ringNear = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
      const ringFar =
        (sample(x - 3, y) + sample(x + 3, y) + sample(x, y - 3) + sample(x, y + 3)) * 0.25;
      const avgNeighbor = ringNear * 0.65 + ringFar * 0.35;
      const cavity = Math.max(0, avgNeighbor - hC);
      const ao = Math.max(0.22, Math.min(1, 1 - cavity * aoContrast));
      const aoByte = Math.round(ao * 255);
      aoData[idx] = aoByte;
      aoData[idx + 1] = aoByte;
      aoData[idx + 2] = aoByte;
      aoData[idx + 3] = 255;

      const dispByte = Math.round(Math.max(0, Math.min(1, hC)) * 255);
      dispData[idx] = dispByte;
      dispData[idx + 1] = dispByte;
      dispData[idx + 2] = dispByte;
      dispData[idx + 3] = 255;
    }
  }

  return { normalData, aoData, dispData };
}
