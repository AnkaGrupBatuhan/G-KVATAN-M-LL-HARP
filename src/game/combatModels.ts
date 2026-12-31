import * as THREE from 'three';

/**
 * Detailed non-box hostile delta-stealth fighter jet ("Kırmızı Şahin" / Düşman Jet)
 * Built with custom lofted chined fuselage, swept delta wings, canted twin V-tails,
 * glowing exhaust nozzle, and crisp crimson hostile tactical markings.
 */
export function buildEnemyFighterModel(): {
  root: THREE.Group;
  flame: THREE.Mesh;
} {
  const root = new THREE.Group();
  root.name = 'ENEMY_FIGHTER';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.52,
    metalness: 0.35,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: 0xc81e32,
    roughness: 0.42,
    metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f27,
    roughness: 0.6,
    metalness: 0.5,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.14,
    metalness: 0.72,
  });

  // Sculpted lofted fuselage along Z (+Z nose, -Z tail)
  const stations = [
    { z: 8.6, w: 0.04, th: 0.04, bh: 0.04 },
    { z: 6.4, w: 0.72, th: 0.46, bh: 0.38 },
    { z: 3.4, w: 1.48, th: 0.76, bh: 0.56 },
    { z: 0.2, w: 1.95, th: 0.82, bh: 0.62 },
    { z: -3.6, w: 1.85, th: 0.74, bh: 0.56 },
    { z: -6.8, w: 1.25, th: 0.56, bh: 0.44 },
  ];
  const pos: number[] = [];
  const idx: number[] = [];
  const ringPts = 9;
  for (const s of stations) {
    const r: Array<[number, number]> = [
      [0, -s.bh],
      [-s.w * 0.65, -s.bh * 0.62],
      [-s.w, 0],
      [-s.w * 0.58, s.th * 0.78],
      [0, s.th],
      [s.w * 0.58, s.th * 0.78],
      [s.w, 0],
      [s.w * 0.65, -s.bh * 0.62],
      [0, -s.bh],
    ];
    for (const [x, y] of r) {
      pos.push(x, y, s.z);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * ringPts;
    const b = (i + 1) * ringPts;
    for (let j = 0; j < ringPts - 1; j++) {
      idx.push(a + j, a + j + 1, b + j);
      idx.push(a + j + 1, b + j + 1, b + j);
    }
  }
  const fuseGeo = new THREE.BufferGeometry();
  fuseGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fuseGeo.setIndex(idx);
  fuseGeo.computeVertexNormals();
  root.add(new THREE.Mesh(fuseGeo, bodyMat));

  // Amber stealth bubble canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), canopyMat);
  canopy.scale.set(0.78, 0.72, 2.35);
  canopy.position.set(0, 0.62, 3.1);
  root.add(canopy);

  // Swept delta wings (left + right)
  const makeWing = (side: 1 | -1) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 2.4);
    sh.lineTo(side * 5.2, -2.5);
    sh.lineTo(side * 5.2, -3.7);
    sh.lineTo(0, -3.4);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2);
    const w = new THREE.Mesh(g, bodyMat);
    w.position.set(side * 1.15, 0.08, -0.5);
    root.add(w);

    // Hostile crimson wingtip stripe
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 1.35), crimsonMat);
    tip.position.set(side * 5.8, 0.14, -3.4);
    root.add(tip);
  };
  makeWing(1);
  makeWing(-1);

  // Twin canted hostile crimson V-tails
  for (const side of [-1, 1] as const) {
    const finSh = new THREE.Shape();
    finSh.moveTo(0, 0);
    finSh.lineTo(2.4, -1.1);
    finSh.lineTo(2.4, -2.1);
    finSh.lineTo(0, -2.2);
    finSh.closePath();
    const fg = new THREE.ExtrudeGeometry(finSh, { depth: 0.12, bevelEnabled: false });
    fg.rotateY(Math.PI / 2);
    const fin = new THREE.Mesh(fg, crimsonMat);
    fin.position.set(side * 1.1, 0.42, -5.2);
    fin.rotation.z = side * 0.48;
    root.add(fin);
  }

  // Rear nozzle & glowing afterburner flame
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.66, 1.2, 12), darkMat);
  noz.rotation.x = Math.PI / 2;
  noz.position.set(0, 0.04, -7.2);
  root.add(noz);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 4.4, 10),
    new THREE.MeshBasicMaterial({ color: 0xff7b1c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 0.04, -9.8);
  root.add(flame);

  return { root, flame };
}

/**
 * Sleek sculpted Gökdoğan air-to-air guided missile with rocket flame cone.
 */
export function buildMissileModel(): { root: THREE.Group; flame: THREE.Mesh } {
  const root = new THREE.Group();

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });

  // Cylindrical missile fuselage (+Z nose forward)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 10), whiteMat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  // Sharp ogive seeker nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.72, 10), darkMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.96;
  root.add(nose);

  // Red tactical warhead band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.26, 10), bandMat);
  band.rotation.x = Math.PI / 2;
  band.position.z = 0.8;
  root.add(band);

  // Cruciform tail fins & mid strakes
  const finGeo = new THREE.BoxGeometry(0.76, 0.03, 0.48);
  const finH = new THREE.Mesh(finGeo, darkMat);
  finH.position.z = -1.25;
  const finV = new THREE.Mesh(finGeo, darkMat);
  finV.rotation.z = Math.PI / 2;
  finV.position.z = -1.25;
  root.add(finH, finV);

  // Bright rocket motor exhaust plume extending aft (-Z)
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 3.8, 10),
    new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -3.45;
  root.add(flame);

  return { root, flame };
}
