import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeat = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function drawRoundel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  lowViz: boolean,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = lowViz ? '#475569' : '#dc2626';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = lowViz ? '#cbd5e1' : '#f8fafc';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = lowViz ? '#475569' : '#dc2626';
  ctx.fill();
  ctx.restore();
}

export interface TextureLibrary {
  kaanTop: THREE.CanvasTexture;
  kaanBump: THREE.CanvasTexture;
  kizilelmaSkin: THREE.CanvasTexture;
  carrierDeck: THREE.CanvasTexture;
  carrierDeckBump: THREE.CanvasTexture;
  carrierHullSide: THREE.CanvasTexture;
  runwayAsphalt: THREE.CanvasTexture;
  turkishFlag: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  containerWall: THREE.CanvasTexture;
  disposeAll: () => void;
}

export function createTextureLibrary(maxAnisotropy: number): TextureLibrary {
  // 1. KAAN air-superiority steely blue-gray with high-contrast digital pixel camo (matches user photo without sun blowout!)
  const [kc, kctx] = makeCanvas(512, 512);
  const grad = kctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#627c92');
  grad.addColorStop(0.5, '#7691a8');
  grad.addColorStop(1, '#587187');
  kctx.fillStyle = grad;
  kctx.fillRect(0, 0, 512, 512);

  // Subtle darker spine band behind cockpit
  kctx.fillStyle = 'rgba(54, 70, 86, 0.35)';
  kctx.fillRect(190, 0, 132, 512);

  // Crisp signature KAAN digital RAM/pixel camo streaks behind cockpit!
  kctx.fillStyle = '#334657';
  for (let i = 0; i < 46; i++) {
    const col = i % 23;
    const x = 28 + col * 20;
    const len = 34 + ((i * 37) % 74);
    const y = 120 + ((i * 47) % 180);
    kctx.globalAlpha = 0.78;
    kctx.fillRect(x, y, 8, len);
  }
  // Light accent digital dashes interspersed
  kctx.fillStyle = '#9db3c6';
  for (let i = 0; i < 24; i++) {
    const x = 36 + ((i * 39) % 440);
    const y = 140 + ((i * 61) % 160);
    kctx.globalAlpha = 0.52;
    kctx.fillRect(x, y, 6, 22 + (i % 3) * 14);
  }
  kctx.globalAlpha = 1;

  // Radar-absorbent sawtooth panel seams
  kctx.strokeStyle = 'rgba(24, 34, 46, 0.55)';
  kctx.lineWidth = 2.5;
  for (let y = 32; y < 512; y += 64) {
    kctx.beginPath();
    kctx.moveTo(0, y);
    kctx.lineTo(512, y);
    kctx.stroke();
  }
  for (let x = 40; x < 512; x += 84) {
    kctx.beginPath();
    kctx.moveTo(x, 0);
    kctx.lineTo(x + 28, 512);
    kctx.stroke();
  }

  kctx.fillStyle = 'rgba(20, 30, 42, 0.35)';
  for (let y = 38; y < 512; y += 64) {
    for (let x = 16; x < 512; x += 28) {
      kctx.fillRect(x, y, 2, 2);
    }
  }
  drawRoundel(kctx, 118, 360, 24, true);
  drawRoundel(kctx, 394, 360, 24, true);
  const kaanTop = finalizeTexture(kc, true, maxAnisotropy, false);

  const [kbc, kbctx] = makeCanvas(256, 256);
  kbctx.fillStyle = '#808080';
  kbctx.fillRect(0, 0, 256, 256);
  kbctx.strokeStyle = '#404040';
  kbctx.lineWidth = 2;
  for (let i = 0; i < 256; i += 32) {
    kbctx.beginPath();
    kbctx.moveTo(0, i);
    kbctx.lineTo(256, i);
    kbctx.stroke();
    kbctx.beginPath();
    kbctx.moveTo(i, 0);
    kbctx.lineTo(i, 256);
    kbctx.stroke();
  }
  const kaanBump = finalizeTexture(kbc, false, maxAnisotropy, true);

  // 2. KIZILELMA dark gunmetal tactical stealth skin
  const [kzC, kzCtx] = makeCanvas(512, 512);
  const kzGrad = kzCtx.createLinearGradient(0, 0, 512, 0);
  kzGrad.addColorStop(0, '#333a42');
  kzGrad.addColorStop(0.5, '#4b5560');
  kzGrad.addColorStop(1, '#313840');
  kzCtx.fillStyle = kzGrad;
  kzCtx.fillRect(0, 0, 512, 512);

  kzCtx.strokeStyle = 'rgba(15, 19, 24, 0.65)';
  kzCtx.lineWidth = 2.5;
  for (let y = 40; y < 512; y += 72) {
    kzCtx.beginPath();
    kzCtx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      kzCtx.lineTo(x, y + (x % 64 === 0 ? 0 : 12));
    }
    kzCtx.stroke();
  }
  kzCtx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  kzCtx.fillRect(216, 120, 3, 210);
  kzCtx.fillRect(293, 120, 3, 210);
  kzCtx.font = '700 20px "Barlow Condensed", sans-serif';
  kzCtx.textAlign = 'center';
  kzCtx.fillText('KIZILELMA', 256, 235);
  drawRoundel(kzCtx, 108, 300, 20, true);
  drawRoundel(kzCtx, 404, 300, 20, true);
  const kizilelmaSkin = finalizeTexture(kzC, true, maxAnisotropy, false);

  // 3. TCG Anadolu (L400) Flight Deck Texture — aspect-compensated circles & crisp numbers 1-6!
  // Deck is 32m wide x 232m long (aspect ~ 1 : 7.25). Texture is 512 x 1024 (aspect 1 : 2).
  // So X needs to be stretched ~3.625x wider than Y inside canvas space? NO:
  // A circle in world space occupies dx/32 = dz/232 -> in UV space du = (32/232)*dv = dv/7.25.
  // In pixels (512x1024), px = du*512 = 512*(dv/7.25) = 70.6*dv, py = dv*1024.
  // So pixel ratio px/py = 70.6/1024 = 0.069? No! Radius in pixels X = rx * (512/32) = 16*r, Radius Y = ry * (1024/232) = 4.41*r!
  // Therefore scaleX = 3.625 relative to Y! (Drawing radius 64 in X and 17.6 in Y becomes a PERFECT circle on deck!)
  const [dc, dctx] = makeCanvas(512, 1024);
  dctx.fillStyle = '#333a41';
  dctx.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 8000; i++) {
    const px = (i * 97) % 512;
    const py = (i * 193) % 1024;
    const lum = 42 + ((i * 29) % 30);
    dctx.fillStyle = `rgb(${lum},${lum + 4},${lum + 8})`;
    dctx.fillRect(px, py, 2, 2);
  }
  // Subtle tire rubber tracks on flight lane
  dctx.fillStyle = 'rgba(18, 22, 26, 0.32)';
  dctx.fillRect(285, 60, 14, 900);
  dctx.fillRect(320, 60, 14, 900);

  // White flight deck border & dashed takeoff centerline (NOTE: U=1 is -X port, U=0 is +X starboard)
  dctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  dctx.lineWidth = 6;
  dctx.strokeRect(14, 10, 484, 1004);

  const laneX = 307; // matches CARRIER.runwayX = -3.2 on port-center lane!
  dctx.setLineDash([28, 22]);
  dctx.lineWidth = 7;
  dctx.beginPath();
  dctx.moveTo(laneX, 24);
  dctx.lineTo(laneX, 995);
  dctx.stroke();
  dctx.setLineDash([]);

  // Yellow safety foul line separating island/parking side
  dctx.strokeStyle = '#eab308';
  dctx.lineWidth = 6;
  dctx.beginPath();
  dctx.moveTo(155, 28);
  dctx.lineTo(155, 995);
  dctx.stroke();

  // Landing spots 1–6 (true world-space circles, pre-compensated for 32m x 232m deck ratio!)
  dctx.textAlign = 'center';
  dctx.textBaseline = 'middle';
  const pxPerMeterX = 512 / 32; // 16 px/m
  const pxPerMeterZ = 1024 / 232; // 4.41 px/m
  const scaleRatioX = pxPerMeterX / pxPerMeterZ; // 3.625

  for (let s = 1; s <= 6; s++) {
    const cy = 120 + (s - 1) * 150;
    dctx.save();
    dctx.translate(laneX, cy);
    dctx.scale(scaleRatioX, 1);
    dctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    dctx.lineWidth = 3.2;
    dctx.beginPath();
    dctx.arc(0, 0, 22, 0, Math.PI * 2);
    dctx.stroke();
    dctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    dctx.font = '700 26px "Barlow Condensed", sans-serif';
    dctx.fillText(String(s), 0, 1);
    dctx.restore();

    // Horizontal yellow alignment tick on port edge
    dctx.fillStyle = 'rgba(234, 179, 8, 0.85)';
    dctx.fillRect(420, cy - 2, 54, 4);
  }

  // Ski-jump bow hazard chevrons (at V=0? Note deckUv mapped v=0 stern, v=1 bow; canvas top is v=1!)
  dctx.fillStyle = '#dc2626';
  dctx.fillRect(16, 12, 480, 12);
  dctx.fillStyle = '#f8fafc';
  for (let x = 16; x < 490; x += 48) {
    dctx.fillRect(x, 12, 24, 12);
  }

  const carrierDeck = finalizeTexture(dc, true, maxAnisotropy, false);

  const [dbc, dbctx] = makeCanvas(256, 256);
  dbctx.fillStyle = '#787878';
  dbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const v = 96 + ((i * 41) % 64);
    dbctx.fillStyle = `rgb(${v},${v},${v})`;
    dbctx.fillRect((i * 73) % 256, (i * 137) % 256, 2, 2);
  }
  const carrierDeckBump = finalizeTexture(dbc, false, maxAnisotropy, true);

  // 4. TCG Anadolu Hull Side ("L 400" crisp naval stencil + hangar bays + weathering)
  const [hc, hctx] = makeCanvas(1024, 256);
  hctx.fillStyle = '#848e96';
  hctx.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 48; i++) {
    const x = (i * 29) % 1024;
    hctx.fillStyle = i % 2 === 0 ? 'rgba(30,40,50,0.09)' : 'rgba(220,230,240,0.06)';
    hctx.fillRect(x, 10, 12, 220);
  }
  hctx.fillStyle = '#7f2424';
  hctx.fillRect(0, 206, 1024, 50);
  hctx.fillStyle = '#1a222c';
  hctx.fillRect(0, 200, 1024, 8);
  hctx.fillStyle = '#252e36';
  hctx.fillRect(420, 96, 86, 84);
  hctx.fillRect(670, 82, 74, 96);
  hctx.fillStyle = '#475569';
  for (let i = 0; i < 16; i++) {
    hctx.fillRect(180 + i * 48, 36, 12, 10);
  }
  hctx.fillStyle = '#f8fafc';
  hctx.font = '700 84px "Barlow Condensed", sans-serif';
  hctx.textBaseline = 'middle';
  hctx.fillText('L 400', 110, 124);
  hctx.font = '700 38px "Barlow Condensed", sans-serif';
  hctx.fillText('L 400', 875, 74);
  const carrierHullSide = finalizeTexture(hc, true, maxAnisotropy, false);

  // 5. Coastal Airbase Runway with yellow taxiway lines
  const [rc, rctx] = makeCanvas(512, 1024);
  rctx.fillStyle = '#3f464e';
  rctx.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 6000; i++) {
    const v = 54 + ((i * 31) % 28);
    rctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    rctx.fillRect((i * 89) % 512, (i * 151) % 1024, 3, 2);
  }
  rctx.strokeStyle = 'rgba(20, 24, 28, 0.32)';
  rctx.lineWidth = 2;
  for (let y = 0; y < 1024; y += 96) {
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.lineTo(512, y);
    rctx.stroke();
  }
  rctx.strokeStyle = '#eab308';
  rctx.lineWidth = 6;
  rctx.beginPath();
  rctx.moveTo(28, 0);
  rctx.lineTo(28, 1024);
  rctx.moveTo(484, 0);
  rctx.lineTo(484, 1024);
  rctx.stroke();
  rctx.lineWidth = 8;
  rctx.beginPath();
  rctx.moveTo(256, 0);
  rctx.lineTo(256, 1024);
  rctx.stroke();
  rctx.fillStyle = '#f1f5f9';
  for (let i = 0; i < 6; i++) {
    rctx.fillRect(58 + i * 70, 24, 36, 72);
    rctx.fillRect(58 + i * 70, 928, 36, 72);
  }
  const runwayAsphalt = finalizeTexture(rc, true, maxAnisotropy, false);

  // 6. Turkish Flag
  const [fc, fctx] = makeCanvas(256, 170);
  fctx.fillStyle = '#e30a17';
  fctx.fillRect(0, 0, 256, 170);
  fctx.fillStyle = '#ffffff';
  fctx.beginPath();
  fctx.arc(95, 85, 42, 0, Math.PI * 2);
  fctx.fill();
  fctx.fillStyle = '#e30a17';
  fctx.beginPath();
  fctx.arc(106, 85, 34, 0, Math.PI * 2);
  fctx.fill();
  fctx.fillStyle = '#ffffff';
  fctx.beginPath();
  const sx = 152;
  const sy = 85;
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 18 : 7;
    const ang = -Math.PI + (i * Math.PI) / 5;
    const px = sx + Math.cos(ang) * rad;
    const py = sy + Math.sin(ang) * rad;
    if (i === 0) fctx.moveTo(px, py);
    else fctx.lineTo(px, py);
  }
  fctx.closePath();
  fctx.fill();
  const turkishFlag = finalizeTexture(fc, true, maxAnisotropy, false);

  // 7. Radial soft contact shadow disc
  const [sc, sctx] = makeCanvas(128, 128);
  const sgrad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  sgrad.addColorStop(0, 'rgba(5, 8, 15, 0.72)');
  sgrad.addColorStop(0.55, 'rgba(5, 8, 15, 0.34)');
  sgrad.addColorStop(1, 'rgba(5, 8, 15, 0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(sc, true, 1, false);

  // 8. Soft smoke puff particle texture
  const [pc, pctx] = makeCanvas(64, 64);
  const pgrad = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pgrad.addColorStop(0, 'rgba(255,255,255,0.9)');
  pgrad.addColorStop(0.5, 'rgba(220,228,236,0.4)');
  pgrad.addColorStop(1, 'rgba(220,228,236,0)');
  pctx.fillStyle = pgrad;
  pctx.fillRect(0, 0, 64, 64);
  const smokePuff = finalizeTexture(pc, true, 1, false);

  // 9. Corrugated Military GCS Container texture
  const [cc, cctx] = makeCanvas(256, 128);
  cctx.fillStyle = '#475343';
  cctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 12) {
    cctx.fillStyle = 'rgba(0,0,0,0.28)';
    cctx.fillRect(x, 0, 4, 128);
    cctx.fillStyle = 'rgba(255,255,255,0.08)';
    cctx.fillRect(x + 4, 0, 2, 128);
  }
  cctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  cctx.font = '700 20px "Barlow Condensed", sans-serif';
  cctx.fillText('BAYKAR · İHA YKİ', 18, 30);
  const containerWall = finalizeTexture(cc, true, maxAnisotropy, false);

  const all = [
    kaanTop,
    kaanBump,
    kizilelmaSkin,
    carrierDeck,
    carrierDeckBump,
    carrierHullSide,
    runwayAsphalt,
    turkishFlag,
    contactShadow,
    smokePuff,
    containerWall,
  ];

  return {
    kaanTop,
    kaanBump,
    kizilelmaSkin,
    carrierDeck,
    carrierDeckBump,
    carrierHullSide,
    runwayAsphalt,
    turkishFlag,
    contactShadow,
    smokePuff,
    containerWall,
    disposeAll: () => all.forEach((t) => t.dispose()),
  };
}
