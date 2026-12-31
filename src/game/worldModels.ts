import * as THREE from 'three';
import { AIRBASE, AIRPORTS, CARRIER, CARRIER_GCS_POS, carrierDeckAt, terrainHeightAt } from './worldMath';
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
    bumpMap: lowSpec ? null : textures.carrierDeckBump,
    bumpScale: 0.04,
    color: 0xffffff,
    roughness: 0.86,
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
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color('#c2ad83');
  const cGrass = new THREE.Color('#425e33');
  const cForest = new THREE.Color('#2a4526');
  const cRock = new THREE.Color('#70695d');
  const cSnow = new THREE.Color('#d4dce5');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeightAt(x, z);
    pos.setY(i, h);

    if (h < 6) tmp.copy(cSand);
    else if (h < 38) tmp.copy(cGrass).lerp(cForest, (h - 6) / 32);
    else if (h < 105) tmp.copy(cForest).lerp(cRock, (h - 38) / 67);
    else if (h < 165) tmp.copy(cRock).lerp(cSnow, Math.min(1, (h - 105) / 80));
    else tmp.copy(cSnow);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Build all 4 Paved Regional Airports & Airbases across the expanded map!
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.9, metalness: 0.05 });
  const runwayMat = new THREE.MeshStandardMaterial({ map: textures.runwayAsphalt, color: 0xffffff, roughness: 0.85 });
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.72, metalness: 0.25 });
  const towerShaftMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.7 });
  const towerCabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.18, metalness: 0.75 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  for (const ap of AIRPORTS) {
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(ap.apronMaxX - ap.apronMinX, ap.apronMaxZ - ap.apronMinZ),
      apronMat,
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set((ap.apronMinX + ap.apronMaxX) / 2, ap.elevation + 0.08, (ap.apronMinZ + ap.apronMaxZ) / 2);
    group.add(apron);

    const runway = new THREE.Mesh(new THREE.PlaneGeometry(ap.runwayWidth, ap.runwayLength), runwayMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(ap.x, ap.elevation + 0.14, ap.z);
    runway.receiveShadow = true;
    group.add(runway);

    // Hangar beside runway
    const hangarRoof = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 44, 12, 1, false, 0, Math.PI), hangarMat);
    hangarRoof.rotation.z = Math.PI / 2;
    hangarRoof.rotation.y = Math.PI / 2;
    hangarRoof.position.set(ap.apronMinX + 26, ap.elevation, ap.z - 90);
    group.add(hangarRoof);

    // ATC Control Tower + rooftop beacon light
    const tx = ap.apronMinX + 22;
    const tz = ap.z + 95;
    const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.6, 28, 8), towerShaftMat);
    towerShaft.position.set(tx, ap.elevation + 14, tz);
    const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.2, 5.5, 8), towerCabMat);
    towerCab.position.set(tx, ap.elevation + 29, tz);
    const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 1.1, 8), hangarMat);
    towerCap.position.set(tx, ap.elevation + 32, tz);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), beaconMat);
    beacon.position.set(tx, ap.elevation + 34.2, tz);
    group.add(towerShaft, towerCab, towerCap, beacon);
  }

  // 3. Instanced Pine Trees scattered naturally around airports & gentle hills
  const treeCount = lowSpec ? 180 : 320;
  const coneGeo = new THREE.ConeGeometry(4.6, 17, 6);
  coneGeo.translate(0, 8.5, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const trees = new THREE.InstancedMesh(coneGeo, treeMat, treeCount);
  const dummy = new THREE.Object3D();
  const cTree = new THREE.Color();

  let placed = 0;
  for (let i = 0; i < 2400 && placed < treeCount; i++) {
    const tx = -3600 + ((i * 571) % 7800);
    const tz = -3800 + ((i * 829) % 7200);
    let insideAp = false;
    for (const ap of AIRPORTS) {
      if (tx > ap.apronMinX - 45 && tx < ap.apronMaxX + 45 && tz > ap.apronMinZ - 45 && tz < ap.apronMaxZ + 45) {
        insideAp = true;
        break;
      }
    }
    if (insideAp) continue;
    const th = terrainHeightAt(tx, tz);
    if (th < 10 || th > 95) continue;
    const sc = 0.72 + ((i * 29) % 10) * 0.1;
    dummy.position.set(tx, th - 0.5, tz);
    dummy.scale.set(sc, sc * (0.9 + (i % 4) * 0.12), sc);
    dummy.rotation.y = (i * 1.1) % (Math.PI * 2);
    dummy.updateMatrix();
    trees.setMatrixAt(placed, dummy.matrix);
    cTree.setHSL(0.32 + (i % 5) * 0.015, 0.35, 0.17 + (i % 6) * 0.02);
    trees.setColorAt(placed, cTree);
    placed++;
  }
  trees.count = placed;
  trees.computeBoundingSphere();
  group.add(trees);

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
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.3,
  });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.45, metalness: 0.75 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x333940, roughness: 0.85 });

  // Shelter pad & open-sided container frame (open side faces the runway +X)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.25, 16), floorMat);
  floor.position.y = 0.12;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 16), wallMat);
  backWall.position.set(-5.8, 2.2, 0);
  const sideN = new THREE.Mesh(new THREE.BoxGeometry(12, 4.4, 0.35), wallMat);
  sideN.position.set(0, 2.2, -7.8);
  const sideS = new THREE.Mesh(new THREE.BoxGeometry(12, 4.4, 0.35), wallMat);
  sideS.position.set(0, 2.2, 7.8);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.38, 16.6), darkSteel);
  roof.position.set(0, 4.5, 0);
  root.add(floor, backWall, sideN, sideS, roof);

  // KIZILELMA GCS Operator Desk + Glowing Tactical Dual Monitors
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 4.2), darkSteel);
  desk.position.set(-4.3, 0.65, -3.5);
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });
  const mon1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 1.45), screenMat);
  mon1.position.set(-4.8, 1.55, -4.3);
  const mon2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 1.45), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  mon2.position.set(-4.8, 1.55, -2.6);
  const chair = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.65, 8), darkSteel);
  chair.position.set(-3.1, 0.52, -3.5);
  root.add(desk, mon1, mon2, chair);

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
  engineStand.position.set(-1.5, 0.25, 3.8);
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 3.2), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 }));
  const standLegs = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 2.4), darkSteel);
  standLegs.position.y = 0.65;
  const turbineCase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.56, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.82 }),
  );
  turbineCase.rotation.x = Math.PI / 2;
  turbineCase.position.y = 1.45;
  const turbineFan = new THREE.Group();
  turbineFan.position.set(0, 1.45, 1.62);
  for (let b = 0; b < 8; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.04), darkSteel);
    const ang = (b * Math.PI) / 4;
    blade.position.set(Math.cos(ang) * 0.32, Math.sin(ang) * 0.32, 0);
    blade.rotation.z = ang + 0.3;
    turbineFan.add(blade);
  }
  engineStand.add(standBase, standLegs, turbineCase, turbineFan);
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

