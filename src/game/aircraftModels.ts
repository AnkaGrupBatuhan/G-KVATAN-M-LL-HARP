import * as THREE from 'three';
import type { TextureLibrary } from './textures';
import type { AircraftId } from './types';

export interface AircraftRig {
  root: THREE.Group;
  aircraftId: AircraftId;
  // Animated mechanical joints
  canopyHinge: THREE.Group;
  canopyStrut: THREE.Mesh;
  noseGearPivot: THREE.Group;
  mainGearLeftPivot: THREE.Group;
  mainGearRightPivot: THREE.Group;
  gearDoors: Array<{ pivot: THREE.Group; openAngle: number; axis: 'x' | 'z' }>;
  // Control surfaces
  aileronLeft: THREE.Object3D;
  aileronRight: THREE.Object3D;
  elevatorLeft: THREE.Object3D;
  elevatorRight: THREE.Object3D;
  rudderLeft: THREE.Object3D;
  rudderRight: THREE.Object3D;
  canardLeft?: THREE.Object3D;
  canardRight?: THREE.Object3D;
  // Cockpit dynamic parts
  cockpitStick?: THREE.Group;
  cockpitThrottle?: THREE.Group;
  hudCanvas?: HTMLCanvasElement;
  hudTexture?: THREE.CanvasTexture;
  mfdCanvas?: HTMLCanvasElement;
  mfdTexture?: THREE.CanvasTexture;
  pilotHead?: THREE.Object3D;
  // Afterburner plumes & nav lights
  flames: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; baseLen: number }>;
  nozzleGlows: THREE.MeshStandardMaterial[];
  strobeLights: THREE.Mesh[];
  ribbonMeshes?: THREE.Object3D[];
  // Helper update method called from render loop (zero allocations)
  updateVisuals: (params: {
    gearProgress: number;
    canopyProgress: number;
    throttle: number;
    afterburner: boolean;
    elevator: number;
    aileron: number;
    rudder: number;
    time: number;
    isNight: boolean;
    airspeed: number;
    showPilot: boolean;
  }) => void;
}

/**
 * Custom lofted BufferGeometry builder from cross-section station rings.
 * Gives authentic chined stealth fuselage contours (NOT boxes or cylinders!).
 */
