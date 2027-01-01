export type AircraftId = 'kaan' | 'kizilelma';
export type WeatherMode = 'clear' | 'fog' | 'storm' | 'snow';
export type TimeOfDayMode = 'day' | 'sunset' | 'night' | 'auto';
export type CameraMode = 'chase' | 'cockpit' | 'orbit' | 'carrier';
export type ControlEntity = 'aircraft' | 'pilot' | 'vehicle' | 'motor' | 'gcs';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GraphicsPreset = 'auto' | 'hd620' | 'high';
export type WeaponId = 'gokdogan' | 'bozdogan' | 'som' | 'maml' | 'tolun';

export interface WeaponSpec {
  id: WeaponId;
  label: string;
  speed: number;
  damage: number;
  turnRate: number;
  range: number;
  forAircraft: AircraftId;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  gokdogan: { id: 'gokdogan', label: 'Gökdoğan', speed: 420, damage: 100, turnRate: 5.5, range: 3600, forAircraft: 'kaan' },
  bozdogan: { id: 'bozdogan', label: 'Bozdoğan', speed: 370, damage: 100, turnRate: 9.2, range: 2200, forAircraft: 'kaan' },
  som: { id: 'som', label: 'SOM Seyir', speed: 310, damage: 180, turnRate: 4.1, range: 5200, forAircraft: 'kaan' },
  maml: { id: 'maml', label: 'MAM-L', speed: 290, damage: 100, turnRate: 7.4, range: 3200, forAircraft: 'kizilelma' },
  tolun: { id: 'tolun', label: 'Tolun', speed: 265, damage: 150, turnRate: 4.8, range: 4400, forAircraft: 'kizilelma' },
};

export interface UserSettings {
  mouseSensitivity: number; // 0.4..2.0
  invertY: boolean;
  engineVol: number; // 0..1
  sfxVol: number; // 0..1
  radioVol: number; // 0..1
  fpsCap: 0 | 30 | 60;
  colorGrading: boolean;
}

export type MissionId =
  | 'free_flight'
  | 'carrier_landing'
  | 'air_intercept'
  | 'siha_strike'
  | 'base_explore'
  | 'storm_rescue'
  | 'canyon_low'
  | 'emergency_landing';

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
  initialFuel?: number;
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
  kind?: 'air' | 'sea' | 'ground';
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
  debriefGrade: 'S' | 'A' | 'B' | 'C';
  lastLandingVsMs: number;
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
  pullUpWarning: boolean;
  crashed: boolean;
  crashReason: string;
  fuelPct: number;
  refueling: boolean;
  // Rewind
  rewindAvailable: number;
  rewinding: boolean;
  // Combat, Weapons, Flares & Tactical Map
  activeWeapon: WeaponId;
  ammoMissiles: number;
  flaresCount: number;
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
  actionToast: string;
  // Interactions
  nearbyPrompt: string;
  carrierDistM: number;
  carrierBearingDeg: number;
  fps: number;
  graphicsPreset: GraphicsPreset;
  muted: boolean;
  elapsedSec: number;
  settings: UserSettings;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'free_flight',
    title: 'Serbest Uçuş',
    subtitle: 'Sınırsız gökyüzü, TCG Anadolu, Ege Ana Üssü ve dağlık kıyılarda serbest uçuş',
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
    subtitle: 'Hava, deniz ve kara hedeflerini bul (Q silah, T kilit, Space füze, X flare)',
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
    subtitle: 'Konteynerden Kızılelma uçur (MAM-L / Tolun); F tuşuyla konteynere dön',
    aircraft: 'kizilelma',
    weather: 'clear',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    startAsGcs: true,
    waypoints: [],
  },
  {
    id: 'canyon_low',
    title: 'Alçak İrtifa Geçişi',
    subtitle: 'Kıyı ve dağ geçitlerinden radarın altında süzülerek kontrol noktalarını geç',
    aircraft: 'kaan',
    weather: 'clear',
    timeOfDay: 'day',
    startLocation: 'airbase',
    startAirborne: true,
    waypoints: [
      { x: 1700, y: 78, z: -600, label: 'Kuzey Boğazı', radius: 135 },
      { x: 1300, y: 72, z: -1400, label: 'Kıyı Vadisi', radius: 145 },
      { x: 500, y: 68, z: -1850, label: 'Ada Geçidi', radius: 145 },
      { x: 0, y: 65, z: -620, label: 'L400 Dönüş', radius: 140 },
    ],
  },
  {
    id: 'emergency_landing',
    title: 'Acil Durum İnişi',
    subtitle: 'Kritik yakıtla (%18) fırtına altında TCG Anadolu güvertesine güvenli iniş yap',
    aircraft: 'kaan',
    weather: 'storm',
    timeOfDay: 'sunset',
    startLocation: 'airbase',
    startAirborne: true,
    initialFuel: 18,
    requireCarrierLanding: true,
    waypoints: [
      { x: 0, y: 95, z: -760, label: 'Acil Yaklaşma', radius: 130 },
    ],
  },
  {
    id: 'storm_rescue',
    title: 'Fırtına İntikali',
    subtitle: 'Rüzgarlı fırtınada açık denizden Ege Ana Üssü pistine güvenli iniş yap',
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
