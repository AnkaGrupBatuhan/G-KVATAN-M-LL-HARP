import * as THREE from 'three';
import {
  computeNormalAndAoFromHeight,
  ridgedFbm2d,
  tileableFbm2d,
} from './proceduralNoise';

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

function makeDataTex(
  data: Uint8Array,
  size: number,
  maxAnisotropy: number,
  repeat = true,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function makeGrayDataTex(
  values01: Float32Array,
  size: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const b = Math.round(Math.max(0, Math.min(1, values01[i])) * 255);
    data[i * 4] = b;
    data[i * 4 + 1] = b;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return makeDataTex(data, size, maxAnisotropy, true, repeatX, repeatY);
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
  kaanNormal: THREE.DataTexture;
  kaanRoughness: THREE.DataTexture;
  kaanAo: THREE.DataTexture;
  kizilelmaSkin: THREE.CanvasTexture;
  kizilelmaNormal: THREE.DataTexture;
  kizilelmaAo: THREE.DataTexture;
  carrierDeck: THREE.CanvasTexture;
  carrierDeckNormal: THREE.DataTexture;
  carrierDeckRoughness: THREE.DataTexture;
  carrierDeckAo: THREE.DataTexture;
  carrierHullSide: THREE.CanvasTexture;
  runwayAsphalt: THREE.CanvasTexture;
  runwayNormal: THREE.DataTexture;
  runwayRoughness: THREE.DataTexture;
  runwayAo: THREE.DataTexture;
  terrainNormal: THREE.DataTexture;
  terrainRoughness: THREE.DataTexture;
  terrainAo: THREE.DataTexture;
  terrainDisplacement: THREE.DataTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.DataTexture;
  rockAo: THREE.DataTexture;
  metalCorrugatedNormal: THREE.DataTexture;
  metalCorrugatedAo: THREE.DataTexture;
  turkishFlag: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  containerWall: THREE.CanvasTexture;
  disposeAll: () => void;
}

export function createTextureLibrary(maxAnisotropy: number): TextureLibrary {
  // 1. KAAN air-superiority steely blue-gray with high-contrast digital pixel camo + RAM PBR maps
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

  // Signature KAAN digital RAM/pixel camo streaks
  kctx.fillStyle = '#334657';
  for (let i = 0; i < 46; i++) {
    const col = i % 23;
    const x = 28 + col * 20;
    const len = 34 + ((i * 37) % 74);
    const y = 120 + ((i * 47) % 180);
    kctx.globalAlpha = 0.78;
    kctx.fillRect(x, y, 8, len);
  }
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

  // KAAN Procedural Heightfield -> Tangent-Space Normal Map, Cavity AO, Roughness Map
  const kSize = 256;
  const kHeights = new Float32Array(kSize * kSize);
  const kRough = new Float32Array(kSize * kSize);
  for (let y = 0; y < kSize; y++) {
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const v = y / kSize;
      const grain = tileableFbm2d(u, v, 16, 3) * 0.08;
      // Sawtooth & panel seams
      const seamX = Math.abs((x % 42) - 21) < 1.2 ? -0.38 : 0;
      const seamY = Math.abs((y % 32) - 16) < 1.2 ? -0.38 : 0;
      // Subtle flush rivets along panel borders
      const rivet =
        Math.abs((x % 42) - 18) < 1.1 && y % 12 < 2 ? 0.16 : 0;
      kHeights[y * kSize + x] = Math.max(0, Math.min(1, 0.68 + grain + seamX + seamY + rivet));
      kRough[y * kSize + x] = seamX < 0 || seamY < 0 ? 0.78 : 0.42 + grain * 1.4;
    }
  }
  const kaanMaps = computeNormalAndAoFromHeight(kHeights, kSize, 2.2, 1.9);
  const kaanNormal = makeDataTex(kaanMaps.normalData, kSize, maxAnisotropy, true, 1, 1);
  const kaanAo = makeDataTex(kaanMaps.aoData, kSize, maxAnisotropy, true, 1, 1);
  const kaanRoughness = makeGrayDataTex(kRough, kSize, maxAnisotropy, 1, 1);

  // 2. KIZILELMA dark gunmetal tactical stealth skin + PBR normal/AO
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

  const kzHeights = new Float32Array(kSize * kSize);
  for (let y = 0; y < kSize; y++) {
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const v = y / kSize;
      const g = tileableFbm2d(u, v, 12, 3) * 0.06;
      const zag = ((x >> 4) % 2) * 6;
      const seam = ((y + zag) % 36) < 2 ? -0.35 : 0;
      kzHeights[y * kSize + x] = Math.max(0, Math.min(1, 0.65 + g + seam));
    }
  }
  const kzMaps = computeNormalAndAoFromHeight(kzHeights, kSize, 2.0, 2.0);
  const kizilelmaNormal = makeDataTex(kzMaps.normalData, kSize, maxAnisotropy, true, 1, 1);
  const kizilelmaAo = makeDataTex(kzMaps.aoData, kSize, maxAnisotropy, true, 1, 1);

  // 3. TCG Anadolu (L400) Flight Deck Texture + Anti-Skid Normal/Roughness/AO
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
  dctx.fillStyle = 'rgba(18, 22, 26, 0.32)';
  dctx.fillRect(285, 60, 14, 900);
  dctx.fillRect(320, 60, 14, 900);

  dctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  dctx.lineWidth = 6;
  dctx.strokeRect(14, 10, 484, 1004);

  const laneX = 307;
  dctx.setLineDash([28, 22]);
  dctx.lineWidth = 7;
  dctx.beginPath();
  dctx.moveTo(laneX, 24);
  dctx.lineTo(laneX, 995);
  dctx.stroke();
  dctx.setLineDash([]);

  dctx.strokeStyle = '#eab308';
  dctx.lineWidth = 6;
  dctx.beginPath();
  dctx.moveTo(155, 28);
  dctx.lineTo(155, 995);
  dctx.stroke();

  dctx.textAlign = 'center';
  dctx.textBaseline = 'middle';
  const pxPerMeterX = 512 / 32;
  const pxPerMeterZ = 1024 / 232;
  const scaleRatioX = pxPerMeterX / pxPerMeterZ;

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

    dctx.fillStyle = 'rgba(234, 179, 8, 0.85)';
    dctx.fillRect(420, cy - 2, 54, 4);
  }

  dctx.fillStyle = '#dc2626';
  dctx.fillRect(16, 12, 480, 12);
  dctx.fillStyle = '#f8fafc';
  for (let x = 16; x < 490; x += 48) {
    dctx.fillRect(x, 12, 24, 12);
  }
  const carrierDeck = finalizeTexture(dc, true, maxAnisotropy, false);

  const deckHeights = new Float32Array(kSize * kSize);
  const deckRough = new Float32Array(kSize * kSize);
  for (let y = 0; y < kSize; y++) {
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const v = y / kSize;
      const grit = tileableFbm2d(u, v, 32, 3);
      const plateSeam = x % 32 === 0 || y % 32 === 0 ? -0.24 : 0;
      const tieDown = x % 16 === 8 && y % 16 === 8 ? -0.32 : 0;
      deckHeights[y * kSize + x] = Math.max(0, Math.min(1, 0.45 + grit * 0.4 + plateSeam + tieDown));
      deckRough[y * kSize + x] = Math.min(1, 0.72 + grit * 0.24);
    }
  }
  const deckMaps = computeNormalAndAoFromHeight(deckHeights, kSize, 2.8, 2.1);
  const carrierDeckNormal = makeDataTex(deckMaps.normalData, kSize, maxAnisotropy, true, 2, 8);
  const carrierDeckAo = makeDataTex(deckMaps.aoData, kSize, maxAnisotropy, true, 2, 8);
  const carrierDeckRoughness = makeGrayDataTex(deckRough, kSize, maxAnisotropy, 2, 8);

  // 4. TCG Anadolu Hull Side ("L 400")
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

  // 5. Coastal Airbase Runway + Asphalt PBR Normal/Roughness/AO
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

  const rwyHeights = new Float32Array(kSize * kSize);
  const rwyRough = new Float32Array(kSize * kSize);
  for (let y = 0; y < kSize; y++) {
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const v = y / kSize;
      const agg = tileableFbm2d(u, v, 32, 3);
      const joint = y % 32 === 0 ? -0.22 : 0;
      rwyHeights[y * kSize + x] = Math.max(0, Math.min(1, 0.5 + agg * 0.42 + joint));
      rwyRough[y * kSize + x] = 0.76 + agg * 0.2;
    }
  }
  const rwyMaps = computeNormalAndAoFromHeight(rwyHeights, kSize, 2.5, 2.0);
  const runwayNormal = makeDataTex(rwyMaps.normalData, kSize, maxAnisotropy, true, 3, 24);
  const runwayAo = makeDataTex(rwyMaps.aoData, kSize, maxAnisotropy, true, 3, 24);
  const runwayRoughness = makeGrayDataTex(rwyRough, kSize, maxAnisotropy, 3, 24);

  // 6. Terrain Rock Strata & Foliage Micro-Relief (fBM + Ridged Noise -> Normal, AO, Roughness, Displacement!)
  const terHeights = new Float32Array(kSize * kSize);
  const terRough = new Float32Array(kSize * kSize);
  for (let y = 0; y < kSize; y++) {
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const v = y / kSize;
      const r = ridgedFbm2d(u, v, 6, 4);
      const f = tileableFbm2d(u, v, 14, 3);
      const h = Math.max(0, Math.min(1, r * 0.68 + f * 0.32));
      terHeights[y * kSize + x] = h;
      terRough[y * kSize + x] = Math.min(0.98, 0.8 + (1 - h) * 0.16);
    }
  }
  const terMaps = computeNormalAndAoFromHeight(terHeights, kSize, 3.2, 2.4);
  const terrainNormal = makeDataTex(terMaps.normalData, kSize, maxAnisotropy, true, 72, 72);
  const terrainAo = makeDataTex(terMaps.aoData, kSize, maxAnisotropy, true, 72, 72);
  const terrainDisplacement = makeDataTex(terMaps.dispData, kSize, maxAnisotropy, true, 48, 48);
  const terrainRoughness = makeGrayDataTex(terRough, kSize, maxAnisotropy, 72, 72);

  // 7. Instanced Coastal Limestone/Granite Boulders Albedo + Normal + AO
  const [rkC, rkCtx] = makeCanvas(256, 256);
  const rkImg = rkCtx.createImageData(256, 256);
  const rkHeights = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const v = y / 256;
      const crag = ridgedFbm2d(u, v, 8, 4);
      const speck = tileableFbm2d(u, v, 24, 3);
      const h = Math.max(0, Math.min(1, crag * 0.6 + speck * 0.4));
      rkHeights[y * 256 + x] = h;
      const shade = 92 + h * 76;
      const idx = (y * 256 + x) * 4;
      rkImg.data[idx] = Math.round(shade * 1.04);
      rkImg.data[idx + 1] = Math.round(shade * 0.99);
      rkImg.data[idx + 2] = Math.round(shade * 0.91);
      rkImg.data[idx + 3] = 255;
    }
  }
  rkCtx.putImageData(rkImg, 0, 0);
  const rockAlbedo = finalizeTexture(rkC, true, maxAnisotropy, true);
  const rkMaps = computeNormalAndAoFromHeight(rkHeights, 256, 3.0, 2.5);
  const rockNormal = makeDataTex(rkMaps.normalData, 256, maxAnisotropy, true, 1, 1);
  const rockAo = makeDataTex(rkMaps.aoData, 256, maxAnisotropy, true, 1, 1);

  // 8. Corrugated Military Steel Normal + AO (for Hangar & YKİ Container)
  const mSize = 128;
  const mHeights = new Float32Array(mSize * mSize);
  for (let y = 0; y < mSize; y++) {
    for (let x = 0; x < mSize; x++) {
      const rib = Math.sin((x / mSize) * Math.PI * 24) * 0.5 + 0.5;
      const micro = tileableFbm2d(x / mSize, y / mSize, 16, 2) * 0.14;
      mHeights[y * mSize + x] = Math.max(0, Math.min(1, rib * 0.86 + micro));
    }
  }
  const mMaps = computeNormalAndAoFromHeight(mHeights, mSize, 2.4, 2.0);
  const metalCorrugatedNormal = makeDataTex(mMaps.normalData, mSize, maxAnisotropy, true, 4, 2);
  const metalCorrugatedAo = makeDataTex(mMaps.aoData, mSize, maxAnisotropy, true, 4, 2);

  // 9. Turkish Flag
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

  // 10. Radial soft contact shadow disc
  const [sc, sctx] = makeCanvas(128, 128);
  const sgrad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  sgrad.addColorStop(0, 'rgba(5, 8, 15, 0.72)');
  sgrad.addColorStop(0.55, 'rgba(5, 8, 15, 0.34)');
  sgrad.addColorStop(1, 'rgba(5, 8, 15, 0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(sc, true, 1, false);

  // 11. Soft smoke puff particle texture
  const [pc, pctx] = makeCanvas(64, 64);
  const pgrad = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pgrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  pgrad.addColorStop(0.5, 'rgba(220,228,236,0.45)');
  pgrad.addColorStop(1, 'rgba(220,228,236,0)');
  pctx.fillStyle = pgrad;
  pctx.fillRect(0, 0, 64, 64);
  const smokePuff = finalizeTexture(pc, true, 1, false);

  // 12. Corrugated Military GCS Container texture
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

  const all: THREE.Texture[] = [
    kaanTop,
    kaanNormal,
    kaanRoughness,
    kaanAo,
    kizilelmaSkin,
    kizilelmaNormal,
    kizilelmaAo,
    carrierDeck,
    carrierDeckNormal,
    carrierDeckRoughness,
    carrierDeckAo,
    carrierHullSide,
    runwayAsphalt,
    runwayNormal,
    runwayRoughness,
    runwayAo,
    terrainNormal,
    terrainRoughness,
    terrainAo,
    terrainDisplacement,
    rockAlbedo,
    rockNormal,
    rockAo,
    metalCorrugatedNormal,
    metalCorrugatedAo,
    turkishFlag,
    contactShadow,
    smokePuff,
    containerWall,
  ];

  return {
    kaanTop,
    kaanNormal,
    kaanRoughness,
    kaanAo,
    kizilelmaSkin,
    kizilelmaNormal,
    kizilelmaAo,
    carrierDeck,
    carrierDeckNormal,
    carrierDeckRoughness,
    carrierDeckAo,
    carrierHullSide,
    runwayAsphalt,
    runwayNormal,
    runwayRoughness,
    runwayAo,
    terrainNormal,
    terrainRoughness,
    terrainAo,
    terrainDisplacement,
    rockAlbedo,
    rockNormal,
    rockAo,
    metalCorrugatedNormal,
    metalCorrugatedAo,
    turkishFlag,
    contactShadow,
    smokePuff,
    containerWall,
    disposeAll: () => all.forEach((t) => t.dispose()),
  };
}
