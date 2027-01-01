import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2d } from './proceduralNoise';
import { AIRBASE, AIRPORTS, CARRIER, CARRIER_GCS_POS, HIGHWAYS, carrierDeckAt, isOnHighway, terrainHeightAt } from './worldMath';
import type { TextureLibrary } from './textures';

export interface CarrierRig {
  root: THREE.Group;
  deckLights: THREE.MeshBasicMaterial[];
  flagMesh: THREE.Mesh;
  radarSpinner: THREE.Object3D;
  update: (time: number, isNight: boolean) => void;
}

/**
 * Builds the detailed Turkish flagship Landing Helicopter Dock: TCG Anadolu (L400)
 * Matching the user's 3/4 sea view & top-down comparison photos (curved flared hull,
 * bold "L 400" decals, red waterline, 12° ski-jump bow ramp, twin-tower island,
 * crane, radar masts, Turkish flag, parked aircraft & helicopters, glowing night deck lights).
 */
export function buildTcgAnadolu(textures: TextureLibrary, lowSpec = false): CarrierRig {
  const root = new THREE.Group();
  root.name = 'TCG_ANADOLU_L400';

  const hullMat = new THREE.MeshStandardMaterial({
    map: textures.carrierHullSide,
    color: 0xffffff,
    roughness: 0.65,
    metalness: 0.28,
  });
  const navalGrayMat = new THREE.MeshStandardMaterial({
    color: 0x8b949c,
    normalMap: lowSpec ? null : textures.metalCorrugatedNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.68,
    metalness: 0.25,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2d353e,
    roughness: 0.48,
    metalness: 0.65,
  });
  const redHullMat = new THREE.MeshStandardMaterial({
    color: 0x7e2323,
    roughness: 0.72,
    metalness: 0.15,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.carrierDeck,
    normalMap: lowSpec ? null : textures.carrierDeckNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: lowSpec ? null : textures.carrierDeckRoughness,
    aoMap: lowSpec ? null : textures.carrierDeckAo,
    aoMapIntensity: 0.65,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.08,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.85,
  });

  // 1. Custom Lofted Curved Naval Hull (enlarged 280m x 42m) spanning z = -140 to +140
  const stationsZ = [-140, -118, -88, -48, 0, 50, 88, 114, 140];
  const ptsPerRing = 6;
  const hPos: number[] = [];
  const hUvs: number[] = [];
  const hIdx: number[] = [];

  for (let i = 0; i < stationsZ.length; i++) {
    const z = stationsZ[i];
    const deckQ = carrierDeckAt(0, z);
    const deckY = deckQ.onDeck ? deckQ.height : CARRIER.deckHeight;
    const bowTaper = z > 88 ? 1 - 0.14 * Math.min(1, (z - 88) / 52) : 1;
    const sternTaper = z < -118 ? 1 - 0.08 * Math.min(1, (-118 - z) / 22) : 1;
    const topHalfW = CARRIER.halfWidth * bowTaper * sternTaper;
    const waterlineHalfW = z > 86 ? topHalfW * (1 - (z - 86) / 92) : topHalfW * 0.91;
    const keelHalfW = z > 104 ? waterlineHalfW * 0.35 : waterlineHalfW * 0.72;
    const u = 1 - (z + CARRIER.halfLength) / CARRIER.length;

    const ring: Array<[number, number, number]> = [
      [-keelHalfW, -5.5, z],
      [-waterlineHalfW, 1.8, z],
      [-topHalfW, deckY - 0.15, z],
      [topHalfW, deckY - 0.15, z],
      [waterlineHalfW, 1.8, z],
      [keelHalfW, -5.5, z],
    ];
    for (let j = 0; j < ptsPerRing; j++) {
      hPos.push(ring[j][0], ring[j][1], ring[j][2]);
      const v = j === 0 || j === 5 ? 0 : j === 1 || j === 4 ? 0.25 : 1;
      hUvs.push(u, v);
    }
  }
  for (let i = 0; i < stationsZ.length - 1; i++) {
    const a = i * ptsPerRing;
    const b = (i + 1) * ptsPerRing;
    for (let j = 0; j < ptsPerRing - 1; j++) {
      hIdx.push(a + j, b + j, a + j + 1);
      hIdx.push(b + j, b + j + 1, a + j + 1);
    }
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hPos, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hUvs, 2));
  hullGeo.setAttribute('uv2', new THREE.Float32BufferAttribute(hUvs, 2));
  hullGeo.setIndex(hIdx);
  hullGeo.computeVertexNormals();
  const hullMesh = new THREE.Mesh(hullGeo, navalGrayMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  root.add(hullMesh);

  // Side hull painted panels with iconic bold "L 400" decals (starboard & port)
  for (const side of [-1, 1] as const) {
    const sidePlane = new THREE.Mesh(new THREE.PlaneGeometry(224, 16.5), hullMat);
    sidePlane.position.set(side * 20.1, 8.2, -12);
    sidePlane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(sidePlane);
  }

  // Red lower anti-fouling bow skirt accent
  const bowRed = new THREE.Mesh(new THREE.BoxGeometry(20, 4.2, 20), redHullMat);
  bowRed.position.set(0, -1.6, 122);
  root.add(bowRed);

  // 2. Sculpted Flight Deck + Exact Curved 12° Ski-Jump Bow Ramp matching worldMath.ts!
  const deckSegsZ = 48;
  const deckPos: number[] = [];
  const deckUvs: number[] = [];
  const deckIdx: number[] = [];
  for (let i = 0; i <= deckSegsZ; i++) {
    const v = i / deckSegsZ;
    const z = -CARRIER.halfLength + v * CARRIER.length;
    const q = carrierDeckAt(0, z);
    const y = q.height + 0.02;
    const bowTaper = z > 88 ? 1 - 0.14 * Math.min(1, (z - 88) / 52) : 1;
    const sternTaper = z < -118 ? 1 - 0.08 * Math.min(1, (-118 - z) / 22) : 1;
    const hw = CARRIER.halfWidth * bowTaper * sternTaper;
    deckPos.push(-hw, y, z);
    deckUvs.push(1, v);
    deckPos.push(hw, y, z);
    deckUvs.push(0, v);
  }
  for (let i = 0; i < deckSegsZ; i++) {
    const r = i * 2;
    deckIdx.push(r, r + 2, r + 1);
    deckIdx.push(r + 1, r + 2, r + 3);
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setAttribute('uv2', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  // 3. Starboard Two-Tower Stealth Island Superstructure (flush starboard edge)
  const islandGroup = new THREE.Group();
  islandGroup.position.set(16.2, CARRIER.deckHeight, -6);

  // Sculpted chamfered main lower island spine (no flat blank box!)
  const fwdBaseShape = new THREE.Shape();
  fwdBaseShape.moveTo(-3.4, -27);
  fwdBaseShape.lineTo(3.4, -27);
  fwdBaseShape.lineTo(3.4, 24);
  fwdBaseShape.lineTo(1.8, 28);
  fwdBaseShape.lineTo(-2.6, 26);
  fwdBaseShape.lineTo(-3.4, 18);
  fwdBaseShape.closePath();
  const fwdTower = new THREE.Mesh(
    new THREE.ExtrudeGeometry(fwdBaseShape, { depth: 8.6, bevelEnabled: true, bevelThickness: 0.45, bevelSize: 0.35, bevelSegments: 2 }),
    navalGrayMat,
  );
  fwdTower.rotation.x = -Math.PI / 2;
  fwdTower.castShadow = true;
  islandGroup.add(fwdTower);

  // Horizontal hangar/deck side recessed doors & catwalk gallery band
  const galleryBand = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 48), darkMetalMat);
  galleryBand.position.set(0.1, 8.75, -1);
  islandGroup.add(galleryBand);

  // Upper navigation bridge house & wrap-around angled windows
  const bridgeTier = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.6, 15.5), navalGrayMat);
  bridgeTier.position.set(0.2, 11.4, 15.5);
  islandGroup.add(bridgeTier);

  const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(5.9, 1.35, 14.8), glassMat);
  bridgeWindows.position.set(0.2, 12.6, 16.0);
  islandGroup.add(bridgeWindows);

  // Mid superstructure armored equipment deckhouse
  const midHouse = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.8, 18.0), navalGrayMat);
  midHouse.position.set(0.2, 10.6, -2.5);
  islandGroup.add(midHouse);

  // Tapered main radar mast pyramid + SMART-S radar panel + cross yardarm
  const fwdMast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 2.5, 9.2, 4), navalGrayMat);
  fwdMast.position.set(0.2, 18.0, 14.5);
  fwdMast.rotation.y = Math.PI / 4;
  islandGroup.add(fwdMast);

  const yardarm = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.25, 0.35), darkMetalMat);
  yardarm.position.set(0.2, 18.5, 14.5);
  islandGroup.add(yardarm);

  // SATCOM radomes & spinning air-search radar bar
  const domeGeo = new THREE.SphereGeometry(0.92, 12, 10);
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.35 });
  const dome1 = new THREE.Mesh(domeGeo, whiteMat);
  dome1.position.set(0.2, 23.2, 14.5);
  const dome2 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), whiteMat);
  dome2.position.set(-0.6, 14.5, 1.5);
  islandGroup.add(dome1, dome2);

  const radarSpinner = new THREE.Group();
  radarSpinner.position.set(0.2, 20.6, 14.5);
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.52, 0.85), whiteMat);
  radarSpinner.add(radarBar);
  islandGroup.add(radarSpinner);

  // Aft Flight Control (Pri-Fly) tower + angled stealth exhaust stack
  const aftTower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.2, 12.2, 4), navalGrayMat);
  aftTower.position.set(0.4, 6.2, -20);
  aftTower.rotation.y = Math.PI / 4;
  islandGroup.add(aftTower);

  const priFlyDeck = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.8, 7.2), navalGrayMat);
  priFlyDeck.position.set(0.2, 11.4, -21.5);
  islandGroup.add(priFlyDeck);

  const priFlyWin = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.35, 0.45), glassMat);
  priFlyWin.position.set(0.2, 11.8, -25.1);
  islandGroup.add(priFlyWin);

  const priFlySideWin = new THREE.Mesh(new THREE.BoxGeometry(5.65, 1.15, 5.2), glassMat);
  priFlySideWin.position.set(0.2, 11.8, -21.5);
  islandGroup.add(priFlySideWin);

  const aftCap = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.65, 4.8, 4), darkMetalMat);
  aftCap.position.set(0.4, 15.2, -19.5);
  aftCap.rotation.y = Math.PI / 4;
  islandGroup.add(aftCap);

  // Lifeboat pods on island lower starboard/port flanks
  const boatGeo = new THREE.CapsuleGeometry(0.45, 2.2, 4, 8);
  boatGeo.rotateX(Math.PI / 2);
  const boatMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 });
  const boat1 = new THREE.Mesh(boatGeo, boatMat);
  boat1.position.set(-3.5, 4.2, -12);
  const boat2 = new THREE.Mesh(boatGeo, boatMat);
  boat2.position.set(-3.5, 4.2, -6);
  islandGroup.add(boat1, boat2);

  // Waving Turkish Flag atop aft mast!
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.8, 6), darkMetalMat);
  flagPole.position.set(0.4, 20.6, -19.5);
  islandGroup.add(flagPole);

  const flagGeo = new THREE.PlaneGeometry(4.6, 2.9, 8, 2);
  flagGeo.translate(2.3, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({ map: textures.turkishFlag, side: THREE.DoubleSide, roughness: 0.72 }),
  );
  flagMesh.position.set(0.4, 22.8, -19.5);
  islandGroup.add(flagMesh);

  root.add(islandGroup);

  // Forward deck crane (matches L400 photo)
  const craneBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 3.4, 10), navalGrayMat);
  craneBase.position.set(15.6, CARRIER.deckHeight + 1.7, 58);
  const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 11.5), navalGrayMat);
  craneBoom.position.set(14.8, CARRIER.deckHeight + 4.9, 63.2);
  craneBoom.rotation.x = -0.35;
  root.add(craneBase, craneBoom);

  // Small bow CIWS/sensor pedestal (port-side ski-jump lip)
  const bowSensor = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.1, 3.8, 8), navalGrayMat);
  bowSensor.position.set(-14.2, CARRIER.deckHeight + 4.9, 122);
  const bowRadome = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), whiteMat);
  bowRadome.position.set(-14.2, CARRIER.deckHeight + 7.3, 122);
  root.add(bowSensor, bowRadome);

  // 4. Parked deckside static aircraft silhouettes (starboard apron clear of wide landing lane)
  const sihaMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.48, metalness: 0.35 });
  const makeStaticDrone = (x: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.8, 7.2, 6), sihaMat);
    fuse.rotation.x = Math.PI / 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 1.4), sihaMat);
    wing.position.set(0, 0.05, -0.4);
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 1.2), sihaMat);
    tailL.position.set(0.65, 0.55, -2.5);
    tailL.rotation.z = -0.5;
    const tailR = tailL.clone();
    tailR.position.x = -0.65;
    tailR.rotation.z = 0.5;
    g.add(fuse, wing, tailL, tailR);
    g.position.set(x, CARRIER.deckHeight + 0.95, z);
    g.rotation.y = rotY;
    root.add(g);
  };
  makeStaticDrone(9.4, 52, -0.58);
  makeStaticDrone(9.4, 70, -0.58);

  // Utility Naval Helicopter parked cleanly mid-forward clear of island, GCS container, and drones
  const heli = new THREE.Group();
  const hBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.95, 3.3, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0x7b8694, roughness: 0.5, metalness: 0.22 }),
  );
  hBody.rotation.x = Math.PI / 2;
  const hGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.88, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
    glassMat,
  );
  hGlass.rotation.x = Math.PI / 2;
  hGlass.position.set(0, 0.2, 1.52);
  const hTail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.46, 4.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.52 }),
  );
  hTail.rotation.x = Math.PI / 2;
  hTail.position.set(0, 0.35, -3.7);
  const hTailFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.9), navalGrayMat);
  hTailFin.position.set(0, 0.85, -5.6);
  const skidGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6);
  skidGeo.rotateX(Math.PI / 2);
  const skidL = new THREE.Mesh(skidGeo, darkMetalMat);
  skidL.position.set(0.75, -1.12, 0.1);
  const skidR = skidL.clone();
  skidR.position.x = -0.75;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.65, 6), darkMetalMat);
  mast.position.set(0, 1.15, 0.2);
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.26), darkMetalMat);
  rotor.position.set(0, 1.48, 0.2);
  rotor.rotation.y = 0.4;
  const rotor2 = rotor.clone();
  rotor2.rotation.y = 0.4 + Math.PI / 2;
  heli.add(hBody, hGlass, hTail, hTailFin, skidL, skidR, mast, rotor, rotor2);
  heli.position.set(9.2, CARRIER.deckHeight + 1.18, 36);
  heli.rotation.y = -0.45;
  root.add(heli);

  // Compact deckside SİHA Remote Control Container (GCS) flush against starboard island base
  const gcsDeckBox = new THREE.Group();
  const gcsBody = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 2.6, 5.6),
    new THREE.MeshStandardMaterial({ map: textures.containerWall, color: 0xffffff, roughness: 0.68 }),
  );
  gcsBody.position.y = 1.3;
  const gcsRoof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 5.8), darkMetalMat);
  gcsRoof.position.y = 2.68;
  const gcsDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.7),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
  );
  gcsDoor.position.set(-1.82, 1.28, 0.4);
  gcsDoor.rotation.y = -Math.PI / 2;
  const gcsAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.6, 6), whiteMat);
  gcsAnt.position.set(0.8, 3.9, -1.6);
  gcsDeckBox.add(gcsBody, gcsRoof, gcsDoor, gcsAnt);
  gcsDeckBox.position.set(CARRIER_GCS_POS.x + 4.2, CARRIER.deckHeight, CARRIER_GCS_POS.z + 28);
  root.add(gcsDeckBox);

  // 5. Sleek low-profile flush naval LED deck edge & ski-jump lights
  const deckLights: THREE.MeshBasicMaterial[] = [];
  const lightGeo = new THREE.BoxGeometry(0.32, 0.1, 0.85);
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });
  deckLights.push(amberMat, greenMat, redMat);

  for (let z = -132; z <= 134; z += 16) {
    const q = carrierDeckAt(0, z);
    const l1 = new THREE.Mesh(lightGeo, z > 90 ? redMat : amberMat);
    l1.position.set(-19.2, q.height + 0.07, z);
    const l2 = new THREE.Mesh(lightGeo, z > 90 ? greenMat : amberMat);
    l2.position.set(8.6, q.height + 0.07, z);
    root.add(l1, l2);
  }

  // Optical Landing System (OLS) dark frame rack with small indicator lens bar
  const olsGroup = new THREE.Group();
  olsGroup.position.set(-19.6, CARRIER.deckHeight, -42);
  const olsPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.24, 1.5, 8),
    darkMetalMat,
  );
  olsPedestal.position.y = 0.75;
  const olsFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.9, 0.28),
    darkMetalMat,
  );
  olsFrame.position.y = 1.65;
  const olsBarL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), greenMat);
  olsBarL.position.set(-0.36, 1.65, -0.15);
  const olsBarR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), greenMat);
  olsBarR.position.set(0.36, 1.65, -0.15);
  const olsMeatball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), amberMat);
  olsMeatball.position.set(0, 1.65, -0.15);
  olsGroup.add(olsPedestal, olsFrame, olsBarL, olsBarR, olsMeatball);
  root.add(olsGroup);

  const flagBasePos = (flagGeo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;

  const update = (time: number, isNight: boolean) => {
    radarSpinner.rotation.y = time * 1.4;
    // Animate Turkish flag waving smoothly in the sea breeze
    const fPos = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const bx = flagBasePos[i * 3];
      const by = flagBasePos[i * 3 + 1];
      const wave = Math.sin(bx * 1.3 - time * 5.2) * (bx / 4.4) * 0.42;
      fPos.setXYZ(i, bx, by, wave);
    }
    fPos.needsUpdate = true;
    amberMat.color.setHex(isNight ? 0xffd166 : 0xb45309);
    greenMat.color.setHex(isNight ? 0x34d399 : 0x065f46);
    redMat.color.setHex(isNight ? 0xff4d4f : 0x991b1b);
  };

  return { root, deckLights, flagMesh, radarSpinner, update };
}