function buildLoftedGeometry(
  stations: Array<{ z: number; points: Array<[number, number]> }>,
  uRange: [number, number] = [0, 1],
): THREE.BufferGeometry {
  const ringCount = stations.length;
  const ptsPerRing = stations[0].points.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[ringCount - 1].z;
  const zMax = stations[0].z;
  const zSpan = Math.max(0.001, zMax - zMin);

  for (let i = 0; i < ringCount; i++) {
    const st = stations[i];
    const v = 1 - (st.z - zMin) / zSpan;
    for (let j = 0; j < ptsPerRing; j++) {
      const [x, y] = st.points[j];
      positions.push(x, y, st.z);
      const uRaw = j / (ptsPerRing - 1);
      // Map top-down UV neatly across fuselage width
      const u = uRange[0] + (x / 4.2 + 0.5) * (uRange[1] - uRange[0]);
      uvs.push(Math.max(0, Math.min(1, Number.isFinite(u) ? u : uRaw)), v);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const rowA = i * ptsPerRing;
    const rowB = (i + 1) * ptsPerRing;
    for (let j = 0; j < ptsPerRing - 1; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv2', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a symmetric chined stealth fuselage station ring around center (0, yOff).
 */
function chinedRing(
  halfW: number,
  topH: number,
  botH: number,
  yOff = 0,
  chineSharp = 0.92,
  shoulderW = 0.52,
): Array<[number, number]> {
  // Ordered counter-clockwise from bottom-center -> left -> top -> right -> bottom-center
  return [
    [0, yOff - botH],
    [-halfW * 0.58, yOff - botH * 0.72],
    [-halfW * chineSharp, yOff - botH * 0.08],
    [-halfW, yOff + topH * 0.14],
    [-halfW * shoulderW, yOff + topH * 0.82],
    [0, yOff + topH],
    [halfW * shoulderW, yOff + topH * 0.82],
    [halfW, yOff + topH * 0.14],
    [halfW * chineSharp, yOff - botH * 0.08],
    [halfW * 0.58, yOff - botH * 0.72],
    [0, yOff - botH],
  ];
}

/**
 * Builds an airfoil-cambered tapered wing/stabilizer geometry with beveled leading/trailing edges.
 */
function buildTaperedWing(
  side: 1 | -1,
  rootChord: number,
  tipChord: number,
  span: number,
  sweepZ: number,
  thicknessRoot: number,
  thicknessTip: number,
  dihedralY = 0,
): THREE.BufferGeometry {
  // Planform in 2D shape (X = spanwise, Y = chordwise +Z)
  const shape = new THREE.Shape();
  shape.moveTo(0, rootChord * 0.5);
  shape.lineTo(side * span, sweepZ + tipChord * 0.5);
  shape.lineTo(side * span, sweepZ - tipChord * 0.5);
  shape.lineTo(0, -rootChord * 0.5);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.06, thicknessRoot),
    bevelEnabled: true,
    bevelThickness: Math.max(0.03, thicknessRoot * 0.55),
    bevelSize: Math.max(0.04, thicknessRoot * 0.7),
    bevelSegments: 2,
    curveSegments: 4,
  });

  // Rotate so shape X stays X, shape Y becomes +Z, extrusion depth becomes Y
  extrude.rotateX(Math.PI / 2);
  // Taper thickness toward wingtip and apply dihedral
  const pos = extrude.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const frac = Math.min(1, Math.max(0, Math.abs(px) / Math.max(0.01, span)));
    const scaleY = 1 - frac * (1 - thicknessTip / Math.max(0.02, thicknessRoot));
    // Slight airfoil rounding (thinner at leading/trailing edges)
    const localChord = rootChord * (1 - frac) + tipChord * frac;
    const zCenter = sweepZ * frac;
    const chordFrac = Math.min(1, Math.abs(pz - zCenter) / Math.max(0.1, localChord * 0.5));
    const airfoil = Math.max(0.28, 1 - Math.pow(chordFrac, 1.8) * 0.72);
    pos.setY(i, (py + thicknessRoot * 0.5) * scaleY * airfoil + dihedralY * frac);
  }
  pos.needsUpdate = true;
  if (extrude.attributes.uv) {
    extrude.setAttribute('uv2', extrude.attributes.uv);
  }
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Builds a high-realism animated Afterburner exhaust plume with Mach shock diamonds!
 */
function createAfterburnerPlume(radius: number, length: number): {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
} {
  // Cone extending backwards along -Z
  const geo = new THREE.CylinderGeometry(radius * 0.88, 0.06, length, 18, 10, true);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -length * 0.5);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uAfterburner: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAfterburner;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wobble = sin(p.z * 6.0 + uTime * 48.0) * 0.045 * (1.0 - uv.y) * (0.3 + uAfterburner);
        p.x += wobble;
        p.y += cos(p.z * 5.0 - uTime * 42.0) * 0.035 * (1.0 - uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uAfterburner;
      void main() {
        // vUv.y = 1 at nozzle exit, 0 at tail tip
        float dist = 1.0 - vUv.y;
        float fade = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
        float pulse = 0.85 + 0.15 * sin(uTime * 60.0 + dist * 14.0);

        // Iconic supersonic Mach shock diamonds inside the plume
        float diamonds = smoothstep(0.58, 0.96, sin(dist * 24.0 - uTime * 32.0));
        vec3 innerBlue = vec3(0.45, 0.78, 1.0);
        vec3 hotOrange = vec3(1.0, 0.52, 0.12);
        vec3 whiteCore = vec3(1.0, 0.96, 0.85);

        vec3 col = mix(innerBlue, hotOrange, clamp(dist * 1.15, 0.0, 1.0));
        col = mix(col, whiteCore, diamonds * uAfterburner * 0.65 * (1.0 - dist));
        float alpha = fade * uIntensity * pulse * (0.55 + uAfterburner * 0.45);
        gl_FragColor = vec4(col * (1.2 + uAfterburner * 0.9), alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  return { mesh, mat };
}

/**
 * Shared detailed landing gear strut + hydraulic torque link + rubber tire with aluminum rim.
 */
function buildGearAssembly(
  wheelRadius: number,
  wheelWidth: number,
  strutLen: number,
  twinWheels: boolean,
  strutColor = 0xcfd64e, // Signature yellow-green primer from KAAN & Kızılelma photos!
): THREE.Group {
  const g = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: strutColor, roughness: 0.45, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.88, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.32, metalness: 0.75 });

  // Upper oleo housing
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, strutLen * 0.64, 12), strutMat);
  upper.position.y = -strutLen * 0.32;
  g.add(upper);

  // Lower chrome piston
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, strutLen * 0.42, 12), chromeMat);
  lower.position.y = -strutLen * 0.78;
  g.add(lower);

  // Scissor torque link
  const linkGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.32, 6);
  const link1 = new THREE.Mesh(linkGeo, strutMat);
  link1.position.set(0, -strutLen * 0.62, 0.13);
  link1.rotation.x = 0.7;
  const link2 = new THREE.Mesh(linkGeo, strutMat);
  link2.position.set(0, -strutLen * 0.76, 0.13);
  link2.rotation.x = -0.7;
  g.add(link1, link2);

  // Axle
  const axleSpan = twinWheels ? wheelWidth * 2.15 : wheelWidth * 1.4;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, axleSpan, 10), chromeMat);
  axle.rotation.z = Math.PI / 2;
  axle.position.y = -strutLen;
  g.add(axle);

  const offsets = twinWheels ? [-wheelWidth * 0.9, wheelWidth * 0.9] : [0];
  const tireProfile = [
    new THREE.Vector2(wheelRadius * 0.45, -wheelWidth * 0.48),
    new THREE.Vector2(wheelRadius * 0.92, -wheelWidth * 0.45),
    new THREE.Vector2(wheelRadius, -wheelWidth * 0.22),
    new THREE.Vector2(wheelRadius, wheelWidth * 0.22),
    new THREE.Vector2(wheelRadius * 0.92, wheelWidth * 0.45),
    new THREE.Vector2(wheelRadius * 0.45, wheelWidth * 0.48),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 18);
  tireGeo.rotateZ(Math.PI / 2);

  for (const ox of offsets) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(ox, -strutLen, 0);
    g.add(tire);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.52, wheelRadius * 0.52, wheelWidth * 0.76, 14),
      rimMat,
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.set(ox, -strutLen, 0);
    g.add(rim);
  }

  return g;
}

/**
 * Shared live cockpit HUD combiner + MFD instrument texture updater.
 */
export function createCockpitDisplays() {
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 256;
  hudCanvas.height = 256;
  const hudTexture = new THREE.CanvasTexture(hudCanvas);
  hudTexture.colorSpace = THREE.SRGBColorSpace;

  const mfdCanvas = document.createElement('canvas');
  mfdCanvas.width = 256;
  mfdCanvas.height = 192;
  const mfdTexture = new THREE.CanvasTexture(mfdCanvas);
  mfdTexture.colorSpace = THREE.SRGBColorSpace;

  return { hudCanvas, hudTexture, mfdCanvas, mfdTexture };
}

/**
 * Builds the detailed Turkish 5th-gen fighter: TAI KAAN (TF-X)
 * Faithfully matching the user's top-down digital-camo photo & front airborne gear-down photo!
 */
