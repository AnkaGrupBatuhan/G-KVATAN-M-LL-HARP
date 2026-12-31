import {
  AIRBASE,
  CARRIER,
  sampleSurfaceAt,
  terrainHeightAt,
} from './worldMath';
import type { AircraftId, FlightState, RewindSnapshot, WeatherMode } from './types';

export interface AircraftSpec {
  name: string;
  mass: number; // kg
  maxThrust: number; // N (military dry)
  afterburnerThrust: number; // N
  wingArea: number; // m^2
  gearHeight: number; // meters from CG to wheels
  bellyHeight: number; // meters from CG to fuselage bottom
  stallSpeed: number; // m/s
  maxSpeed: number; // m/s
  pitchRateMax: number; // rad/s
  rollRateMax: number; // rad/s
  yawRateMax: number; // rad/s
  takeoffSpeed: number; // m/s
}

export const AIRCRAFT_SPECS: Record<AircraftId, AircraftSpec> = {
  kaan: {
    name: 'TAI KAAN (TF-X)',
    mass: 19500,
    maxThrust: 235000,
    afterburnerThrust: 385000,
    wingArea: 62,
    gearHeight: 2.35,
    bellyHeight: 1.05,
    stallSpeed: 42,
    maxSpeed: 315,
    pitchRateMax: 1.48,
    rollRateMax: 2.45,
    yawRateMax: 0.82,
    takeoffSpeed: 46,
  },
  kizilelma: {
    name: 'BAYKAR KIZILELMA',
    mass: 7200,
    maxThrust: 108000,
    afterburnerThrust: 168000,
    wingArea: 32,
    gearHeight: 1.85,
    bellyHeight: 0.85,
    stallSpeed: 34,
    maxSpeed: 260,
    pitchRateMax: 1.65,
    rollRateMax: 2.8,
    yawRateMax: 0.96,
    takeoffSpeed: 38,
  },
};

export interface FlightInput {
  pitch: number; // -1 nose down .. +1 nose up
  roll: number; // -1 left .. +1 right
  yaw: number; // -1 left .. +1 right
  throttleDelta: number; // -1 .. +1 continuous adjustment
  afterburner: boolean;
  brakes: boolean;
  flapsToggle?: boolean;
}

const GRAVITY = 9.81;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createInitialFlightState(
  aircraftId: AircraftId,
  location: 'carrier' | 'airbase',
  weather: WeatherMode = 'clear',
): FlightState {
  const spec = AIRCRAFT_SPECS[aircraftId];
  void weather;
  if (location === 'carrier') {
    return {
      x: CARRIER.runwayX,
      y: CARRIER.deckHeight + spec.gearHeight,
      z: CARRIER.spawnZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // facing +Z directly toward the ski-jump ramp
      pitch: 0,
      roll: 0,
      yawRate: 0,
      pitchRate: 0,
      rollRate: 0,
      throttle: 0,
      afterburner: false,
      gearTarget: 1,
      gearProgress: 1,
      canopyTarget: 0,
      canopyProgress: 0,
      flaps: 0.5,
      brakes: false,
      airspeed: 0,
      aoa: 0,
      gLoad: 1,
      onGround: true,
      groundSurface: 'carrier',
      stalling: false,
      crashed: false,
      crashReason: '',
      elevatorInput: 0,
      aileronInput: 0,
      rudderInput: 0,
      fuel: 100,
      aircraftId,
      simTime: 0,
    };
  }

  // Coastal airbase runway spawn facing north (-Z) toward the sea & TCG Anadolu
  return {
    x: AIRBASE.x,
    y: AIRBASE.elevation + spec.gearHeight,
    z: AIRBASE.z + 210,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI, // facing -Z toward TCG Anadolu across the strait
    pitch: 0,
    roll: 0,
    yawRate: 0,
    pitchRate: 0,
    rollRate: 0,
    throttle: 0,
    afterburner: false,
    gearTarget: 1,
    gearProgress: 1,
    canopyTarget: 0,
    canopyProgress: 0,
    flaps: 0.5,
    brakes: false,
    airspeed: 0,
    aoa: 0,
    gLoad: 1,
    onGround: true,
    groundSurface: 'runway',
    stalling: false,
    crashed: false,
    crashReason: '',
    elevatorInput: 0,
    aileronInput: 0,
    rudderInput: 0,
    fuel: 100,
    aircraftId,
    simTime: 0,
  };
}

