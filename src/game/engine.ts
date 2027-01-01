import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  buildKaanModel,
  buildKizilelmaModel,
  type AircraftRig,
} from './aircraftModels';
import { AudioEngine } from './audioEngine';
import { buildEnemyFighterModel, buildMissileModel } from './combatModels';
import {
  RewindBuffer,
  computeAircraftBasis,
  createAirborneFlightState,
  createInitialFlightState,
  stepFlightPhysics,
  type FlightInput,
} from './flightPhysics';
import { createOceanSystem, createSkySystem } from './oceanAndSky';
import { createTextureLibrary } from './textures';
import {
  MISSIONS,
  WEAPON_SPECS,
  type AircraftId,
  type CameraMode,
  type ControlEntity,
  type FlightState,
  type GamePhase,
  type GraphicsPreset,
  type HudSnapshot,
  type MissionDef,
  type MissionId,
  type TimeOfDayMode,
  type UserSettings,
  type WeaponId,
  type WeatherMode,
} from './types';
import {
  AIRBASE,
  AIRPORTS,
  CARRIER,
  CARRIER_GCS_POS,
  findAirportAt,
  sampleSurfaceAt,
  terrainHeightAt,
} from './worldMath';
import {
  buildContainerComplex,
  buildEscortFrigate,
  buildMotorcycleModel,
  buildPatrolHelo,
  buildPilotModel,
  buildRadarTarget,
  buildTacticalVehicle,
  buildTargetBoat,
  buildTcgAnadolu,
  buildTerrainAndAirbase,
} from './worldModels';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpPartCol = new THREE.Color();

const COLOR_GRADING_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uShadowTint: { value: new THREE.Color(0.94, 0.97, 1.05) },
    uHighlightTint: { value: new THREE.Color(1.03, 1.0, 0.95) },
    uVignette: { value: 0.16 },
    uNightMix: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uNightMix;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // Split-tone linear color grading (cool shadows, warm sunlit highlights)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMix = smoothstep(0.18, 0.85, lum);
      vec3 tint = mix(uShadowTint, uHighlightTint, hiMix);
      col *= mix(vec3(1.0), tint, 0.55);

      // Vibrance / Saturation boost
      vec3 gray = vec3(lum);
      col = max(mix(gray, col, uSaturation), vec3(0.0));

      // Gentle filmic S-curve contrast around mid-gray (preserving linear HDR headroom for OutputPass ACES)
      vec3 curved = pow(col, vec3(uContrast));
      col = mix(col, curved, 0.68);

      // Night blue-hour atmospheric grade
      col = mix(col, col * vec3(0.86, 0.94, 1.12), uNightMix * 0.45);

      // Subtle optical lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.1;
      col *= clamp(vig, 0.65, 1.0);

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

interface EnemyJet {
  id: number;
  name: string;
  kind: 'air' | 'sea' | 'ground';
  mesh: THREE.Group;
  flame: THREE.Mesh | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  centerX: number;
  centerZ: number;
  orbitR: number;
  orbitAng: number;
  orbitDir: 1 | -1;
  alt: number;
  alive: boolean;
  respawnTimer: number;
}

interface ActiveMissile {
  id: number;
  mesh: THREE.Group;
  flame: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  life: number;
  targetId: number | null;
}

interface ExplosionFx {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

function detectGpuTier(): { isSoftwareGl: boolean; isLowSpecGpu: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { isSoftwareGl: false, isLowSpecGpu: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    const isLowSpecGpu =
      isSoftwareGl || /Intel.*(HD|UHD|Iris|Graphics)|HD\s*620|HD\s*520|UHD\s*620/i.test(gpu);
    return { isSoftwareGl, isLowSpecGpu };
  } catch {
    return { isSoftwareGl: false, isLowSpecGpu: true };
  }
}

export class GokvatanEngine {
  private readonly container: HTMLElement;
  private readonly onHud: (snap: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private readonly isLowSpecGpu: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private audio = new AudioEngine();
  private textures!: ReturnType<typeof createTextureLibrary>;
  private sky!: ReturnType<typeof createSkySystem>;
  private ocean!: ReturnType<typeof createOceanSystem>;
  private carrier!: ReturnType<typeof buildTcgAnadolu>;
  private containerBay!: ReturnType<typeof buildContainerComplex>;
  private vehicle!: ReturnType<typeof buildTacticalVehicle>;
  private motor!: ReturnType<typeof buildMotorcycleModel>;
  private pilot!: ReturnType<typeof buildPilotModel>;
  private kaanRig!: AircraftRig;
  private kizilelmaRig!: AircraftRig;
  private contactShadow!: THREE.Mesh;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.FogExp2;
  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private colorGradePass: ShaderPass | null = null;
  private weatherPoints!: THREE.Points;
  private weatherPosArr!: Float32Array;
  private waypointMeshes: THREE.Mesh[] = [];
  private exhaustPuffs: THREE.InstancedMesh;
  private puffData: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
  }> = [];
  private puffIdx = 0;
  private dummyObj = new THREE.Object3D();

  // Living world escort ships, patrolling helicopter & AI wingman
  private escortFrigate!: THREE.Group;
  private patrolHelo!: ReturnType<typeof buildPatrolHelo>;

  // Combat, Enemies, Missiles, Weapons, Flares & Explosions
  private enemies: EnemyJet[] = [];
  private missiles: ActiveMissile[] = [];
  private explosions: ExplosionFx[] = [];
  private nextMissileId = 1;
  private activeWeapon: WeaponId = 'gokdogan';
  private ammoMissiles = 12;
  private flaresCount = 30;
  private flareCooldown = 0;
  private missileCooldown = 0;
  private lockTargetId: number | null = null;
  private lockTimer = 0;
  private lockBeepAccum = 0;
  private lockSpokenForId: number | null = null;
  private missileCamId: number | null = null;
  private missileCamTimer = 0;
  private enemiesKilled = 0;
  private lastLandingVsMs = 0;
  private prevAfterburner = false;
  private pullUpTimer = 0;
  private refueling = false;

  // ATC subtitles, transient feedback toasts & settings
  private atcSubtitle = '';
  private atcTimer = 0;
  private actionToast = '';
  private toastTimer = 0;
  private prevOnGround = true;
  private settings: UserSettings = {
    mouseSensitivity: 1.0,
    invertY: false,
    engineVol: 0.9,
    sfxVol: 0.9,
    radioVol: 1.0,
    fpsCap: 0,
    colorGrading: true,
  };

  // Simulation state (persistent per-aircraft parked states!)
  private phase: GamePhase = 'title';
  private entity: ControlEntity = 'aircraft';
  private cameraMode: CameraMode = 'chase';
  private weather: WeatherMode = 'clear';
  private timeOfDay: TimeOfDayMode = 'day';
  private graphicsPreset: GraphicsPreset = 'auto';
  private clockHours = 10.5;
  private mission: MissionDef = MISSIONS[0];
  private waypointIndex = 0;
  private missionComplete = false;
  private missionOutcome: 'none' | 'victory' | 'crash' = 'none';
  private activeAircraftId: AircraftId = 'kaan';
  private aircraftStates: Record<AircraftId, FlightState> = {
    kaan: createInitialFlightState('kaan', 'carrier', 'clear'),
    kizilelma: (() => {
      const k = createInitialFlightState('kizilelma', 'airbase', 'clear');
      k.x = AIRBASE.kizilelmaParkPos.x;
      k.y = AIRBASE.kizilelmaParkPos.y;
      k.z = AIRBASE.kizilelmaParkPos.z;
      k.yaw = Math.PI * 0.5;
      k.groundSurface = 'runway';
      return k;
    })(),
  };
  private rewind = new RewindBuffer(120);
  private rewinding = false;

  // Pilot, 4x4 tactical vehicle & sport motorcycle
  private pilotPos = new THREE.Vector3(AIRBASE.containerInsidePos.x, AIRBASE.containerInsidePos.y, AIRBASE.containerInsidePos.z);
  private pilotYaw = -Math.PI * 0.5;
  private pilotVy = 0;
  private pilotWalkPhase = 0;
  private vehiclePos = new THREE.Vector3(AIRBASE.vehicleSpawn.x, AIRBASE.vehicleSpawn.y, AIRBASE.vehicleSpawn.z);
  private vehicleYaw = 0;
  private vehicleSpeed = 0;
  private motorPos = new THREE.Vector3(AIRBASE.motorSpawn.x, AIRBASE.motorSpawn.y, AIRBASE.motorSpawn.z);
  private motorYaw = Math.PI * 0.5;
  private motorSpeed = 0;
  private motorLean = 0;

  // Input & camera orbit
  private keys = new Set<string>();
  private orbitYaw = 0.72;
  private orbitPitch = 0.24;
  private orbitDist = 29;
  private draggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraTrauma = 0;

  // Loop timers
  private frameId = 0;
  private lastTime = 0;
  private totalTime = 0;
  private elapsedSec = 0;
  private hudEmitAccum = 0;
  private mfdEmitAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fps = 60;
  private disposed = false;
  private resizeObs: ResizeObserver | null = null;

  constructor(container: HTMLElement, onHud: (snap: HudSnapshot) => void, autoStart = false) {
    this.container = container;
    this.onHud = onHud;
    const tier = detectGpuTier();
    this.isSoftwareGl = tier.isSoftwareGl;
    this.isLowSpecGpu = tier.isLowSpecGpu;

    this.audio.setAtcSubtitleListener((txt) => {
      this.atcSubtitle = txt;
      this.atcTimer = 5.5;
    });

    this.exhaustPuffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), 1);

    this.initScene();
    this.spawnEnemies();
    this.bindEvents();

    if (autoStart) {
      this.startGame(false);
    } else {
      document.body.dataset.state = 'title';
      this.emitHud();
    }

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private get flight(): FlightState {
    return this.aircraftStates[this.activeAircraftId];
  }

  private set flight(st: FlightState) {
    this.activeAircraftId = st.aircraftId;
    this.aircraftStates[st.aircraftId] = st;
  }

  private get effectiveLowSpec(): boolean {
    return this.graphicsPreset === 'hd620' || (this.graphicsPreset === 'auto' && this.isLowSpecGpu);
  }

  private initScene(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);

