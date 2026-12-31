/**
 * Pure deterministic world geometry & elevation queries (zero Three.js dependency).
 * Expanded 13km x 13km open-world Turkish theater (units: meters, Y up):
 * - TCG Anadolu (L400) sits out in the middle of open sea at (0, 0, 0), enlarged to a comfortable
 *   realistic-plus landing size (280m x 42m) facing +Z.
 * - Gentle coastal plains & reduced mountain heights surround the wide bay with 4 paved airports.
 */

export const WORLD_RADIUS = 6500;

export const CARRIER = {
  x: 0,
  z: 0,
  length: 280, // Enlarged comfortable L400 flight deck for jet landings (m)
  halfLength: 140,
  deckWidth: 42,
  halfWidth: 21,
  deckHeight: 16.5, // Main flat flight deck Y
  skiJumpStartZ: 92, // Start of curved 12-degree ski-jump ramp
  skiJumpEndZ: 140, // Bow tip
  skiJumpRise: 6.2,
  islandX: 15.8,
  islandMinX: 12.2,
  islandMaxX: 20.6,
  islandMinZ: -54,
  islandMaxZ: 40,
  runwayX: -3.8, // Wide clear flight lane centerline
  spawnZ: -96, // Aft deck spot facing +Z ski-jump ramp
};

export interface AirportDef {
  id: 'anadolu_base' | 'izmir_base' | 'kuzey_base' | 'guney_base';
  name: string;
  shortName: string;
  x: number;
  z: number;
  elevation: number;
  runwayWidth: number;
  runwayLength: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  apronMinX: number;
  apronMaxX: number;
  apronMinZ: number;
  apronMaxZ: number;
}

export const AIRPORTS: AirportDef[] = [
  {
    id: 'anadolu_base',
    name: 'Ege Ana Hava Üssü',
    shortName: 'Ege Üssü',
    x: 2150,
    z: 120,
    elevation: 20.0,
    runwayWidth: 52,
    runwayLength: 780,
    minX: 2124,
    maxX: 2176,
    minZ: -270,
    maxZ: 510,
    apronMinX: 2040,
    apronMaxX: 2210,
    apronMinZ: -310,
    apronMaxZ: 540,
  },
  {
    id: 'izmir_base',
    name: 'İzmir Kıyı Havalimanı',
    shortName: 'İzmir',
    x: -2380,
    z: 1560,
    elevation: 18.0,
    runwayWidth: 50,
    runwayLength: 720,
    minX: -2405,
    maxX: -2355,
    minZ: 1200,
    maxZ: 1920,
    apronMinX: -2475,
    apronMaxX: -2325,
    apronMinZ: 1160,
    apronMaxZ: 1960,
  },
  {
    id: 'kuzey_base',
    name: 'Karadeniz Kuzey Üssü',
    shortName: 'Kuzey Üs',
    x: 920,
    z: -2820,
    elevation: 22.0,
    runwayWidth: 50,
    runwayLength: 740,
    minX: 895,
    maxX: 945,
    minZ: -3190,
    maxZ: -2450,
    apronMinX: 825,
    apronMaxX: 975,
    apronMinZ: -3230,
    apronMaxZ: -2410,
  },
  {
    id: 'guney_base',
    name: 'Akdeniz Ada Havalimanı',
    shortName: 'Akdeniz',
    x: -2480,
    z: -1880,
    elevation: 18.0,
    runwayWidth: 48,
    runwayLength: 680,
    minX: -2504,
    maxX: -2456,
    minZ: -2220,
    maxZ: -1540,
    apronMinX: -2570,
    apronMaxX: -2425,
    apronMinZ: -2260,
    apronMaxZ: -1500,
  },
];

// Primary airbase alias (with GCS container complex, rotating turbine & 4x4 vehicle)
export const AIRBASE = {
  ...AIRPORTS[0],
  containerPos: { x: 2076, y: 20, z: 40 },
  vehicleSpawn: { x: 2092, y: 20, z: 58 },
  engineStandPos: { x: 2070, y: 20, z: 52 },
};

// Deckside compact GCS container on TCG Anadolu flush against starboard island aft face
export const CARRIER_GCS_POS = { x: 10.6, y: CARRIER.deckHeight, z: -64 };

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += valueNoise2D(x * freq, z * freq) * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Returns terrain height at (x, z). Negative values indicate seabed depth.
 * Keeps a wide open sea strait (radius ~1450m) around TCG Anadolu so the ship
 * sits squarely out in open water, and keeps hills gentle with reduced mountains!
 */