export function createAirborneFlightState(
  aircraftId: AircraftId,
  x: number,
  y: number,
  z: number,
  yaw: number,
  speedMs: number,
): FlightState {
  const s = createInitialFlightState(aircraftId, 'carrier');
  s.x = x;
  s.y = y;
  s.z = z;
  s.yaw = yaw;
  s.pitch = 0.02;
  s.roll = 0;
  s.throttle = 0.72;
  s.gearTarget = 0;
  s.gearProgress = 0;
  s.flaps = 0;
  s.onGround = false;
  s.groundSurface = 'none';
  s.airspeed = speedMs;
  s.vx = Math.sin(yaw) * speedMs;
  s.vz = Math.cos(yaw) * speedMs;
  s.vy = 0;
  return s;
}

/**
 * Forward, right, and up orthonormal basis vectors for Euler YXZ orientation
 * where yaw=0 faces +Z, pitch>0 noses up (+Y), roll>0 drops right wing (-X is right when facing +Z).
 */
export function computeAircraftBasis(yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // Forward (+Z local)
  const fx = sy * cp;
  const fy = sp;
  const fz = cy * cp;

  // Base right vector before roll (pointing starboard when facing +Z -> -X local)
  // Wait: in Three.js right-handed coords with local nose at +Z and local up at +Y,
  // local right (+X cross +Y = +Z) -> right is -X. Let's keep right = cross(forward, worldUp).
  const rx0 = -cy;
  const ry0 = 0;
  const rz0 = sy;

  // Up before roll = cross(right0, forward)
  const ux0 = -sy * sp;
  const uy0 = cp;
  const uz0 = -cy * sp;

  // Apply roll around forward axis (right wing down when roll > 0)
  const rx = rx0 * cr - ux0 * sr;
  const ry = ry0 * cr - uy0 * sr;
  const rz = rz0 * cr - uz0 * sr;

  const ux = ux0 * cr + rx0 * sr;
  const uy = uy0 * cr + ry0 * sr;
  const uz = uz0 * cr + rz0 * sr;

  return {
    fx, fy, fz,
    rx, ry, rz,
    ux, uy, uz,
  };
}

/**
 * Pure simulation step for the aircraft.
 */
