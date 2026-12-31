export type AircraftId = 'kaan' | 'kizilelma';
export type WeatherMode = 'clear' | 'fog' | 'storm' | 'snow';
export type TimeOfDayMode = 'day' | 'sunset' | 'night' | 'auto';
export type CameraMode = 'chase' | 'cockpit' | 'orbit' | 'carrier';
export type ControlEntity = 'aircraft' | 'pilot' | 'vehicle' | 'gcs';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GraphicsPreset = 'auto' | 'hd620' | 'high';

export type MissionId =
  | 'free_flight'
  | 'air_intercept'
  | 'siha_strike'
  | 'carrier_landing'
  | 'airport_tour'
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
  requireEnemyKills?: number;
  startAirborne?: boolean;
}

export interface FlightState {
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
  gearTarget: number;
  gearProgress: number;
  canopyTarget: number;
  canopyProgress: number;
  flaps: number;
  brakes: boolean;
  airspeed: number;
  aoa: number;
  gLoad: number;
  onGround: boolean;
  groundSurface: 'none' | 'carrier' | 'runway' | 'terrain' | 'water';
  stalling: boolean;
  crashed: boolean;
  crashReason: string;
  elevatorInput: number;
  aileronInput: number;
  rudderInput: number;
  fuel: number;
  aircraftId: AircraftId;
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

export interface MapMarkerEnemy {
  id: number;
  x: number;
  z: number;
  yaw: number;
  locked: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  entity: ControlEntity;
  aircraftId: AircraftId;
  cameraMode: CameraMode;
  weather: WeatherMode;
  timeOfDay: TimeOfDayMode;
  clockHours: number;
  missionId: MissionId;
  missionTitle: string;
  waypointIndex: number;
  waypointTotal: number;
  nextWaypointDist: number;
  nextWaypointBearing: number;
  missionComplete: boolean;
  missionOutcome: 'none' | 'victory' | 'crash';
  // Flight data
  playerX: number;
  playerZ: number;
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
  rewindAvailable: number;
  rewinding: boolean;
  // Combat, Missiles & Tactical Map
  ammoMissiles: number;
  lockTargetId: number | null;
  lockTargetName: string;
  lockDistM: number;
  lockReady: boolean;
  lockScreenX: number; // -1..1 normalized screen projection (0 if offscreen)
  lockScreenY: number;
  lockInView: boolean;
  missileCamActive: boolean;
  enemiesAlive: number;
  enemiesKilled: number;
  enemyKillGoal: number;
  mapEnemies: MapMarkerEnemy[];
  mapMissiles: Array<{ x: number; z: number }>;
  atcSubtitle: string;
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
    subtitle: 'Açık denizdeki TCG Anadolu ve 4 havalimanı arasında serbest görev',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'carrier',
    waypoints: [],
  },
  {
    id: 'air_intercept',
    title: 'Hava Sahası Önleme',
    subtitle: 'T ile düşman uçağa kilitlen, havada Space ile Gökdoğan füzesi ateşle',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'carrier',
    startAirborne: true,
    requireEnemyKills: 3,
    waypoints: [],
  },
  {
    id: 'siha_strike',
    title: 'Kızılelma SİHA Taarruzu',
    subtitle: 'YKİ konteynerinden Kızılelma uçur, 3 hedefi imha et (F ile YKİ/Uçak geçişi)',
    aircraft: 'kizilelma',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'carrier',
    startAsGcs: true,
    startAirborne: true,
    requireEnemyKills: 3,
    waypoints: [],
  },
  {
    id: 'carrier_landing',
    title: 'TCG Anadolu’ya İniş',
    subtitle: 'Ege Üssü’nden kalk, açık denizdeki geniş güverteye yumuşak iniş yap',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    waypoints: [
      { x: 1100, y: 140, z: -260, label: 'Kıyı Çıkışı', radius: 130 },
      { x: 0, y: 110, z: -720, label: 'Son Yaklaşma', radius: 120 },
      { x: 0, y: 50, z: -280, label: 'Pist Eşiği', radius: 95 },
    ],
    requireCarrierLanding: true,
  },
  {
    id: 'airport_tour',
    title: 'Havalimanları Devriyesi',
    subtitle: 'Ege, Kuzey, Akdeniz ve İzmir havalimanları üzerinden uçuş yap',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'airbase',
    waypoints: [
      { x: 920, y: 220, z: -2820, label: 'Kuzey Üssü', radius: 210 },
      { x: -2480, y: 220, z: -1880, label: 'Akdeniz Havalimanı', radius: 210 },
      { x: -2380, y: 220, z: 1560, label: 'İzmir Havalimanı', radius: 210 },
      { x: 0, y: 140, z: 0, label: 'TCG Anadolu', radius: 180 },
    ],
  },
  {
    id: 'storm_rescue',
    title: 'Fırtına Görevi',
    subtitle: 'Fırtınalı açık denizden Ege Ana Üssü’ne intikal et',
    aircraft: 'kaan',
    weather: 'storm',
    timeOfDay: 'sunset',
    startLocation: 'carrier',
    waypoints: [
      { x: 520, y: 95, z: 680, label: 'Deniz Sinyali 1', radius: 130 },
      { x: 1350, y: 120, z: 540, label: 'Kıyı Hattı', radius: 140 },
      { x: 2150, y: 120, z: 120, label: 'Ege Ana Üssü', radius: 160 },
    ],
  },
];