export interface PilotRig {
  root: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
}

/**
 * Articulated Turkish fighter pilot figure for walking on TCG Anadolu / airbase apron.
 */
export function buildPilotModel(): PilotRig {
  const root = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85 });
  const vest = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.75 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.2 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.92 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.44, 6, 10), suit);
  torso.position.y = 1.18;
  const harness = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.34), vest);
  harness.position.y = 1.2;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), helmetMat);
  head.position.y = 1.66;
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), visorMat);
  visor.position.set(0, 1.66, 0.05);

  const legGeo = new THREE.CapsuleGeometry(0.085, 0.62, 4, 8);
  const leftLeg = new THREE.Group();
  leftLeg.position.set(0.11, 0.82, 0);
  const ll = new THREE.Mesh(legGeo, suit);
  ll.position.y = -0.36;
  leftLeg.add(ll);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(-0.11, 0.82, 0);
  const rl = new THREE.Mesh(legGeo, suit);
  rl.position.y = -0.36;
  rightLeg.add(rl);

  const armGeo = new THREE.CapsuleGeometry(0.065, 0.46, 4, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(0.28, 1.38, 0);
  const la = new THREE.Mesh(armGeo, suit);
  la.position.y = -0.26;
  leftArm.add(la);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.28, 1.38, 0);
  const ra = new THREE.Mesh(armGeo, suit);
  ra.position.y = -0.26;
  rightArm.add(ra);

  root.add(torso, harness, head, visor, leftLeg, rightLeg, leftArm, rightArm);
  return { root, leftLeg, rightLeg, leftArm, rightArm };
}
