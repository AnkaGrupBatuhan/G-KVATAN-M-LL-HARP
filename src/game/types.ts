export type AircraftId = 'kaan' | 'kizilelma';
export type WeatherMode = 'clear' | 'fog' | 'storm' | 'snow';
export type TimeOfDayMode = 'day' | 'sunset' | 'night' | 'auto';
export type CameraMode = 'chase' | 'cockpit' | 'orbit' | 'carrier';
export type ControlEntity = 'aircraft' | 'pilot' | 'vehicle' | 'motor' | 'gcs';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GraphicsPreset = 'auto' | 'hd620' | 'high';

export type MissionId =
  | 'free_flight'
  | 'carrier_landing'
  | 'air_intercept'
  | 'siha_strike'
  | 'base_explore'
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
  startAsPilot?: boolean;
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
  lockProgress: number;
  lockScreenX: number;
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
    subtitle: 'TCG Anadolu, büyük Ege Ana Üssü ve dağlık kıyılarda sınırsız serbest uçuş',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'carrier',
    waypoints: [],
  },
  {
    id: 'base_explore',
    title: 'Üs, Konteyner ve Otoban',
    subtitle: 'Ege Üssü’nde pilot olarak başla; konteynere gir, 4x4 veya motorla otobanda gez',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'airbase',
    startAsPilot: true,
    waypoints: [],
  },
  {
    id: 'carrier_landing',
    title: 'TCG Anadolu’ya İniş',
    subtitle: 'Ege Ana Üssü’nden kalk, dağları aş ve açık denizdeki L400 güvertesine in',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    waypoints: [
      { x: 1180, y: 150, z: -260, label: 'Kıyı Çıkışı', radius: 135 },
      { x: 0, y: 115, z: -720, label: 'Son Yaklaşma', radius: 120 },
      { x: 0, y: 50, z: -280, label: 'Pist Eşiği', radius: 95 },
    ],
    requireCarrierLanding: true,
  },
  {
    id: 'air_intercept',
    title: 'Hava Sahası Önleme',
    subtitle: 'Geniş haritaya dağılmış düşmanları görsel menzilde bul (T kilit, Space füze)',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'airbase',
    startAirborne: true,
    requireEnemyKills: 3,
    waypoints: [],
  },
  {
    id: 'siha_strike',
    title: 'Kızılelma YKİ Operasyonu',
    subtitle: 'Konteynerden Kızılelma uçur; F tuşuyla insan olarak konteynere dön',
    aircraft: 'kizilelma',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    startAsGcs: true,
    waypoints: [],
  },
  {
    id: 'storm_rescue',
    title: 'Fırtına İntikali',
    subtitle: 'Fırtınalı açık denizden Ege Ana Üssü pistine güvenli iniş yap',
    aircraft: 'kaan',
    weather: 'storm',
    timeOfDay: 'sunset',
    startLocation: 'carrier',
    waypoints: [
      { x: 640, y: 120, z: 680, label: 'Deniz Sinyali', radius: 135 },
      { x: 1520, y: 140, z: 540, label: 'Kıyı Hattı', radius: 145 },
      { x: 2240, y: 115, z: 0, label: 'Ege Ana Üssü', radius: 165 },
    ],
  },
];