    const lowSpec = this.effectiveLowSpec;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !lowSpec,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.setPixelRatio(lowSpec ? 0.85 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = !lowSpec;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.debug.checkShaderErrors = false;
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#b6d4ec', 0.00014);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.25, 19000);
    this.camera.position.set(-22, 28, -126);

    this.sunLight = new THREE.DirectionalLight('#fff5dc', 1.6);
    this.sunLight.position.set(160, 220, 140);
    this.sunLight.castShadow = !lowSpec && !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 560;
    const d = 140;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool Blender-style rim/fill light for crisp stealth fuselage edges
    this.rimLight = new THREE.DirectionalLight('#93c5fd', 0.36);
    this.rimLight.position.set(-140, 80, -160);
    this.scene.add(this.rimLight);

    this.hemiLight = new THREE.HemisphereLight('#c8e2ff', '#2a3c35', 0.85);
    this.scene.add(this.hemiLight);

    const maxAniso = lowSpec ? 2 : this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTextureLibrary(maxAniso);

    this.sky = createSkySystem();
    this.scene.add(this.sky.mesh);

    this.ocean = createOceanSystem(lowSpec, this.sky.noiseTex);
    this.scene.add(this.ocean.mesh);

    this.carrier = buildTcgAnadolu(this.textures, lowSpec);
    this.scene.add(this.carrier.root);

    this.escortFrigate = buildEscortFrigate();
    this.escortFrigate.position.set(-280, 0, 120);
    this.scene.add(this.escortFrigate);

    this.patrolHelo = buildPatrolHelo();
    this.patrolHelo.root.position.set(160, 52, -90);
    this.scene.add(this.patrolHelo.root);

    const terrain = buildTerrainAndAirbase(this.textures, lowSpec);
    this.scene.add(terrain);

    this.containerBay = buildContainerComplex(this.textures);
    this.scene.add(this.containerBay.root);

    this.vehicle = buildTacticalVehicle();
    this.vehicle.root.position.copy(this.vehiclePos);
    this.scene.add(this.vehicle.root);

    this.motor = buildMotorcycleModel();
    this.motor.root.position.copy(this.motorPos);
    this.motor.root.rotation.y = this.motorYaw;
    this.scene.add(this.motor.root);

    this.pilot = buildPilotModel();
    this.pilot.root.visible = false;
    this.scene.add(this.pilot.root);

    this.kaanRig = buildKaanModel(this.textures, lowSpec);
    this.kizilelmaRig = buildKizilelmaModel(this.textures, lowSpec);
    this.scene.add(this.kaanRig.root);
    this.scene.add(this.kizilelmaRig.root);

    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 22),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.contactShadow);

    const count = lowSpec ? 320 : 650;
    this.weatherPosArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.weatherPosArr[i * 3] = (Math.random() - 0.5) * 200;
      this.weatherPosArr[i * 3 + 1] = Math.random() * 110;
      this.weatherPosArr[i * 3 + 2] = (Math.random() - 0.5) * 200;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPosArr, 3));
    this.weatherPoints = new THREE.Points(
      wGeo,
      new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.55, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.weatherPoints.visible = false;
    this.weatherPoints.frustumCulled = false;
    this.scene.add(this.weatherPoints);

    // Multi-type colored InstancedMesh Particle Pool (jet exhaust, sparks, wingtip vortices, flares, touchdown smoke!)
    const puffCap = 160;
    this.exhaustPuffs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.72, 10, 8),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      }),
      puffCap,
    );
    this.exhaustPuffs.frustumCulled = false;
    _tmpPartCol.setHex(0xdce4ee);
    for (let i = 0; i < puffCap; i++) {
      this.puffData.push({
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        startScale: 0.8,
        endScale: 4.5,
      });
      this.dummyObj.position.set(0, -999, 0);
      this.dummyObj.scale.setScalar(0.001);
      this.dummyObj.updateMatrix();
      this.exhaustPuffs.setMatrixAt(i, this.dummyObj.matrix);
      this.exhaustPuffs.setColorAt(i, _tmpPartCol);
    }
    if (this.exhaustPuffs.instanceColor) {
      this.exhaustPuffs.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.exhaustPuffs);

    // Post-processing Color Grading pipeline (bypassed cleanly on SwiftShader / software WebGL!)
    if (!this.isSoftwareGl) {
      const pr = this.renderer.getPixelRatio();
      this.composerTarget = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), {
        type: THREE.HalfFloatType,
      });
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.colorGradePass = new ShaderPass(COLOR_GRADING_SHADER);
      this.composer.addPass(this.colorGradePass);
      this.composer.addPass(new OutputPass());
    }

    this.syncAircraftPlacement();
    this.rebuildWaypoints();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private spawnEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.mesh);
    }
    this.enemies = [];

    // Spread enemy patrols widely across the 13km theater so players must visually hunt them!
    const specs: Array<{ name: string; cx: number; cz: number; r: number; alt: number; dir: 1 | -1; ang: number }> = [
      { name: 'KIZIL-1', cx: 650, cz: 1450, r: 620, alt: 340, dir: 1, ang: 0.4 },
      { name: 'KIZIL-2', cx: -1450, cz: 920, r: 720, alt: 410, dir: -1, ang: 1.8 },
      { name: 'KIZIL-3', cx: 1180, cz: -1420, r: 760, alt: 460, dir: 1, ang: 3.1 },
      { name: 'KIZIL-4', cx: -1850, cz: -1350, r: 820, alt: 520, dir: -1, ang: 0.9 },
      { name: 'KIZIL-5', cx: 2950, cz: -850, r: 680, alt: 560, dir: 1, ang: 2.3 },
    ];

    specs.forEach((sp, i) => {
      const built = buildEnemyFighterModel();
      const x = sp.cx + Math.cos(sp.ang) * sp.r;
      const z = sp.cz + Math.sin(sp.ang) * sp.r;
      built.root.position.set(x, sp.alt, z);
      this.scene.add(built.root);
      this.enemies.push({
        id: i + 1,
        name: sp.name,
        kind: 'air',
        mesh: built.root,
        flame: built.flame,
        x,
        y: sp.alt,
        z,
        yaw: 0,
        pitch: 0,
        roll: 0.25 * sp.dir,
        speed: 108 + (i % 3) * 16,
        centerX: sp.cx,
        centerZ: sp.cz,
        orbitR: sp.r,
        orbitAng: sp.ang,
        orbitDir: sp.dir,
        alt: sp.alt,
        alive: true,
        respawnTimer: 0,
      });
    });

    // Surface Sea Target Patrol Boats (for SOM / MAM-L / Tolun!)
    const seaTargets = [
      { name: 'BOT-1', cx: -780, cz: 720, r: 220, ang: 0.5 },
      { name: 'BOT-2', cx: 880, cz: -780, r: 240, ang: 2.1 },
    ];
    seaTargets.forEach((st, idx) => {
      const boat = buildTargetBoat();
      const x = st.cx + Math.cos(st.ang) * st.r;
      const z = st.cz + Math.sin(st.ang) * st.r;
      boat.position.set(x, 0, z);
      this.scene.add(boat);
      this.enemies.push({
        id: 101 + idx,
        name: st.name,
        kind: 'sea',
        mesh: boat,
        flame: null,
        x,
        y: 2,
        z,
        yaw: 0,
        pitch: 0,
        roll: 0,
        speed: 16,
        centerX: st.cx,
        centerZ: st.cz,
        orbitR: st.r,
        orbitAng: st.ang,
        orbitDir: idx % 2 === 0 ? 1 : -1,
        alt: 0,
        alive: true,
        respawnTimer: 0,
      });
    });

    // Coastal Exercise Radar Target Sites
    const groundTargets = [
      { name: 'RADAR-1', x: 2560, z: -1220 },
      { name: 'RADAR-2', x: 2620, z: 1220 },
    ];
    groundTargets.forEach((gt, idx) => {
      const site = buildRadarTarget();
      const h = Math.max(8, terrainHeightAt(gt.x, gt.z));
      site.position.set(gt.x, h - 0.5, gt.z);
      this.scene.add(site);
      this.enemies.push({
        id: 201 + idx,
        name: gt.name,
        kind: 'ground',
        mesh: site,
        flame: null,
        x: gt.x,
        y: h + 6,
        z: gt.z,
        yaw: 0,
        pitch: 0,
        roll: 0,
        speed: 0,
        centerX: gt.x,
        centerZ: gt.z,
        orbitR: 0,
        orbitAng: 0,
        orbitDir: 1,
        alt: h + 6,
        alive: true,
        respawnTimer: 0,
      });
    });
  }

  private get activeRig(): AircraftRig {
    return this.activeAircraftId === 'kaan' ? this.kaanRig : this.kizilelmaRig;
  }

  private syncAircraftPlacement(): void {
    // Both aircraft ALWAYS remain physically parked or flying right where you left them!
    const kaan = this.aircraftStates.kaan;
    this.kaanRig.root.position.set(kaan.x, kaan.y, kaan.z);
    this.kaanRig.root.rotation.order = 'YXZ';
    this.kaanRig.root.rotation.set(-kaan.pitch, kaan.yaw, kaan.roll);
    this.kaanRig.root.visible = true;

    const kzl = this.aircraftStates.kizilelma;
    this.kizilelmaRig.root.position.set(kzl.x, kzl.y, kzl.z);
    this.kizilelmaRig.root.rotation.order = 'YXZ';
    this.kizilelmaRig.root.rotation.set(-kzl.pitch, kzl.yaw, kzl.roll);
    this.kizilelmaRig.root.visible = true;
  }

  private rebuildWaypoints(): void {
    for (const m of this.waypointMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.waypointMeshes = [];
    this.waypointIndex = 0;

    for (let i = 0; i < this.mission.waypoints.length; i++) {
      const wp = this.mission.waypoints[i];
      const ringGeo = new THREE.TorusGeometry(wp.radius * 0.42, 2.4, 8, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xfbbf24 : 0x38bdf8,
        transparent: true,
        opacity: i === 0 ? 0.85 : 0.35,
      });
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.position.set(wp.x, wp.y, wp.z);
      this.scene.add(mesh);
      this.waypointMeshes.push(mesh);
    }
  }

  private clearCombatEntities(): void {
    for (const m of this.missiles) {
      this.scene.remove(m.mesh);
    }
    this.missiles = [];
    for (const ex of this.explosions) {
      this.scene.remove(ex.mesh);
      ex.mesh.geometry.dispose();
      (ex.mesh.material as THREE.Material).dispose();
    }
    this.explosions = [];
    this.lockTargetId = null;
    this.lockTimer = 0;
    this.lockSpokenForId = null;
    this.missileCamId = null;
    this.missileCamTimer = 0;
    this.ammoMissiles = 12;
  }

  startGame(fromGesture = true): void {
    if (fromGesture) this.audio.unlock();
    this.phase = 'playing';
    this.elapsedSec = 0;
    this.missionComplete = false;
    this.missionOutcome = 'none';
    this.prevOnGround = this.flight.onGround;
    this.keys.clear();
    document.body.dataset.state = 'playing';
    if (fromGesture) {
      this.audio.playServo('ui');
      if (this.entity === 'pilot' || this.entity === 'vehicle' || this.entity === 'motor') {
        this.audio.showRadioCallout('Ege Ana Üssü aktif. Konteynere girip Kızılelma uçurabilir veya araca/motora binebilirsiniz.', true);
      } else if (this.flight.onGround) {
        this.audio.playAtcClip('takeoff', true);
      } else {
        this.audio.showRadioCallout('Hava sahası görevi başladı. Görüş hattındaki hedefe T ile kilitlenin.', true);
      }
    }
    this.emitHud();
  }

  selectMission(id: MissionId): void {
    const def = MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
    this.mission = def;
    this.weather = def.weather;
    this.timeOfDay = def.timeOfDay;
    this.clockHours = def.timeOfDay === 'night' ? 23.0 : def.timeOfDay === 'sunset' ? 18.25 : 10.5;

    // Reset aircraft positions cleanly for the chosen mission start
    if (def.startLocation === 'carrier') {
      this.aircraftStates.kaan = createInitialFlightState('kaan', 'carrier', def.weather);
      const k = createInitialFlightState('kizilelma', 'airbase', def.weather);
      k.x = AIRBASE.kizilelmaParkPos.x;
      k.y = AIRBASE.kizilelmaParkPos.y;
      k.z = AIRBASE.kizilelmaParkPos.z;
      k.yaw = Math.PI * 0.5;
      k.groundSurface = 'runway';
      this.aircraftStates.kizilelma = k;
    } else {
      const kaanBase = createInitialFlightState('kaan', 'airbase', def.weather);
      kaanBase.x = AIRBASE.kaanParkPos.x;
      kaanBase.y = AIRBASE.kaanParkPos.y;
      kaanBase.z = AIRBASE.kaanParkPos.z;
      kaanBase.yaw = 0;
      kaanBase.groundSurface = 'runway';
      this.aircraftStates.kaan = kaanBase;

      const kzlBase = createInitialFlightState('kizilelma', 'airbase', def.weather);
      kzlBase.x = AIRBASE.kizilelmaParkPos.x;
      kzlBase.y = AIRBASE.kizilelmaParkPos.y;
      kzlBase.z = AIRBASE.kizilelmaParkPos.z;
      kzlBase.yaw = Math.PI * 0.5;
      kzlBase.groundSurface = 'runway';
      this.aircraftStates.kizilelma = kzlBase;
    }

    if (def.startAirborne) {
      this.aircraftStates[def.aircraft] = createAirborneFlightState(def.aircraft, 450, 380, -320, 0.35, 145);
    }
    if (typeof def.initialFuel === 'number') {
      this.aircraftStates[def.aircraft].fuel = def.initialFuel;
    }

    this.activeAircraftId = def.aircraft;
    this.activeWeapon = def.aircraft === 'kaan' ? 'gokdogan' : 'maml';
    this.flaresCount = 30;
    this.lastLandingVsMs = 0;
    this.pilotPos.set(AIRBASE.containerInsidePos.x, AIRBASE.containerInsidePos.y, AIRBASE.containerInsidePos.z);
    this.pilotYaw = -Math.PI * 0.5;
    this.vehiclePos.set(AIRBASE.vehicleSpawn.x, AIRBASE.vehicleSpawn.y, AIRBASE.vehicleSpawn.z);
    this.vehicleSpeed = 0;
    this.vehicle.root.position.copy(this.vehiclePos);
    this.motorPos.set(AIRBASE.motorSpawn.x, AIRBASE.motorSpawn.y, AIRBASE.motorSpawn.z);
    this.motorSpeed = 0;
    this.motor.root.position.copy(this.motorPos);

    if (def.startAsPilot) {
      this.entity = 'pilot';
      this.pilot.root.visible = true;
      this.pilot.root.position.copy(this.pilotPos);
      this.pilot.root.rotation.y = this.pilotYaw;
    } else if (def.startAsGcs) {
      this.entity = 'gcs';
      this.pilot.root.visible = false;
    } else {
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
    }

    this.cameraMode = 'chase';
    this.rewind.clear();
    this.clearCombatEntities();
    this.enemiesKilled = 0;
    this.spawnEnemies();
    this.missionComplete = false;
    this.missionOutcome = 'none';
    this.elapsedSec = 0;
    this.prevOnGround = this.flight.onGround;
    this.rebuildWaypoints();
    this.syncAircraftPlacement();
    this.snapCameraImmediate();
    this.audio.playServo('ui');
    this.emitHud();
  }

  private showToast(msg: string): void {
    this.actionToast = msg;
    this.toastTimer = 2.6;
  }

  private snapCameraImmediate(): void {
    if (this.entity === 'pilot') {
      const dx = this.pilotPos.x - AIRBASE.containerPos.x;
      const dz = this.pilotPos.z - AIRBASE.containerPos.z;
      if (Math.abs(dx) < 6.4 && Math.abs(dz) < 8.2) {
        this.camera.position.set(this.pilotPos.x, this.pilotPos.y + 1.85, this.pilotPos.z);
        this.camera.lookAt(AIRBASE.containerPos.x - 4.8, AIRBASE.containerPos.y + 1.55, AIRBASE.containerPos.z - 0.8);
      } else {
        this.camera.position.set(
          this.pilotPos.x - Math.sin(this.pilotYaw) * 6.5,
          this.pilotPos.y + 3.2,
          this.pilotPos.z - Math.cos(this.pilotYaw) * 6.5,
        );
        this.camera.lookAt(
          this.pilotPos.x + Math.sin(this.pilotYaw) * 6,
          this.pilotPos.y + 1.5,
          this.pilotPos.z + Math.cos(this.pilotYaw) * 6,
        );
      }
      return;
    }
    if (this.entity === 'vehicle') {
      this.camera.position.set(
        this.vehiclePos.x - Math.sin(this.vehicleYaw) * 11,
        this.vehiclePos.y + 4.8,
        this.vehiclePos.z - Math.cos(this.vehicleYaw) * 11,
      );
      this.camera.lookAt(this.vehiclePos.x, this.vehiclePos.y + 1.6, this.vehiclePos.z);
      return;
    }
    if (this.entity === 'motor') {
      this.camera.position.set(
        this.motorPos.x - Math.sin(this.motorYaw) * 7.2,
        this.motorPos.y + 2.8,
        this.motorPos.z - Math.cos(this.motorYaw) * 7.2,
      );
      this.camera.lookAt(this.motorPos.x, this.motorPos.y + 1.0, this.motorPos.z);
      return;
    }
    const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
    const chaseDist = this.flight.aircraftId === 'kaan' ? 23 : 19;
    const chaseHeight = this.flight.aircraftId === 'kaan' ? 6.4 : 5.2;
    this.camera.position.set(
      this.flight.x - b.fx * chaseDist + b.ux * chaseHeight,
      Math.max(3, this.flight.y - b.fy * chaseDist + b.uy * chaseHeight),
      this.flight.z - b.fz * chaseDist + b.uz * chaseHeight,
    );
    this.camera.lookAt(this.flight.x + b.fx * 18, this.flight.y + b.fy * 18 + 1.2, this.flight.z + b.fz * 18);
  }

  restartMission(): void {
    this.selectMission(this.mission.id);
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.snapCameraImmediate();
    this.audio.playAtcClip('takeoff', true);
    this.emitHud();
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.entity = 'aircraft';
    this.cameraMode = 'chase';
    this.missileCamId = null;
    this.keys.clear();
    document.body.dataset.state = 'title';
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      document.body.dataset.state = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.emitHud();
    }
  }

  setAircraft(id: AircraftId): void {
    // Disallow swapping aircraft mid-cockpit while actively playing!
    if (this.phase === 'playing' && this.entity === 'aircraft') {
      this.audio.showRadioCallout('Uçak değiştirmek için önce F ile kokpitten çıkın.');
      return;
    }
    this.activeAircraftId = id;
    this.audio.unlock();
    this.audio.playServo('ui');
    if (this.phase === 'playing') {
      if (id === 'kaan') {
        this.audio.playAtcClip('kaan_board', true);
        this.entity = 'aircraft';
        this.pilot.root.visible = false;
      } else {
        this.audio.playAtcClip('kizilelma_fly', true);
        this.entity = 'gcs';
        this.pilot.root.visible = false;
      }
      this.cameraMode = 'chase';
    }
    this.syncAircraftPlacement();
    this.emitHud();
  }

  setWeather(w: WeatherMode): void {
    this.weather = w;
    this.audio.playServo('ui');
    this.emitHud();
  }

  setTimeOfDay(t: TimeOfDayMode): void {
    this.timeOfDay = t;
    if (t === 'day') this.clockHours = 11.2;
    else if (t === 'sunset') this.clockHours = 18.2;
    else if (t === 'night') this.clockHours = 23.0;
    this.audio.playServo('ui');
    this.emitHud();
  }

  setClockHours(h: number): void {
    this.timeOfDay = 'auto';
    this.clockHours = ((h % 24) + 24) % 24;
    this.emitHud();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.missileCamId = null;
    this.audio.playServo('ui');
    this.emitHud();
  }

  setGraphicsPreset(preset: GraphicsPreset): void {
    this.graphicsPreset = preset;
    const low = this.effectiveLowSpec;
    const pr = preset === 'hd620' ? 0.72 : low ? 0.85 : Math.min(window.devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(pr);
    this.onResize();
    this.renderer.shadowMap.enabled = !low && !this.isSoftwareGl;
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    this.emitHud();
  }

  updateSettings(partial: Partial<UserSettings>): void {
    this.settings = { ...this.settings, ...partial };
    this.audio.setMixVolumes(this.settings.engineVol, this.settings.sfxVol, this.settings.radioVol);
    this.emitHud();
  }

  switchWeapon(): void {
    this.audio.unlock();
    const list: WeaponId[] =
      this.activeAircraftId === 'kaan' ? ['gokdogan', 'bozdogan', 'som'] : ['maml', 'tolun'];
    const cur = list.indexOf(this.activeWeapon);
    this.activeWeapon = list[(cur + 1) % list.length];
    this.audio.playServo('ui');
    this.showToast(`Silah: ${WEAPON_SPECS[this.activeWeapon].label}`);
    this.emitHud();
  }

  launchFlares(): void {
    this.audio.unlock();
    if (this.phase !== 'playing' || (this.entity !== 'aircraft' && this.entity !== 'gcs')) return;
    if (this.flareCooldown > 0 || this.flaresCount <= 0) return;
    this.flaresCount = Math.max(0, this.flaresCount - 2);
    this.flareCooldown = 0.65;
    this.audio.playServo('flare');
    this.showToast(`Flare Fırlatıldı (${this.flaresCount})`);
    const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const isSpark = i < 4;
      this.spawnParticle(
        this.flight.x - b.fx * 4 + b.rx * side * 2,
        this.flight.y - b.uy * 0.8,
        this.flight.z - b.fz * 4 + b.rz * side * 2,
        b.rx * side * (16 + Math.random() * 8) - b.fx * 20,
        -8 - Math.random() * 6,
        b.rz * side * (16 + Math.random() * 8) - b.fz * 20,
        isSpark ? 1.25 : 1.85,
        isSpark ? 0.85 : 1.1,
        isSpark ? 2.1 : 5.4,
        isSpark ? 0xffd15c : 0xe2e8f0,
      );
    }
    this.emitHud();
  }

  toggleGear(): void {
    this.flight.gearTarget = this.flight.gearTarget > 0.5 ? 0 : 1;
    this.audio.playServo('gear');
    this.showToast(this.flight.gearTarget > 0.5 ? 'Tekerlekler Açılıyor...' : 'Tekerlekler Toplanıyor...');
    if (this.flight.gearTarget > 0.5 && !this.flight.onGround) {
      this.audio.playAtcClip('landing_clear', false, 15000);
    }
    this.emitHud();
  }

  toggleCanopy(): void {
    if (this.flight.airspeed > 20) return;
    this.flight.canopyTarget = this.flight.canopyTarget > 0.5 ? 0 : 1;
    this.audio.playServo('canopy');
    this.showToast(this.flight.canopyTarget > 0.5 ? 'Kanopi Açılıyor...' : 'Kanopi Kapatılıyor...');
    this.emitHud();
  }

  toggleFlaps(): void {
    this.flight.flaps = this.flight.flaps > 0.2 ? 0 : 0.5;
    this.audio.playServo('ui');
    this.showToast(this.flight.flaps > 0.2 ? 'Flap Açıldı' : 'Flap Kapatıldı');
    this.emitHud();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  setThrottle(val01: number): void {
    this.flight.throttle = THREE.MathUtils.clamp(val01, 0, 1);
    this.emitHud();
  }

  triggerRewind(active: boolean): void {
    this.rewinding = active;
    if (active && this.flight.crashed) {
      this.flight.crashed = false;
      this.missionOutcome = 'none';
      if (this.phase === 'gameover') {
        this.phase = 'playing';
        document.body.dataset.state = 'playing';
      }
    }
    this.emitHud();
  }

  teleportTo(loc: string): void {
    if (loc === 'airborne') {
      this.aircraftStates[this.activeAircraftId] = createAirborneFlightState(
        this.activeAircraftId,
        450,
        380,
        -320,
        0.35,
        145,
      );
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
      this.audio.playAtcClip('takeoff', true);
    } else if (loc === 'carrier') {
      this.aircraftStates[this.activeAircraftId] = createInitialFlightState(
        this.activeAircraftId,
        'carrier',
        this.weather,
      );
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
      this.audio.playAtcClip('carrier_approach', true);
    } else if (loc === 'container') {
      this.pilotPos.set(AIRBASE.containerPos.x + 2.8, AIRBASE.containerPos.y + 0.28, AIRBASE.containerPos.z + 1.2);
      this.pilotYaw = -Math.PI * 0.58;
      this.entity = 'pilot';
      this.pilot.root.visible = false;
      this.camera.position.set(this.pilotPos.x, this.pilotPos.y + 1.85, this.pilotPos.z);
      this.camera.lookAt(AIRBASE.containerPos.x - 4.8, AIRBASE.containerPos.y + 1.55, AIRBASE.containerPos.z - 0.8);
      this.audio.showRadioCallout('YKİ Konteyneri içine girildi. E ile Kızılelma uçurabilirsiniz.');
    } else {
      const ap = AIRPORTS[0];
      const specGear = this.activeAircraftId === 'kaan' ? 2.35 : 1.85;
      const st = createInitialFlightState(this.activeAircraftId, 'airbase', this.weather);
      st.x = ap.x;
      st.y = ap.elevation + specGear;
      st.z = ap.z + ap.runwayLength * 0.36;
      st.yaw = Math.PI;
      st.groundSurface = 'runway';
      this.aircraftStates[this.activeAircraftId] = st;
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
      this.audio.playAtcClip('takeoff', true);
    }
    this.ammoMissiles = 12;
    this.missileCamId = null;
    this.rewind.clear();
    this.missionOutcome = 'none';
    this.prevOnGround = this.flight.onGround;
    if (this.phase === 'gameover') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
    }
    this.syncAircraftPlacement();
    if (loc !== 'container') {
      const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
      this.camera.position.set(
        this.flight.x - b.fx * 22 + b.ux * 6,
        Math.max(4, this.flight.y - b.fy * 22 + b.uy * 6),
        this.flight.z - b.fz * 22 + b.uz * 6,
      );
      this.camera.lookAt(this.flight.x + b.fx * 16, this.flight.y + 1, this.flight.z + b.fz * 16);
    }
    this.emitHud();
  }

  enterEntityMode(target: ControlEntity): void {
    this.audio.unlock();
    if (target === 'pilot') {
      if (this.entity === 'aircraft' && this.activeAircraftId === 'kizilelma') {
        // Return as human standing RIGHT INSIDE the YKİ container!
        this.pilotPos.set(AIRBASE.containerPos.x + 2.8, AIRBASE.containerPos.y + 0.28, AIRBASE.containerPos.z + 1.2);
        this.pilotYaw = -Math.PI * 0.58;
        this.entity = 'pilot';
        this.pilot.root.visible = false;
        this.camera.position.set(this.pilotPos.x, this.pilotPos.y + 1.85, this.pilotPos.z);
        this.camera.lookAt(AIRBASE.containerPos.x - 4.8, AIRBASE.containerPos.y + 1.55, AIRBASE.containerPos.z - 0.8);
        this.audio.showRadioCallout('YKİ konteynerine dönüldü (İnsan Modu).');
      } else if (this.entity === 'aircraft') {
        if (this.flight.airspeed > 8 || !this.flight.onGround) {
          this.audio.showRadioCallout('KAAN uçarken çıkamazsınız. Önce piste veya güverteye inin.');
          return;
        }
        this.flight.canopyTarget = 1;
        const sideX = Math.cos(this.flight.yaw) * -8.6;
        const sideZ = -Math.sin(this.flight.yaw) * -8.6;
        this.pilotPos.set(this.flight.x + sideX, Math.max(0.2, this.flight.y - 2.35), this.flight.z + sideZ);
        this.pilotYaw = this.flight.yaw;
        this.entity = 'pilot';
        this.pilot.root.visible = true;
        this.audio.showRadioCallout('Kokpitten çıkıldı. Uçak bıraktığınız yerde park edildi.');
      } else {
        if (this.entity === 'vehicle') {
          this.pilotPos.set(this.vehiclePos.x - 3, this.vehiclePos.y, this.vehiclePos.z);
        } else if (this.entity === 'motor') {
          this.pilotPos.set(this.motorPos.x - 2.2, this.motorPos.y, this.motorPos.z);
        }
        this.entity = 'pilot';
        this.pilot.root.visible = true;
      }
    } else if (target === 'gcs') {
      // Enter remote Kızılelma flight mode from the container!
      this.activeAircraftId = 'kizilelma';
      this.activeWeapon = 'maml';
      this.entity = 'gcs';
      this.cameraMode = 'chase';
      this.pilot.root.visible = false;
      this.audio.playAtcClip('kizilelma_fly', true);
    } else if (target === 'vehicle') {
      this.entity = 'vehicle';
      this.pilot.root.visible = false;
      this.audio.showRadioCallout('4x4 Taktik Araç — Otobanda gezebilirsiniz.');
    } else if (target === 'motor') {
      this.entity = 'motor';
      this.pilot.root.visible = false;
      this.audio.showRadioCallout('Spor Motosiklet — Otobanda sürüşe hazır.');
    } else {
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
      if (this.activeAircraftId === 'kaan') {
        this.activeWeapon = 'gokdogan';
        this.audio.playAtcClip('kaan_board', true);
      } else {
        this.activeWeapon = 'maml';
        this.audio.playAtcClip('kizilelma_fly', true);
      }
    }
    this.snapCameraImmediate();
    this.audio.playServo('ui');
    this.emitHud();
  }

  lockNextTarget(): void {
    this.audio.unlock();
    const alive = this.enemies.filter((e) => e.alive);
    if (alive.length === 0) {
      this.lockTargetId = null;
      this.audio.showRadioCallout('Radar temiz, aktif düşman hedef yok.');
      return;
    }

    // Realistic VISUAL line-of-sight forward cone check (must SEE enemy ahead within ~38° and 2800m!)
    const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
    const inSight = alive
      .map((e) => {
        const dx = e.x - this.flight.x;
        const dy = e.y - this.flight.y;
        const dz = e.z - this.flight.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const dot = (dx * b.fx + dy * b.fy + dz * b.fz) / d;
        return { e, d, dot };
      })
      .filter((item) => item.d <= 2800 && item.dot >= 0.78)
      .sort((a, b2) => a.d - b2.d);

    if (inSight.length === 0) {
      this.lockTargetId = null;
      this.lockTimer = 0;
      this.audio.showRadioCallout('Görüş hattında hedef yok. Uçağı düşmana çevirin (Harita: Tab).');
      this.emitHud();
      return;
    }

    const curIdx = inSight.findIndex((s) => s.e.id === this.lockTargetId);
    const next = inSight[(curIdx + 1) % inSight.length];
    this.lockTargetId = next.e.id;
    this.lockTimer = 0;
    this.lockSpokenForId = null;
    this.audio.playServo('lock_beep');
    this.audio.showRadioCallout(`${next.e.name} görsel menzilde. Kilitleniliyor...`);
    this.emitHud();
  }

  fireMissile(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.entity !== 'aircraft' && this.entity !== 'gcs') return;
    if (this.flight.onGround) {
      this.audio.showRadioCallout('Yerde füze ateşlenemez. Önce havalanın.');
      return;
    }
    if (this.missileCooldown > 0) {
      return;
    }
    if (this.ammoMissiles <= 0) {
      this.audio.showRadioCallout('Mühimmat tükendi. İkmal için piste veya TCG Anadolu’ya inin.');
      return;
    }

    this.ammoMissiles--;
    this.missileCooldown = 1.4;
    const isGuided = this.lockTargetId !== null && this.lockTimer >= 1.2;
    const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
    const side = this.ammoMissiles % 2 === 0 ? 2.4 : -2.4;
    const sx = this.flight.x + b.rx * side - b.ux * 0.8 + b.fx * 2.5;
    const sy = this.flight.y + b.ry * side - b.uy * 0.8 + b.fy * 2.5;
    const sz = this.flight.z + b.rz * side - b.uz * 0.8 + b.fz * 2.5;

    const wSpec = WEAPON_SPECS[this.activeWeapon];
    const mSpeed = Math.max(this.flight.airspeed + wSpec.speed * 0.65, wSpec.speed);
    const built = buildMissileModel();
    built.root.position.set(sx, sy, sz);
    built.root.lookAt(sx + b.fx * 20, sy + b.fy * 20, sz + b.fz * 20);
    this.scene.add(built.root);

    const id = this.nextMissileId++;
    this.missiles.push({
      id,
      mesh: built.root,
      flame: built.flame,
      x: sx,
      y: sy,
      z: sz,
      vx: b.fx * mSpeed,
      vy: b.fy * mSpeed,
      vz: b.fz * mSpeed,
      speed: mSpeed,
      life: wSpec.range / mSpeed + 2.5,
      targetId: isGuided ? this.lockTargetId : null,
    });

    this.missileCamId = id;
    this.missileCamTimer = 2.8;
    this.cameraTrauma = 0.4;
    this.audio.playServo('missile');
    this.showToast(isGuided ? `${wSpec.label} Ateşlendi (Kilitli)` : `${wSpec.label} Serbest Atış`);
    this.audio.showRadioCallout(
      isGuided ? `Tilki üç! Güdümlü ${wSpec.label} ateşlendi!` : `Kilitsiz ${wSpec.label} atışı!`,
      true,
    );
    this.emitHud();
  }

  private spawnExplosion(x: number, y: number, z: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 10), mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.explosions.push({ mesh, age: 0, maxAge: 1.35 });

    for (let i = 0; i < 14; i++) {
      const fire = i < 6;
      this.spawnParticle(
        x,
        y,
        z,
        (Math.random() - 0.5) * 48,
        (Math.random() - 0.3) * 36,
        (Math.random() - 0.5) * 48,
        fire ? 0.75 + Math.random() * 0.35 : 1.7 + Math.random() * 0.9,
        fire ? 2.4 : 2.8,
        fire ? 8.5 : 11.5,
        fire ? 0xff7b24 : 0x334155,
      );
    }
    this.audio.playServo('explosion');
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    hexColor: number,
  ): void {
    const idx = this.puffIdx;
    this.puffIdx = (this.puffIdx + 1) % this.puffData.length;
    const p = this.puffData[idx];
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.maxLife = maxLife;
    p.life = maxLife;
    p.startScale = startScale;
    p.endScale = endScale;
    _tmpPartCol.setHex(hexColor);
    this.exhaustPuffs.setColorAt(idx, _tmpPartCol);
    if (this.exhaustPuffs.instanceColor) {
      this.exhaustPuffs.instanceColor.needsUpdate = true;
    }
  }

  private handleInteract(): void {
    if (this.entity === 'pilot') {
      const dKaan = Math.hypot(
        this.pilotPos.x - this.aircraftStates.kaan.x,
        this.pilotPos.z - this.aircraftStates.kaan.z,
      );
      if (dKaan < 14) {
        this.activeAircraftId = 'kaan';
        this.enterEntityMode('aircraft');
        return;
      }
      const dKzl = Math.hypot(
        this.pilotPos.x - this.aircraftStates.kizilelma.x,
        this.pilotPos.z - this.aircraftStates.kizilelma.z,
      );
      if (dKzl < 12) {
        this.activeAircraftId = 'kizilelma';
        this.enterEntityMode('gcs');
        return;
      }
      const dGcsBase = Math.hypot(this.pilotPos.x - AIRBASE.containerPos.x, this.pilotPos.z - AIRBASE.containerPos.z);
      const dGcsCarrier = Math.hypot(this.pilotPos.x - CARRIER_GCS_POS.x, this.pilotPos.z - CARRIER_GCS_POS.z);
      if (dGcsBase < 12 || dGcsCarrier < 10) {
        this.enterEntityMode('gcs');
        return;
      }
      const dVeh = Math.hypot(this.pilotPos.x - this.vehiclePos.x, this.pilotPos.z - this.vehiclePos.z);
      if (dVeh < 8) {
        this.enterEntityMode('vehicle');
        return;
      }
      const dMotor = Math.hypot(this.pilotPos.x - this.motorPos.x, this.pilotPos.z - this.motorPos.z);
      if (dMotor < 6.5) {
        this.enterEntityMode('motor');
      }
    } else if (this.entity === 'vehicle' || this.entity === 'motor') {
      this.enterEntityMode('pilot');
    } else if (this.entity === 'gcs') {
      this.enterEntityMode('pilot');
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', this.onContextLost);

    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.container);
  }

  private onResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onBlur = () => {
    this.keys.clear();
    this.draggingOrbit = false;
    this.rewinding = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.cameraMode === 'orbit' || this.entity === 'pilot' || this.entity === 'vehicle') {
      this.draggingOrbit = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.draggingOrbit) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = this.settings.mouseSensitivity;
    const ySign = this.settings.invertY ? -1 : 1;
    this.orbitYaw -= dx * 0.006 * sens;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005 * sens * ySign, 0.05, 1.35);
  };

  private onPointerUp = () => {
    this.draggingOrbit = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.cameraMode === 'orbit') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.04, 12, 85);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (this.phase === 'title' && (code === 'Enter' || code === 'Space')) {
      this.startGame();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }

    if (this.phase !== 'playing') return;

    const firstPress = !this.keys.has(code);
    this.keys.add(code);
    this.audio.unlock();

    if (firstPress) {
      if (code === 'KeyG') this.toggleGear();
      else if (code === 'KeyK') this.toggleCanopy();
      else if (code === 'KeyH') this.toggleFlaps();
      else if (code === 'KeyM') this.toggleMute();
      else if (code === 'KeyT') this.lockNextTarget();
      else if (code === 'KeyQ') this.switchWeapon();
      else if (code === 'KeyX') this.launchFlares();
      else if (code === 'Space' && (this.entity === 'aircraft' || this.entity === 'gcs') && !this.flight.onGround) {
        this.fireMissile();
      } else if (code === 'KeyC') {
        if (this.missileCamId !== null) {
          this.missileCamId = null;
        } else {
          const modes: CameraMode[] = ['chase', 'cockpit', 'orbit', 'carrier'];
          const next = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
          this.setCameraMode(next);
        }
      } else if (code === 'KeyF') {
        if (this.entity === 'gcs' || (this.entity === 'aircraft' && this.activeAircraftId === 'kizilelma')) {
          this.enterEntityMode('pilot');
        } else if (this.entity === 'aircraft') {
          this.enterEntityMode('pilot');
        } else if (this.entity === 'pilot' || this.entity === 'vehicle' || this.entity === 'motor') {
          this.handleInteract();
        }
      } else if (code === 'KeyE') {
        this.handleInteract();
      } else if (code === 'KeyZ' || code === 'Backspace') {
        this.showToast('Zaman Geri Alınıyor...');
        this.triggerRewind(true);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyZ' || e.code === 'Backspace') {
      this.rewinding = false;
    }
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(() => {
        this.tick();
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(() => this.scheduleNextFrame(), 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      });
    } else {
      this.frameId = requestAnimationFrame(() => {
        this.tick();
        this.scheduleNextFrame();
      });
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.totalTime += dt;

    if (this.atcTimer > 0) {
      this.atcTimer -= dt;
      if (this.atcTimer <= 0) this.atcSubtitle = '';
    }

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.6) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.timeOfDay === 'auto' && this.phase === 'playing') {
      this.clockHours = (this.clockHours + dt * 0.25) % 24;
    }

    const weatherFactor =
      this.weather === 'storm' ? 0.95 : this.weather === 'fog' ? 0.65 : this.weather === 'snow' ? 0.55 : 0.1;

    const skyState = this.sky.update(this.clockHours, weatherFactor);
    const activeShadowPos =
      this.entity === 'pilot'
        ? this.pilotPos
        : this.entity === 'vehicle'
          ? this.vehiclePos
          : this.entity === 'motor'
            ? this.motorPos
            : _vec3A.set(this.flight.x, this.flight.y, this.flight.z);

    this.sunLight.position
      .copy(this.sky.sunDir)
      .multiplyScalar(320)
      .add(_vec3B.set(activeShadowPos.x, activeShadowPos.y * 0.2, activeShadowPos.z));
    this.sunLight.target.position.set(activeShadowPos.x, activeShadowPos.y * 0.2, activeShadowPos.z);
    this.sunLight.color.copy(skyState.sunColor);
    this.sunLight.intensity = skyState.sunIntensity;
    this.rimLight.position.set(-this.sky.sunDir.x * 200, 90, -this.sky.sunDir.z * 200);
    this.rimLight.intensity = skyState.isNight ? 0.22 : 0.38;
    this.hemiLight.color.copy(skyState.hemiSky);
    this.hemiLight.groundColor.copy(skyState.hemiGround);
    this.hemiLight.intensity = skyState.hemiIntensity;
    this.fog.color.copy(skyState.horizonColor);
    this.fog.density = Math.max(0.00012, skyState.fogDensity * 0.62);

    if (this.colorGradePass) {
      const u = this.colorGradePass.uniforms;
      u.uNightMix.value = skyState.isNight ? 1.0 : 0.0;
      u.uHighlightTint.value.setRGB(
        1.03 + skyState.sunsetFactor * 0.14,
        1.0 + skyState.sunsetFactor * 0.02,
        0.95 - skyState.sunsetFactor * 0.1,
      );
    }

    const stormAmp = this.weather === 'storm' ? 0.92 : this.weather === 'fog' ? 0.25 : this.weather === 'snow' ? 0.35 : 0.08;
    this.ocean.update(
      this.totalTime,
      stormAmp,
      this.sky.sunDir,
      skyState.sunColor,
      skyState.horizonColor,
      skyState.zenithColor,
      skyState.isNight ? 0.92 : 0.0,
    );
    this.carrier.update(this.totalTime, skyState.isNight);
    this.containerBay.update(this.totalTime);
    // Keep ocean seamlessly infinite around camera horizon!
    this.ocean.mesh.position.set(this.camera.position.x, 0, this.camera.position.z);

    // Subtle carrier storm roll sway & living escort frigate / patrolling helicopter
    this.carrier.root.rotation.z = this.weather === 'storm' ? Math.sin(this.totalTime * 0.9) * 0.018 : 0;
    const fAng = this.totalTime * 0.032;
    this.escortFrigate.position.set(Math.cos(fAng) * 340 - 40, Math.sin(this.totalTime * 1.1) * 0.35, Math.sin(fAng) * 420);
    this.escortFrigate.rotation.y = Math.atan2(-Math.sin(fAng) * 340, Math.cos(fAng) * 420);
    const hAng = this.totalTime * 0.24;
    this.patrolHelo.root.position.set(Math.cos(hAng) * 240, 56 + Math.sin(this.totalTime * 1.3) * 4, Math.sin(hAng) * 240);
    this.patrolHelo.root.rotation.y = Math.atan2(-Math.sin(hAng), Math.cos(hAng));
    this.patrolHelo.rotor.rotation.y = this.totalTime * 22;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.actionToast = '';
    }
    if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);

    // Always animate patrolling enemy jets softly
    this.updateEnemies(dt);

    if (this.phase === 'playing') {
      this.elapsedSec += dt;

      if (this.rewinding && (this.entity === 'aircraft' || this.entity === 'gcs')) {
        const ok = this.rewind.stepRewind(this.flight, 2);
        if (!ok) this.rewinding = false;
      } else if (this.entity === 'aircraft' || this.entity === 'gcs') {
        const input: FlightInput = {
          pitch: (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
                 (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0),
          roll: (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
                (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0),
          yaw: (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyR') ? 1 : 0),
          throttleDelta: (this.keys.has('KeyW') && this.flight.onGround ? 1 : 0) +
                         (this.keys.has('Equal') || this.keys.has('NumpadAdd') || this.keys.has('ShiftLeft') ? 1 : 0) -
                         (this.keys.has('Minus') || this.keys.has('NumpadSubtract') || this.keys.has('ControlLeft') ? 1 : 0),
          afterburner: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
          brakes: this.keys.has('KeyB') || (this.flight.onGround && this.keys.has('Space')),
        };
        const prevCrashed = this.flight.crashed;
        stepFlightPhysics(this.flight, input, dt, this.weather);
        this.rewind.record(this.flight, dt);

        // Update missile cooldown timer
        if (this.missileCooldown > 0) this.missileCooldown = Math.max(0, this.missileCooldown - dt);

        // Afterburner sonic boom edge sound
        if (!this.prevAfterburner && this.flight.afterburner && !this.flight.onGround) {
          this.audio.playServo('afterburner_boom');
          this.showToast('Art Yakıcı Aktif!');
        }
        this.prevAfterburner = this.flight.afterburner;

        // ATC Takeoff, Approach & Landing ElevenLabs audio triggers + auto reload/refuel!
        if (this.prevOnGround && !this.flight.onGround && !this.flight.crashed) {
          this.audio.playAtcClip('takeoff');
        } else if (!this.prevOnGround && this.flight.onGround && !this.flight.crashed) {
          this.lastLandingVsMs = Math.abs(Math.round(this.flight.vy * 10) / 10);
          this.audio.playServo('touchdown');
          this.ammoMissiles = 12;
          this.flaresCount = 30;
          // Touchdown tire smoke bursts from main landing gear!
          const bTouch = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
          for (let ts = 0; ts < 6; ts++) {
            const side = ts % 2 === 0 ? 1.5 : -1.5;
            this.spawnParticle(
              this.flight.x + bTouch.rx * side - bTouch.fx * 1.4,
              this.flight.y - 1.9,
              this.flight.z + bTouch.rz * side - bTouch.fz * 1.4,
              (Math.random() - 0.5) * 4,
              0.9 + Math.random() * 1.2,
              (Math.random() - 0.5) * 4,
              1.35,
              0.9,
              4.2,
              0xe2e8f0,
            );
          }
          if (this.flight.groundSurface === 'carrier') {
            this.audio.showRadioCallout(
              `Güzel iniş (${this.lastLandingVsMs.toFixed(1)} m/s)! TCG Anadolu güvertesinde ikmal başladı.`,
              true,
            );
          } else {
            const ap = findAirportAt(this.flight.x, this.flight.z);
            this.audio.showRadioCallout(
              ap
                ? `Teker koyuldu (${this.lastLandingVsMs.toFixed(1)} m/s). ${ap.name} pistine hoş geldiniz.`
                : 'Araziye inildi.',
              true,
            );
          }
        }
        this.prevOnGround = this.flight.onGround;

        // Automatic refuel when parked on carrier/airbase OR when 4x4 truck pulls near jet
        const nearTruck = Math.hypot(this.vehiclePos.x - this.flight.x, this.vehiclePos.z - this.flight.z) < 22;
        const canRefuelHere =
          (this.flight.onGround &&
            this.flight.airspeed < 5 &&
            (this.flight.groundSurface === 'carrier' || this.flight.groundSurface === 'runway')) ||
          nearTruck;
        const wantsRefuel = this.refueling ? this.flight.fuel < 99.9 : this.flight.fuel < 95;
        if (canRefuelHere && wantsRefuel) {
          this.refueling = true;
          this.flight.fuel = Math.min(100, this.flight.fuel + dt * 16);
          if (this.flight.fuel >= 100) {
            this.refueling = false;
            this.showToast('Yakıt ve Mühimmat Tam!');
          }
        } else {
          this.refueling = false;
        }

        // Low-altitude Pull-Up warning alert
        if (!this.flight.onGround && !this.flight.crashed) {
          const surfWarn = sampleSurfaceAt(this.flight.x, this.flight.z, this.totalTime, stormAmp, this.flight.y);
          const aglWarn = this.flight.y - surfWarn.height;
          if (aglWarn < 65 && this.flight.vy < -7.5 && this.flight.airspeed > 40) {
            this.pullUpTimer -= dt;
            if (this.pullUpTimer <= 0) {
              this.pullUpTimer = 1.1;
              this.audio.playServo('pull_up');
            }
          }
        }

        // Proximity ATC voice calls on approach to TCG Anadolu or Ege Ana Hava Üssü
        if (!this.flight.onGround && !this.flight.crashed) {
          const distCarrier = Math.hypot(this.flight.x - CARRIER.x, this.flight.z - CARRIER.z);
          const distBase = Math.hypot(this.flight.x - AIRBASE.x, this.flight.z - AIRBASE.z);
          if (distCarrier < 1050 && this.flight.y < 240) {
            this.audio.playAtcClip('carrier_approach', false, 28000);
          } else if (distBase < 1350 && this.flight.y < 260) {
            this.audio.playAtcClip('landing_clear', false, 28000);
          }
        }

        if (!prevCrashed && this.flight.crashed) {
          this.cameraTrauma = 1.0;
          this.audio.playServo('crash');
          this.audio.showRadioCallout('Kaza algılandı! Geri almak için Z tuşuna basabilirsiniz.', true);
          this.missionOutcome = 'crash';
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.emitHud();
        }

        // Update radar lock timer (1.2s realistic lock acquisition + visual LOS drop!)
        if (this.lockTargetId !== null) {
          const tgt = this.enemies.find((e) => e.id === this.lockTargetId && e.alive);
          if (!tgt) {
            this.lockTargetId = null;
            this.lockTimer = 0;
          } else {
            const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
            const dx = tgt.x - this.flight.x;
            const dy = tgt.y - this.flight.y;
            const dz = tgt.z - this.flight.z;
            const d = Math.hypot(dx, dy, dz) || 1;
            const dot = (dx * b.fx + dy * b.fy + dz * b.fz) / d;
            if (d > 3200 || dot < 0.62) {
              this.lockTargetId = null;
              this.lockTimer = 0;
              this.lockSpokenForId = null;
              this.audio.showRadioCallout('Hedef görüş hattından çıktı, kilit kaybedildi.');
            } else {
              this.lockTimer += dt;
              if (this.lockTimer < 1.2) {
                this.lockBeepAccum += dt;
                if (this.lockBeepAccum > 0.22) {
                  this.lockBeepAccum = 0;
                  this.audio.playServo('lock_beep');
                }
              } else if (this.lockSpokenForId !== tgt.id) {
                this.lockSpokenForId = tgt.id;
                this.audio.playServo('locked');
                this.audio.showRadioCallout(`${tgt.name} kilitlendi! Space ile ateşleyin.`, true);
              }
            }
          }
        }

        this.checkMissionProgress();
      } else if (this.entity === 'pilot') {
        this.stepPilot(dt);
      } else if (this.entity === 'vehicle') {
        this.stepVehicle(dt);
      } else if (this.entity === 'motor') {
        this.stepMotor(dt);
      }

      this.updateMissiles(dt);
      this.updateExplosions(dt);
    }

    this.syncAircraftPlacement();
    const rig = this.activeRig;
    rig.updateVisuals({
      gearProgress: this.flight.gearProgress,
      canopyProgress: this.flight.canopyProgress,
      throttle: this.flight.throttle,
      afterburner: this.flight.afterburner,
      elevator: this.flight.elevatorInput,
      aileron: this.flight.aileronInput,
      rudder: this.flight.rudderInput,
      time: this.totalTime,
      isNight: skyState.isNight,
      airspeed: this.flight.airspeed,
      showPilot: !(this.cameraMode === 'cockpit' && this.entity === 'aircraft'),
    });

    const activeContactPos =
      this.entity === 'pilot'
        ? this.pilotPos
        : this.entity === 'vehicle'
          ? this.vehiclePos
          : this.entity === 'motor'
            ? this.motorPos
            : this.flight;
    const surfBelow = sampleSurfaceAt(activeContactPos.x, activeContactPos.z, this.totalTime, stormAmp, activeContactPos.y + 1);
    const agl = Math.max(0, activeContactPos.y - surfBelow.height);
    const isJet = this.entity === 'aircraft' || this.entity === 'gcs';
    const maxShadowDist = isJet ? 28 : 4;
    this.contactShadow.visible = agl < maxShadowDist && surfBelow.surface !== 'water' && !(this.entity === 'pilot' && !this.pilot.root.visible);
    if (this.contactShadow.visible) {
      this.contactShadow.position.set(activeContactPos.x, surfBelow.height + 0.16, activeContactPos.z);
      const scaleW = isJet ? 1 : this.entity === 'vehicle' ? 0.35 : this.entity === 'motor' ? 0.2 : 0.12;
      this.contactShadow.scale.set(scaleW, scaleW, 1);
      this.contactShadow.rotation.z = -(isJet ? this.flight.yaw : this.entity === 'vehicle' ? this.vehicleYaw : this.entity === 'motor' ? this.motorYaw : this.pilotYaw);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.56 * (1 - agl / maxShadowDist));
    }

    this.mfdEmitAccum += dt;
    if (this.cameraMode === 'cockpit' && this.flight.aircraftId === 'kaan' && this.mfdEmitAccum > 0.08) {
      this.mfdEmitAccum = 0;
      this.drawCockpitDisplays();
    }

    this.updateExhaustPuffs(dt);
    this.updateWeatherParticles(dt);

    for (let i = 0; i < this.waypointMeshes.length; i++) {
      const m = this.waypointMeshes[i];
      m.rotation.y = this.totalTime * 0.9 + i;
      const mat = m.material as THREE.MeshBasicMaterial;
      if (i < this.waypointIndex) {
        m.visible = false;
      } else if (i === this.waypointIndex) {
        m.visible = true;
        mat.color.setHex(0xfbbf24);
        mat.opacity = 0.88;
      } else {
        m.visible = true;
        mat.color.setHex(0x38bdf8);
        mat.opacity = 0.28;
      }
    }

    this.updateCamera(dt);

    this.audio.updateFlight({
      active: this.phase === 'playing',
      throttle:
        this.entity === 'motor'
          ? Math.min(1, Math.abs(this.motorSpeed) / 38)
          : this.entity === 'vehicle'
            ? Math.min(1, Math.abs(this.vehicleSpeed) / 28)
            : this.flight.throttle,
      afterburner: this.entity === 'aircraft' || this.entity === 'gcs' ? this.flight.afterburner : false,
      airspeed: this.flight.airspeed,
      isCockpit: this.cameraMode === 'cockpit' && this.entity === 'aircraft',
      canopyOpen: this.flight.canopyProgress,
      isVehicle: this.entity === 'vehicle',
      isMotor: this.entity === 'motor',
    });

    this.sky.mesh.position.copy(this.camera.position);
    if (this.composer && !this.isSoftwareGl && !this.effectiveLowSpec && this.settings.colorGrading) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += rawDt;
    const hudInterval = this.lockTargetId !== null ? 0.04 : 0.09;
    if (this.hudEmitAccum >= hudInterval) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0 && !this.mission.requireEnemyKills) {
          e.alive = true;
          e.mesh.visible = true;
        }
        continue;
      }
      if (e.kind === 'ground') continue;
      if (e.kind === 'sea') {
        const angVel = (e.speed / Math.max(40, e.orbitR)) * e.orbitDir;
        e.orbitAng += angVel * dt;
        const nx = e.centerX + Math.cos(e.orbitAng) * e.orbitR;
        const nz = e.centerZ + Math.sin(e.orbitAng) * e.orbitR;
        e.yaw = Math.atan2(nx - e.x, nz - e.z);
        e.x = nx;
        e.z = nz;
        e.mesh.position.set(nx, 0.2 + Math.sin(this.totalTime * 1.4 + e.id) * 0.4, nz);
        e.mesh.rotation.set(0, e.yaw, 0);
        continue;
      }
      const angVel = (e.speed / e.orbitR) * e.orbitDir;
      e.orbitAng += angVel * dt;
      const nx = e.centerX + Math.cos(e.orbitAng) * e.orbitR;
      const nz = e.centerZ + Math.sin(e.orbitAng) * e.orbitR;
      const ny = e.alt + Math.sin(this.totalTime * 0.5 + e.id) * 24;
      e.yaw = Math.atan2(nx - e.x, nz - e.z);
      e.pitch = Math.atan2(ny - e.y, Math.max(1, e.speed * dt)) * 0.5;
      e.x = nx;
      e.y = ny;
      e.z = nz;
      e.mesh.position.set(e.x, e.y, e.z);
      e.mesh.rotation.order = 'YXZ';
      e.mesh.rotation.set(-e.pitch, e.yaw, 0.34 * e.orbitDir);
      e.flame?.scale.setScalar(0.88 + Math.sin(this.totalTime * 32 + e.id) * 0.14);
    }
  }

  private updateMissiles(dt: number): void {
    if (this.missileCamId !== null) {
      this.missileCamTimer -= dt;
      if (this.missileCamTimer <= 0) {
        this.missileCamId = null;
      }
    }

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;

      // Proportional homing guidance toward locked enemy
      let hitEnemy: EnemyJet | null = null;
      if (m.targetId !== null) {
        const tgt = this.enemies.find((e) => e.id === m.targetId && e.alive);
        if (tgt) {
          const dx = tgt.x - m.x;
          const dy = tgt.y - m.y;
          const dz = tgt.z - m.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 28) {
            hitEnemy = tgt;
          } else {
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            const turn = 1 - Math.exp(-5.8 * dt);
            m.vx += (nx * m.speed - m.vx) * turn;
            m.vy += (ny * m.speed - m.vy) * turn;
            m.vz += (nz * m.speed - m.vz) * turn;
            const mag = Math.hypot(m.vx, m.vy, m.vz) || 1;
            m.vx = (m.vx / mag) * m.speed;
            m.vy = (m.vy / mag) * m.speed;
            m.vz = (m.vz / mag) * m.speed;
          }
        }
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      m.mesh.position.set(m.x, m.y, m.z);
      m.mesh.lookAt(m.x + m.vx, m.y + m.vy, m.z + m.vz);
      m.flame.scale.setScalar(0.85 + Math.sin(this.totalTime * 60) * 0.2);

      // Thick white missile rocket trail smoke + warm ignition spark
      this.spawnParticle(
        m.x,
        m.y,
        m.z,
        (Math.random() - 0.5) * 4,
        1.0 + Math.random() * 2,
        (Math.random() - 0.5) * 4,
        1.35,
        0.95,
        4.8,
        Math.random() < 0.22 ? 0xffb347 : 0xf1f5f9,
      );

      if (hitEnemy) {
        hitEnemy.alive = false;
        hitEnemy.mesh.visible = false;
        hitEnemy.respawnTimer = 14;
        this.enemiesKilled++;
        this.spawnExplosion(hitEnemy.x, hitEnemy.y, hitEnemy.z);
        this.cameraTrauma = 0.85;
        if (this.lockTargetId === hitEnemy.id) {
          this.lockTargetId = null;
          this.lockTimer = 0;
          this.lockSpokenForId = null;
        }
        if (this.missileCamId === m.id) {
          this.missileCamTimer = Math.min(this.missileCamTimer, 0.75);
        }
        this.audio.showRadioCallout(`İsabet! ${hitEnemy.name} imha edildi!`, true);
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);

        if (this.mission.requireEnemyKills && this.enemiesKilled >= this.mission.requireEnemyKills) {
          this.missionComplete = true;
          this.missionOutcome = 'victory';
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.audio.showRadioCallout('Görev tamamlandı! Tüm hedefler imha edildi.', true);
          this.emitHud();
        }
        continue;
      }

      if (m.life <= 0 || m.y < 1) {
        if (m.y < 1) this.spawnExplosion(m.x, Math.max(2, m.y), m.z);
        if (this.missileCamId === m.id) this.missileCamId = null;
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }
  }

  private updateExplosions(dt: number): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const frac = ex.age / ex.maxAge;
      const mat = ex.mesh.material as THREE.MeshBasicMaterial;
      ex.mesh.scale.setScalar(1 + frac * 11.5);
      mat.opacity = Math.max(0, (1 - frac) * 0.95);
      if (frac > 0.35) mat.color.setHex(0xef4444);
      if (ex.age >= ex.maxAge) {
        this.scene.remove(ex.mesh);
        ex.mesh.geometry.dispose();
        mat.dispose();
        this.explosions.splice(i, 1);
      }
    }
  }

  private stepPilot(dt: number): void {
    const moveFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                    (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const turn = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
                 (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    this.pilotYaw += turn * 2.4 * dt;

    const speed = this.keys.has('ShiftLeft') ? 10.5 : 5.4;
    if (moveFwd !== 0) {
      this.pilotPos.x += Math.sin(this.pilotYaw) * moveFwd * speed * dt;
      this.pilotPos.z += Math.cos(this.pilotYaw) * moveFwd * speed * dt;
      this.pilotWalkPhase += dt * (speed * 1.6);
    }

    const surf = sampleSurfaceAt(this.pilotPos.x, this.pilotPos.z, this.totalTime, 0.1, this.pilotPos.y + 1.5);
    if (this.keys.has('Space') && Math.abs(this.pilotPos.y - surf.height) < 0.25) {
      this.pilotVy = 6.2;
    }
    this.pilotVy -= 15.5 * dt;
    this.pilotPos.y += this.pilotVy * dt;
    if (this.pilotPos.y < surf.height) {
      this.pilotPos.y = surf.height;
      this.pilotVy = 0;
    }

    this.pilot.root.position.copy(this.pilotPos);
    this.pilot.root.rotation.y = this.pilotYaw;
    const speedNorm = moveFwd !== 0 ? (this.keys.has('ShiftLeft') ? 1.0 : 0.65) : 0;
    this.pilot.updateAnimation(dt, speedNorm);
  }

  private stepVehicle(dt: number): void {
    const gas = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steer = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
                  (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

    if (gas !== 0) {
      this.vehicleSpeed = THREE.MathUtils.clamp(this.vehicleSpeed + gas * 16 * dt, -12, 32);
    } else {
      this.vehicleSpeed *= Math.exp(-2.2 * dt);
    }
    if (Math.abs(this.vehicleSpeed) > 0.4) {
      this.vehicleYaw += steer * 1.65 * Math.sign(this.vehicleSpeed) * dt;
    }
    this.vehiclePos.x += Math.sin(this.vehicleYaw) * this.vehicleSpeed * dt;
    this.vehiclePos.z += Math.cos(this.vehicleYaw) * this.vehicleSpeed * dt;
    const surf = sampleSurfaceAt(this.vehiclePos.x, this.vehiclePos.z, this.totalTime, 0.1, this.vehiclePos.y + 4);
    if (surf.surface !== 'water') {
      this.vehiclePos.y = surf.height;
    }
    this.vehicle.root.position.copy(this.vehiclePos);
    this.vehicle.root.rotation.y = this.vehicleYaw;
    for (const w of this.vehicle.wheels) {
      w.rotation.x += (this.vehicleSpeed / 0.46) * dt;
    }
  }

  private stepMotor(dt: number): void {
    const gas = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steer = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
                  (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

    if (gas !== 0) {
      this.motorSpeed = THREE.MathUtils.clamp(this.motorSpeed + gas * 24 * dt, -8, 44);
    } else {
      this.motorSpeed *= Math.exp(-1.9 * dt);
    }
    if (Math.abs(this.motorSpeed) > 0.3) {
      this.motorYaw += steer * 2.15 * Math.sign(this.motorSpeed) * dt;
    }
    const targetLean = Math.abs(this.motorSpeed) > 1.5 ? steer * -0.28 : 0;
    this.motorLean += (targetLean - this.motorLean) * Math.min(1, dt * 8);

    this.motorPos.x += Math.sin(this.motorYaw) * this.motorSpeed * dt;
    this.motorPos.z += Math.cos(this.motorYaw) * this.motorSpeed * dt;
    const surf = sampleSurfaceAt(this.motorPos.x, this.motorPos.z, this.totalTime, 0.1, this.motorPos.y + 4);
    if (surf.surface !== 'water') {
      this.motorPos.y = surf.height;
    }
    this.motor.root.position.copy(this.motorPos);
    this.motor.root.rotation.order = 'YXZ';
    this.motor.root.rotation.set(0, this.motorYaw, this.motorLean);
    for (const w of this.motor.wheels) {
      w.rotation.x += (this.motorSpeed / 0.34) * dt;
    }
  }

  private checkMissionProgress(): void {
    if (this.missionComplete) return;
    if (this.mission.waypoints.length > 0 && this.waypointIndex < this.mission.waypoints.length) {
      const wp = this.mission.waypoints[this.waypointIndex];
      const d = Math.hypot(this.flight.x - wp.x, this.flight.y - wp.y, this.flight.z - wp.z);
      if (d < wp.radius) {
        this.waypointIndex++;
        this.audio.playServo('checkpoint');
        this.audio.showRadioCallout(`Kontrol noktası ${this.waypointIndex} geçildi.`);
        if (this.waypointIndex >= this.mission.waypoints.length && !this.mission.requireCarrierLanding) {
          this.missionComplete = true;
          this.missionOutcome = 'victory';
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.audio.showRadioCallout('Görev tamamlandı! Tebrikler Bozkurt Bir.', true);
          this.emitHud();
        }
      }
    }

    if (
      this.mission.requireCarrierLanding &&
      this.flight.onGround &&
      this.flight.groundSurface === 'carrier' &&
      this.flight.airspeed < 26 &&
      this.waypointIndex >= 1
    ) {
      this.missionComplete = true;
      this.missionOutcome = 'victory';
      this.phase = 'gameover';
      document.body.dataset.state = 'gameover';
      this.audio.playServo('checkpoint');
      this.audio.showRadioCallout('TCG Anadolu inişi başarıyla tamamlandı! Tebrikler.', true);
      this.emitHud();
    }
  }

  private updateExhaustPuffs(dt: number): void {
    let dirty = false;
    if (this.phase === 'playing' && !this.flight.crashed) {
      const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
      if (this.flight.throttle > 0.65 && Math.random() < (this.effectiveLowSpec ? 0.28 : 0.62)) {
        const tailDist = this.flight.aircraftId === 'kaan' ? 9.5 : 7.5;
        this.spawnParticle(
          this.flight.x - b.fx * tailDist,
          this.flight.y - b.fy * tailDist,
          this.flight.z - b.fz * tailDist,
          (Math.random() - 0.5) * 2,
          0.8 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2,
          this.flight.afterburner ? 1.05 : 0.68,
          this.flight.afterburner ? 1.05 : 0.75,
          this.flight.afterburner ? 5.2 : 3.6,
          this.flight.afterburner && Math.random() < 0.35 ? 0xff9e44 : 0xdce4ee,
        );
        dirty = true;
      }

      // High-G wingtip condensation vortex ribbons
      if (!this.flight.onGround && this.flight.gLoad > 2.6 && this.flight.airspeed > 95 && Math.random() < 0.65) {
        const wingSpan = this.flight.aircraftId === 'kaan' ? 6.4 : 4.8;
        for (const side of [-1, 1] as const) {
          this.spawnParticle(
            this.flight.x + b.rx * wingSpan * side - b.fx * 1.5,
            this.flight.y + b.ry * wingSpan * side - b.fy * 1.5,
            this.flight.z + b.rz * wingSpan * side - b.fz * 1.5,
            (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 0.6,
            0.75,
            0.28,
            1.4,
            0xf1f5f9,
          );
        }
        dirty = true;
      }
    }

    for (let i = 0; i < this.puffData.length; i++) {
      const p = this.puffData[i];
      if (p.life > 0) {
        p.life -= dt;
        dirty = true;
        if (p.life > 0) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          const frac = 1 - Math.max(0, p.life / p.maxLife);
          this.dummyObj.position.set(p.x, p.y, p.z);
          this.dummyObj.scale.setScalar(p.startScale + frac * (p.endScale - p.startScale));
        } else {
          this.dummyObj.position.set(0, -999, 0);
          this.dummyObj.scale.setScalar(0.001);
        }
        this.dummyObj.updateMatrix();
        this.exhaustPuffs.setMatrixAt(i, this.dummyObj.matrix);
      }
    }
    if (dirty) {
      this.exhaustPuffs.instanceMatrix.needsUpdate = true;
    }
  }

  private updateWeatherParticles(dt: number): void {
    const active = this.weather === 'storm' || this.weather === 'snow';
    this.weatherPoints.visible = active;
    if (!active) return;

    const fallSpeed = this.weather === 'storm' ? 42 : 7.5;
    const mat = this.weatherPoints.material as THREE.PointsMaterial;
    mat.color.setHex(this.weather === 'storm' ? 0xbfd8f5 : 0xffffff);
    mat.size = this.weather === 'storm' ? 0.55 : 0.95;

    const attr = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    for (let i = 0; i < attr.count; i++) {
      let px = this.weatherPosArr[i * 3];
      let py = this.weatherPosArr[i * 3 + 1] - fallSpeed * dt;
      let pz = this.weatherPosArr[i * 3 + 2];
      if (this.weather === 'storm') px += 8 * dt;
      if (py < cy - 35 || py > cy + 65) py = cy + 50 + Math.random() * 15;
      if (Math.abs(px - cx) > 100) px = cx + (Math.random() - 0.5) * 180;
      if (Math.abs(pz - cz) > 100) pz = cz + (Math.random() - 0.5) * 180;
      this.weatherPosArr[i * 3] = px;
      this.weatherPosArr[i * 3 + 1] = py;
      this.weatherPosArr[i * 3 + 2] = pz;
    }
    attr.needsUpdate = true;
  }

  private drawCockpitDisplays(): void {
    const rig = this.kaanRig;
    if (!rig.hudCanvas || !rig.hudTexture || !rig.mfdCanvas || !rig.mfdTexture) return;

    const hctx = rig.hudCanvas.getContext('2d')!;
    hctx.clearRect(0, 0, 256, 256);
    hctx.strokeStyle = 'rgba(74, 222, 128, 0.92)';
    hctx.fillStyle = 'rgba(74, 222, 128, 0.95)';
    hctx.lineWidth = 2.4;

    hctx.save();
    hctx.translate(128, 128);
    hctx.rotate(-this.flight.roll);
    const pitchOff = ((this.flight.pitch * 180) / Math.PI) * 3.2;
    hctx.translate(0, pitchOff);
    hctx.beginPath();
    hctx.moveTo(-78, 0);
    hctx.lineTo(-18, 0);
    hctx.moveTo(18, 0);
    hctx.lineTo(78, 0);
    hctx.stroke();
    hctx.restore();

    hctx.beginPath();
    hctx.arc(128, 128, 6, 0, Math.PI * 2);
    hctx.stroke();
    hctx.font = '600 18px "IBM Plex Mono", monospace';
    hctx.fillText(`${Math.round(this.flight.airspeed * 1.9438)} KT`, 12, 134);
    hctx.fillText(`${Math.round(this.flight.y)} M`, 188, 134);
    hctx.fillText(`HDG ${Math.round(((this.flight.yaw * 180) / Math.PI + 360) % 360)}`, 86, 28);
    rig.hudTexture.needsUpdate = true;

    const mctx = rig.mfdCanvas.getContext('2d')!;
    mctx.fillStyle = '#07121b';
    mctx.fillRect(0, 0, 256, 192);
    mctx.strokeStyle = '#1e3a5f';
    mctx.lineWidth = 2;
    mctx.strokeRect(4, 4, 248, 184);

    mctx.save();
    mctx.translate(182, 96);
    mctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    mctx.beginPath();
    mctx.arc(0, 0, 56, 0, Math.PI * 2);
    mctx.stroke();
    mctx.beginPath();
    mctx.arc(0, 0, 28, 0, Math.PI * 2);
    mctx.stroke();
    const ang = this.totalTime * 2.1;
    mctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    mctx.beginPath();
    mctx.moveTo(0, 0);
    mctx.lineTo(Math.cos(ang) * 56, Math.sin(ang) * 56);
    mctx.stroke();
    // Enemies on MFD radar
    mctx.fillStyle = '#ef4444';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const rx = THREE.MathUtils.clamp((e.x - this.flight.x) * 0.02, -52, 52);
      const rz = THREE.MathUtils.clamp((e.z - this.flight.z) * 0.02, -52, 52);
      mctx.fillRect(rx - 2, rz - 2, 4, 4);
    }
    rig.mfdTexture.needsUpdate = true;
    mctx.restore();

    mctx.fillStyle = '#4ade80';
    mctx.font = '600 14px "IBM Plex Mono", monospace';
    mctx.fillText(`THR ${Math.round(this.flight.throttle * 100)}%`, 16, 40);
    mctx.fillText(`FUEL ${Math.round(this.flight.fuel)}%`, 16, 68);
    mctx.fillText(`MSL ${this.ammoMissiles}`, 16, 96);
    mctx.fillText(`GEAR ${this.flight.gearProgress > 0.7 ? 'DN' : 'UP'}`, 16, 124);
    mctx.fillStyle = this.flight.afterburner ? '#fb923c' : '#94a3b8';
    mctx.fillText(this.flight.afterburner ? 'AB ON' : 'DRY', 16, 152);
    rig.mfdTexture.needsUpdate = true;
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-8 * dt);

    // Dramatic Missile Chase Follow-Cam while missile flies to target!
    if (this.missileCamId !== null) {
      const m = this.missiles.find((x) => x.id === this.missileCamId);
      if (m) {
        const mag = Math.hypot(m.vx, m.vy, m.vz) || 1;
        const dx = m.vx / mag;
        const dy = m.vy / mag;
        const dz = m.vz / mag;
        _camTargetPos.set(m.x - dx * 16 + 2.5, Math.max(4, m.y - dy * 16 + 4.2), m.z - dz * 16);
        _camTargetLook.set(m.x + dx * 28, m.y + dy * 28, m.z + dz * 28);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-12 * dt));
        this.camera.lookAt(_camTargetLook);
        return;
      }
      this.missileCamId = null;
    }

    const targetFov =
      this.entity === 'aircraft' && this.flight.afterburner
        ? 64
        : this.cameraMode === 'cockpit'
          ? 62
          : 56;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.4);
    const shake = this.cameraTrauma * this.cameraTrauma * 0.45;

    if (this.phase === 'title') {
      const ang = this.totalTime * 0.14 + 0.55;
      _camTargetPos.set(
        this.flight.x + Math.sin(ang) * 28,
        this.flight.y + 9.0 + Math.sin(this.totalTime * 0.25) * 1.6,
        this.flight.z + Math.cos(ang) * 30,
      );
      _camTargetLook.set(this.flight.x + 2.5, this.flight.y + 2.2, this.flight.z + 22);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(_camTargetLook);
      return;
    }

    if (this.entity === 'pilot') {
      const dx = this.pilotPos.x - AIRBASE.containerPos.x;
      const dz = this.pilotPos.z - AIRBASE.containerPos.z;
      const insideBay = Math.abs(dx) < 6.1 && Math.abs(dz) < 7.9;
      if (insideBay) {
        this.pilot.root.visible = false;
        _camTargetPos.set(this.pilotPos.x, this.pilotPos.y + 1.85, this.pilotPos.z);
        _camTargetLook.set(
          this.pilotPos.x + Math.sin(this.pilotYaw) * 6,
          this.pilotPos.y + 1.55,
          this.pilotPos.z + Math.cos(this.pilotYaw) * 6,
        );
      } else {
        this.pilot.root.visible = true;
        _camTargetPos.set(
          this.pilotPos.x - Math.sin(this.pilotYaw) * 6.5,
          this.pilotPos.y + 3.2,
          this.pilotPos.z - Math.cos(this.pilotYaw) * 6.5,
        );
        _camTargetLook.set(
          this.pilotPos.x + Math.sin(this.pilotYaw) * 6,
          this.pilotPos.y + 1.5,
          this.pilotPos.z + Math.cos(this.pilotYaw) * 6,
        );
      }
      this.camera.position.lerp(_camTargetPos, insideBay ? 1 - Math.exp(-14 * dt) : damp);
      this.camera.lookAt(_camTargetLook);
      return;
    }

    if (this.entity === 'vehicle') {
      _camTargetPos.set(
        this.vehiclePos.x - Math.sin(this.vehicleYaw) * 11,
        this.vehiclePos.y + 4.8,
        this.vehiclePos.z - Math.cos(this.vehicleYaw) * 11,
      );
      _camTargetLook.set(
        this.vehiclePos.x + Math.sin(this.vehicleYaw) * 6,
        this.vehiclePos.y + 1.5,
        this.vehiclePos.z + Math.cos(this.vehicleYaw) * 6,
      );
      this.camera.position.lerp(_camTargetPos, damp);
      this.camera.lookAt(_camTargetLook);
      return;
    }

    if (this.entity === 'motor') {
      _camTargetPos.set(
        this.motorPos.x - Math.sin(this.motorYaw) * 7.2,
        this.motorPos.y + 2.8,
        this.motorPos.z - Math.cos(this.motorYaw) * 7.2,
      );
      _camTargetLook.set(
        this.motorPos.x + Math.sin(this.motorYaw) * 6,
        this.motorPos.y + 1.0,
        this.motorPos.z + Math.cos(this.motorYaw) * 6,
      );
      this.camera.position.lerp(_camTargetPos, damp);
      this.camera.lookAt(_camTargetLook);
      return;
    }

    const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);

    if (this.cameraMode === 'cockpit' && this.entity === 'aircraft') {
      const eyeOffsetFwd = this.flight.aircraftId === 'kaan' ? 3.82 : 3.2;
      const eyeOffsetUp = this.flight.aircraftId === 'kaan' ? 1.44 : 0.72;
      this.camera.position.set(
        this.flight.x + b.fx * eyeOffsetFwd + b.ux * eyeOffsetUp,
        this.flight.y + b.fy * eyeOffsetFwd + b.uy * eyeOffsetUp,
        this.flight.z + b.fz * eyeOffsetFwd + b.uz * eyeOffsetUp,
      );
      _eulerA.set(-this.flight.pitch, this.flight.yaw + Math.PI, -this.flight.roll, 'YXZ');
      _vec3B.set(
        this.camera.position.x + b.fx * 80 - b.ux * 7.5,
        this.camera.position.y + b.fy * 80 - b.uy * 7.5,
        this.camera.position.z + b.fz * 80 - b.uz * 7.5,
      );
      _vec3C.set(b.ux, b.uy, b.uz);
      this.camera.up.copy(_vec3C);
      this.camera.lookAt(_vec3B);
      this.camera.up.set(0, 1, 0);
      return;
    }

    this.camera.up.set(0, 1, 0);

    if (this.cameraMode === 'orbit') {
      _camTargetPos.set(
        this.flight.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        this.flight.y + Math.sin(this.orbitPitch) * this.orbitDist + 1.5,
        this.flight.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      );
      _camTargetLook.set(this.flight.x, this.flight.y + 0.8, this.flight.z);
    } else if (this.cameraMode === 'carrier') {
      _camTargetPos.set(CARRIER.islandX - 5, CARRIER.deckHeight + 18, 16);
      _camTargetLook.set(this.flight.x, this.flight.y + 1, this.flight.z);
    } else {
      const chaseDist = this.flight.aircraftId === 'kaan' ? 23 : 19;
      const chaseHeight = this.flight.aircraftId === 'kaan' ? 6.4 : 5.2;
      _camTargetPos.set(
        this.flight.x - b.fx * chaseDist + b.ux * chaseHeight + (Math.random() - 0.5) * shake,
        Math.max(2.5, this.flight.y - b.fy * chaseDist + b.uy * chaseHeight + (Math.random() - 0.5) * shake),
        this.flight.z - b.fz * chaseDist + b.uz * chaseHeight,
      );
      _camTargetLook.set(
        this.flight.x + b.fx * 18,
        this.flight.y + b.fy * 18 + 1.2,
        this.flight.z + b.fz * 18,
      );
    }
    this.camera.position.lerp(_camTargetPos, this.cameraMode === 'carrier' ? 0.25 : damp);
    this.camera.lookAt(_camTargetLook);
  }

  private computeNearbyPrompt(): string {
    if (this.entity === 'pilot') {
      if (
        Math.hypot(
          this.pilotPos.x - this.aircraftStates.kaan.x,
          this.pilotPos.z - this.aircraftStates.kaan.z,
        ) < 14
      ) {
        return 'E — KAAN Kokpitine Bin';
      }
      if (
        Math.hypot(
          this.pilotPos.x - this.aircraftStates.kizilelma.x,
          this.pilotPos.z - this.aircraftStates.kizilelma.z,
        ) < 12
      ) {
        return 'E — Kızılelma’yı Uzaktan Uçur';
      }
      if (
        Math.hypot(this.pilotPos.x - AIRBASE.containerPos.x, this.pilotPos.z - AIRBASE.containerPos.z) < 12 ||
        Math.hypot(this.pilotPos.x - CARRIER_GCS_POS.x, this.pilotPos.z - CARRIER_GCS_POS.z) < 10
      ) {
        return 'E — YKİ Konsolundan Kızılelma Uçur';
      }
      if (Math.hypot(this.pilotPos.x - this.vehiclePos.x, this.pilotPos.z - this.vehiclePos.z) < 8) {
        return 'E — 4x4 Taktik Araca Bin';
      }
      if (Math.hypot(this.pilotPos.x - this.motorPos.x, this.pilotPos.z - this.motorPos.z) < 6.5) {
        return 'E — Spor Motosiklete Bin';
      }
      return 'WASD Yürü · Shift Koş · Space Zıpla · E Etkileşim';
    }
    if (this.entity === 'vehicle') return 'WASD Sür · E Araçtan İn (Otobanı Keşfet)';
    if (this.entity === 'motor') return 'WASD Sür · E Motordan İn (Otobanı Keşfet)';
    if (this.entity === 'gcs') {
      return 'Kızılelma YKİ Kontrol · F İnsan Olarak Konteynere Dön · T Kilit · Havada Space Füze';
    }
    if (this.flight.onGround && this.flight.airspeed < 6) {
      return 'F — Uçaktan İn (Uçak Burada Park Edilir)';
    }
    return '';
  }

  private emitHud(): void {
    const activePos =
      this.entity === 'pilot'
        ? this.pilotPos
        : this.entity === 'vehicle'
          ? this.vehiclePos
          : this.entity === 'motor'
            ? this.motorPos
            : this.flight;
    const activeYaw =
      this.entity === 'pilot'
        ? this.pilotYaw
        : this.entity === 'vehicle'
          ? this.vehicleYaw
          : this.entity === 'motor'
            ? this.motorYaw
            : this.flight.yaw;
    const activeSpeedMs =
      this.entity === 'pilot'
        ? 0
        : this.entity === 'vehicle'
          ? Math.abs(this.vehicleSpeed)
          : this.entity === 'motor'
            ? Math.abs(this.motorSpeed)
            : this.flight.airspeed;

    const headingDeg = Math.round(((activeYaw * 180) / Math.PI + 360) % 360);
    const carrierDistM = Math.round(Math.hypot(CARRIER.x - activePos.x, CARRIER.z - activePos.z));
    const carrierAngle = Math.atan2(CARRIER.x - activePos.x, CARRIER.z - activePos.z);
    const carrierBearingDeg = Math.round((((carrierAngle - activeYaw) * 180) / Math.PI + 540) % 360 - 180);

    let nextWpDist = 0;
    let nextWpBearing = 0;
    if (this.waypointIndex < this.mission.waypoints.length) {
      const wp = this.mission.waypoints[this.waypointIndex];
      nextWpDist = Math.round(Math.hypot(wp.x - activePos.x, wp.y - activePos.y, wp.z - activePos.z));
      const ang = Math.atan2(wp.x - activePos.x, wp.z - activePos.z);
      nextWpBearing = Math.round((((ang - activeYaw) * 180) / Math.PI + 540) % 360 - 180);
    }

    // Screen-space projection for locked enemy jet diamond reticle
    let lockTargetName = '';
    let lockDistM = 0;
    let lockScreenX = 0;
    let lockScreenY = 0;
    let lockInView = false;
    const locked = this.enemies.find((e) => e.id === this.lockTargetId && e.alive);
    if (locked) {
      lockTargetName = locked.name;
      lockDistM = Math.round(Math.hypot(locked.x - this.flight.x, locked.y - this.flight.y, locked.z - this.flight.z));
      this.camera.updateMatrixWorld();
      _projVec.set(locked.x, locked.y, locked.z).project(this.camera);
      lockScreenX = _projVec.x;
      lockScreenY = _projVec.y;
      lockInView = _projVec.z >= -1 && _projVec.z <= 1 && Math.abs(_projVec.x) <= 0.96 && Math.abs(_projVec.y) <= 0.96;
    }

    const stormAmp = this.weather === 'storm' ? 0.92 : 0.1;
    const surf = sampleSurfaceAt(activePos.x, activePos.z, this.totalTime, stormAmp, activePos.y);

    const aglM = Math.max(0, Math.round(activePos.y - surf.height));
    const pullUpWarning =
      (this.entity === 'aircraft' || this.entity === 'gcs') &&
      !this.flight.onGround &&
      aglM < 65 &&
      this.flight.vy < -7.5;
    const debriefGrade: 'S' | 'A' | 'B' | 'C' =
      this.missionOutcome !== 'victory'
        ? 'C'
        : this.lastLandingVsMs <= 3.5 && this.flight.fuel >= 35
          ? 'S'
          : this.lastLandingVsMs <= 6.5 && this.flight.fuel >= 15
            ? 'A'
            : 'B';

    this.onHud({
      phase: this.phase,
      entity: this.entity,
      aircraftId: this.activeAircraftId,
      cameraMode: this.cameraMode,
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      clockHours: this.clockHours,
      missionId: this.mission.id,
      missionTitle: this.mission.title,
      waypointIndex: this.waypointIndex,
      waypointTotal: this.mission.waypoints.length,
      nextWaypointDist: nextWpDist,
      nextWaypointBearing: nextWpBearing,
      missionComplete: this.missionComplete,
      missionOutcome: this.missionOutcome,
      debriefGrade,
      lastLandingVsMs: this.lastLandingVsMs,
      playerX: activePos.x,
      playerZ: activePos.z,
      speedKnots: Math.round(activeSpeedMs * 1.94384),
      speedKmh: Math.round(activeSpeedMs * 3.6),
      altitudeM: Math.round(activePos.y),
      aglM,
      headingDeg,
      pitchDeg: Math.round((this.flight.pitch * 180) / Math.PI),
      rollDeg: Math.round((this.flight.roll * 180) / Math.PI),
      vsiMs: Math.round(this.flight.vy),
      throttlePct: Math.round(this.flight.throttle * 100),
      afterburner: this.flight.afterburner,
      gearDown: this.flight.gearTarget > 0.5,
      gearMoving: Math.abs(this.flight.gearProgress - this.flight.gearTarget) > 0.02,
      canopyOpen: this.flight.canopyProgress > 0.25,
      flapsOn: this.flight.flaps > 0.2,
      brakesOn: this.flight.brakes,
      onGround: this.entity === 'aircraft' || this.entity === 'gcs' ? this.flight.onGround : true,
      groundSurface:
        this.entity === 'aircraft' || this.entity === 'gcs' ? this.flight.groundSurface : surf.surface,
      aoaDeg: Math.round((this.flight.aoa * 180) / Math.PI),
      gLoad: Number(this.flight.gLoad.toFixed(1)),
      stalling: this.flight.stalling,
      pullUpWarning,
      crashed: this.flight.crashed,
      crashReason: this.flight.crashReason,
      fuelPct: Math.round(this.flight.fuel),
      refueling: this.refueling,
      rewindAvailable: this.rewind.percentFull,
      rewinding: this.rewinding,
      activeWeapon: this.activeWeapon,
      ammoMissiles: this.ammoMissiles,
      flaresCount: this.flaresCount,
      lockTargetId: locked ? locked.id : null,
      lockTargetName,
      lockDistM,
      lockProgress: locked ? Math.min(1, this.lockTimer / 1.2) : 0,
      lockReady: Boolean(locked && this.lockTimer >= 1.2),
      lockScreenX,
      lockScreenY,
      lockInView,
      missileCamActive: this.missileCamId !== null,
      enemiesAlive: this.enemies.filter((e) => e.alive).length,
      enemiesKilled: this.enemiesKilled,
      enemyKillGoal: this.mission.requireEnemyKills ?? 0,
      mapEnemies: this.enemies
        .filter((e) => e.alive)
        .map((e) => ({
          id: e.id,
          x: e.x,
          z: e.z,
          yaw: e.yaw,
          locked: e.id === this.lockTargetId,
          kind: e.kind,
        })),
      mapMissiles: this.missiles.map((m) => ({ x: m.x, z: m.z })),
      atcSubtitle: this.atcSubtitle,
      actionToast: this.actionToast,
      nearbyPrompt: this.computeNearbyPrompt(),
      carrierDistM,
      carrierBearingDeg,
      fps: this.fps,
      graphicsPreset: this.graphicsPreset,
      settings: this.settings,
      muted: this.audio.isMuted(),
      elapsedSec: Math.floor(this.elapsedSec),
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.resizeObs?.disconnect();
    this.audio.dispose();
    this.sky.dispose();
    this.ocean.dispose();
    this.textures.disposeAll();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