export function buildKaanModel(textures: TextureLibrary, lowSpec = false): AircraftRig {
  const root = new THREE.Group();
  root.name = 'TAI_KAAN';

  const bodyMat = lowSpec
    ? new THREE.MeshStandardMaterial({
        map: textures.kaanTop,
        color: 0xdce5ee,
        roughness: 0.56,
        metalness: 0.22,
      })
    : new THREE.MeshPhysicalMaterial({
        map: textures.kaanTop,
        normalMap: textures.kaanNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.kaanRoughness,
        aoMap: textures.kaanAo,
        aoMapIntensity: 0.72,
        color: 0xe6edf4,
        roughness: 0.78,
        metalness: 0.24,
        clearcoat: 0.36,
        clearcoatRoughness: 0.38,
      });
  const darkRamMat = new THREE.MeshStandardMaterial({
    color: 0x2c3641,
    normalMap: lowSpec ? null : textures.kaanNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    aoMap: lowSpec ? null : textures.kaanAo,
    aoMapIntensity: 0.45,
    roughness: 0.58,
    metalness: 0.34,
  });
  const radomeMat = new THREE.MeshStandardMaterial({
    color: 0x5c7185,
    roughness: 0.42,
    metalness: 0.12,
  });
  const nozzleMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c323b,
    roughness: 0.28,
    metalness: 0.88,
  });
  const gearBayMat = new THREE.MeshStandardMaterial({
    color: 0xc2ca44, // Yellow-green interior gear bay
    roughness: 0.65,
    metalness: 0.2,
  });
  const canopyGlassMat = lowSpec
    ? new THREE.MeshStandardMaterial({
        color: 0xbfe2ff,
        roughness: 0.08,
        metalness: 0.28,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xbfe2ff,
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.34,
        clearcoat: 1.0,
        depthWrite: false,
      });

  // 1. Sculpted chined stealth fuselage (19m total length, nose at +Z=9.8, tail at -Z=9.2)
  const fuselageGeo = buildLoftedGeometry([
    { z: 7.4, points: chinedRing(0.86, 0.56, 0.48, 0.04, 0.94, 0.55) },
    { z: 5.5, points: chinedRing(1.22, 0.82, 0.68, 0.1, 0.92, 0.5) },
    { z: 3.1, points: chinedRing(2.15, 0.96, 0.82, 0.06, 0.96, 0.46) },
    { z: 0.8, points: chinedRing(2.45, 0.92, 0.85, 0.05, 0.95, 0.52) },
    { z: -2.6, points: chinedRing(2.38, 0.88, 0.78, 0.06, 0.94, 0.58) },
    { z: -5.4, points: chinedRing(1.98, 0.82, 0.64, 0.05, 0.92, 0.68) },
    { z: -7.5, points: chinedRing(1.72, 0.68, 0.52, 0.06, 0.9, 0.78) },
  ]);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  root.add(fuselage);

  // Sharp diamond stealth nose radome (Lofted from tip +9.9 to +7.4)
  const radomeGeo = buildLoftedGeometry([
    { z: 9.95, points: chinedRing(0.03, 0.03, 0.03, -0.04, 0.9, 0.5) },
    { z: 8.85, points: chinedRing(0.48, 0.34, 0.28, 0.0, 0.94, 0.52) },
    { z: 7.38, points: chinedRing(0.86, 0.56, 0.48, 0.04, 0.94, 0.55) },
  ]);
  const radome = new THREE.Mesh(radomeGeo, radomeMat);
  radome.castShadow = true;
  root.add(radome);

  // Pitot tip spike
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 0.55, 6), nozzleMetalMat);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, -0.03, 10.18);
  root.add(pitot);

  // 2. Signature large rectangular/caret stealth side air intakes (matches airborne front photo!)
  for (const side of [-1, 1] as const) {
    const intakeShape = new THREE.Shape();
    intakeShape.moveTo(0, -0.62);
    intakeShape.lineTo(side * 1.18, -0.52);
    intakeShape.lineTo(side * 1.38, 0.44);
    intakeShape.lineTo(side * 0.14, 0.58);
    intakeShape.closePath();

    const ductGeo = new THREE.ExtrudeGeometry(intakeShape, {
      depth: 4.8,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    const duct = new THREE.Mesh(ductGeo, darkRamMat);
    duct.position.set(side * 0.88, -0.08, -0.55);
    duct.castShadow = true;
    root.add(duct);

    // Dark recessed turbine tunnel mouth
    const mouth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.84),
      new THREE.MeshBasicMaterial({ color: 0x05070a }),
    );
    mouth.position.set(side * 1.56, -0.04, 4.28);
    mouth.rotation.y = side * 0.08;
    root.add(mouth);

    // Intake outer lip highlight
    const lipGeo = new THREE.ExtrudeGeometry(intakeShape, { depth: 0.22, bevelEnabled: false });
    const lip = new THREE.Mesh(lipGeo, bodyMat);
    lip.position.set(side * 0.88, -0.08, 4.08);
    root.add(lip);
  }

  // 3. Trapezoidal Stealth Main Wings (13.4m wingspan)
  const leftWingGeo = buildTaperedWing(1, 5.2, 1.45, 5.45, -2.25, 0.34, 0.09, -0.08);
  const rightWingGeo = buildTaperedWing(-1, 5.2, 1.45, 5.45, -2.25, 0.34, 0.09, -0.08);
  const leftWing = new THREE.Mesh(leftWingGeo, bodyMat);
  leftWing.position.set(1.55, 0.14, -0.5);
  leftWing.castShadow = true;
  const rightWing = new THREE.Mesh(rightWingGeo, bodyMat);
  rightWing.position.set(-1.55, 0.14, -0.5);
  rightWing.castShadow = true;
  root.add(leftWing, rightWing);

  // Wingtip low-viz missile/nav rails (flush at wingtips; +X port = red, -X starboard = green)
  const navGeo = new THREE.SphereGeometry(0.065, 8, 8);
  const navRed = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
  navRed.position.set(6.98, 0.06, -2.75);
  const navGreen = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: 0x22ff66 }));
  navGreen.position.set(-6.98, 0.06, -2.75);
  root.add(navRed, navGreen);

  // Animated trailing-edge ailerons/flaperons (flush along wing trailing edge!)
  const aileronLeft = new THREE.Group();
  aileronLeft.position.set(2.55, 0.08, -2.96);
  aileronLeft.rotation.y = -0.07;
  aileronLeft.add(new THREE.Mesh(buildTaperedWing(1, 0.62, 0.42, 3.1, -0.22, 0.11, 0.05), darkRamMat));
  root.add(aileronLeft);

  const aileronRight = new THREE.Group();
  aileronRight.position.set(-2.55, 0.08, -2.96);
  aileronRight.rotation.y = 0.07;
  aileronRight.add(new THREE.Mesh(buildTaperedWing(-1, 0.62, 0.42, 3.1, -0.22, 0.11, 0.05), darkRamMat));
  root.add(aileronRight);

  // 4. All-moving Horizontal Stabilators (Elevator Left / Right)
  const elevatorLeft = new THREE.Group();
  elevatorLeft.position.set(1.68, 0.06, -6.25);
  elevatorLeft.add(new THREE.Mesh(buildTaperedWing(1, 2.55, 0.95, 2.85, -1.05, 0.16, 0.06), bodyMat));
  root.add(elevatorLeft);

  const elevatorRight = new THREE.Group();
  elevatorRight.position.set(-1.68, 0.06, -6.25);
  elevatorRight.add(new THREE.Mesh(buildTaperedWing(-1, 2.55, 0.95, 2.85, -1.05, 0.16, 0.06), bodyMat));
  root.add(elevatorRight);

  // 5. Twin Canted Stealth V-Tails with flush animated Rudders
  const vTailGeo = buildTaperedWing(1, 2.65, 1.05, 2.95, -1.15, 0.16, 0.06);
  const leftFinPivot = new THREE.Group();
  leftFinPivot.position.set(1.18, 0.58, -5.55);
  leftFinPivot.rotation.z = Math.PI / 2 - 0.44;
  leftFinPivot.add(new THREE.Mesh(vTailGeo, bodyMat));
  const rudderLeft = new THREE.Group();
  rudderLeft.position.set(0.22, 0, -1.36);
  rudderLeft.add(new THREE.Mesh(buildTaperedWing(1, 0.44, 0.24, 2.42, -0.29, 0.09, 0.04), darkRamMat));
  leftFinPivot.add(rudderLeft);
  root.add(leftFinPivot);

  const rightFinPivot = new THREE.Group();
  rightFinPivot.position.set(-1.18, 0.58, -5.55);
  rightFinPivot.rotation.z = -(Math.PI / 2 - 0.44);
  rightFinPivot.add(new THREE.Mesh(buildTaperedWing(-1, 2.65, 1.05, 2.95, -1.15, 0.16, 0.06), bodyMat));
  const rudderRight = new THREE.Group();
  rudderRight.position.set(-0.22, 0, -1.36);
  rudderRight.add(new THREE.Mesh(buildTaperedWing(-1, 0.44, 0.24, 2.42, -0.29, 0.09, 0.04), darkRamMat));
  rightFinPivot.add(rudderRight);
  root.add(rightFinPivot);

  // 6. Twin Serrated Exhaust Nozzles + Dual Mach Shock-Diamond Afterburner Flames
  const flames: AircraftRig['flames'] = [];
  const nozzleGlows: THREE.MeshStandardMaterial[] = [];
  const nozzleProfile = [
    new THREE.Vector2(0.76, 0),
    new THREE.Vector2(0.74, -0.55),
    new THREE.Vector2(0.58, -1.18),
    new THREE.Vector2(0.5, -1.18),
    new THREE.Vector2(0.62, -0.35),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzleProfile, 16);
  nozzleGeo.rotateX(Math.PI / 2);

  for (const sx of [-0.95, 0.95]) {
    const noz = new THREE.Mesh(nozzleGeo, nozzleMetalMat);
    noz.position.set(sx, 0.08, -7.25);
    root.add(noz);

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1a,
      emissive: new THREE.Color(0xff6b1a),
      emissiveIntensity: 0.0,
      roughness: 0.4,
    });
    nozzleGlows.push(glowMat);
    const burnerRing = new THREE.Mesh(new THREE.CircleGeometry(0.52, 16), glowMat);
    burnerRing.position.set(sx, 0.08, -8.32);
    burnerRing.rotation.y = Math.PI;
    root.add(burnerRing);

    const plume = createAfterburnerPlume(0.52, 5.2);
    plume.mesh.position.set(sx, 0.08, -8.4);
    root.add(plume.mesh);
    flames.push({ mesh: plume.mesh, mat: plume.mat, baseLen: 5.2 });
  }

  // 7. Detailed Cockpit Interior (Tub, Ejection Seat, Glareshield, Live HUD Glass, Live MFD, Stick, Throttle)
  const cockpitTub = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.42, 2.35),
    new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.85, metalness: 0.1 }),
  );
  cockpitTub.position.set(0, 0.62, 4.35);
  root.add(cockpitTub);

  // Ejection seat headrest (Martin-Baker style)
  const seatBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.78, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.82 }),
  );
  seatBack.position.set(0, 1.02, 3.55);
  seatBack.rotation.x = -0.22;
  root.add(seatBack);

  const headrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.24, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.7 }),
  );
  headrest.position.set(0, 1.44, 3.44);
  root.add(headrest);

  // Pilot figure seated inside (hidden in cockpit first-person mode!)
  const pilotHead = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.25 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.56, 10), suitMat);
  torso.position.set(0, 0.96, 3.85);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), helmetMat);
  head.position.set(0, 1.38, 3.88);
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.92 }),
  );
  visor.position.set(0, 1.39, 3.92);
  visor.rotation.x = Math.PI * 0.45;
  pilotHead.add(torso, head, visor);
  root.add(pilotHead);

  // Instrument glareshield (curved sculpted shroud) & Live MFD Panel + HUD Combiner Glass
  const displays = createCockpitDisplays();
  const glareShield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.66, 0.85, 12, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x151b24, roughness: 0.92 }),
  );
  glareShield.rotation.x = Math.PI / 2;
  glareShield.rotation.z = Math.PI / 2;
  glareShield.scale.set(1, 1, 0.34);
  glareShield.position.set(0, 1.06, 5.15);
  root.add(glareShield);

  // Side cockpit sills, tactile switch banks & warning LED strips
  const consoleMat = new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.78 });
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 1.9), consoleMat);
  sideL.position.set(0.54, 0.86, 4.35);
  const sideR = sideL.clone();
  sideR.position.x = -0.54;
  root.add(sideL, sideR);

  // Illuminated caution/switch indicator strips on left & right cockpit consoles
  const btnGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const btnAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const btnSkyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  for (let i = 0; i < 6; i++) {
    const zPos = 3.72 + i * 0.24;
    const ledL = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.025, 0.07),
      i % 3 === 0 ? btnAmberMat : btnGreenMat,
    );
    ledL.position.set(0.49, 1.055, zPos);
    const ledR = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.025, 0.07),
      i % 2 === 0 ? btnSkyMat : btnGreenMat,
    );
    ledR.position.set(-0.49, 1.055, zPos);
    root.add(ledL, ledR);
  }

  // Yellow/black Martin-Baker ejection seat pull handle loop between knees
  const ejectHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.014, 6, 12),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  ejectHandle.position.set(0, 0.78, 4.18);
  ejectHandle.rotation.x = Math.PI * 0.35;
  root.add(ejectHandle);

  // Beveled instrument panel backing + Live MFD screen cleanly elevated above nose spine
  const panelBack = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.44, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }),
  );
  panelBack.position.set(0, 1.07, 4.86);
  root.add(panelBack);

  const mfdScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.88, 0.36),
    new THREE.MeshBasicMaterial({ map: displays.mfdTexture }),
  );
  mfdScreen.position.set(0, 1.07, 4.78);
  mfdScreen.rotation.y = Math.PI;
  mfdScreen.rotation.x = 0.04;
  root.add(mfdScreen);

  // Transparent Head-Up Display combiner glass + side support stanchions directly in pilot line of sight!
  const hudGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.38),
    new THREE.MeshBasicMaterial({
      map: displays.hudTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  hudGlass.position.set(0, 1.44, 4.89);
  hudGlass.rotation.y = Math.PI;
  hudGlass.rotation.x = -0.14;
  root.add(hudGlass);

  const stanchionGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.39, 6);
  const stMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3 });
  const stL = new THREE.Mesh(stanchionGeo, stMat);
  stL.position.set(0.24, 1.44, 4.89);
  stL.rotation.x = -0.14;
  const stR = stL.clone();
  stR.position.x = -0.24;
  const hudTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.022, 0.032), stMat);
  hudTopBar.position.set(0, 1.63, 4.864);
  const hudBaseBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.038, 0.095), stMat);
  hudBaseBar.position.set(0, 1.255, 4.918);
  root.add(stL, stR, hudTopBar, hudBaseBar);

  // Canopy front windscreen arch framing cockpit view cleanly
  const wsCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.98, 4.92),
    new THREE.Vector3(-0.52, 1.56, 4.55),
    new THREE.Vector3(0, 1.78, 4.35),
    new THREE.Vector3(0.52, 1.56, 4.55),
    new THREE.Vector3(0.56, 0.98, 4.92),
  ]);
  const wsArch = new THREE.Mesh(new THREE.TubeGeometry(wsCurve, 22, 0.042, 6, false), darkRamMat);
  root.add(wsArch);

  // Animated right-side control stick & left throttle quadrant
  const cockpitStick = new THREE.Group();
  cockpitStick.position.set(0.32, 0.72, 4.35);
  const stickShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.6 }),
  );
  stickShaft.position.y = 0.16;
  cockpitStick.add(stickShaft);
  root.add(cockpitStick);

  const cockpitThrottle = new THREE.Group();
  cockpitThrottle.position.set(-0.34, 0.76, 4.38);
  const thrLever = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.18, 0.09),
    new THREE.MeshStandardMaterial({ color: 0x272d36, roughness: 0.5 }),
  );
  thrLever.position.y = 0.09;
  cockpitThrottle.add(thrLever);
  root.add(cockpitThrottle);

  // 8. Hinged Bubble Canopy (Opens backward-up with actuator strut!)
  const canopyHinge = new THREE.Group();
  canopyHinge.position.set(0, 0.94, 3.05); // Hinges from aft edge of cockpit!

  const canopyProfile = [
    new THREE.Vector2(0.0, 0),
    new THREE.Vector2(0.56, 0.58),
    new THREE.Vector2(0.62, 1.25),
    new THREE.Vector2(0.52, 2.02),
    new THREE.Vector2(0.0, 2.52),
  ];
  const canopyGeo = new THREE.LatheGeometry(canopyProfile, 16, 0, Math.PI);
  canopyGeo.rotateX(Math.PI / 2);
  canopyGeo.scale(1.0, 0.95, 1.0);
  const canopyBubble = new THREE.Mesh(canopyGeo, canopyGlassMat);
  canopyBubble.position.set(0, 0.02, 0.02);
  canopyBubble.renderOrder = 4;
  canopyHinge.add(canopyBubble);

  // Canopy metallic rim frame arch
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.58, 0.02, 0.1),
    new THREE.Vector3(-0.6, 0.06, 1.2),
    new THREE.Vector3(0, 0.08, 2.48),
    new THREE.Vector3(0.6, 0.06, 1.2),
    new THREE.Vector3(0.58, 0.02, 0.1),
  ]);
  const canopyFrame = new THREE.Mesh(
    new THREE.TubeGeometry(archCurve, 24, 0.045, 6, false),
    darkRamMat,
  );
  canopyHinge.add(canopyFrame);
  root.add(canopyHinge);

  // Hydraulic actuator strut visible when canopy opens
  const canopyStrut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 1.1, 6),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }),
  );
  canopyStrut.position.set(0, 1.15, 3.85);
  canopyStrut.visible = false;
  root.add(canopyStrut);

  // 9. Animated 3-Point Landing Gear & Hinged Bay Doors
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, -0.58, 5.25);
  noseGearPivot.add(buildGearAssembly(0.36, 0.22, 1.41, true, 0xd8df52));
  root.add(noseGearPivot);

  const mainGearLeftPivot = new THREE.Group();
  mainGearLeftPivot.position.set(1.52, -0.62, -1.65);
  mainGearLeftPivot.add(buildGearAssembly(0.49, 0.34, 1.24, false, 0xd8df52));
  root.add(mainGearLeftPivot);

  const mainGearRightPivot = new THREE.Group();
  mainGearRightPivot.position.set(-1.52, -0.62, -1.65);
  mainGearRightPivot.add(buildGearAssembly(0.49, 0.34, 1.24, false, 0xd8df52));
  root.add(mainGearRightPivot);

  const gearDoors: AircraftRig['gearDoors'] = [];
  const makeDoor = (x: number, y: number, z: number, w: number, l: number, openAngle: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const outer = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, l), darkRamMat);
    outer.position.set(openAngle > 0 ? w * 0.5 : -w * 0.5, 0, 0);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.03, l * 0.94), gearBayMat);
    inner.position.set(openAngle > 0 ? w * 0.5 : -w * 0.5, 0.035, 0);
    pivot.add(outer, inner);
    root.add(pivot);
    gearDoors.push({ pivot, openAngle, axis: 'z' });
  };
  makeDoor(-0.46, -0.64, 5.2, 0.45, 1.9, -1.65);
  makeDoor(0.46, -0.64, 5.2, 0.45, 1.9, 1.65);
  makeDoor(2.05, -0.68, -1.65, 0.72, 2.05, 1.6);
  makeDoor(-2.05, -0.68, -1.65, 0.72, 2.05, -1.6);

  // Strobe anti-collision beacon flush on dorsal spine
  const strobeTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff3b3b }),
  );
  strobeTop.position.set(0, 0.88, -0.8);
  root.add(strobeTop);

  const updateVisuals: AircraftRig['updateVisuals'] = ({
    gearProgress,
    canopyProgress,
    throttle,
    afterburner,
    elevator,
    aileron,
    rudder,
    time,
    isNight,
    showPilot,
  }) => {
    // Landing gear retract rotation (fold forward/inward cleanly inside bays)
    const retract = 1 - gearProgress;
    noseGearPivot.rotation.x = retract * (Math.PI * 0.54);
    noseGearPivot.visible = gearProgress > 0.04;
    mainGearLeftPivot.rotation.z = -retract * (Math.PI * 0.52);
    mainGearLeftPivot.visible = gearProgress > 0.04;
    mainGearRightPivot.rotation.z = retract * (Math.PI * 0.52);
    mainGearRightPivot.visible = gearProgress > 0.04;

    const doorOpen = Math.min(1, gearProgress * 1.45);
    for (const d of gearDoors) {
      d.pivot.rotation[d.axis] = d.openAngle * doorOpen;
    }

    // Hinged bubble canopy open/close (raises rearward up to 38 degrees)
    canopyHinge.rotation.x = -canopyProgress * 0.68;
    canopyStrut.visible = canopyProgress > 0.08;
    canopyStrut.scale.y = 0.25 + canopyProgress * 0.85;

    // Control surfaces
    aileronLeft.rotation.x = aileron * 0.38;
    aileronRight.rotation.x = -aileron * 0.38;
    elevatorLeft.rotation.x = -elevator * 0.36;
    elevatorRight.rotation.x = -elevator * 0.36;
    rudderLeft.rotation.x = rudder * 0.35;
    rudderRight.rotation.x = -rudder * 0.35;

    // Cockpit stick & throttle animation
    cockpitStick.rotation.x = elevator * 0.28;
    cockpitStick.rotation.z = -aileron * 0.28;
    cockpitThrottle.rotation.x = -throttle * 0.55;
    pilotHead.visible = showPilot;

    // Dual afterburner plumes & glowing nozzle core
    const flameVis = throttle > 0.12;
    const intensity = flameVis ? THREE.MathUtils.clamp((throttle - 0.1) * 1.1, 0, 1) : 0;
    const abVal = afterburner ? 1.0 : 0.0;
    const scaleLen = 0.25 + intensity * 0.65 + abVal * 0.72 + (afterburner ? Math.sin(time * 55) * 0.08 : 0);

    for (const f of flames) {
      f.mesh.visible = flameVis;
      f.mesh.scale.set(0.82 + abVal * 0.22, 0.82 + abVal * 0.22, scaleLen);
      f.mat.uniforms.uTime.value = time;
      f.mat.uniforms.uIntensity.value = intensity;
      f.mat.uniforms.uAfterburner.value = abVal;
    }
    for (const g of nozzleGlows) {
      g.emissiveIntensity = intensity * (0.9 + abVal * 2.4 + (isNight ? 0.6 : 0));
    }

    // Strobe flash
    strobeTop.visible = Math.sin(time * 7.5) > 0.55;
  };

  return {
    root,
    aircraftId: 'kaan',
    canopyHinge,
    canopyStrut,
    noseGearPivot,
    mainGearLeftPivot,
    mainGearRightPivot,
    gearDoors,
    aileronLeft,
    aileronRight,
    elevatorLeft,
    elevatorRight,
    rudderLeft,
    rudderRight,
    cockpitStick,
    cockpitThrottle,
    hudCanvas: displays.hudCanvas,
    hudTexture: displays.hudTexture,
    mfdCanvas: displays.mfdCanvas,
    mfdTexture: displays.mfdTexture,
    pilotHead,
    flames,
    nozzleGlows,
    strobeLights: [strobeTop],
    updateVisuals,
  };
}

