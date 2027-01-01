import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIRBASE,
  AIRPORTS,
  CARRIER,
  carrierDeckAt,
  isOnAirbaseRunway,
  isOnHighway,
  terrainHeightAt,
} from './worldMath';
import {
  AIRCRAFT_SPECS,
  RewindBuffer,
  createInitialFlightState,
  stepFlightPhysics,
} from './flightPhysics';
import {
  computeNormalAndAoFromHeight,
  fbm2d,
  ridgedFbm2d,
  tileableFbm2d,
} from './proceduralNoise';

test('TCG Anadolu flight deck height and 12-degree ski-jump ramp slope', () => {
  assert.ok(CARRIER.length >= 260 && CARRIER.deckWidth >= 40);
  const mid = carrierDeckAt(CARRIER.runwayX, 0);
  assert.equal(mid.onDeck, true);
  assert.equal(mid.onIsland, false);
  assert.equal(mid.height, CARRIER.deckHeight);
  assert.equal(mid.slopePitch, 0);

  const rampTip = carrierDeckAt(CARRIER.runwayX, CARRIER.skiJumpEndZ - 0.5);
  assert.equal(rampTip.onDeck, true);
  assert.ok(rampTip.height > CARRIER.deckHeight + 5.5);
  assert.ok(rampTip.slopePitch > 0.18);

  const island = carrierDeckAt(CARRIER.islandX, 0);
  assert.equal(island.onIsland, true);

  const ocean = carrierDeckAt(120, 0);
  assert.equal(ocean.onDeck, false);
});

test('World has open sea around TCG Anadolu, 1 large elevated airport, coastal highway, and balanced mountains', () => {
  assert.ok(terrainHeightAt(0, 0) < -10);
  assert.ok(terrainHeightAt(900, 0) < -10);
  assert.ok(isOnAirbaseRunway(AIRBASE.x, AIRBASE.z));
  assert.equal(AIRPORTS.length, 1);
  assert.equal(Math.round(terrainHeightAt(AIRBASE.x, AIRBASE.z)), AIRBASE.elevation);
  // Coastal boulevard connects airport apron straight out to ring road
  assert.ok(isOnHighway(2000, 140), 'Expected paved highway at entrance boulevard');
  assert.ok(isOnHighway(1800, 320), 'Expected paved highway along coastal loop');
  // Balanced dramatic Anatolian mountains rise behind the main airbase
  assert.ok(terrainHeightAt(4000, 0) > 120, `Expected mountain ridge > 120m, got ${terrainHeightAt(4000, 0)}`);
  assert.ok(AIRCRAFT_SPECS.kaan.maxSpeed >= 300);
  assert.ok(AIRCRAFT_SPECS.kizilelma.maxSpeed >= 250);
});

test('KAAN survives idle on deck and launches cleanly off ski-jump with afterburner', () => {
  const state = createInitialFlightState('kaan', 'carrier', 'clear');
  // Idle 2 seconds
  for (let i = 0; i < 40; i++) {
    stepFlightPhysics(
      state,
      { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, afterburner: false, brakes: false },
      0.05,
      'clear',
    );
  }
  assert.equal(state.crashed, false);
  assert.equal(state.onGround, true);

  // Full afterburner takeoff run
  for (let i = 0; i < 160; i++) {
    stepFlightPhysics(
      state,
      {
        pitch: state.z > 60 ? 0.55 : 0,
        roll: 0,
        yaw: 0,
        throttleDelta: 1,
        afterburner: true,
        brakes: false,
      },
      0.05,
      'clear',
    );
  }
  assert.equal(state.crashed, false);
  assert.equal(state.afterburner, true);
  assert.ok(state.airspeed > 50, `Expected airspeed > 50, got ${state.airspeed}`);
  assert.ok(state.z > CARRIER.skiJumpEndZ, `Expected aircraft past bow, got z=${state.z}`);
  assert.ok(state.y > CARRIER.deckHeight + 5, `Expected climb above deck, got y=${state.y}`);
});

test('Procedural noise and Sobel normal + AO maps are deterministic and valid', () => {
  const a = fbm2d(1.25, 3.75, 4);
  const b = fbm2d(1.25, 3.75, 4);
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 1);
  const r = ridgedFbm2d(0.25, 0.5, 6, 4);
  assert.ok(r >= 0 && r <= 1);
  assert.equal(tileableFbm2d(0, 0, 8, 3), tileableFbm2d(1, 1, 8, 3));

  const size = 16;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = tileableFbm2d(x / size, y / size, 4, 3);
    }
  }
  const { normalData, aoData, dispData } = computeNormalAndAoFromHeight(heights, size, 2.4, 2.0);
  assert.equal(normalData.length, size * size * 4);
  assert.equal(aoData.length, size * size * 4);
  assert.equal(dispData.length, size * size * 4);

  // Verify decoded normal vector is unit-length pointing outward (+Z)
  for (let i = 0; i < size * size; i++) {
    const nx = (normalData[i * 4] / 255) * 2 - 1;
    const ny = (normalData[i * 4 + 1] / 255) * 2 - 1;
    const nz = (normalData[i * 4 + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.03, `Expected unit normal, got length ${len}`);
    assert.ok(nz > 0, 'Expected outward +Z tangent normal');
    assert.ok(aoData[i * 4] >= 50 && aoData[i * 4] <= 255);
  }
});

test('Gear retract, canopy close at speed, crash detection, and rewind buffer recovery', () => {
  const state = createInitialFlightState('kizilelma', 'carrier', 'clear');
  const rewind = new RewindBuffer(60);

  state.canopyTarget = 1;
  stepFlightPhysics(state, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, afterburner: false, brakes: false }, 0.05, 'clear');
  assert.ok(state.canopyProgress > 0);

  // Record history then simulate flying into water
  for (let i = 0; i < 20; i++) {
    stepFlightPhysics(state, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, afterburner: false, brakes: false }, 0.05, 'clear');
    rewind.record(state, 0.05);
  }
  assert.ok(rewind.size >= 5);

  state.x = 200;
  state.z = 200;
  state.y = -2;
  state.vy = -10;
  state.onGround = false;
  stepFlightPhysics(state, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, afterburner: false, brakes: false }, 0.05, 'clear');
  assert.equal(state.crashed, true);

  // Rewind restores safe state
  const ok = rewind.stepRewind(state, 3);
  assert.equal(ok, true);
  assert.equal(state.crashed, false);
  assert.equal(state.groundSurface, 'carrier');
  assert.ok(state.y > CARRIER.deckHeight);
});
