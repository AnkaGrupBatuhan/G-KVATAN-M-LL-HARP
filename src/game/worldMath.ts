/**
 * Pure deterministic world geometry & elevation queries (zero Three.js dependency).
 * Expanded 13km x 13km open-world Turkish theater (units: meters, Y up):
 * - TCG Anadolu (L400) sits out in the middle of open sea at (0, 0, 0) (280m x 42m).
 * - ONE huge, fully detailed paved airport (Ege Ana Hava Üssü) sits cleanly on a flat plateau
 *   on the eastern Anatolian coast with parallel taxiway, hangar bay, control tower, fuel farm,
 *   walkable YKİ container station, 4x4 vehicle, motorcycle, and scenic graded coastal highways!
 * - Balanced Anatolian mountain ridges (170m-285m peaks) frame the theater behind the airport
 *   and across the northern/southern bays while keeping all approaches wide and clear.
 */

export const WORLD_RADIUS = 6500;

export const CARRIER = {
  x: 0,
  z: 0,
  length: 280,
  halfLength: 140,
  deckWidth: 42,
  halfWidth: 21,
  deckHeight: 16.5,
  skiJumpStartZ: 92,
  skiJumpEndZ: 140,
  skiJumpRise: 6.2,
  islandX: 15.8,
  islandMinX: 12.2,
  islandMaxX: 20.6,
  islandMinZ: -54,
  islandMaxZ: 40,
  runwayX: -3.8,
  spawnZ: -96,
};

export interface AirportDef {
  id: 'anadolu_base';
  name: string;
  shortName: string;
  x: number; // Main runway centerline X
  z: number; // Main runway center Z
  elevation: number;
  runwayWidth: number;
  runwayLength: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  taxiX: number; // Parallel taxiway centerline X
  taxiWidth: number;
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
    x: 2240,
    z: 0,
    elevation: 20.0,
    runwayWidth: 56,
    runwayLength: 1120,
    minX: 2212,
    maxX: 2268,
    minZ: -560,
    maxZ: 560,
    taxiX: 2135,
    taxiWidth: 24,
    apronMinX: 1990,
    apronMaxX: 2360,
    apronMinZ: -620,
    apronMaxZ: 620,
  },
];

// Primary airbase alias with walkable YKİ container bay, turbine motor, 4x4, motorcycle & hangar
export const AIRBASE = {
  ...AIRPORTS[0],
  hangarPos: { x: 2046, y: 20.0, z: -220 },
  towerPos: { x: 2052, y: 20.0, z: 240 },
  containerPos: { x: 2055, y: 20.0, z: 45 },
  containerDoorPos: { x: 2061.2, y: 20.0, z: 45 }, // Open doorway facing +X apron
  containerInsidePos: { x: 2055.2, y: 20.0, z: 45 }, // Safe standing spot inside container
  vehicleSpawn: { x: 2076, y: 20.0, z: 68 },
  motorSpawn: { x: 2074, y: 20.0, z: 54 },
  engineStandPos: { x: 2050, y: 20.0, z: 50 },
  kaanParkPos: { x: 2135, y: 20.0 + 2.35, z: -60 },
  kizilelmaParkPos: { x: 2102, y: 20.0 + 1.85, z: -12 },
  highwayGatePos: { x: 1990, y: 20.0, z: 140 },
};

// Compact deckside GCS container on TCG Anadolu flush against starboard island aft face
export const CARRIER_GCS_POS = { x: 10.6, y: CARRIER.deckHeight, z: -64 };

export interface HighwaySegment {
  points: Array<[number, number]>; // [x, z] waypoints across mainland & coastal loop
  width: number;
  elevation: number;
}

// Wide scenic paved highways (otoban) radiating from Ege Ana Hava Üssü for 4x4 & motorcycle roaming
export const HIGHWAYS: HighwaySegment[] = [
  // Main Coastal Ring Road looping west to the seafront overlook, north past bays, and south around ridges
  {
    width: 16,
    elevation: 20.0,
    points: [
      [2055, 140],
      [1960, 140],
      [1860, 160],
      [1800, 320],
      [1830, 560],
      [1940, 790],
      [2160, 900],
      [2460, 860],
      [2680, 680],
      [2720, 380],
      [2690, 0],
      [2720, -400],
      [2640, -760],
      [2400, -920],
      [2100, -910],
      [1860, -740],
      [1810, -460],
      [1860, -160],
      [1960, -120],
      [2055, -120],
    ],
  },
  // Straight East-West Boulevard connecting airport apron entrance cleanly to ring road
  {
    width: 14,
    elevation: 20.0,
    points: [
      [2095, 140],
      [1960, 140],
    ],
  },
];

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

function distToPolyline(x: number, z: number, pts: Array<[number, number]>): number {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz || 1;
    const t = clamp01(((x - ax) * vx + (z - az) * vz) / lenSq);
    const px = ax + vx * t;
    const pz = az + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) best = d;
  }
  return best;
}

export function isOnHighway(x: number, z: number): boolean {
  for (let i = 0; i < HIGHWAYS.length; i++) {
    const hw = HIGHWAYS[i];
    if (distToPolyline(x, z, hw.points) <= hw.width * 0.5 + 2) return true;
  }
  return false;
}