export function stepFlightPhysics(
  state: FlightState,
  input: FlightInput,
  dtRaw: number,
  weather: WeatherMode,
): void {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  if (dt <= 0) return;

  const spec = AIRCRAFT_SPECS[state.aircraftId];

  // Animate landing gear and canopy even on ground or paused-throttle
  const gearRate = 0.42; // ~2.4s full travel
  if (state.gearProgress < state.gearTarget) {
    state.gearProgress = Math.min(state.gearTarget, state.gearProgress + gearRate * dt);
  } else if (state.gearProgress > state.gearTarget) {
    state.gearProgress = Math.max(state.gearTarget, state.gearProgress - gearRate * dt);
  }

  const canopyRate = 0.55;
  // Auto-close canopy if rolling fast
  if (state.airspeed > 22 && state.canopyTarget > 0) {
    state.canopyTarget = 0;
  }
  if (state.canopyProgress < state.canopyTarget) {
    state.canopyProgress = Math.min(state.canopyTarget, state.canopyProgress + canopyRate * dt);
  } else if (state.canopyProgress > state.canopyTarget) {
    state.canopyProgress = Math.max(state.canopyTarget, state.canopyProgress - canopyRate * dt);
  }

  if (state.crashed) {
    state.vx *= Math.exp(-3.2 * dt);
    state.vz *= Math.exp(-3.2 * dt);
    state.vy = 0;
    state.throttle = 0;
    state.afterburner = false;
    state.airspeed = Math.hypot(state.vx, state.vz);
    return;
  }

  state.simTime += dt;

  // Throttle & afterburner
  if (input.throttleDelta !== 0) {
    state.throttle = clamp(state.throttle + input.throttleDelta * 0.55 * dt, 0, 1);
  }
  if (input.afterburner && state.fuel > 0.1) {
    state.throttle = Math.max(state.throttle, 0.92);
    state.afterburner = true;
  } else {
    state.afterburner = state.throttle > 0.93 && state.fuel > 0.1;
  }
  state.brakes = input.brakes;

  // Smooth control surface tracking
  const surfaceSmooth = 1 - Math.exp(-10 * dt);
  state.elevatorInput += (input.pitch - state.elevatorInput) * surfaceSmooth;
  state.aileronInput += (input.roll - state.aileronInput) * surfaceSmooth;
  state.rudderInput += (input.yaw - state.rudderInput) * surfaceSmooth;

  // Fuel consumption (gentle so players can enjoy long flights)
  const burnRate = state.afterburner ? 0.55 : 0.12 + state.throttle * 0.22;
  state.fuel = Math.max(0, state.fuel - burnRate * dt);
  const thrustAvail = state.fuel > 0.1 ? 1 : 0;

  // Weather wind & turbulence
  const stormFactor = weather === 'storm' ? 1 : weather === 'snow' ? 0.4 : weather === 'fog' ? 0.18 : 0.08;
  const gustX = stormFactor > 0.1 ? Math.sin(state.simTime * 0.73) * 8.5 * stormFactor : 0;
  const gustZ = stormFactor > 0.1 ? Math.cos(state.simTime * 0.51) * 5.2 * stormFactor : 0;
  const turbPitch = state.onGround ? 0 : Math.sin(state.simTime * 3.1) * 0.08 * stormFactor;
  const turbRoll = state.onGround ? 0 : Math.cos(state.simTime * 2.4) * 0.14 * stormFactor;

  const basis = computeAircraftBasis(state.yaw, state.pitch, state.roll);
  const effectiveGearHeight =
    spec.bellyHeight + (spec.gearHeight - spec.bellyHeight) * state.gearProgress;

  // Air-relative velocity
  const avx = state.vx - gustX;
  const avy = state.vy;
  const avz = state.vz - gustZ;
  const speedSq = avx * avx + avy * avy + avz * avz;
  const airspeed = Math.sqrt(speedSq);
  state.airspeed = airspeed;

  // Forward speed component & angle of attack
  const fwdSpeed = avx * basis.fx + avy * basis.fy + avz * basis.fz;
  const upSpeed = avx * basis.ux + avy * basis.uy + avz * basis.uz;
  const aoa = airspeed > 6 ? clamp(Math.atan2(-upSpeed, Math.max(4, Math.abs(fwdSpeed))), -0.65, 0.65) : 0;
  state.aoa = aoa;

  // Rotational authority scales with dynamic pressure
  const controlAuth = clamp(airspeed / 48, 0.15, 1.15);

  if (state.onGround) {
    // Ground steering with A/D (roll or yaw inputs)
    const steerInput = clamp(input.yaw * 0.9 - input.roll * 0.65, -1, 1);
    const groundSpeed = Math.hypot(state.vx, state.vz);
    if (groundSpeed > 1) {
      const steerRate = steerInput * 0.68 * clamp(groundSpeed / 14, 0.15, 1);
      state.yaw = wrapAngle(state.yaw + steerRate * dt);
    }

    // Rotate nose up on takeoff run when fast enough
    const canRotate = airspeed > spec.takeoffSpeed * 0.72;
    const targetPitchRate = canRotate ? input.pitch * 0.95 : 0;
    state.pitchRate += (targetPitchRate - state.pitchRate) * (1 - Math.exp(-7 * dt));
    state.pitch = clamp(state.pitch + state.pitchRate * dt, -0.04, 0.34);

    // Keep wings level on ground
    state.roll *= Math.exp(-8 * dt);
    state.rollRate = 0;
  } else {
    // Smooth fly-by-wire damped angular response
    const targetPitchRate = input.pitch * spec.pitchRateMax * controlAuth + turbPitch;
    const targetRollRate = input.roll * spec.rollRateMax * controlAuth + turbRoll;
    // Gentle bank-to-turn coordination so turns feel natural and responsive
    const bankTurn = -Math.sin(state.roll) * 0.32 * clamp(airspeed / 75, 0.25, 1);
    const targetYawRate = input.yaw * spec.yawRateMax * controlAuth + bankTurn;

    const rotDamp = 1 - Math.exp(-7.5 * dt);
    state.pitchRate += (targetPitchRate - state.pitchRate) * rotDamp;
    state.rollRate += (targetRollRate - state.rollRate) * rotDamp;
    state.yawRate += (targetYawRate - state.yawRate) * rotDamp;

    state.pitch = clamp(state.pitch + state.pitchRate * dt, -1.28, 1.28);
    state.roll = wrapAngle(state.roll + state.rollRate * dt);
    state.yaw = wrapAngle(state.yaw + state.yawRate * dt);

    // Gentle auto-leveling when pilot releases roll near level flight
    if (Math.abs(input.roll) < 0.05 && Math.abs(state.roll) < 0.4) {
      state.roll *= Math.exp(-0.65 * dt);
    }
  }

  // Recompute basis after rotation
  const b = computeAircraftBasis(state.yaw, state.pitch, state.roll);

  // Aerodynamic forces (air density decreases subtly with altitude)
  const rho = 1.225 * Math.exp(-Math.max(0, state.y) / 9200);
  const q = 0.5 * rho * speedSq;

  // Lift coefficient with stall falloff past critical AoA (~18 deg)
  const flapLift = state.flaps * 0.32;
  const criticalAoa = 0.32 + state.flaps * 0.06;
  let cl = 0.22 + aoa * 4.6 + flapLift;
  state.stalling = false;
  if (!state.onGround && airspeed < spec.stallSpeed && state.y > 28) {
    state.stalling = true;
    cl *= clamp(airspeed / spec.stallSpeed, 0.25, 1);
  } else if (Math.abs(aoa) > criticalAoa && airspeed > 18) {
    state.stalling = true;
    const excess = Math.abs(aoa) - criticalAoa;
    cl *= Math.max(0.35, 1 - excess * 2.1);
  }

  // Ground effect bonus near deck or runway
  const surfBelow = sampleSurfaceAt(state.x, state.z, state.simTime, stormFactor, state.y);
  const agl = Math.max(0, state.y - effectiveGearHeight - surfBelow.height);
  const groundEffect = agl < 14 ? 1 + (1 - agl / 14) * 0.16 : 1;

  // Thrust
  const thrustMag =
    thrustAvail *
    (state.afterburner
      ? spec.afterburnerThrust
      : spec.maxThrust * Math.pow(state.throttle, 1.08));

  // Drag (parasitic + induced + gear + flaps + airbrake)
  const cd0 = 0.022 + state.gearProgress * 0.026 + state.flaps * 0.018 + (state.brakes && !state.onGround ? 0.055 : 0);
  const cd = cd0 + (cl * cl) * 0.045;
  const dragMag = q * spec.wingArea * cd;
  const liftMag = q * spec.wingArea * cl * groundEffect;

  // Sum forces in world space
  let fx = b.fx * thrustMag + b.ux * liftMag;
  let fy = b.fy * thrustMag + b.uy * liftMag - spec.mass * GRAVITY;
  let fz = b.fz * thrustMag + b.uz * liftMag;

  if (airspeed > 0.1) {
    fx -= (avx / airspeed) * dragMag;
    fy -= (avy / airspeed) * dragMag;
    fz -= (avz / airspeed) * dragMag;
  }

  // Velocity integration
  state.vx += (fx / spec.mass) * dt;
  state.vy += (fy / spec.mass) * dt;
  state.vz += (fz / spec.mass) * dt;

  // Align velocity slightly toward nose direction in flight (realistic directional stability / sideslip damping)
  if (!state.onGround && airspeed > 20) {
    const newSpeed = Math.hypot(state.vx, state.vy, state.vz);
    const clampedSpeed = Math.min(newSpeed, spec.maxSpeed * (state.afterburner ? 1.15 : 0.92));
    const align = 1 - Math.exp(-2.4 * dt);
    const tvx = b.fx * clampedSpeed;
    const tvy = b.fy * clampedSpeed - (state.stalling ? 8.5 : 0);
    const tvz = b.fz * clampedSpeed;
    state.vx += (tvx - state.vx) * align;
    state.vy += (tvy - state.vy) * align;
    state.vz += (tvz - state.vz) * align;
  } else if (state.onGround) {
    // Ground rolling alignment + wheel friction & brakes
    const groundSpd = Math.hypot(state.vx, state.vz);
    const maxGroundSpd = Math.min(spec.maxSpeed * 0.8, 125);
    const spd = Math.min(groundSpd, maxGroundSpd);
    const friction = state.brakes ? 1.9 : 0.08;
    const dampedSpd = Math.max(0, spd * Math.exp(-friction * dt));
    const fwdDot = state.vx * Math.sin(state.yaw) + state.vz * Math.cos(state.yaw);
    const dir = fwdDot >= -0.5 ? 1 : -1;
    state.vx = Math.sin(state.yaw) * dampedSpd * dir;
    state.vz = Math.cos(state.yaw) * dampedSpd * dir;
    if (state.throttle < 0.05 && state.brakes && dampedSpd < 1.0) {
      state.vx = 0;
      state.vz = 0;
    }
  }

  // Track G-load
  const rawG = liftMag / (spec.mass * GRAVITY);
  state.gLoad += (clamp(rawG, -2.5, 9.5) - state.gLoad) * (1 - Math.exp(-6 * dt));

  // Integrate position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // World soft boundary turn-back (keep within expanded open world 6200m radius)
  const worldR = Math.hypot(state.x, state.z);
  if (worldR > 6200) {
    const pull = 6200 / worldR;
    state.x *= pull;
    state.z *= pull;
    state.yaw = wrapAngle(Math.atan2(-state.x, -state.z));
  }

  // Max ceiling
  if (state.y > 2400) {
    state.y = 2400;
    if (state.vy > 0) state.vy = 0;
  }

  // Ground / carrier deck / ski-jump / water collision resolution
  const surf = sampleSurfaceAt(state.x, state.z, state.simTime, stormFactor, state.y);
  const contactY = surf.height + effectiveGearHeight;

  // Check carrier island superstructure collision
  if (surf.surface === 'carrier' && surf.islandBlocked && state.y < CARRIER.deckHeight + 24) {
    state.crashed = true;
    state.crashReason = 'TCG Anadolu komuta adasına çarpıldı!';
    state.onGround = false;
    return;
  }

  if (state.y <= contactY) {
    const sinkRate = -state.vy;
    const prevWasAirborne = !state.onGround;

    // Water contact check
    if (surf.surface === 'water') {
      state.y = surf.height + spec.bellyHeight;
      state.crashed = true;
      state.crashReason = 'Denize düşüldü! Z tuşu ile geri alabilirsiniz.';
      state.onGround = true;
      state.groundSurface = 'water';
      return;
    }

    // Excessive sink rate or inverted impact or gear retracted crash
    const gearReady = state.gearProgress > 0.72;
    const inverted = Math.abs(state.roll) > 0.85 || Math.abs(state.pitch) > 0.65;
    if (prevWasAirborne && (sinkRate > 12.5 || inverted || (!gearReady && sinkRate > 3.5))) {
      state.y = contactY;
      state.crashed = true;
      state.groundSurface = surf.surface;
      state.crashReason = !gearReady
        ? 'İniş takımları kapalıyken sert çarpışma!'
        : inverted
          ? 'Dengesiz açıyla pist/güverte çarpışması!'
          : 'Aşırı dikey hızla sert iniş kazası!';
      return;
    }

    // Safe touchdown or rolling on carrier/runway/terrain
    state.y = contactY;
    state.onGround = true;
    state.groundSurface = surf.surface;

    // If launching off the TCG Anadolu ski-jump ramp, impart upward ramp velocity!
    if (surf.surface === 'carrier' && surf.slopePitch > 0.01) {
      const fwdSpd = Math.max(0, state.vx * Math.sin(state.yaw) + state.vz * Math.cos(state.yaw));
      const desiredVy = fwdSpd * Math.tan(surf.slopePitch);
      state.vy = Math.max(state.vy, desiredVy);
      state.pitch = Math.max(state.pitch, surf.slopePitch * 0.9);
      // Launch right off the ramp lip if moving fast enough!
      if (state.z > CARRIER.skiJumpEndZ - 6 && fwdSpd > 26) {
        state.onGround = false;
        state.groundSurface = 'none';
        state.vy = Math.max(desiredVy + 4.5, 9.5);
        state.pitch = Math.max(state.pitch, 0.2);
      }
    } else {
      // Gentle carrier arresting wire assist when landing on TCG Anadolu with gear down
      if (surf.surface === 'carrier' && prevWasAirborne && gearReady && state.throttle < 0.65) {
        state.vx *= 0.55;
        state.vz *= 0.55;
      }
      if (state.vy < 0) state.vy = 0;

      // Lift off when nose is pitched up and lift exceeds weight
      const liftEnough = liftMag > spec.mass * GRAVITY * 1.02 && airspeed > spec.takeoffSpeed * 0.85;
      if (liftEnough && state.pitch > 0.06) {
        state.onGround = false;
        state.groundSurface = 'none';
        state.vy = Math.max(state.vy, (liftMag - spec.mass * GRAVITY) / spec.mass * 1.2 + 2.5);
      }
    }

    // Soft off-runway rough terrain drag
    if (surf.surface === 'terrain') {
      const terrSlope = terrainHeightAt(state.x, state.z);
      void terrSlope;
      if (Math.hypot(state.vx, state.vz) > 48 && prevWasAirborne) {
        state.crashed = true;
        state.crashReason = 'Araziye yüksek hızlı çarpışma!';
      }
      state.vx *= Math.exp(-1.1 * dt);
      state.vz *= Math.exp(-1.1 * dt);
    }
  } else {
    state.onGround = false;
    state.groundSurface = 'none';
  }
}

