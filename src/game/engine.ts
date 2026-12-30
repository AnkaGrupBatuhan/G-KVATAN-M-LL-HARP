import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildKaanModel,
  buildKizilelmaModel,
  type AircraftRig,
} from './aircraftModels';
import { AudioEngine } from './audioEngine';
import {
  RewindBuffer,
  computeAircraftBasis,
  createInitialFlightState,
  stepFlightPhysics,
  type FlightInput,
} from './flightPhysics';
import { createOceanSystem, createSkySystem } from './oceanAndSky';
import { createTextureLibrary } from './textures';
import {
  MISSIONS,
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
  type WeatherMode,
} from './types';
import {
  AIRBASE,
  CARRIER,
  CARRIER_GCS_POS,
  sampleSurfaceAt,
} from './worldMath';
import {
  buildContainerComplex,
  buildPilotModel,
  buildTacticalVehicle,
  buildTcgAnadolu,
  buildTerrainAndAirbase,
} from './worldModels';

// Reusable module-scope math objects (zero GC allocations inside render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');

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
  private pilot!: ReturnType<typeof buildPilotModel>;
  private kaanRig!: AircraftRig;
  private kizilelmaRig!: AircraftRig;
  private contactShadow!: THREE.Mesh;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.FogExp2;
  private weatherPoints!: THREE.Points;
  private weatherPosArr!: Float32Array;
  private waypointMeshes: THREE.Mesh[] = [];
  private exhaustPuffs: THREE.InstancedMesh;
  private puffData: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number }> = [];
  private puffIdx = 0;
  private dummyObj = new THREE.Object3D();

  // Simulation state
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
  private flight: FlightState = createInitialFlightState('kaan', 'carrier', 'clear');
  private rewind = new RewindBuffer(120);
  private rewinding = false;

  // Pilot on-foot & 4x4 tactical vehicle state
  private pilotPos = new THREE.Vector3(CARRIER.runwayX - 3, CARRIER.deckHeight, CARRIER.spawnZ);
  private pilotYaw = 0;
  private pilotVy = 0;
  private pilotWalkPhase = 0;
  private vehiclePos = new THREE.Vector3(AIRBASE.vehicleSpawn.x, AIRBASE.vehicleSpawn.y, AIRBASE.vehicleSpawn.z);
  private vehicleYaw = 0;
  private vehicleSpeed = 0;

  // Input & camera orbit state
  private keys = new Set<string>();
  private orbitYaw = 0.72;
  private orbitPitch = 0.24;
  private orbitDist = 27;
  private draggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraTrauma = 0;

  // Loop timers & cleanup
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

    // Dummy placeholder replaced in initScene
    this.exhaustPuffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), 1);

    this.initScene();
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
    this.fog = new THREE.FogExp2('#b6d4ec', 0.00024);
    this.scene.fog = this.fog;

    // Studio environment map so metallic aircraft intakes, chrome gear, nozzles & canopies gleam!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.25, 5800);
    this.camera.position.set(-18, 26, -104);

    // 3-point warm/cool atmospheric lighting rig
    this.sunLight = new THREE.DirectionalLight('#fff5dc', 1.6);
    this.sunLight.position.set(160, 220, 140);
    this.sunLight.castShadow = !lowSpec;
    if (this.sunLight.castShadow) {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 520;
      const d = 110;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#c8e2ff', '#2a3c35', 0.85);
    this.scene.add(this.hemiLight);

    // Textures, Sky, Ocean (sharing one fast tileable noise DataTexture!)
    const maxAniso = lowSpec ? 2 : this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTextureLibrary(maxAniso);

    this.sky = createSkySystem();
    this.scene.add(this.sky.mesh);

    this.ocean = createOceanSystem(lowSpec, this.sky.noiseTex);
    this.scene.add(this.ocean.mesh);

    // World structures
    this.carrier = buildTcgAnadolu(this.textures, lowSpec);
    this.scene.add(this.carrier.root);

    const terrain = buildTerrainAndAirbase(this.textures, lowSpec);
    this.scene.add(terrain);

    this.containerBay = buildContainerComplex(this.textures);
    this.scene.add(this.containerBay.root);

    this.vehicle = buildTacticalVehicle();
    this.vehicle.root.position.copy(this.vehiclePos);
    this.scene.add(this.vehicle.root);

    this.pilot = buildPilotModel();
    this.pilot.root.visible = false;
    this.scene.add(this.pilot.root);

    // Hero Aircraft Rigs: TAI KAAN & BAYKAR KIZILELMA
    this.kaanRig = buildKaanModel(this.textures, lowSpec);
    this.kizilelmaRig = buildKizilelmaModel(this.textures);
    this.scene.add(this.kaanRig.root);
    this.scene.add(this.kizilelmaRig.root);

    // Soft radial contact shadow beneath active aircraft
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

    // Pooled weather particles (rain / snow streaks)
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

    // Pooled jet exhaust smoke puffs (InstancedMesh ring buffer, zero GC)
    const puffCap = 64;
    this.exhaustPuffs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.65, 6, 5),
      new THREE.MeshBasicMaterial({
        color: 0xdce4ee,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
      puffCap,
    );
    this.exhaustPuffs.frustumCulled = false;
    for (let i = 0; i < puffCap; i++) {
      this.puffData.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
      this.dummyObj.position.set(0, -999, 0);
      this.dummyObj.scale.setScalar(0.001);
      this.dummyObj.updateMatrix();
      this.exhaustPuffs.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.scene.add(this.exhaustPuffs);

    this.syncAircraftPlacement();
    this.rebuildWaypoints();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private get activeRig(): AircraftRig {
    return this.flight.aircraftId === 'kaan' ? this.kaanRig : this.kizilelmaRig;
  }

  private syncAircraftPlacement(): void {
    // Show active aircraft at flight state; park the inactive one nicely on TCG Anadolu forward spot!
    const active = this.activeRig;
    const other = this.flight.aircraftId === 'kaan' ? this.kizilelmaRig : this.kaanRig;

    active.root.position.set(this.flight.x, this.flight.y, this.flight.z);
    active.root.rotation.order = 'YXZ';
    active.root.rotation.set(-this.flight.pitch, this.flight.yaw, this.flight.roll);
    active.root.visible = true;

    // Show parked Kızılelma/KAAN on deck spot when not actively flown
    if (this.mission.startLocation === 'carrier' && !this.flight.onGround) {
      other.root.visible = true;
      other.root.position.set(-4.2, CARRIER.deckHeight + 1.85, 22);
      other.root.rotation.set(0, 0, 0);
    } else if (other.aircraftId === 'kizilelma') {
      other.root.visible = true;
      other.root.position.set(4.2, CARRIER.deckHeight + 1.85, -18);
      other.root.rotation.set(0, -0.35, 0);
    } else {
      other.root.visible = true;
      other.root.position.set(AIRBASE.x - 24, AIRBASE.elevation + 2.35, AIRBASE.z + 150);
      other.root.rotation.set(0, 1.35, 0);
    }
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
      const ringGeo = new THREE.TorusGeometry(wp.radius * 0.42, 2.2, 8, 28);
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

  // Public API used by React UI
  startGame(fromGesture = true): void {
    if (fromGesture) this.audio.unlock();
    this.phase = 'playing';
    this.elapsedSec = 0;
    this.missionComplete = false;
    this.missionOutcome = 'none';
    this.keys.clear();
    document.body.dataset.state = 'playing';
    if (fromGesture) this.audio.playServo('ui');
    this.emitHud();
  }

  selectMission(id: MissionId): void {
    const def = MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
    this.mission = def;
    this.weather = def.weather;
    this.timeOfDay = def.timeOfDay;
    this.clockHours = def.timeOfDay === 'night' ? 23.0 : def.timeOfDay === 'sunset' ? 18.25 : 10.5;
    this.flight = createInitialFlightState(def.aircraft, def.startLocation, def.weather);
    this.entity = def.startAsGcs ? 'gcs' : 'aircraft';
    this.cameraMode = def.startAsGcs ? 'chase' : 'chase';
    this.rewind.clear();
    this.missionComplete = false;
    this.missionOutcome = 'none';
    this.elapsedSec = 0;
    this.rebuildWaypoints();
    this.syncAircraftPlacement();
    this.audio.playServo('ui');
    this.emitHud();
  }

  restartMission(): void {
    this.selectMission(this.mission.id);
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.emitHud();
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.entity = 'aircraft';
    this.cameraMode = 'chase';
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
    if (this.flight.aircraftId === id) return;
    const loc = this.flight.groundSurface === 'runway' || this.flight.x > 500 ? 'airbase' : 'carrier';
    this.flight = createInitialFlightState(id, loc, this.weather);
    this.entity = 'aircraft';
    this.rewind.clear();
    this.syncAircraftPlacement();
    this.audio.playServo('ui');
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

  toggleGear(): void {
    this.flight.gearTarget = this.flight.gearTarget > 0.5 ? 0 : 1;
    this.audio.playServo('gear');
    this.emitHud();
  }

  toggleCanopy(): void {
    if (this.flight.airspeed > 20) return;
    this.flight.canopyTarget = this.flight.canopyTarget > 0.5 ? 0 : 1;
    this.audio.playServo('canopy');
    this.emitHud();
  }

  toggleFlaps(): void {
    this.flight.flaps = this.flight.flaps > 0.2 ? 0 : 0.5;
    this.audio.playServo('ui');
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

  teleportTo(loc: 'carrier' | 'airbase' | 'airborne'): void {
    if (loc === 'airborne') {
      this.flight = createInitialFlightState(this.flight.aircraftId, 'carrier', this.weather);
      this.flight.x = -260;
      this.flight.y = 140;
      this.flight.z = -380;
      this.flight.yaw = 0.55;
      this.flight.airspeed = 105;
      this.flight.vx = Math.sin(0.55) * 105;
      this.flight.vz = Math.cos(0.55) * 105;
      this.flight.throttle = 0.75;
      this.flight.gearTarget = 0;
      this.flight.gearProgress = 0;
      this.flight.onGround = false;
      this.flight.groundSurface = 'none';
    } else {
      this.flight = createInitialFlightState(this.flight.aircraftId, loc, this.weather);
    }
    this.entity = 'aircraft';
    this.rewind.clear();
    this.missionOutcome = 'none';
    if (this.phase === 'gameover') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
    }
    this.syncAircraftPlacement();
    this.emitHud();
  }

  enterEntityMode(target: ControlEntity): void {
    this.audio.unlock();
    if (target === 'pilot') {
      // Disembark beside aircraft!
      if (this.flight.airspeed > 6 || !this.flight.onGround) return;
      this.flight.canopyTarget = 1;
      const sideX = Math.cos(this.flight.yaw) * -4.2;
      const sideZ = -Math.sin(this.flight.yaw) * -4.2;
      this.pilotPos.set(this.flight.x + sideX, this.flight.y - 2.35, this.flight.z + sideZ);
      this.pilotYaw = this.flight.yaw;
      this.entity = 'pilot';
      this.pilot.root.visible = true;
    } else if (target === 'gcs') {
      this.flight.aircraftId = 'kizilelma';
      if (this.flight.airspeed < 2) {
        this.flight = createInitialFlightState('kizilelma', this.flight.x > 500 ? 'airbase' : 'carrier', this.weather);
      }
      this.entity = 'gcs';
      this.cameraMode = 'chase';
      this.pilot.root.visible = false;
    } else if (target === 'vehicle') {
      if (this.flight.x < 400) {
        // Jump pilot/player to airbase vehicle bay!
        this.vehiclePos.set(AIRBASE.vehicleSpawn.x, AIRBASE.vehicleSpawn.y, AIRBASE.vehicleSpawn.z);
      }
      this.entity = 'vehicle';
      this.pilot.root.visible = false;
    } else {
      this.entity = 'aircraft';
      this.pilot.root.visible = false;
    }
    this.audio.playServo('ui');
    this.emitHud();
  }

  private handleInteract(): void {
    if (this.entity === 'pilot') {
      // Enter aircraft if close
      const distAircraft = Math.hypot(this.pilotPos.x - this.flight.x, this.pilotPos.z - this.flight.z);
      if (distAircraft < 12) {
        this.enterEntityMode('aircraft');
        return;
      }
      // Enter GCS remote control container (airbase OR TCG Anadolu deck!)
      const dGcsBase = Math.hypot(this.pilotPos.x - AIRBASE.containerPos.x, this.pilotPos.z - AIRBASE.containerPos.z);
      const dGcsCarrier = Math.hypot(this.pilotPos.x - CARRIER_GCS_POS.x, this.pilotPos.z - CARRIER_GCS_POS.z);
      if (dGcsBase < 12 || dGcsCarrier < 10) {
        this.enterEntityMode('gcs');
        return;
      }
      // Enter 4x4 Tactical Support Vehicle
      const dVeh = Math.hypot(this.pilotPos.x - this.vehiclePos.x, this.pilotPos.z - this.vehiclePos.z);
      if (dVeh < 8) {
        this.enterEntityMode('vehicle');
      }
    } else if (this.entity === 'vehicle') {
      this.pilotPos.set(this.vehiclePos.x - 3, this.vehiclePos.y, this.vehiclePos.z);
      this.entity = 'pilot';
      this.pilot.root.visible = true;
      this.emitHud();
    } else if (this.entity === 'gcs') {
      this.enterEntityMode('aircraft');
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
    this.orbitYaw -= dx * 0.006;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.05, 1.35);
  };

  private onPointerUp = () => {
    this.draggingOrbit = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.cameraMode === 'orbit') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.04, 12, 75);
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
      else if (code === 'KeyC') {
        const modes: CameraMode[] = ['chase', 'cockpit', 'orbit', 'carrier'];
        const next = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
        this.setCameraMode(next);
      } else if (code === 'KeyF') {
        if (this.entity === 'aircraft') this.enterEntityMode('pilot');
        else this.enterEntityMode('aircraft');
      } else if (code === 'KeyE') {
        this.handleInteract();
      } else if (code === 'KeyZ' || code === 'Backspace') {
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

    // Track FPS smoothly
    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.6) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Dynamic day-night progression when in auto mode
    if (this.timeOfDay === 'auto' && this.phase === 'playing') {
      this.clockHours = (this.clockHours + dt * 0.25) % 24;
    }

    const weatherFactor =
      this.weather === 'storm' ? 0.95 : this.weather === 'fog' ? 0.65 : this.weather === 'snow' ? 0.55 : 0.1;

    // Update sky dome, lighting rig, fog & ocean waves
    const skyState = this.sky.update(this.clockHours, weatherFactor);
    this.sunLight.position.copy(this.sky.sunDir).multiplyScalar(320).add(
      _vec3A.set(this.flight.x, 0, this.flight.z),
    );
    this.sunLight.target.position.set(this.flight.x, 0, this.flight.z);
    this.sunLight.color.copy(skyState.sunColor);
    this.sunLight.intensity = skyState.sunIntensity;
    this.hemiLight.color.copy(skyState.hemiSky);
    this.hemiLight.groundColor.copy(skyState.hemiGround);
    this.hemiLight.intensity = skyState.hemiIntensity;
    this.fog.color.copy(skyState.horizonColor);
    this.fog.density = skyState.fogDensity;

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

    // Simulation update while playing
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
          brakes: this.keys.has('KeyB') || this.keys.has('Space'),
        };
        const prevCrashed = this.flight.crashed;
        stepFlightPhysics(this.flight, input, dt, this.weather);
        this.rewind.record(this.flight, dt);

        if (!prevCrashed && this.flight.crashed) {
          this.cameraTrauma = 1.0;
          this.audio.playServo('crash');
          this.missionOutcome = 'crash';
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.emitHud();
        }
        this.checkMissionProgress();
      } else if (this.entity === 'pilot') {
        this.stepPilot(dt);
      } else if (this.entity === 'vehicle') {
        this.stepVehicle(dt);
      }
    }

    // Update aircraft 3D rig transforms & animations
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

    // Contact shadow grounding
    const surfBelow = sampleSurfaceAt(this.flight.x, this.flight.z, this.totalTime, stormAmp, this.flight.y);
    const agl = Math.max(0, this.flight.y - surfBelow.height);
    this.contactShadow.visible = agl < 28 && surfBelow.surface !== 'water';
    if (this.contactShadow.visible) {
      this.contactShadow.position.set(this.flight.x, surfBelow.height + 0.16, this.flight.z);
      this.contactShadow.rotation.z = -this.flight.yaw;
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.58 * (1 - agl / 28));
    }

    // Update cockpit dynamic HUD glass & MFD canvas at ~12Hz when in cockpit
    this.mfdEmitAccum += dt;
    if (this.cameraMode === 'cockpit' && this.flight.aircraftId === 'kaan' && this.mfdEmitAccum > 0.08) {
      this.mfdEmitAccum = 0;
      this.drawCockpitDisplays();
    }

    // Update pooled jet smoke puffs & weather streaks
    this.updateExhaustPuffs(dt);
    this.updateWeatherParticles(dt);

    // Animate waypoint rings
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

    // Camera choreography & exponential damping
    this.updateCamera(dt);

    // Procedural Web Audio engine synth
    this.audio.updateFlight({
      active: this.phase === 'playing',
      throttle: this.entity === 'vehicle' ? Math.min(1, Math.abs(this.vehicleSpeed) / 28) : this.flight.throttle,
      afterburner: this.entity === 'aircraft' || this.entity === 'gcs' ? this.flight.afterburner : false,
      airspeed: this.flight.airspeed,
      isCockpit: this.cameraMode === 'cockpit' && this.entity === 'aircraft',
      canopyOpen: this.flight.canopyProgress,
      isVehicle: this.entity === 'vehicle',
    });

    // Keep sky dome centered on camera so depthTest stays accurate anywhere in the world
    this.sky.mesh.position.copy(this.camera.position);

    // Render frame
    this.renderer.render(this.scene, this.camera);

    // Emit HUD snapshot to React at ~10Hz
    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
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
    const swing = moveFwd !== 0 ? Math.sin(this.pilotWalkPhase) * 0.55 : 0;
    this.pilot.leftLeg.rotation.x = swing;
    this.pilot.rightLeg.rotation.x = -swing;
    this.pilot.leftArm.rotation.x = -swing * 0.7;
    this.pilot.rightArm.rotation.x = swing * 0.7;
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

  private checkMissionProgress(): void {
    if (this.missionComplete) return;
    if (this.mission.waypoints.length > 0 && this.waypointIndex < this.mission.waypoints.length) {
      const wp = this.mission.waypoints[this.waypointIndex];
      const d = Math.hypot(this.flight.x - wp.x, this.flight.y - wp.y, this.flight.z - wp.z);
      if (d < wp.radius) {
        this.waypointIndex++;
        this.audio.playServo('checkpoint');
        if (this.waypointIndex >= this.mission.waypoints.length && !this.mission.requireCarrierLanding) {
          this.missionComplete = true;
          this.missionOutcome = 'victory';
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.emitHud();
        }
      }
    }

    if (
      this.mission.requireCarrierLanding &&
      this.flight.onGround &&
      this.flight.groundSurface === 'carrier' &&
      this.flight.airspeed < 22 &&
      this.waypointIndex >= 1
    ) {
      this.missionComplete = true;
      this.missionOutcome = 'victory';
      this.phase = 'gameover';
      document.body.dataset.state = 'gameover';
      this.audio.playServo('checkpoint');
      this.emitHud();
    }
  }

  private updateExhaustPuffs(dt: number): void {
    let dirty = false;
    if (this.phase === 'playing' && this.flight.throttle > 0.65 && !this.flight.crashed && Math.random() < (this.effectiveLowSpec ? 0.22 : 0.55)) {
      const b = computeAircraftBasis(this.flight.yaw, this.flight.pitch, this.flight.roll);
      const p = this.puffData[this.puffIdx];
      this.puffIdx = (this.puffIdx + 1) % this.puffData.length;
      const tailDist = this.flight.aircraftId === 'kaan' ? 9.5 : 7.5;
      p.x = this.flight.x - b.fx * tailDist;
      p.y = this.flight.y - b.fy * tailDist;
      p.z = this.flight.z - b.fz * tailDist;
      p.vx = (Math.random() - 0.5) * 2;
      p.vy = 0.8 + Math.random() * 1.4;
      p.vz = (Math.random() - 0.5) * 2;
      p.maxLife = this.flight.afterburner ? 1.1 : 0.65;
      p.life = p.maxLife;
      dirty = true;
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
          this.dummyObj.scale.setScalar(0.9 + frac * 4.2);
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

    // 1. Live HUD Combiner Glass (green glowing pitch ladder, airspeed, altitude, heading)
    const hctx = rig.hudCanvas.getContext('2d')!;
    hctx.clearRect(0, 0, 256, 256);
    hctx.strokeStyle = 'rgba(74, 222, 128, 0.92)';
    hctx.fillStyle = 'rgba(74, 222, 128, 0.95)';
    hctx.lineWidth = 2.4;

    // Horizon line & pitch bars
    hctx.save();
    hctx.translate(128, 128);
    hctx.rotate(-this.flight.roll);
    const pitchOff = (this.flight.pitch * 180) / Math.PI * 3.2;
    hctx.translate(0, pitchOff);
    hctx.beginPath();
    hctx.moveTo(-78, 0);
    hctx.lineTo(-18, 0);
    hctx.moveTo(18, 0);
    hctx.lineTo(78, 0);
    hctx.stroke();
    hctx.beginPath();
    hctx.moveTo(-40, -32);
    hctx.lineTo(-16, -32);
    hctx.moveTo(16, -32);
    hctx.lineTo(40, -32);
    hctx.moveTo(-40, 32);
    hctx.lineTo(-16, 32);
    hctx.moveTo(16, 32);
    hctx.lineTo(40, 32);
    hctx.stroke();
    hctx.restore();

    // Fixed boresight reticle
    hctx.beginPath();
    hctx.arc(128, 128, 6, 0, Math.PI * 2);
    hctx.stroke();
    hctx.font = '600 18px "IBM Plex Mono", monospace';
    hctx.fillText(`${Math.round(this.flight.airspeed * 1.9438)} KT`, 12, 134);
    hctx.fillText(`${Math.round(this.flight.y)} M`, 188, 134);
    hctx.fillText(`HDG ${Math.round(((this.flight.yaw * 180) / Math.PI + 360) % 360)}`, 86, 28);
    rig.hudTexture.needsUpdate = true;

    // 2. Live Multi-Function Display (Radar + Engine RPM + Attitude)
    const mctx = rig.mfdCanvas.getContext('2d')!;
    mctx.fillStyle = '#07121b';
    mctx.fillRect(0, 0, 256, 192);
    mctx.strokeStyle = '#1e3a5f';
    mctx.lineWidth = 2;
    mctx.strokeRect(4, 4, 248, 184);

    // Radar sweep on right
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
    // TCG Anadolu radar blip relative to aircraft
    const rx = THREE.MathUtils.clamp((0 - this.flight.x) * 0.04, -50, 50);
    const rz = THREE.MathUtils.clamp((0 - this.flight.z) * 0.04, -50, 50);
    mctx.fillStyle = '#fbbf24';
    mctx.fillRect(rx - 3, rz - 3, 6, 6);
    mctx.restore();

    // Left engine/gear status bars
    mctx.fillStyle = '#4ade80';
    mctx.font = '600 14px "IBM Plex Mono", monospace';
    mctx.fillText(`THR ${Math.round(this.flight.throttle * 100)}%`, 16, 40);
    mctx.fillText(`FUEL ${Math.round(this.flight.fuel)}%`, 16, 68);
    mctx.fillText(`GEAR ${this.flight.gearProgress > 0.7 ? 'DOWN' : 'UP'}`, 16, 96);
    mctx.fillText(`CNPY ${this.flight.canopyProgress > 0.3 ? 'OPEN' : 'SHUT'}`, 16, 124);
    mctx.fillStyle = this.flight.afterburner ? '#fb923c' : '#94a3b8';
    mctx.fillText(this.flight.afterburner ? 'AB ON' : 'DRY', 16, 152);
    rig.mfdTexture.needsUpdate = true;
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-8 * dt);

    // Subtle speed FOV kick on afterburner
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

    // Decaying trauma camera shake
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.4);
    const shake = this.cameraTrauma * this.cameraTrauma * 0.45;

    if (this.phase === 'title') {
      // Live world cinematic turntable orbit around KAAN parked on TCG Anadolu L400 deck!
      const ang = this.totalTime * 0.14 + 0.55;
      _camTargetPos.set(
        this.flight.x + Math.sin(ang) * 26,
        this.flight.y + 8.5 + Math.sin(this.totalTime * 0.25) * 1.6,
        this.flight.z + Math.cos(ang) * 28,
      );
      _camTargetLook.set(this.flight.x + 2.5, this.flight.y + 2.2, this.flight.z + 18);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(_camTargetLook);
      return;
    }

    if (this.entity === 'pilot') {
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
      this.camera.position.lerp(_camTargetPos, damp);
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

    // Aircraft or GCS remote Kızılelma camera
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
      // Slight downward glance so pilot sees full HUD combiner, MFD panel, side consoles & ski-jump ahead!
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
      // Dramatic deck/island LSO flyby view looking straight at aircraft!
      _camTargetPos.set(CARRIER.islandX - 4, CARRIER.deckHeight + 16, 12);
      _camTargetLook.set(this.flight.x, this.flight.y + 1, this.flight.z);
    } else {
      // Responsive cinematic chase cam behind aircraft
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
    void _quatA;
  }

  private computeNearbyPrompt(): string {
    if (this.entity === 'pilot') {
      if (Math.hypot(this.pilotPos.x - this.flight.x, this.pilotPos.z - this.flight.z) < 12) {
        return 'E — Uçağa Bin';
      }
      if (
        Math.hypot(this.pilotPos.x - AIRBASE.containerPos.x, this.pilotPos.z - AIRBASE.containerPos.z) < 12 ||
        Math.hypot(this.pilotPos.x - CARRIER_GCS_POS.x, this.pilotPos.z - CARRIER_GCS_POS.z) < 10
      ) {
        return 'E — İHA Konteyneri (Kızılelma Uzaktan Kontrol)';
      }
      if (Math.hypot(this.pilotPos.x - this.vehiclePos.x, this.pilotPos.z - this.vehiclePos.z) < 8) {
        return 'E — 4x4 Taktik Araca Bin';
      }
      return 'WASD Yürü · Shift Koş · Space Zıpla';
    }
    if (this.entity === 'vehicle') {
      return 'WASD Sür · E Araçtan İn';
    }
    if (this.entity === 'gcs') {
      return 'Kızılelma Uzaktan Kontrol · E Kokpite Dön';
    }
    if (this.flight.onGround && this.flight.airspeed < 5) {
      return 'F — Uçaktan İn (Pilot Modu)';
    }
    return '';
  }

  private emitHud(): void {
    const headingDeg = Math.round(((this.flight.yaw * 180) / Math.PI + 360) % 360);
    const carrierDistM = Math.round(Math.hypot(CARRIER.x - this.flight.x, CARRIER.z - this.flight.z));
    const carrierAngle = Math.atan2(CARRIER.x - this.flight.x, CARRIER.z - this.flight.z);
    const carrierBearingDeg = Math.round((((carrierAngle - this.flight.yaw) * 180) / Math.PI + 540) % 360 - 180);

    let nextWpDist = 0;
    let nextWpBearing = 0;
    if (this.waypointIndex < this.mission.waypoints.length) {
      const wp = this.mission.waypoints[this.waypointIndex];
      nextWpDist = Math.round(Math.hypot(wp.x - this.flight.x, wp.y - this.flight.y, wp.z - this.flight.z));
      const ang = Math.atan2(wp.x - this.flight.x, wp.z - this.flight.z);
      nextWpBearing = Math.round((((ang - this.flight.yaw) * 180) / Math.PI + 540) % 360 - 180);
    }

    const stormAmp = this.weather === 'storm' ? 0.92 : 0.1;
    const surf = sampleSurfaceAt(this.flight.x, this.flight.z, this.totalTime, stormAmp, this.flight.y);

    this.onHud({
      phase: this.phase,
      entity: this.entity,
      aircraftId: this.flight.aircraftId,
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
      speedKnots: Math.round(this.flight.airspeed * 1.94384),
      speedKmh: Math.round(this.flight.airspeed * 3.6),
      altitudeM: Math.round(this.flight.y),
      aglM: Math.max(0, Math.round(this.flight.y - surf.height)),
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
      onGround: this.flight.onGround,
      groundSurface: this.flight.groundSurface,
      aoaDeg: Math.round((this.flight.aoa * 180) / Math.PI),
      gLoad: Number(this.flight.gLoad.toFixed(1)),
      stalling: this.flight.stalling,
      crashed: this.flight.crashed,
      crashReason: this.flight.crashReason,
      fuelPct: Math.round(this.flight.fuel),
      rewindAvailable: this.rewind.percentFull,
      rewinding: this.rewinding,
      nearbyPrompt: this.computeNearbyPrompt(),
      carrierDistM,
      carrierBearingDeg,
      fps: this.fps,
      graphicsPreset: this.graphicsPreset,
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
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