/**
 * Builds the detailed Turkish unmanned fighter jet (SİHA): BAYKAR KIZILELMA
 * Faithfully matching the user's dual-view KIZILELMA photo (dark gunmetal, forward canards,
 * canted twin V-tails with white stripes, recessed single nozzle, red-lined gear doors, EO nose pod!).
 */
export function buildKizilelmaModel(textures: TextureLibrary, lowSpec = false): AircraftRig {
  const root = new THREE.Group();
  root.name = 'BAYKAR_KIZILELMA';

  const bodyMat = lowSpec
    ? new THREE.MeshStandardMaterial({
        map: textures.kizilelmaSkin,
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.34,
      })
    : new THREE.MeshPhysicalMaterial({
        map: textures.kizilelmaSkin,
        normalMap: textures.kizilelmaNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        aoMap: textures.kizilelmaAo,
        aoMapIntensity: 0.72,
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.34,
        clearcoat: 0.38,
        clearcoatRoughness: 0.36,
      });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x293038,
    normalMap: lowSpec ? null : textures.kizilelmaNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.55,
    metalness: 0.42,
  });
  const whiteStripeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.45,
    metalness: 0.15,
  });
  const redBayMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c, // Iconic red-lined gear bay doors from user's Kızılelma photo!
    roughness: 0.5,
    metalness: 0.15,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x1f242b,
    roughness: 0.28,
    metalness: 0.9,
  });

  // 1. Sleek sculpted stealth fuselage (14.5m length, bulbous unmanned dorsal spine, sharp nose!)
  const fuselageGeo = buildLoftedGeometry([
    { z: 7.4, points: chinedRing(0.03, 0.03, 0.03, -0.02, 0.9, 0.5) },
    { z: 6.2, points: chinedRing(0.46, 0.34, 0.26, 0.02, 0.94, 0.58) },
    { z: 4.3, points: chinedRing(0.95, 0.72, 0.46, 0.08, 0.96, 0.55) },
    { z: 1.8, points: chinedRing(1.38, 0.86, 0.58, 0.1, 0.98, 0.5) },
    { z: -0.9, points: chinedRing(1.54, 0.88, 0.62, 0.1, 0.96, 0.52) },
    { z: -3.6, points: chinedRing(1.42, 0.82, 0.56, 0.08, 0.92, 0.58) },
    { z: -6.1, points: chinedRing(0.86, 0.62, 0.46, 0.06, 0.88, 0.72) },
  ]);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  fuselage.castShadow = true;
  root.add(fuselage);

  // Nose pitot probe & EO/IRST chin turret pod (from user photo!)
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.032, 0.82, 6), whiteStripeMat);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, -0.02, 7.75);
  root.add(pitot);

  const eoPod = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.9 }),
  );
  eoPod.scale.set(0.85, 0.85, 1.35);
  eoPod.position.set(0, -0.34, 4.95);
  root.add(eoPod);

  // Side recessed stealth air intakes (flush with chine)
  for (const side of [-1, 1] as const) {
    const inlet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.42),
      new THREE.MeshBasicMaterial({ color: 0x070a0d }),
    );
    inlet.position.set(side * 1.18, 0.08, 2.25);
    inlet.rotation.y = side * 0.14;
    root.add(inlet);
  }

  // 2. Signature Forward Canards! (animated with pitch!)
  const canardLeft = new THREE.Group();
  canardLeft.position.set(0.95, 0.18, 3.65);
  canardLeft.add(new THREE.Mesh(buildTaperedWing(1, 1.48, 0.46, 1.85, -0.68, 0.12, 0.04), bodyMat));
  root.add(canardLeft);

  const canardRight = new THREE.Group();
  canardRight.position.set(-0.95, 0.18, 3.65);
  canardRight.add(new THREE.Mesh(buildTaperedWing(-1, 1.48, 0.46, 1.85, -0.68, 0.12, 0.04), bodyMat));
  root.add(canardRight);

  // 3. Swept Delta Main Wings (10m wingspan)
  const lw = new THREE.Mesh(buildTaperedWing(1, 4.45, 1.05, 3.95, -2.15, 0.24, 0.07), bodyMat);
  lw.position.set(1.15, 0.14, -0.75);
  lw.castShadow = true;
  const rw = new THREE.Mesh(buildTaperedWing(-1, 4.45, 1.05, 3.95, -2.15, 0.24, 0.07), bodyMat);
  rw.position.set(-1.15, 0.14, -0.75);
  rw.castShadow = true;
  root.add(lw, rw);

  // Animated flaperons (flush along backward-swept trailing edge)
  const aileronLeft = new THREE.Group();
  aileronLeft.position.set(3.05, 0.12, -3.16);
  aileronLeft.rotation.y = -0.06;
  aileronLeft.add(new THREE.Mesh(buildTaperedWing(1, 0.56, 0.34, 1.75, -0.18, 0.06, 0.04), darkMat));
  root.add(aileronLeft);

  const aileronRight = new THREE.Group();
  aileronRight.position.set(-3.05, 0.12, -3.16);
  aileronRight.rotation.y = 0.06;
  aileronRight.add(new THREE.Mesh(buildTaperedWing(-1, 0.56, 0.34, 1.75, -0.18, 0.06, 0.04), darkMat));
  root.add(aileronRight);

  // 4. Twin Canted V-Tails with signature white horizontal stripes!
  const makeVTail = (side: 1 | -1) => {
    const fin = new THREE.Group();
    fin.position.set(side * 0.92, 0.52, -3.95);
    fin.rotation.z = side * (Math.PI / 2 - 0.56);
    fin.add(new THREE.Mesh(buildTaperedWing(side, 2.25, 0.85, 2.25, -1.05, 0.12, 0.05), bodyMat));

    // White tactical bands matching Kızılelma tail photo
    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.95), whiteStripeMat);
    stripe1.position.set(side * 1.15, 0.02, -0.45);
    const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.72), whiteStripeMat);
    stripe2.position.set(side * 1.55, 0.02, -0.68);
    fin.add(stripe1, stripe2);

    const rudder = new THREE.Group();
    rudder.position.set(side * 0.25, 0, -1.14);
    rudder.add(new THREE.Mesh(buildTaperedWing(side, 0.42, 0.26, 1.62, -0.24, 0.05, 0.03), darkMat));
    fin.add(rudder);
    root.add(fin);
    return rudder;
  };
  const rudderLeft = makeVTail(1);
  const rudderRight = makeVTail(-1);

  // 5. Single Recessed Dorsal/Rear Nozzle + Afterburner Plume
  const nozGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.56, 0),
      new THREE.Vector2(0.52, -0.48),
      new THREE.Vector2(0.42, -0.95),
      new THREE.Vector2(0.36, -0.95),
    ],
    18,
  );
  nozGeo.rotateX(Math.PI / 2);
  const noz = new THREE.Mesh(nozGeo, nozzleMat);
  noz.position.set(0, 0.14, -5.85);
  root.add(noz);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: new THREE.Color(0xff6b1a),
    emissiveIntensity: 0,
  });
  const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), glowMat);
  glowDisc.position.set(0, 0.14, -6.78);
  glowDisc.rotation.y = Math.PI;
  root.add(glowDisc);

  const plume = createAfterburnerPlume(0.42, 4.1);
  plume.mesh.position.set(0, 0.14, -6.82);
  root.add(plume.mesh);

  // Unmanned SATCOM blister hatch (hinges slightly when opened via K for maintenance!)
  const canopyHinge = new THREE.Group();
  canopyHinge.position.set(0, 0.86, 1.5);
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 1.15), darkMat);
  hatch.position.set(0, 0.04, 0.6);
  canopyHinge.add(hatch);
  root.add(canopyHinge);
  const canopyStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), whiteStripeMat);
  canopyStrut.visible = false;
  root.add(canopyStrut);

  // 6. Detailed 3-Point Landing Gear + Iconic RED-LINED Gear Bay Doors!
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, -0.44, 3.65);
  noseGearPivot.add(buildGearAssembly(0.28, 0.18, 1.14, true, 0xe5e7eb));
  root.add(noseGearPivot);

  const mainGearLeftPivot = new THREE.Group();
  mainGearLeftPivot.position.set(1.22, -0.42, -1.35);
  mainGearLeftPivot.add(buildGearAssembly(0.36, 0.26, 1.08, false, 0xd1d5db));
  root.add(mainGearLeftPivot);

  const mainGearRightPivot = new THREE.Group();
  mainGearRightPivot.position.set(-1.22, -0.42, -1.35);
  mainGearRightPivot.add(buildGearAssembly(0.36, 0.26, 1.08, false, 0xd1d5db));
  root.add(mainGearRightPivot);

  const gearDoors: AircraftRig['gearDoors'] = [];
  const addRedDoor = (x: number, y: number, z: number, w: number, l: number, openAngle: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const outer = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, l), darkMat);
    outer.position.x = openAngle > 0 ? w * 0.5 : -w * 0.5;
    const inner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.03, l * 0.92), redBayMat);
    inner.position.set(openAngle > 0 ? w * 0.5 : -w * 0.5, 0.03, 0);
    pivot.add(outer, inner);
    root.add(pivot);
    gearDoors.push({ pivot, openAngle, axis: 'z' });
  };
  addRedDoor(-0.34, -0.48, 3.6, 0.34, 1.45, -1.65);
  addRedDoor(0.34, -0.48, 3.6, 0.34, 1.45, 1.65);
  addRedDoor(1.52, -0.46, -1.35, 0.54, 1.55, 1.6);
  addRedDoor(-1.52, -0.46, -1.35, 0.54, 1.55, -1.6);

  // Red "REMOVE BEFORE FLIGHT" ground ribbons (visible only when parked!)
  const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  const r1 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.95), ribbonMat);
  r1.position.set(0, -0.48, 7.6);
  const r2 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.85), ribbonMat);
  r2.position.set(0, -0.82, 4.15);
  root.add(r1, r2);

  // Nav & strobe lights (flush at wingtips; +X port = red, -X starboard = green)
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
  navRed.position.set(5.06, 0.14, -2.9);
  const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22ff66 }));
  navGreen.position.set(-5.06, 0.14, -2.9);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  strobe.position.set(0, 0.88, -0.4);
  root.add(navRed, navGreen, strobe);

  const elevatorDummy = new THREE.Group();

  const updateVisuals: AircraftRig['updateVisuals'] = ({
    gearProgress,
    canopyProgress,
    throttle,
    afterburner,
    elevator,
    aileron,
    rudder,
    time,
    isNight,
    airspeed,
  }) => {
    const retract = 1 - gearProgress;
    noseGearPivot.rotation.x = retract * (Math.PI * 0.54);
    noseGearPivot.visible = gearProgress > 0.04;
    mainGearLeftPivot.rotation.z = -retract * (Math.PI * 0.52);
    mainGearLeftPivot.visible = gearProgress > 0.04;
    mainGearRightPivot.rotation.z = retract * (Math.PI * 0.52);
    mainGearRightPivot.visible = gearProgress > 0.04;

    const doorOpen = Math.min(1, gearProgress * 1.45);
    for (const d of gearDoors) {
      d.pivot.rotation[d.axis] = d.openAngle * doorOpen;
    }

    canopyHinge.rotation.x = -canopyProgress * 0.55;
    // Hide red remove-before-flight ribbons when flying fast
    r1.visible = airspeed < 4;
    r2.visible = airspeed < 4;
    if (r1.visible) {
      r1.rotation.z = Math.sin(time * 3.5) * 0.16;
      r2.rotation.z = Math.cos(time * 3.1) * 0.14;
    }

    canardLeft.rotation.x = elevator * 0.42;
    canardRight.rotation.x = elevator * 0.42;
    aileronLeft.rotation.x = aileron * 0.42;
    aileronRight.rotation.x = -aileron * 0.42;
    rudderLeft.rotation.x = rudder * 0.36;
    rudderRight.rotation.x = -rudder * 0.36;

    const flameVis = throttle > 0.12;
    const intensity = flameVis ? THREE.MathUtils.clamp((throttle - 0.1) * 1.1, 0, 1) : 0;
    const abVal = afterburner ? 1.0 : 0.0;
    const scaleLen = 0.25 + intensity * 0.65 + abVal * 0.68 + (afterburner ? Math.sin(time * 55) * 0.08 : 0);

    plume.mesh.visible = flameVis;
    plume.mesh.scale.set(0.84 + abVal * 0.2, 0.84 + abVal * 0.2, scaleLen);
    plume.mat.uniforms.uTime.value = time;
    plume.mat.uniforms.uIntensity.value = intensity;
    plume.mat.uniforms.uAfterburner.value = abVal;
    glowMat.emissiveIntensity = intensity * (0.9 + abVal * 2.5 + (isNight ? 0.6 : 0));

    strobe.visible = Math.sin(time * 7.5) > 0.55;
  };

  return {
    root,
    aircraftId: 'kizilelma',
    canopyHinge,
    canopyStrut,
    noseGearPivot,
    mainGearLeftPivot,
    mainGearRightPivot,
    gearDoors,
    aileronLeft,
    aileronRight,
    elevatorLeft: elevatorDummy,
    elevatorRight: elevatorDummy,
    rudderLeft,
    rudderRight,
    canardLeft,
    canardRight,
    flames: [{ mesh: plume.mesh, mat: plume.mat, baseLen: 4.1 }],
    nozzleGlows: [glowMat],
    strobeLights: [strobe],
    ribbonMeshes: [r1, r2],
    updateVisuals,
  };
}
