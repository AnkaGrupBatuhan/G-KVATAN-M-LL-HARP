/**
 * Pure deterministic world geometry & elevation queries (zero Three.js dependency).
 * Units: meters, Y up.
 * - TCG Anadolu (L400) sits at world origin (0, 0, 0) pointing toward +Z (bow at +116m, stern at -116m).
 * - Coastal airbase runway sits inland on the eastern island/peninsula around x=860..910, z=-300..+360.
 */

export const CARRIER = {
  x: 0,
  z: 0,
  length: 232, // TCG Anadolu L400 real length (m)
  halfLength: 116,
  deckWidth: 32,
  halfWidth: 16,
  deckHeight: 16.5, // Main flat flight deck Y
  skiJumpStartZ: 74, // Start of 12-degree ski-jump ramp
  skiJumpEndZ: 116, // Bow tip
  skiJumpRise: 5.4, // ~7.3–12° progressive curved ski-jump ramp rise
  islandX: 11.4, // Starboard island inner face starts ~8.2m
  islandMinX: 8.6,
  islandMaxX: 16.2,
  islandMinZ: -46,
  islandMaxZ: 34,
  runwayX: -3.2, // Flight lane centerline
  spawnZ: -78, // Ready on deck facing +Z ski-jump!
};

export const AIRBASE = {
  x: 880,
  z: 40,
  elevation: 22.0,
  runwayWidth: 46,
  runwayLength: 620,
  minX: 857,
  maxX: 903,
  minZ: -270,
  maxZ: 350,
  // Apron & GCS container complex beside the runway
  apronMinX: 790,
  apronMaxX: 930,
  apronMinZ: -290,
  apronMaxZ: 370,
  containerPos: { x: 822, y: 22, z: -28 },
  vehicleSpawn: { x: 834, y: 22, z: -12 },
  engineStandPos: { x: 816, y: 22, z: -16 },
};

// Also place a compact deckside GCS container on TCG Anadolu near the island!
export const CARRIER_GCS_POS = { x: 7.1, y: CARRIER.deckHeight, z: -60 };

/**
 * Deterministic 2D hash-based smooth noise for mountains & coastline.
 */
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
 * Returns the land/mountain height at (x, z). Negative values indicate seabed depth.
 * Keeps the central sea around TCG Anadolu (radius ~480m) deep and clear.
 */
export function terrainHeightAt(x: number, z: number): number {
  // Distance from carrier strait (always open sea around origin)
  const distCarrier = Math.hypot(x - CARRIER.x, z - CARRIER.z);
  const seaClearance = smoothstep(460, 680, distCarrier);

  // Eastern Anatolian / Aegean mainland peninsula (centered roughly x=1220)
  const eastMask = smoothstep(560, 820, x) * smoothstep(2350, 1850, Math.hypot(x - 1250, z * 0.85));

  // Secondary western rocky island (gives scenic backdrop across the bay)
  const westDist = Math.hypot((x + 1150) * 1.15, (z - 180) * 0.82);
  const westIsland = smoothstep(580, 220, westDist);

  // Northern distant headland ridge
  const northDist = Math.hypot((x + 180) * 0.65, (z - 1550) * 1.25);
  const northRidge = smoothstep(720, 280, northDist);

  const landMask = Math.max(eastMask, westIsland * 0.82, northRidge * 0.9) * seaClearance;

  // Base terrain relief
  const n1 = fbm(x * 0.0022 + 3.1, z * 0.0022 - 1.7);
  const n2 = fbm(x * 0.0055 - 4.3, z * 0.0055 + 2.4);
  // Ridged mountain formula for dramatic Anatolian peaks
  const ridge = 1 - Math.abs(n1 * 2 - 1);
  const peaks = Math.pow(ridge, 1.8) * 320 + n2 * 85;

  // Eastern mountain range spine behind the airbase (x > 1060)
  const eastMountainBoost = smoothstep(980, 1340, x) * smoothstep(1400, 300, Math.abs(z));
  const rawHeight = -18 + landMask * (34 + peaks * 0.72 + eastMountainBoost * 210);

  // Flatten coastal airbase plateau cleanly
  const dxBase = Math.max(0, Math.max(AIRBASE.apronMinX - x, x - AIRBASE.apronMaxX));
  const dzBase = Math.max(0, Math.max(AIRBASE.apronMinZ - z, z - AIRBASE.apronMaxZ));
  const distBase = Math.hypot(dxBase, dzBase);
  const flatten = 1 - smoothstep(0, 95, distBase);

  return rawHeight * (1 - flatten) + AIRBASE.elevation * flatten;
}

export interface CarrierDeckQuery {
  onDeck: boolean;
  height: number;
  slopePitch: number; // positive when ramp angles nose up (+Z)
  onIsland: boolean;
}

/**
 * Exact TCG Anadolu (L400) flight deck height and curved ski-jump ramp slope.
 */
export function carrierDeckAt(x: number, z: number): CarrierDeckQuery {
  const halfLen = CARRIER.halfLength;
  // Slightly taper bow width over the ski-jump ramp
  const bowTaper = z > 72 ? 1 - 0.16 * clamp01((z - 72) / 44) : 1;
  const sternTaper = z < -98 ? 1 - 0.1 * clamp01((-98 - z) / 18) : 1;
  const effectiveHalfWidth = CARRIER.halfWidth * bowTaper * sternTaper;

  if (Math.abs(x) > effectiveHalfWidth || z < -halfLen || z > halfLen) {
    return { onDeck: false, height: -999, slopePitch: 0, onIsland: false };
  }

  // Island superstructure footprint on starboard side
  const onIsland =
    x >= CARRIER.islandMinX &&
    x <= CARRIER.islandMaxX &&
    z >= CARRIER.islandMinZ &&
    z <= CARRIER.islandMaxZ;

  // Curved ski-jump ramp (smooth quadratic ramp reaching ~12 deg exit angle)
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
  return (
    x >= AIRBASE.apronMinX &&
    x <= AIRBASE.apronMaxX &&
    z >= AIRBASE.apronMinZ &&
    z <= AIRBASE.apronMaxZ
  );
}

/**
 * Dynamic wave height matching the ocean shader GLSL waves for realistic water contact & buoying.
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

/**
 * Unified ground height query for aircraft landing gear, pilot walking, and vehicle driving.
 */
export function sampleSurfaceAt(x: number, z: number, time: number, stormFactor: number, currentY = 999): GroundQuery {
  const deck = carrierDeckAt(x, z);
  // Only snap onto the carrier deck if we are above the waterline hull (not diving under it)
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
