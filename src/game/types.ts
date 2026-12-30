export type AircraftId = 'kaan' | 'kizilelma';
export type WeatherMode = 'clear' | 'fog' | 'storm' | 'snow';
export type TimeOfDayMode = 'day' | 'sunset' | 'night' | 'auto';
export type CameraMode = 'chase' | 'cockpit' | 'orbit' | 'carrier';
export type ControlEntity = 'aircraft' | 'pilot' | 'vehicle' | 'gcs';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GraphicsPreset = 'auto' | 'hd620' | 'high';

export type MissionId =
  | 'free_flight'
  | 'carrier_landing'
  | 'mountain_patrol'
  | 'siha_night_launch'
  | 'storm_rescue';

export interface MissionDef {
  id: MissionId;
  title: string;
  subtitle: string;
  aircraft: AircraftId;
  weather: WeatherMode;
  timeOfDay: TimeOfDayMode;
  startLocation: 'carrier' | 'airbase';
  waypoints: Array<{ x: number; y: number; z: number; label: string; radius: number }>;
  requireCarrierLanding?: boolean;
  startAsGcs?: boolean;
}

export interface FlightState {
  // Position in world space (meters, Y up)
  x: number;
  y: number;
  z: number;
  // Velocity in world space (m/s)
  vx: number;
  vy: number;
  vz: number;
  // Attitude (radians, Euler YXZ: yaw heading, pitch nose up +, roll right wing down +)
  yaw: number;
  pitch: number;
  roll: number;
  // Angular rates (rad/s)
  yawRate: number;
  pitchRate: number;
  rollRate: number;
  // Propulsion & surfaces
  throttle: number; // 0..1
  afterburner: boolean;
  gearTarget: number; // 0 = retracted, 1 = extended
  gearProgress: number; // 0..1 animated
  canopyTarget: number; // 0 = closed, 1 = open
  canopyProgress: number; // 0..1 animated
  flaps: number; // 0..1
  brakes: boolean;
  // Computed flight metrics
  airspeed: number; // m/s
  aoa: number; // radians
  gLoad: number;
  onGround: boolean;
  groundSurface: 'none' | 'carrier' | 'runway' | 'terrain' | 'water';
  stalling: boolean;
  crashed: boolean;
  crashReason: string;
  // Control surface visual deflections (-1..1)
  elevatorInput: number;
  aileronInput: number;
  rudderInput: number;
  // Fuel & mission progress
  fuel: number; // 0..100
  aircraftId: AircraftId;
  // Time stamp
  simTime: number;
}

export interface RewindSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  yawRate: number;
  pitchRate: number;
  rollRate: number;
  throttle: number;
  afterburner: boolean;
  gearProgress: number;
  gearTarget: number;
  canopyProgress: number;
  canopyTarget: number;
  airspeed: number;
  onGround: boolean;
  groundSurface: FlightState['groundSurface'];
  fuel: number;
  simTime: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  entity: ControlEntity;
  aircraftId: AircraftId;
  cameraMode: CameraMode;
  weather: WeatherMode;
  timeOfDay: TimeOfDayMode;
  clockHours: number; // 0..24
  missionId: MissionId;
  missionTitle: string;
  waypointIndex: number;
  waypointTotal: number;
  nextWaypointDist: number;
  nextWaypointBearing: number; // relative angle in deg
  missionComplete: boolean;
  missionOutcome: 'none' | 'victory' | 'crash';
  // Flight data
  speedKnots: number;
  speedKmh: number;
  altitudeM: number;
  aglM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  vsiMs: number;
  throttlePct: number;
  afterburner: boolean;
  gearDown: boolean;
  gearMoving: boolean;
  canopyOpen: boolean;
  flapsOn: boolean;
  brakesOn: boolean;
  onGround: boolean;
  groundSurface: FlightState['groundSurface'];
  aoaDeg: number;
  gLoad: number;
  stalling: boolean;
  crashed: boolean;
  crashReason: string;
  fuelPct: number;
  // Rewind
  rewindAvailable: number; // 0..100 %
  rewinding: boolean;
  // Interactions
  nearbyPrompt: string;
  carrierDistM: number;
  carrierBearingDeg: number;
  fps: number;
  graphicsPreset: GraphicsPreset;
  muted: boolean;
  elapsedSec: number;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'free_flight',
    title: 'Serbest Uçuş',
    subtitle: 'TCG Anadolu ve Ege kıyılarında serbest görev',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'carrier',
    waypoints: [],
  },
  {
    id: 'carrier_landing',
    title: 'TCG Anadolu’ya İniş',
    subtitle: 'Güverteye yaklaş, tekerlekleri aç ve yumuşak iniş yap',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    waypoints: [
      { x: 350, y: 120, z: -200, label: 'Kıyı Çıkışı', radius: 90 },
      { x: 0, y: 95, z: -480, label: 'Son Yaklaşma', radius: 85 },
      { x: 0, y: 42, z: -200, label: 'Pist Eşiği', radius: 70 },
    ],
    requireCarrierLanding: true,
  },
  {
    id: 'mountain_patrol',
    title: 'Dağ Geçidi Devriyesi',
    subtitle: 'Sisli havada dağlık kontrol noktalarından geç',
    aircraft: 'kaan',
    weather: 'fog',
    timeOfDay: 'day',
    startLocation: 'airbase',
    waypoints: [
      { x: 860, y: 180, z: 320, label: 'Vadi Girişi', radius: 95 },
      { x: 1180, y: 240, z: -200, label: 'Kartal Sırtı', radius: 95 },
      { x: 960, y: 200, z: -760, label: 'Kuzey Geçidi', radius: 95 },
      { x: 520, y: 150, z: -460, label: 'Deniz Dönüşü', radius: 95 },
    ],
  },
  {
    id: 'siha_night_launch',
    title: 'Kızılelma Gece Kalkışı',
    subtitle: 'Konteynerden SİHA’yı uzaktan kontrol et ve gece devriyesine çık',
    aircraft: 'kizilelma',
    weather: 'clear',
    timeOfDay: 'night',
    startLocation: 'carrier',
    startAsGcs: true,
    waypoints: [
      { x: 0, y: 80, z: 420, label: 'Rampa Tırmanışı', radius: 95 },
      { x: -340, y: 160, z: 680, label: 'Deniz Noktası', radius: 100 },
      { x: 240, y: 180, z: 220, label: 'Gemi Gözetleme', radius: 100 },
    ],
  },
  {
    id: 'storm_rescue',
    title: 'Fırtına Görevi',
    subtitle: 'Fırtınada dalgaların üzerinden alçak uçuşla üsse dön',
    aircraft: 'kaan',
    weather: 'storm',
    timeOfDay: 'sunset',
    startLocation: 'carrier',
    waypoints: [
      { x: -240, y: 65, z: 460, label: 'Sinyal 1', radius: 95 },
      { x: 260, y: 75, z: 720, label: 'Sinyal 2', radius: 95 },
      { x: 760, y: 105, z: 240, label: 'Hava Üssü', radius: 100 },
    ],
  },
];