/**
 * Builds the scenic mountainous Anatolian/Aegean coastal terrain, paved airbase runway
 * with yellow taxi lines, hangar, control tower, wind turbines, and instanced pine forests.
 */
export function buildTerrainAndAirbase(textures: TextureLibrary, lowSpec: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = 'TERRAIN_AIRBASE';

  // 1. Expanded gentle Anatolian terrain mesh (13.5km x 13.5km) with reduced mountains
  const size = 13500;
  const segs = lowSpec ? 76 : 108;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const gridCols = segs + 1;
  const gridHeights = new Float32Array(gridCols * gridCols);
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color('#c2ad83');
  const cGrass = new THREE.Color('#425e33');
  const cForest = new THREE.Color('#2a4526');
  const cRock = new THREE.Color('#70695d');
  const cSnow = new THREE.Color('#d4dce5');
  const tmp = new THREE.Color();

  const apPlateau = AIRPORTS[0];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let h = terrainHeightAt(x, z);
    // Keep coarse terrain triangles cleanly beneath the raised concrete apron & YKİ container floor
    if (
      x > apPlateau.apronMinX - 220 &&
      x < apPlateau.apronMaxX + 220 &&
      z > apPlateau.apronMinZ - 220 &&
      z < apPlateau.apronMaxZ + 220
    ) {
      h = Math.min(h, apPlateau.elevation - 0.25);
    }
    pos.setY(i, h);
    gridHeights[i] = h;

    if (h < -2) tmp.set('#0e1c2a');
    else if (h < 5) tmp.copy(cSand).lerp(cGrass, Math.max(0, h / 5));
    else if (h < 42) tmp.copy(cGrass).lerp(cForest, (h - 5) / 37);
    else if (h < 120) tmp.copy(cForest).lerp(cRock, (h - 42) / 78);
    else if (h < 210) tmp.copy(cRock).lerp(cSnow, Math.min(1, (h - 120) / 90));
    else tmp.copy(cSnow);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv2', geo.attributes.uv);
  geo.computeVertexNormals();

  // Sample exact bilinear surface height of the rendered terrain mesh so trees & boulders never hover above coarse 125m triangles
  const sampleTerrainMeshHeight = (wx: number, wz: number): number => {
    const gx = THREE.MathUtils.clamp(((wx + size * 0.5) / size) * segs, 0, segs - 0.001);
    const gz = THREE.MathUtils.clamp(((wz + size * 0.5) / size) * segs, 0, segs - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const h00 = gridHeights[iz * gridCols + ix];
    const h10 = gridHeights[iz * gridCols + ix + 1];
    const h01 = gridHeights[(iz + 1) * gridCols + ix];
    const h11 = gridHeights[(iz + 1) * gridCols + ix + 1];
    if (fx + fz <= 1) {
      return h00 + fx * (h10 - h00) + fz * (h01 - h00);
    }
    return h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: lowSpec ? null : textures.terrainNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: lowSpec ? null : textures.terrainRoughness,
    aoMap: lowSpec ? null : textures.terrainAo,
    aoMapIntensity: 0.78,
    displacementMap: lowSpec ? null : textures.terrainDisplacement,
    displacementScale: lowSpec ? 0 : 4.2,
    displacementBias: lowSpec ? 0 : -0.4,
    roughness: 0.94,
    metalness: 0.04,
  });
  if (!lowSpec) {
    terrainMat.onBeforeCompile = (shader) => {
      // Mask GPU displacement strictly above y = 26m so airbase plateau (20m), highways (20m), and coasts stay 100% flat!
      shader.vertexShader = shader.vertexShader.replace(
        '#include <displacementmap_vertex>',
        `float _rockMask = smoothstep(26.0, 58.0, position.y);
#ifdef USE_DISPLACEMENTMAP
\ttransformed += normalize( objectNormal ) * _rockMask * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,
      );
    };
  }
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. ONE Huge, Detailed Paved Airbase (Ege Ana Hava Üssü) — cleanly elevated above terrain!
  const ap = AIRPORTS[0];
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x3b4248,
    normalMap: lowSpec ? null : textures.runwayNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.9,
    metalness: 0.05,
  });
  const taxiMat = new THREE.MeshStandardMaterial({ color: 0x2f353b, roughness: 0.88, metalness: 0.04 });
  const runwayMat = new THREE.MeshStandardMaterial({
    map: textures.runwayAsphalt,
    normalMap: lowSpec ? null : textures.runwayNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: lowSpec ? null : textures.runwayRoughness,
    aoMap: lowSpec ? null : textures.runwayAo,
    aoMapIntensity: 0.6,
    color: 0xffffff,
    roughness: 0.88,
  });
  const hangarMat = new THREE.MeshStandardMaterial({
    color: 0x5c646d,
    normalMap: lowSpec ? null : textures.metalCorrugatedNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    aoMap: lowSpec ? null : textures.metalCorrugatedAo,
    aoMapIntensity: 0.65,
    roughness: 0.66,
    metalness: 0.36,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x252c35, roughness: 0.45, metalness: 0.72 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xeab308 });
  const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  const towerShaftMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.7 });
  const towerCabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.18, metalness: 0.75 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });

  // Solid raised concrete apron foundation so zero ground clipping occurs
  const apronW = ap.apronMaxX - ap.apronMinX;
  const apronL = ap.apronMaxZ - ap.apronMinZ;
  const apronSlab = new THREE.Mesh(new THREE.BoxGeometry(apronW, 0.8, apronL), apronMat);
  apronSlab.position.set((ap.apronMinX + ap.apronMaxX) / 2, ap.elevation - 0.3, (ap.apronMinZ + ap.apronMaxZ) / 2);
  apronSlab.receiveShadow = true;
  group.add(apronSlab);

  // Main Runway (1120m x 56m) + approach light bars
  const runwayGeo = new THREE.PlaneGeometry(ap.runwayWidth, ap.runwayLength);
  runwayGeo.setAttribute('uv2', runwayGeo.attributes.uv);
  const runway = new THREE.Mesh(runwayGeo, runwayMat);
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(ap.x, ap.elevation + 0.18, ap.z);
  runway.receiveShadow = true;
  group.add(runway);

  // Instanced Runway Edge Lights along both runway shoulders (56 instances, 2 draw calls)
  const rwySteps = 28;
  const rwyEdgeCount = rwySteps * 2;
  const edgeBaseGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.36, 6);
  edgeBaseGeo.translate(0, 0.18, 0);
  const edgeBulbGeo = new THREE.SphereGeometry(0.18, 6, 6);
  edgeBulbGeo.translate(0, 0.42, 0);
  const edgeBases = new THREE.InstancedMesh(edgeBaseGeo, darkSteelMat, rwyEdgeCount);
  const edgeBulbs = new THREE.InstancedMesh(edgeBulbGeo, lampGlowMat, rwyEdgeCount);
  const edgeObj = new THREE.Object3D();
  let edgeIdx = 0;
  for (let s = 0; s < rwySteps; s++) {
    const lz = ap.z - ap.runwayLength * 0.48 + (s / (rwySteps - 1)) * (ap.runwayLength * 0.96);
    for (const side of [-1, 1] as const) {
      edgeObj.position.set(ap.x + side * (ap.runwayWidth * 0.5 + 1.4), ap.elevation + 0.14, lz);
      edgeObj.updateMatrix();
      edgeBases.setMatrixAt(edgeIdx, edgeObj.matrix);
      edgeBulbs.setMatrixAt(edgeIdx, edgeObj.matrix);
      edgeIdx++;
    }
  }
  edgeBases.computeBoundingSphere();
  edgeBulbs.computeBoundingSphere();
  group.add(edgeBases, edgeBulbs);

  // Approach lighting poles at both ends of runway
  for (const endDir of [-1, 1] as const) {
    for (let k = 1; k <= 5; k++) {
      const az = ap.z + endDir * (ap.runwayLength * 0.5 + k * 28);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(18 - k * 1.4, 0.35, 0.6), endDir === -1 ? beaconMat : yellowLineMat);
      bar.position.set(ap.x, ap.elevation + 1.4, az);
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.8, 6), darkSteelMat);
      postL.position.set(ap.x - 5, ap.elevation + 0.7, az);
      const postR = postL.clone();
      postR.position.x = ap.x + 5;
      group.add(bar, postL, postR);
    }
  }

  // Parallel Taxiway + 3 Connector Lanes ("taksi yapma") + Yellow Centerlines
  const taxiLane = new THREE.Mesh(new THREE.PlaneGeometry(ap.taxiWidth, ap.runwayLength - 120), taxiMat);
  taxiLane.rotation.x = -Math.PI / 2;
  taxiLane.position.set(ap.taxiX, ap.elevation + 0.15, ap.z);
  group.add(taxiLane);

  const taxiLine = new THREE.Mesh(new THREE.PlaneGeometry(0.75, ap.runwayLength - 130), yellowLineMat);
  taxiLine.rotation.x = -Math.PI / 2;
  taxiLine.position.set(ap.taxiX, ap.elevation + 0.17, ap.z);
  group.add(taxiLine);

  const connSpan = ap.x - ap.taxiX - 24;
  for (const cz of [-440, 0, 440]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(connSpan, 24), taxiMat);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(ap.taxiX + connSpan * 0.5 + 12, ap.elevation + 0.16, cz);
    const connLine = new THREE.Mesh(new THREE.PlaneGeometry(connSpan, 0.7), yellowLineMat);
    connLine.rotation.x = -Math.PI / 2;
    connLine.position.set(ap.taxiX + connSpan * 0.5 + 12, ap.elevation + 0.18, cz);
    group.add(conn, connLine);
  }

  // Detailed Open Multi-Part Arched Steel Hangar (you can walk/taxi right in!)
  const hx = AIRBASE.hangarPos.x;
  const hz = AIRBASE.hangarPos.z;
  const hangarFloor = new THREE.Mesh(new THREE.BoxGeometry(58, 0.3, 76), concreteMat);
  hangarFloor.position.set(hx, ap.elevation + 0.15, hz);
  hangarFloor.receiveShadow = true;
  const hWallBack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 16, 76), hangarMat);
  hWallBack.position.set(hx - 28.3, ap.elevation + 8, hz);
  hWallBack.castShadow = true;
  hWallBack.receiveShadow = true;
  const hWallN = new THREE.Mesh(new THREE.BoxGeometry(58, 16, 1.4), hangarMat);
  hWallN.position.set(hx, ap.elevation + 8, hz - 37.3);
  hWallN.castShadow = true;
  hWallN.receiveShadow = true;
  const hWallS = new THREE.Mesh(new THREE.BoxGeometry(58, 16, 1.4), hangarMat);
  hWallS.position.set(hx, ap.elevation + 8, hz + 37.3);
  hWallS.castShadow = true;
  hWallS.receiveShadow = true;
  const hRoofArch = new THREE.Mesh(
    new THREE.CylinderGeometry(38, 38, 59, 18, 1, false, 0, Math.PI),
    hangarMat,
  );
  hRoofArch.rotation.z = Math.PI / 2;
  hRoofArch.rotation.y = Math.PI / 2;
  hRoofArch.scale.set(1, 0.36, 1);
  hRoofArch.position.set(hx, ap.elevation + 15.8, hz);
  hRoofArch.castShadow = true;
  const hDoorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 76), darkSteelMat);
  hDoorFrameTop.position.set(hx + 28.2, ap.elevation + 15.2, hz);
  const hLightStrip = new THREE.Mesh(new THREE.BoxGeometry(46, 0.4, 1.6), lampGlowMat);
  hLightStrip.position.set(hx, ap.elevation + 18.2, hz - 12);
  const hLightStrip2 = hLightStrip.clone();
  hLightStrip2.position.z = hz + 12;
  const hStripe = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 76), new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
  hStripe.position.set(hx + 28.5, ap.elevation + 17.0, hz);
  group.add(hangarFloor, hWallBack, hWallN, hWallS, hRoofArch, hDoorFrameTop, hLightStrip, hLightStrip2, hStripe);

  // Secondary Shelter Hangar beside main hangar
  const h2 = new THREE.Mesh(new THREE.BoxGeometry(36, 13, 46), hangarMat);
  h2.position.set(hx - 4, ap.elevation + 6.5, hz - 115);
  h2.castShadow = true;
  h2.receiveShadow = true;
  const h2Door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 10, 32), darkSteelMat);
  h2Door.position.set(hx + 14.2, ap.elevation + 5, hz - 115);
  group.add(h2, h2Door);

  // ATC Control Tower + rooftop beacon light + terminal block
  const tx = AIRBASE.towerPos.x;
  const tz = AIRBASE.towerPos.z;
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(28, 8.5, 58), concreteMat);
  terminal.position.set(tx - 6, ap.elevation + 4.25, tz + 36);
  terminal.castShadow = true;
  terminal.receiveShadow = true;
  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 48), towerCabMat);
  termGlass.position.set(tx + 8.1, ap.elevation + 4.6, tz + 36);
  const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.4, 34, 8), towerShaftMat);
  towerShaft.position.set(tx, ap.elevation + 17, tz);
  towerShaft.castShadow = true;
  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.0, 6.2, 8), towerCabMat);
  towerCab.position.set(tx, ap.elevation + 35, tz);
  towerCab.castShadow = true;
  const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 1.3, 8), hangarMat);
  towerCap.position.set(tx, ap.elevation + 38.5, tz);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), beaconMat);
  beacon.position.set(tx, ap.elevation + 40.6, tz);
  group.add(terminal, termGlass, towerShaft, towerCab, towerCap, beacon);

  // Fuel Farm Tanks & Radar Radome on northern base corner
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.35 });
  for (let i = 0; i < 3; i++) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 11, 14), tankMat);
    tank.position.set(ap.apronMinX + 42, ap.elevation + 5.5, 360 + i * 24);
    group.add(tank);
  }
  const radomeBase = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5.5, 12, 10), concreteMat);
  radomeBase.position.set(ap.apronMinX + 38, ap.elevation + 6, -460);
  const radome = new THREE.Mesh(new THREE.SphereGeometry(6.8, 14, 12), tankMat);
  radome.position.set(ap.apronMinX + 38, ap.elevation + 16.5, -460);
  group.add(radomeBase, radome);

  // 3. Scenic Paved Coastal Highways ("otobanlar") radiating from the airport for 4x4 & motorcycle!
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x262b31, roughness: 0.9, metalness: 0.04 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.65 });
  const polePositions: Array<[number, number]> = [];

  // Add smooth rounded asphalt corner caps at every highway waypoint so bends look continuous!
  const capMat = roadMat;
  for (const hw of HIGHWAYS) {
    for (let i = 0; i < hw.points.length; i++) {
      const [px, pz] = hw.points[i];
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(hw.width * 0.56, hw.width * 0.58, 0.36, 12),
        capMat,
      );
      cap.position.set(px, hw.elevation + 0.035, pz);
      group.add(cap);
    }
    for (let i = 0; i < hw.points.length - 1; i++) {
      const [ax, az] = hw.points[i];
      const [bx, bz] = hw.points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;

      // Asphalt slab slightly raised above graded terrain (zero clipping!)
      const slab = new THREE.Mesh(new THREE.BoxGeometry(hw.width, 0.36, len + hw.width * 0.25), roadMat);
      slab.position.set(mx, hw.elevation + 0.04, mz);
      slab.rotation.y = ang;
      slab.receiveShadow = true;
      group.add(slab);

      // Dashed yellow center divider + white shoulder lines
      const dashCount = Math.max(2, Math.floor(len / 24));
      for (let d = 0; d < dashCount; d++) {
        const t = (d + 0.5) / dashCount;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 8.5), yellowLineMat);
        dash.rotation.x = -Math.PI / 2;
        dash.rotation.z = -ang;
        dash.position.set(ax + dx * t, hw.elevation + 0.24, az + dz * t);
        group.add(dash);
      }
      for (const side of [-1, 1] as const) {
        const nx = Math.cos(ang) * side * (hw.width * 0.45);
        const nz = -Math.sin(ang) * side * (hw.width * 0.45);
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.32, len), whiteLineMat);
        line.rotation.x = -Math.PI / 2;
        line.rotation.z = -ang;
        line.position.set(mx + nx, hw.elevation + 0.23, mz + nz);
        group.add(line);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, len * 0.94), railMat);
        rail.position.set(mx + nx * 1.14, hw.elevation + 0.56, mz + nz * 1.14);
        rail.rotation.y = ang;
        group.add(rail);
      }

      if (i % 2 === 0) {
        const nx = Math.cos(ang) * (hw.width * 0.6);
        const nz = -Math.sin(ang) * (hw.width * 0.6);
        polePositions.push([mx + nx, mz + nz]);
      }
    }
  }

  // Instanced highway light poles seated directly on local ground (super cheap for Intel HD 620!)
  if (polePositions.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 8.5, 6);
    poleGeo.translate(0, 4.25, 0);
    const poles = new THREE.InstancedMesh(poleGeo, darkSteelMat, polePositions.length);
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 6, 6), lampGlowMat, polePositions.length);
    const dObj = new THREE.Object3D();
    polePositions.forEach(([px, pz], idx) => {
      const py = Math.max(20.0, terrainHeightAt(px, pz));
      dObj.position.set(px, py - 0.15, pz);
      dObj.scale.setScalar(1);
      dObj.updateMatrix();
      poles.setMatrixAt(idx, dObj.matrix);
      dObj.position.set(px, py + 8.45, pz);
      dObj.updateMatrix();
      lamps.setMatrixAt(idx, dObj.matrix);
    });
    group.add(poles, lamps);
  }

  // 4. Instanced 2-Tier Pine Trees with trunks deeply seated on flat/gentle hills (zero floating trees!)
  const treeCount = lowSpec ? 240 : 400;
  const trunkGeo = new THREE.CylinderGeometry(0.62, 1.0, 7.5, 6);
  trunkGeo.translate(0, 2.2, 0);
  const tier1 = new THREE.ConeGeometry(5.2, 12.5, 7);
  tier1.translate(0, 9.2, 0);
  const tier2 = new THREE.ConeGeometry(3.9, 10.2, 7);
  tier2.translate(0, 14.6, 0);
  const coneGeo = mergeGeometries([tier1, tier2], false) ?? tier1;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.95 });
  const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const trees = new THREE.InstancedMesh(coneGeo, treeMat, treeCount);
  trunks.castShadow = true;
  trees.castShadow = true;
  const dummy = new THREE.Object3D();
  const cTree = new THREE.Color();

  let placed = 0;
  for (let i = 0; i < 4500 && placed < treeCount; i++) {
    const txPos = -3800 + ((i * 613) % 8600);
    const tzPos = -4000 + ((i * 887) % 8000);
    if (
      txPos > ap.apronMinX - 180 &&
      txPos < ap.apronMaxX + 180 &&
      tzPos > ap.apronMinZ - 180 &&
      tzPos < ap.apronMaxZ + 180
    ) {
      continue;
    }
    if (isOnHighway(txPos, tzPos)) continue;
    const th = sampleTerrainMeshHeight(txPos, tzPos);
    if (th < 14 || th > 105) continue;
    const hMax = Math.max(
      Math.abs(sampleTerrainMeshHeight(txPos + 14, tzPos) - th),
      Math.abs(sampleTerrainMeshHeight(txPos - 14, tzPos) - th),
      Math.abs(sampleTerrainMeshHeight(txPos, tzPos + 14) - th),
      Math.abs(sampleTerrainMeshHeight(txPos, tzPos - 14) - th),
    );
    if (hMax > 3.6) continue;
    const sc = 0.75 + ((i * 29) % 10) * 0.1;
    dummy.position.set(txPos, th - 2.6, tzPos);
    dummy.scale.set(sc, sc * (0.9 + (i % 4) * 0.12), sc);
    dummy.rotation.y = (i * 1.1) % (Math.PI * 2);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    trees.setMatrixAt(placed, dummy.matrix);
    cTree.setHSL(0.32 + (i % 5) * 0.015, 0.34, 0.17 + (i % 6) * 0.02);
    trees.setColorAt(placed, cTree);
    placed++;
  }
  trunks.count = placed;
  trees.count = placed;
  trunks.computeBoundingSphere();
  trees.computeBoundingSphere();
  group.add(trunks, trees);

  // 5. Instanced Procedurally Sculpted Coastal & Mountain Boulders (fBM rock displacement + Normal + AO!)
  const rockCount = lowSpec ? 110 : 210;
  const rockGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const disp = 0.76 + fbm2d(vx * 0.55 + 4.1, vz * 0.55 + vy * 0.35, 3) * 0.54;
    rPos.setXYZ(i, vx * disp * 1.25, vy * disp * 0.82, vz * disp * 1.15);
  }
  rPos.needsUpdate = true;
  if (rockGeo.attributes.uv) {
    rockGeo.setAttribute('uv2', rockGeo.attributes.uv);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    normalMap: lowSpec ? null : textures.rockNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    aoMap: lowSpec ? null : textures.rockAo,
    aoMapIntensity: 0.75,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.05,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = true;
  rocks.receiveShadow = true;

  let rockPlaced = 0;
  const cBoulder = new THREE.Color();
  for (let i = 0; i < 3600 && rockPlaced < rockCount; i++) {
    const rxPos = -3600 + ((i * 757) % 8200);
    const rzPos = -3800 + ((i * 941) % 7600);
    if (
      rxPos > ap.apronMinX - 140 &&
      rxPos < ap.apronMaxX + 140 &&
      rzPos > ap.apronMinZ - 140 &&
      rzPos < ap.apronMaxZ + 140
    ) {
      continue;
    }
    if (isOnHighway(rxPos, rzPos)) continue;
    const rh = sampleTerrainMeshHeight(rxPos, rzPos);
    if (rh < 2.5 || rh > 185) continue;
    const rSlope = Math.max(
      Math.abs(sampleTerrainMeshHeight(rxPos + 10, rzPos) - rh),
      Math.abs(sampleTerrainMeshHeight(rxPos - 10, rzPos) - rh),
      Math.abs(sampleTerrainMeshHeight(rxPos, rzPos + 10) - rh),
      Math.abs(sampleTerrainMeshHeight(rxPos, rzPos - 10) - rh),
    );
    if (rSlope > 3.8) continue;
    const sc = 0.8 + ((i * 19) % 12) * 0.2;
    dummy.position.set(rxPos, rh - 1.65 * sc, rzPos);
    dummy.scale.set(sc * (0.9 + (i % 3) * 0.25), sc * 0.78, sc);
    dummy.rotation.set(((i * 0.4) % 0.6) - 0.3, (i * 1.7) % (Math.PI * 2), ((i * 0.3) % 0.5) - 0.25);
    dummy.updateMatrix();
    rocks.setMatrixAt(rockPlaced, dummy.matrix);
    cBoulder.setHSL(0.09 + (i % 4) * 0.01, 0.12, 0.54 + (i % 5) * 0.07);
    rocks.setColorAt(rockPlaced, cBoulder);
    rockPlaced++;
  }
  rocks.count = rockPlaced;
  rocks.computeBoundingSphere();
  group.add(rocks);

  return group;
}

export interface ContainerComplexRig {
  root: THREE.Group;
  turbineFan: THREE.Object3D;
  update: (time: number) => void;
}

/**
 * Builds the detailed Airbase Ground Control Container Bay ("bir konteyner içinde: motor, araç, SİHA kontrol istasyonu")!
 * - Open-front corrugated military GCS container with glowing dual-screen KIZILELMA operator desk
 * - Detailed jet turbine engine maintenance stand (motor) with rotating fan blades
 */
export function buildContainerComplex(textures: TextureLibrary): ContainerComplexRig {
  const root = new THREE.Group();
  root.position.set(AIRBASE.containerPos.x, AIRBASE.containerPos.y, AIRBASE.containerPos.z);

  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.containerWall,
    normalMap: textures.metalCorrugatedNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    aoMap: textures.metalCorrugatedAo,
    aoMapIntensity: 0.6,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.3,
  });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.45, metalness: 0.75 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x333940, roughness: 0.85 });

  // Shelter pad & walkable container bay with wide doorway on +X side facing apron
  const floor = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.28, 16.4), floorMat);
  floor.position.y = 0.14;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 16.4), wallMat);
  backWall.position.set(-6.0, 2.2, 0);
  const sideN = new THREE.Mesh(new THREE.BoxGeometry(12.4, 4.4, 0.35), wallMat);
  sideN.position.set(0, 2.2, -8.0);
  const sideS = new THREE.Mesh(new THREE.BoxGeometry(12.4, 4.4, 0.35), wallMat);
  sideS.position.set(0, 2.2, 8.0);
  // Front wall flanks leaving a generous 6.8m walk-in entrance facing the runway!
  const frontL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 4.6), wallMat);
  frontL.position.set(6.0, 2.2, -5.7);
  const frontR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 4.6), wallMat);
  frontR.position.set(6.0, 2.2, 5.7);
  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 7.0), darkSteel);
  doorHeader.position.set(6.0, 4.0, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.38, 17.0), darkSteel);
  roof.position.set(0, 4.58, 0);
  // Interior overhead LED strips illuminating the operator room cleanly
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const ceilLed1 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.1, 0.4), ledMat);
  ceilLed1.position.set(-1.5, 4.3, -3.0);
  const ceilLed2 = ceilLed1.clone();
  ceilLed2.position.z = 3.0;
  root.add(floor, backWall, sideN, sideS, frontL, frontR, doorHeader, roof, ceilLed1, ceilLed2);

  // Helper to paint crisp military GCS display screens
  const makeGcsScreenMat = (mode: 'map' | 'siha' | 'sys') => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#06121b';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = mode === 'siha' ? '#22c55e' : mode === 'map' ? '#38bdf8' : '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 152);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = ctx.strokeStyle;
    if (mode === 'map') {
      ctx.fillText('EGE RADAR / HARITA', 14, 24);
      ctx.strokeStyle = 'rgba(56,189,248,0.45)';
      ctx.beginPath();
      ctx.arc(128, 92, 48, 0, Math.PI * 2);
      ctx.arc(128, 92, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(124, 88, 8, 8);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(88, 62, 6, 6);
      ctx.fillRect(160, 108, 6, 6);
      ctx.fillRect(150, 56, 6, 6);
    } else if (mode === 'siha') {
      ctx.fillText('KIZILELMA OPTIK - LIVE', 14, 24);
      ctx.strokeStyle = 'rgba(34,197,94,0.85)';
      ctx.beginPath();
      ctx.moveTo(40, 88);
      ctx.lineTo(108, 88);
      ctx.moveTo(148, 88);
      ctx.lineTo(216, 88);
      ctx.arc(128, 88, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '12px monospace';
      ctx.fillText('LINK: OK  ALT: 20M', 14, 142);
      ctx.fillText('E: UCUS', 180, 142);
    } else {
      ctx.fillText('MOTOR / TELEMETRI', 14, 24);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = 'rgba(245,158,11,0.3)';
        ctx.fillRect(18, 42 + i * 24, 210, 14);
        ctx.fillStyle = i === 0 ? '#22c55e' : '#f59e0b';
        ctx.fillRect(18, 42 + i * 24, 120 + (i * 22) % 85, 14);
      }
      ctx.fillStyle = '#fde68a';
      ctx.font = '12px monospace';
      ctx.fillText('RPM 94%   YKT 100%', 18, 148);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  };

  // KIZILELMA YKİ Operator Command Station (walk right up inside container!)
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.92, 5.4), darkSteel);
  desk.position.set(-4.3, 0.68, -2.5);
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const makeMonitor = (z: number, w: number, h: number, mat: THREE.MeshBasicMaterial) => {
    const g = new THREE.Group();
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.12, h + 0.1, w + 0.1), bezelMat);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.rotation.y = Math.PI / 2;
    face.position.x = 0.065;
    g.add(bezel, face);
    g.position.set(-4.95, 1.72, z);
    return g;
  };
  const mon1 = makeMonitor(-4.25, 1.6, 1.0, makeGcsScreenMat('map'));
  const mon2 = makeMonitor(-2.4, 1.8, 1.12, makeGcsScreenMat('siha'));
  const mon3 = makeMonitor(-0.55, 1.55, 1.0, makeGcsScreenMat('sys'));
  const joystick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.34, 8), darkSteel);
  joystick.position.set(-3.8, 1.28, -2.4);
  const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.56, 8), darkSteel);
  chairBase.position.set(-2.75, 0.48, -2.4);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.85, 0.58), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  chairBack.position.set(-2.46, 1.08, -2.4);
  // Server rack cabinets with status LEDs against north wall
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.7, 2.4), darkSteel);
  rack.position.set(-2.2, 1.55, -6.9);
  const rackLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.6), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  rackLed.position.set(-1.62, 2.2, -6.9);
  root.add(desk, mon1, mon2, mon3, joystick, chairBase, chairBack, rack, rackLed);

  // Roof SATCOM Dish Antenna linking to Kızılelma SİHA
  const dishPed = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 8), darkSteel);
  dishPed.position.set(-2.5, 5.4, -4.0);
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 14, 8, 0, Math.PI * 2, 0, 1.15),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, side: THREE.DoubleSide }),
  );
  dish.position.set(-2.5, 6.2, -4.0);
  dish.rotation.x = -0.85;
  root.add(dishPed, dish);

  // Detailed Jet Turbine Engine Maintenance Stand (MOTOR) inside the container bay!
  const engineStand = new THREE.Group();
  engineStand.position.set(-1.5, 0.28, 4.2);
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 3.2), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 }));
  const standLegs = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 2.4), darkSteel);
  standLegs.position.y = 0.65;
  const turbineCase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.56, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.82 }),
  );
  turbineCase.rotation.x = Math.PI / 2;
  turbineCase.position.y = 1.45;
  const turbineInletRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.08, 8, 16),
    darkSteel,
  );
  turbineInletRing.position.set(0, 1.45, 1.6);
  const turbineRearRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.36, 0.5, 14),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.8 }),
  );
  turbineRearRing.rotation.x = Math.PI / 2;
  turbineRearRing.position.set(0, 1.45, -1.75);
  const turbineFan = new THREE.Group();
  turbineFan.position.set(0, 1.45, 1.64);
  for (let b = 0; b < 8; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.04), darkSteel);
    const ang = (b * Math.PI) / 4;
    blade.position.set(Math.cos(ang) * 0.32, Math.sin(ang) * 0.32, 0);
    blade.rotation.z = ang + 0.3;
    turbineFan.add(blade);
  }
  engineStand.add(standBase, standLegs, turbineCase, turbineInletRing, turbineRearRing, turbineFan);
  root.add(engineStand);

  const update = (time: number) => {
    turbineFan.rotation.z = time * 4.5;
  };

  return { root, turbineFan, update };
}

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
}

/**
 * Detailed Drivable 4x4 Tactical Support Vehicle (Destek Aracı) parked beside the container bay!
 */
export function buildTacticalVehicle(): VehicleRig {
  const root = new THREE.Group();
  root.name = 'TAKTIK_ARAC_4X4';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x56614d, roughness: 0.66, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.85, metalness: 0.15 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });

  // Sculpted chassis profile extruded along X for sloped military armored hood & cab
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-2.3, 0.45);
  sideShape.lineTo(2.3, 0.45);
  sideShape.lineTo(2.35, 1.05);
  sideShape.lineTo(1.15, 1.25);
  sideShape.lineTo(0.65, 2.05);
  sideShape.lineTo(-1.85, 2.05);
  sideShape.lineTo(-2.25, 1.25);
  sideShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideShape, {
    depth: 1.9,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.95);
  bodyGeo.rotateY(-Math.PI / 2); // Align nose toward +Z!
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  root.add(body);

  // Armored windshield & headlights
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.62), glassMat);
  windshield.position.set(0, 1.66, 0.94);
  windshield.rotation.x = -0.58;
  root.add(windshield);

  const hlGeo = new THREE.CircleGeometry(0.14, 10);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2 });
  const hlL = new THREE.Mesh(hlGeo, hlMat);
  hlL.position.set(0.65, 0.92, 2.38);
  const hlR = new THREE.Mesh(hlGeo, hlMat);
  hlR.position.set(-0.65, 0.92, 2.38);
  root.add(hlL, hlR);

  // Roof communications antenna & light bar
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.6, 5), darkMat);
  ant.position.set(-0.75, 2.85, -1.4);
  root.add(ant);

  const wheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.38, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.7, roughness: 0.3 });

  const wPos: Array<[number, number]> = [
    [-1.08, 1.42],
    [1.08, 1.42],
    [-1.08, -1.42],
    [1.08, -1.42],
  ];
  for (const [wx, wz] of wPos) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.46, wz);
    wg.add(new THREE.Mesh(wheelGeo, darkMat), new THREE.Mesh(rimGeo, rimMat));
    root.add(wg);
    wheels.push(wg);
  }

  return { root, wheels };
}

/**
 * Sleek Sculpted Drivable Sport Motorcycle ("Motor") parked right next to the container bay!
 */
export function buildMotorcycleModel(): VehicleRig {
  const root = new THREE.Group();
  root.name = 'MOTOSIKLET';

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.52 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.8, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.88, transparent: true, opacity: 0.72 });

  // Sculpted tank + tail fairing profile extruded smoothly
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.95, 0.72);
  bodyShape.lineTo(-0.4, 0.74);
  bodyShape.lineTo(0.25, 0.98);
  bodyShape.lineTo(0.82, 0.94);
  bodyShape.lineTo(0.96, 0.72);
  bodyShape.lineTo(0.45, 0.45);
  bodyShape.lineTo(-0.35, 0.45);
  bodyShape.lineTo(-0.85, 0.62);
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.17);
  bodyGeo.rotateY(-Math.PI / 2); // nose faces +Z
  const fairing = new THREE.Mesh(bodyGeo, frameMat);
  fairing.castShadow = true;
  root.add(fairing);

  // Seat, handlebars, windscreen, exhaust pipe & headlight/taillight
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.64), darkMat);
  seat.position.set(0, 0.78, -0.34);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.36), glassMat);
  screen.position.set(0, 1.08, 0.78);
  screen.rotation.x = -0.78;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.76, 8), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.99, 0.62);
  const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.72, 6), chromeMat);
  forkL.position.set(0.11, 0.62, 0.76);
  forkL.rotation.x = -0.32;
  const forkR = forkL.clone();
  forkR.position.x = -0.11;
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.95, 8), chromeMat);
  exhaust.rotation.x = Math.PI / 2 - 0.12;
  exhaust.position.set(0.24, 0.44, -0.58);
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff8dc }));
  hl.position.set(0, 0.85, 0.98);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  tl.position.set(0, 0.76, -0.98);
  root.add(seat, screen, bar, forkL, forkR, exhaust, hl, tl);

  const wheels: THREE.Object3D[] = [];
  const tireGeo = new THREE.TorusGeometry(0.29, 0.085, 10, 20);
  tireGeo.rotateY(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12);
  rimGeo.rotateZ(Math.PI / 2);
  for (const wz of [0.84, -0.82]) {
    const wg = new THREE.Group();
    wg.position.set(0, 0.36, wz);
    wg.add(new THREE.Mesh(tireGeo, darkMat), new THREE.Mesh(rimGeo, chromeMat));
    root.add(wg);
    wheels.push(wg);
  }

  return { root, wheels };
}

export interface PilotRig {
  root: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  updateAnimation: (dt: number, speedNorm: number) => void;
}

/**
 * Helper to tag a static BufferGeometry part with a rigid bone index for SkinnedMesh binding.
 */
function tagBoneGeometry(geo: THREE.BufferGeometry, boneIndex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const count = g.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndices[i * 4] = boneIndex;
    skinWeights[i * 4] = 1;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return g;
}

/**
 * Genuine Skeletal-Animated Turkish Fighter Pilot (THREE.SkinnedMesh + THREE.Skeleton + THREE.AnimationMixer).
 */
export function buildPilotModel(): PilotRig {
  const root = new THREE.Group();
  root.name = 'PILOT_SKINNED_RIG';

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.82, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.68, metalness: 0.18 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.9, metalness: 0.05 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.25 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.92 });

  // 1. Hierarchical Bone Skeleton
  const rootBone = new THREE.Bone();
  rootBone.name = 'root';

  const pelvis = new THREE.Bone();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 0.88, 0);
  rootBone.add(pelvis);

  const spine = new THREE.Bone();
  spine.name = 'spine';
  spine.position.set(0, 0.22, 0);
  pelvis.add(spine);

  const chest = new THREE.Bone();
  chest.name = 'chest';
  chest.position.set(0, 0.28, 0);
  spine.add(chest);

  const head = new THREE.Bone();
  head.name = 'head';
  head.position.set(0, 0.26, 0);
  chest.add(head);

  const thighL = new THREE.Bone();
  thighL.name = 'thighL';
  thighL.position.set(0.115, -0.02, 0);
  pelvis.add(thighL);

  const shinL = new THREE.Bone();
  shinL.name = 'shinL';
  shinL.position.set(0, -0.4, 0);
  thighL.add(shinL);

  const thighR = new THREE.Bone();
  thighR.name = 'thighR';
  thighR.position.set(-0.115, -0.02, 0);
  pelvis.add(thighR);

  const shinR = new THREE.Bone();
  shinR.name = 'shinR';
  shinR.position.set(0, -0.4, 0);
  thighR.add(shinR);

  const armL = new THREE.Bone();
  armL.name = 'armL';
  armL.position.set(0.255, 0.02, 0);
  chest.add(armL);

  const forearmL = new THREE.Bone();
  forearmL.name = 'forearmL';
  forearmL.position.set(0, -0.26, 0);
  armL.add(forearmL);

  const armR = new THREE.Bone();
  armR.name = 'armR';
  armR.position.set(-0.255, 0.02, 0);
  chest.add(armR);

  const forearmR = new THREE.Bone();
  forearmR.name = 'forearmR';
  forearmR.position.set(0, -0.26, 0);
  armR.add(forearmR);

  const bones = [
    rootBone, // 0
    pelvis, // 1
    spine, // 2
    chest, // 3
    head, // 4
    thighL, // 5
    shinL, // 6
    thighR, // 7
    shinR, // 8
    armL, // 9
    forearmL, // 10
    armR, // 11
    forearmR, // 12
  ];

  // 2. Sculpted Bind-Pose Body Parts Merged into a Single SkinnedMesh
  const mkPart = (geo: THREE.BufferGeometry, tx: number, ty: number, tz: number, boneIdx: number) => {
    geo.translate(tx, ty, tz);
    return tagBoneGeometry(geo, boneIdx);
  };
  const bodyGeo = mergeGeometries(
    [
      mkPart(new THREE.CapsuleGeometry(0.165, 0.14, 4, 10), 0, 0.94, 0, 1), // pelvis
      mkPart(new THREE.CapsuleGeometry(0.175, 0.22, 4, 10), 0, 1.15, 0, 2), // spine
      mkPart(new THREE.CapsuleGeometry(0.195, 0.2, 4, 10), 0, 1.36, 0, 3), // chest
      mkPart(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 8), 0, 1.54, 0, 4), // neck
      mkPart(new THREE.CapsuleGeometry(0.088, 0.28, 4, 8), 0.115, 0.67, 0, 5), // thighL
      mkPart(new THREE.CapsuleGeometry(0.076, 0.3, 4, 8), 0.115, 0.27, 0, 6), // shinL
      mkPart(new THREE.CapsuleGeometry(0.088, 0.28, 4, 8), -0.115, 0.67, 0, 7), // thighR
      mkPart(new THREE.CapsuleGeometry(0.076, 0.3, 4, 8), -0.115, 0.27, 0, 8), // shinR
      mkPart(new THREE.CapsuleGeometry(0.065, 0.2, 4, 8), 0.255, 1.28, 0, 9), // armL
      mkPart(new THREE.CapsuleGeometry(0.056, 0.2, 4, 8), 0.255, 1.0, 0, 10), // forearmL
      mkPart(new THREE.CapsuleGeometry(0.065, 0.2, 4, 8), -0.255, 1.28, 0, 11), // armR
      mkPart(new THREE.CapsuleGeometry(0.056, 0.2, 4, 8), -0.255, 1.0, 0, 12), // forearmR
    ],
    false,
  )!;

  const skinnedBody = new THREE.SkinnedMesh(bodyGeo, suitMat);
  skinnedBody.castShadow = true;
  skinnedBody.receiveShadow = true;
  skinnedBody.frustumCulled = false;
  skinnedBody.add(rootBone);
  const skeleton = new THREE.Skeleton(bones);
  skinnedBody.bind(skeleton);
  root.add(skinnedBody);

  // Attach tactical gear, boots, helmet & tinted visor directly onto skeleton bones
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.42, 0.32), vestMat);
  vest.position.set(0, -0.06, 0);
  vest.castShadow = true;
  chest.add(vest);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), helmetMat);
  helmet.position.set(0, 0.04, 0);
  helmet.castShadow = true;
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), visorMat);
  visor.position.set(0, 0.04, 0.052);
  head.add(helmet, visor);

  const bootGeo = new THREE.BoxGeometry(0.13, 0.12, 0.24);
  const bootL = new THREE.Mesh(bootGeo, bootMat);
  bootL.position.set(0, -0.4, 0.04);
  bootL.castShadow = true;
  shinL.add(bootL);
  const bootR = new THREE.Mesh(bootGeo, bootMat);
  bootR.position.set(0, -0.4, 0.04);
  bootR.castShadow = true;
  shinR.add(bootR);

  // 3. Procedural Skeletal Keyframe Animation Clips (Idle + Walk Cycle)
  const qTrack = (boneName: string, times: number[], eulerX: number[], eulerY?: number[]) => {
    const vals: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler(0, 0, 0, 'YXZ');
    for (let i = 0; i < times.length; i++) {
      e.set(eulerX[i], eulerY ? eulerY[i] : 0, 0);
      q.setFromEuler(e);
      vals.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, vals);
  };

  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    qTrack('chest', [0, 1.2, 2.4], [0.02, -0.02, 0.02]),
    qTrack('head', [0, 0.8, 1.6, 2.4], [0, 0.03, -0.02, 0], [0, 0.16, -0.14, 0]),
    qTrack('armL', [0, 1.2, 2.4], [0.06, 0.03, 0.06]),
    qTrack('armR', [0, 1.2, 2.4], [0.06, 0.03, 0.06]),
  ]);

  const wt = [0, 0.2, 0.4, 0.6, 0.8];
  const walkClip = new THREE.AnimationClip('walk', 0.8, [
    new THREE.VectorKeyframeTrack('pelvis.position', wt, [
      0, 0.86, 0,
      0, 0.91, 0,
      0, 0.86, 0,
      0, 0.91, 0,
      0, 0.86, 0,
    ]),
    qTrack('spine', wt, [0.05, 0.08, 0.05, 0.08, 0.05], [0.07, 0, -0.07, 0, 0.07]),
    qTrack('thighL', wt, [0.58, 0.0, -0.52, -0.05, 0.58]),
    qTrack('shinL', wt, [0.12, 0.55, 0.18, 0.08, 0.12]),
    qTrack('thighR', wt, [-0.52, -0.05, 0.58, 0.0, -0.52]),
    qTrack('shinR', wt, [0.18, 0.08, 0.12, 0.55, 0.18]),
    qTrack('armL', wt, [-0.46, 0.0, 0.42, 0.0, -0.46]),
    qTrack('forearmL', wt, [-0.35, -0.22, -0.18, -0.28, -0.35]),
    qTrack('armR', wt, [0.42, 0.0, -0.46, 0.0, 0.42]),
    qTrack('forearmR', wt, [-0.18, -0.28, -0.35, -0.22, -0.18]),
  ]);

  const mixer = new THREE.AnimationMixer(skinnedBody);
  const idleAction = mixer.clipAction(idleClip);
  const walkAction = mixer.clipAction(walkClip);
  idleAction.play();
  walkAction.play();
  walkAction.setEffectiveWeight(0);

  let walkBlend = 0;
  const updateAnimation = (dt: number, speedNorm: number) => {
    const targetBlend = Math.min(1, Math.max(0, speedNorm));
    walkBlend += (targetBlend - walkBlend) * Math.min(1, dt * 10);
    idleAction.setEffectiveWeight(1 - walkBlend);
    walkAction.setEffectiveWeight(walkBlend);
    walkAction.setEffectiveTimeScale(0.85 + speedNorm * 0.75);
    mixer.update(dt);
  };

  return {
    root,
    leftLeg: thighL,
    rightLeg: thighR,
    leftArm: armL,
    rightArm: armR,
    mixer,
    updateAnimation,
  };
}

/**
 * Lightweight Escort Frigate (TCG İstanbul F-515 style) sailing near TCG Anadolu.
 */
export function buildEscortFrigate(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x7b8894, roughness: 0.58, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 74), hullMat);
  hull.position.y = 2.0;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(7.8, 16, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.45);
  bow.position.set(0, 2.0, 45);
  const superStruct = new THREE.Mesh(new THREE.BoxGeometry(8.5, 8, 28), hullMat);
  superStruct.position.set(0, 7.6, 4);
  const mast = new THREE.Mesh(new THREE.ConeGeometry(2.6, 13, 4), hullMat);
  mast.position.set(0, 17, 2);
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.2, 6), darkMat);
  gun.rotation.x = Math.PI / 2;
  gun.position.set(0, 5.4, 30);
  const turret = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), hullMat);
  turret.position.set(0, 5.1, 27);
  const heloPad = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 12), darkMat);
  heloPad.rotation.x = -Math.PI / 2;
  heloPad.position.set(0, 4.65, -28);
  g.add(hull, bow, superStruct, mast, turret, gun, heloPad);
  return g;
}

/**
 * Lightweight Patrolling Naval Helicopter circling TCG Anadolu task force.
 */
export function buildPatrolHelo(): { root: THREE.Group; rotor: THREE.Object3D } {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.45, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.9 });
  const fuse = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 5.6), bodyMat);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 8), glassMat);
  canopy.position.set(0, 0.25, 2.5);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.8, 5.4), bodyMat);
  tail.position.set(0, 0.45, -5.0);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.1, 1.3), bodyMat);
  fin.position.set(0, 1.1, -7.2);
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.35, 0.3);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.08, 0.32), glassMat);
  const b2 = b1.clone();
  b2.rotation.y = Math.PI / 2;
  rotor.add(b1, b2);
  root.add(fuse, canopy, tail, fin, rotor);
  return { root, rotor };
}

/**
 * Hostile exercise surface target boat on the open sea (SOM / MAM-L / Tolun target).
 */
export function buildTargetBoat(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(8, 3.8, 28),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }),
  );
  hull.position.y = 1.4;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 3.4, 9),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.6 }),
  );
  deck.position.set(0, 4.4, -2);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  beacon.position.set(0, 7.6, -2);
  g.add(hull, deck, beacon);
  return g;
}

/**
 * Coastal hostile radar exercise target site (SOM / MAM-L / Tolun target).
 */
export function buildRadarTarget(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 7.5, 7, 8),
    new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85 }),
  );
  base.position.y = 3.5;
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 }),
  );
  dish.position.y = 10.5;
  g.add(base, dish);
  return g;
}