/**
 * Returns terrain height at (x, z). Negative values indicate seabed depth.
 * - Keeps a wide open sea strait around TCG Anadolu at (0, 0).
 * - Shapes a realistic organic Aegean mainland with dramatic balanced mountain ranges (170m-285m)
 *   behind the huge airport and scenic coastal hills across the northern & southern bays.
 * - Cleanly flattens the single huge airport plateau AND grades the entire highway corridor!
 */
export function terrainHeightAt(x: number, z: number): number {
  // Smoothly blend outer world into deep open seabed so night horizons never show a bright rim
  const distOrigin = Math.hypot(x, z);
  const worldFade = 1 - smoothstep(5400, 6500, distOrigin);

  // Open sea around TCG Anadolu (middle of the sea!)
  const distCarrier = Math.hypot(x - CARRIER.x, z - CARRIER.z);
  const seaClearance = smoothstep(1180, 1580, distCarrier);

  // Main Eastern Anatolian coast with organic sweeping bays (hosts the single huge airport & highway ring)
  const coastWarp = Math.sin(z * 0.00105) * 260 + Math.cos(z * 0.00048 + 0.9) * 180;
  const eastMask =
    smoothstep(1420 + coastWarp, 1920 + coastWarp, x) *
    smoothstep(6100, 4150, Math.hypot(x - 3250, z * 0.72));

  // Scenic sculpted mountain islands & northern peninsula framing the bay
  const northDist = Math.hypot((x - 520) * 0.7, (z + 3250) * 0.9);
  const northRidgeLand = smoothstep(1950, 740, northDist);

  const swDist = Math.hypot((x + 2850) * 0.85, (z - 1950) * 0.85);
  const swMountainIsle = smoothstep(1780, 700, swDist);

  const nwDist = Math.hypot((x + 2650) * 0.9, (z + 2050) * 0.9);
  const nwMountainIsle = smoothstep(1680, 660, nwDist);

  const landMask =
    Math.max(eastMask, northRidgeLand * 0.98, swMountainIsle * 0.96, nwMountainIsle * 0.92) *
    seaClearance *
    worldFade;

  // Sculpted natural Anatolian ridges (smooth foothills rising into dramatic faceted peaks)
  const n1 = fbm(x * 0.00072 + 3.1, z * 0.00072 - 1.7);
  const n2 = fbm(x * 0.0018 - 4.3, z * 0.0018 + 2.4);
  const n3 = fbm(x * 0.0034 + 1.2, z * 0.0034 - 5.1);
  const ridge = Math.pow(1 - Math.abs(n1 * 2 - 1), 1.45);
  const baseHills = ridge * 175 + n2 * 48 + n3 * 18;

  // Prominent mountain spine east of the airport (keeps runway approach open & clear)
  const eastMountains = smoothstep(2850, 3950, x) * smoothstep(4200, 950, Math.abs(z)) * worldFade;
  const peakFactor = Math.pow(Math.max(0, fbm(x * 0.0011 + 7.2, z * 0.0011 - 2.3)), 1.15);

  const northPeaks = northRidgeLand * (60 + ridge * 145);
  const swPeaks = swMountainIsle * (50 + ridge * 135);
  const nwPeaks = nwMountainIsle * (45 + ridge * 125);

  let rawHeight =
    -32 +
    landMask * (34 + baseHills * 0.68) +
    eastMountains * (95 + peakFactor * 185) * seaClearance +
    Math.max(northPeaks, swPeaks, nwPeaks) * seaClearance * worldFade * 0.52;

  // Flatten the single huge airport plateau generously so nothing is ever buried or floating!
  const ap = AIRPORTS[0];
  const dx = Math.max(0, Math.max(ap.apronMinX - x, x - ap.apronMaxX));
  const dz = Math.max(0, Math.max(ap.apronMinZ - z, z - ap.apronMaxZ));
  const apDist = Math.hypot(dx, dz);
  if (apDist < 280) {
    const flatten = 1 - smoothstep(0, 280, apDist);
    rawHeight = rawHeight * (1 - flatten) + ap.elevation * flatten;
  }

  // Smoothly grade the entire scenic highway corridor so roads & cars sit flush at 20.0m!
  let hwMinDist = 1e9;
  for (let i = 0; i < HIGHWAYS.length; i++) {
    const d = distToPolyline(x, z, HIGHWAYS[i].points);
    if (d < hwMinDist) hwMinDist = d;
  }
  if (hwMinDist < 84) {
    const f = 1 - smoothstep(18, 84, hwMinDist);
    rawHeight = rawHeight * (1 - f) + 20.0 * f;
  }

  return rawHeight;
}

export interface CarrierDeckQuery {
  onDeck: boolean;
  height: number;
  slopePitch: number;
  onIsland: boolean;
}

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
  const ap = AIRPORTS[0];
  return x >= ap.apronMinX && x <= ap.apronMaxX && z >= ap.apronMinZ && z <= ap.apronMaxZ;
}

export function findAirportAt(x: number, z: number): AirportDef | null {
  return isOnAirbaseRunway(x, z) ? AIRPORTS[0] : null;
}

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
      surface: isOnAirbaseRunway(x, z) || isOnHighway(x, z) ? 'runway' : 'terrain',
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