/**
 * Fixed-capacity ring buffer storing the last ~12 seconds of flight history for instant rewind.
 */
export class RewindBuffer {
  private readonly capacity: number;
  private readonly items: RewindSnapshot[] = [];
  private sampleAccum = 0;
  private readonly sampleInterval = 0.1; // 10 Hz

  constructor(capacity = 120) {
    this.capacity = capacity;
  }

  clear(): void {
    this.items.length = 0;
    this.sampleAccum = 0;
  }

  get size(): number {
    return this.items.length;
  }

  get percentFull(): number {
    return Math.round((this.items.length / this.capacity) * 100);
  }

  record(state: FlightState, dt: number): void {
    if (state.crashed) return;
    this.sampleAccum += dt;
    if (this.sampleAccum < this.sampleInterval) return;
    this.sampleAccum = 0;
    const snap: RewindSnapshot = {
      x: state.x,
      y: state.y,
      z: state.z,
      vx: state.vx,
      vy: state.vy,
      vz: state.vz,
      yaw: state.yaw,
      pitch: state.pitch,
      roll: state.roll,
      yawRate: state.yawRate,
      pitchRate: state.pitchRate,
      rollRate: state.rollRate,
      throttle: state.throttle,
      afterburner: state.afterburner,
      gearProgress: state.gearProgress,
      gearTarget: state.gearTarget,
      canopyProgress: state.canopyProgress,
      canopyTarget: state.canopyTarget,
      airspeed: state.airspeed,
      onGround: state.onGround,
      groundSurface: state.groundSurface,
      fuel: state.fuel,
      simTime: state.simTime,
    };
    if (this.items.length >= this.capacity) {
      this.items.shift();
    }
    this.items.push(snap);
  }

  /**
   * Pops the most recent snapshot and applies it to the live FlightState.
   * Returns false if buffer is empty.
   */
  stepRewind(state: FlightState, steps = 1): boolean {
    if (this.items.length === 0) return false;
    let snap: RewindSnapshot | undefined;
    for (let i = 0; i < steps && this.items.length > 0; i++) {
      snap = this.items.pop();
    }
    if (!snap) return false;
    Object.assign(state, snap);
    state.crashed = false;
    state.crashReason = '';
    state.stalling = false;
    return true;
  }
}