export function terrainHeightAt(x: number, z: number): number {
  // Huge open sea around TCG Anadolu (middle of the sea!)
  const distCarrier = Math.hypot(x - CARRIER.x, z - CARRIER.z);
  const seaClearance = smoothstep(1380, 1780, distCarrier);

  // Eastern Anatolian mainland peninsula (hosts Ege Ana Hava Üssü) with organic bay curve
  const coastWarp = Math.sin(z * 0.00125) * 280 + Math.cos(z * 0.00058 + 0.8) * 190;
  const eastMask = smoothstep(1620 + coastWarp, 2120 + coastWarp, x) * smoothstep(5600, 3900, Math.hypot(x - 3200, z * 0.72));

  // Southwest coastal island (hosts İzmir Kıyı Havalimanı)
  const swDist = Math.hypot((x + 2550) * 0.85, (z - 1650) * 0.9);
  const swIsland = smoothstep(1450, 680, swDist);

  // Northern peninsula (hosts Karadeniz Kuzey Üssü)
  const northDist = Math.hypot((x - 950) * 0.72, (z + 2950) * 0.95);
  const northPeninsula = smoothstep(1550, 680, northDist);

  // Northwest island (hosts Akdeniz Ada Havalimanı)
  const nwDist = Math.hypot((x + 2520) * 0.95, (z + 1900) * 0.95);
  const nwIsland = smoothstep(1320, 600, nwDist);

  const landMask = Math.max(eastMask, swIsland * 0.92, northPeninsula * 0.95, nwIsland * 0.88) * seaClearance;

  // Reduced gentle rolling relief (far fewer steep mountains!)
  const n1 = fbm(x * 0.00095 + 3.1, z * 0.00095 - 1.7);
  const n2 = fbm(x * 0.0024 - 4.3, z * 0.0024 + 2.4);
  const ridge = 1 - Math.abs(n1 * 2 - 1);
  const hills = Math.pow(ridge, 1.9) * 145 + n2 * 44;

  // Distant modest eastern ridge well behind the main airbase
  const eastRidge = smoothstep(3200, 4400, x) * smoothstep(3800, 1200, Math.abs(z));
  let rawHeight = -22 + landMask * (22 + hills * 0.48 + eastRidge * 110);

  // Flatten every airport plateau cleanly so landings are butter-smooth
  for (let i = 0; i < AIRPORTS.length; i++) {
    const ap = AIRPORTS[i];
    const dx = Math.max(0, Math.max(ap.apronMinX - x, x - ap.apronMaxX));
    const dz = Math.max(0, Math.max(ap.apronMinZ - z, z - ap.apronMaxZ));
    const dist = Math.hypot(dx, dz);
    if (dist < 180) {
      const flatten = 1 - smoothstep(0, 180, dist);
      rawHeight = rawHeight * (1 - flatten) + ap.elevation * flatten;
    }
  }

  return rawHeight;
}

export interface CarrierDeckQuery {
  onDeck: boolean;
  height: number;
  slopePitch: number;
  onIsland: boolean;
}

/**
 * Exact enlarged TCG Anadolu (L400) flight deck height and curved ski-jump ramp slope.
 */
export function carrierDeckAt(x: number, z: number): CarrierDeckQuery {
  const halfLen = CARRIER.halfLength;
  const bowTaper = z > 88 ? 1 - 0.14 * clamp01((z - 88) / 52) : 1;
  const sternTaper = z < -118 ? 1 - 0.08 * clamp01((-118 - z) / 22) : 1;
  const effectiveHalfWidth = CARRIER.halfWidth * bowTaper * sternTaper;

  if (Math.abs(x) > effectiveHalfWidth || z < -halfLen || z > halfLen) {
    return { onDeck: false, height: -999, slopePitch: 0, onIsland: false };
  }

  const onIsland =
    x >= CARRIER.islandMinX &&
    x <= CARRIER.islandMaxX &&
    z >= CARRIER.islandMinZ &&
    z <= CARRIER.islandMaxZ;

  if (z > CARRIER.skiJumpStartZ) {
    const span = CARRIER.skiJumpEndZ - CARRIER.skiJumpStartZ;
    const t = clamp01((z - CARRIER.skiJumpStartZ) / span);
    const height = CARRIER.deckHeight + CARRIER.skiJumpRise * t * t;
    const dyDz = (2 * CARRIER.skiJumpRise * t) / span;
    const slopePitch = Math.atan(dyDz);
    return { onDeck: true, height, slopePitch, onIsland };
  }

  return { onDeck: true, height: CARRIER.deckHeight, slopePitch: 0, onIsland };
}

export function isOnAirbaseRunway(x: number, z: number): boolean {
  for (let i = 0; i < AIRPORTS.length; i++) {
    const ap = AIRPORTS[i];
    if (x >= ap.apronMinX && x <= ap.apronMaxX && z >= ap.apronMinZ && z <= ap.apronMaxZ) {
      return true;
    }
  }
  return false;
}

export function findAirportAt(x: number, z: number): AirportDef | null {
  for (let i = 0; i < AIRPORTS.length; i++) {
    const ap = AIRPORTS[i];
    if (x >= ap.apronMinX && x <= ap.apronMaxX && z >= ap.apronMinZ && z <= ap.apronMaxZ) {
      return ap;
    }
  }
  return null;
}

/**
 * Dynamic wave height matching the ocean shader GLSL waves.
 */
export function waveHeightAt(x: number, z: number, time: number, stormFactor: number): number {
  const amp = 0.55 + stormFactor * 1.65;
  const w1 = Math.sin(x * 0.042 + z * 0.025 + time * 1.15) * 0.55;
  const w2 = Math.sin(x * -0.028 + z * 0.061 + time * 1.55) * 0.3;
  const w3 = Math.sin(x * 0.11 - z * 0.085 + time * 2.1) * 0.15;
  return (w1 + w2 + w3) * amp;
}

export interface GroundQuery {
  height: number;
  surface: 'carrier' | 'runway' | 'terrain' | 'water';
  slopePitch: number;
  islandBlocked: boolean;
}

export function sampleSurfaceAt(x: number, z: number, time: number, stormFactor: number, currentY = 999): GroundQuery {
  const deck = carrierDeckAt(x, z);
  if (deck.onDeck && currentY >= CARRIER.deckHeight - 5.5) {
    return {
      height: deck.height,
      surface: 'carrier',
      slopePitch: deck.slopePitch,
      islandBlocked: deck.onIsland,
    };
  }

  const terrY = terrainHeightAt(x, z);
  if (terrY > 0.2) {
    return {
      height: terrY,
      surface: isOnAirbaseRunway(x, z) ? 'runway' : 'terrain',
      slopePitch: 0,
      islandBlocked: false,
    };
  }

  return {
    height: waveHeightAt(x, z, time, stormFactor),
    surface: 'water',
    slopePitch: 0,
    islandBlocked: false,
  };
}
