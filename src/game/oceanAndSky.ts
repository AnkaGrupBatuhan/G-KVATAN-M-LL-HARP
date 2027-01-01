import * as THREE from 'three';
import { tileableFbm2d } from './proceduralNoise';

/**
 * Generates a fast tileable 128x128 RGB noise texture once at startup using
 * multi-octave tileable fBM so ocean waves & clouds never exhibit sine-grid moire.
 */
function createTileableNoiseTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const u = y / size;
    for (let x = 0; x < size; x++) {
      const v = x / size;
      const n1 = tileableFbm2d(v, u, 6, 4);
      const n2 = tileableFbm2d(v + 0.37, u + 0.61, 10, 4);
      const n3 = tileableFbm2d(v + 0.73, u + 0.19, 14, 3);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.clamp(n1, 0, 1) * 255);
      data[idx + 1] = Math.round(THREE.MathUtils.clamp(n2, 0, 1) * 255);
      data[idx + 2] = Math.round(THREE.MathUtils.clamp(n3, 0, 1) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface SkyUpdateResult {
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogDensity: number;
  isNight: boolean;
  sunsetFactor: number;
}

export interface SkySystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  sunDir: THREE.Vector3;
  noiseTex: THREE.DataTexture;
  update: (clockHours: number, weatherFactor: number) => SkyUpdateResult;
  dispose: () => void;
}

const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _cNightZen = new THREE.Color('#091326');
const _cDayZen = new THREE.Color('#235e9c');
const _cSunsetZen = new THREE.Color('#2e3366');
const _cNightHor = new THREE.Color('#14223a');
const _cDayHor = new THREE.Color('#b6d6ee');
const _cSunsetHor = new THREE.Color('#e68d57');
const _cSunDay = new THREE.Color('#fff4d6');
const _cSunSet = new THREE.Color('#ff8e42');
const _cSkyTint = new THREE.Color('#dbeafe');
const _cGroundNight = new THREE.Color('#1a2736');
const _cGroundDay = new THREE.Color('#3b4c42');

/**
 * Physically inspired Rayleigh + Mie Atmospheric Scattering Sky Dome:
 * - Wavelength-dependent Rayleigh airmass scattering from zenith to horizon
 * - Henyey-Greenstein Mie forward-scattering solar aureole & sunset extinction
 * - Layered fBM volumetric cloud deck & crisp night starfield
 */
export function createSkySystem(sharedNoiseTex?: THREE.DataTexture): SkySystem {
  const noiseTex = sharedNoiseTex ?? createTileableNoiseTexture();
  const geo = new THREE.SphereGeometry(14500, 24, 16);
  const sunDir = new THREE.Vector3(0.4, 0.65, 0.5).normalize();

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color('#235e9c') },
      uHorizonColor: { value: new THREE.Color('#b6d6ee') },
      uSunColor: { value: new THREE.Color('#fff5dc') },
      uSunDir: { value: sunDir.clone() },
      uNightFactor: { value: 0.0 },
      uSunsetFactor: { value: 0.0 },
      uCloudiness: { value: 0.15 },
      uNoiseTex: { value: noiseTex },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      uniform float uSunsetFactor;
      uniform float uCloudiness;
      uniform sampler2D uNoiseTex;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float mu = max(dir.y, 0.0);

        // Optical airmass curve for realistic Rayleigh scattering gradient
        float airmass = 1.0 / (mu + 0.15);
        float rayleighT = clamp(1.0 - exp(-airmass * 0.24), 0.0, 1.0);
        vec3 col = mix(uZenithColor, uHorizonColor, pow(rayleighT, 1.28));

        // Sunset/sunrise atmospheric wavelength extinction band toward solar azimuth
        float cosTheta = dot(dir, uSunDir);
        float sunForward = max(cosTheta, 0.0);
        float horizonGlow = exp(-mu * 6.5) * pow(sunForward * 0.5 + 0.5, 3.0);
        col += vec3(0.95, 0.42, 0.16) * horizonGlow * (0.28 + uSunsetFactor * 0.85) * (1.0 - uNightFactor * 0.85);

        // Henyey-Greenstein Mie forward scattering phase function (g = 0.76)
        float g = 0.76;
        float g2 = g * g;
        float miePhase = (1.0 - g2) / (4.0 * 3.14159 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
        float mieGlow = min(miePhase * 0.048, 0.85) * (1.0 - uCloudiness * 0.58);
        float disc = smoothstep(0.9982, 0.9994, cosTheta) * 1.45 * (1.0 - uCloudiness * 0.85);
        col += uSunColor * (mieGlow + disc) * (1.0 - uNightFactor * 0.88);

        // Layered procedural cloud bands using hardware texture fetches
        if (dir.y > 0.025) {
          vec2 cuv = dir.xz / (dir.y + 0.26) * 0.17;
          float n1 = texture2D(uNoiseTex, cuv).r;
          float n2 = texture2D(uNoiseTex, cuv * 2.4 + vec2(0.31, 0.17)).g;
          float n3 = texture2D(uNoiseTex, cuv * 5.1 - vec2(0.19, 0.41)).b;
          float n = n1 * 0.58 + n2 * 0.28 + n3 * 0.14;
          float cloudMask = smoothstep(0.62 - uCloudiness * 0.36, 0.88 - uCloudiness * 0.12, n);
          cloudMask *= smoothstep(0.025, 0.2, dir.y);
          vec3 cloudLit = mix(vec3(0.93, 0.96, 1.0), uSunColor * 0.98, pow(sunForward, 3.0) * 0.55);
          cloudLit = mix(cloudLit, vec3(0.13, 0.18, 0.27), uNightFactor * 0.84);
          col = mix(col, cloudLit, cloudMask * (0.5 + uCloudiness * 0.35));
        }

        // Crisp pinpoint starfield at night (hash grid avoids texture streaks at dusk)
        if (uNightFactor > 0.45 && dir.y > 0.08) {
          vec2 starUv = dir.xz / (dir.y + 0.22) * 115.0;
          vec2 starCell = floor(starUv);
          vec2 starFrac = fract(starUv) - 0.5;
          float h = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
          if (h > 0.968) {
            float dStar = length(starFrac);
            float starGlow = smoothstep(0.18, 0.02, dStar) * smoothstep(0.45, 0.85, uNightFactor);
            col += vec3(0.88, 0.94, 1.0) * starGlow * 1.15;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const result: SkyUpdateResult = {
    horizonColor: new THREE.Color(),
    zenithColor: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 1.5,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0.8,
    fogDensity: 0.00024,
    isNight: false,
    sunsetFactor: 0,
  };

  const update = (clockHours: number, weatherFactor: number): SkyUpdateResult => {
    const ang = ((clockHours - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(ang);
    const azim = Math.cos(ang);

    sunDir.set(azim * 0.72, Math.max(-0.35, elev * 0.92), 0.56).normalize();
    material.uniforms.uSunDir.value.copy(sunDir);

    const dayFactor = THREE.MathUtils.clamp((elev + 0.12) / 0.5, 0, 1);
    const sunsetFactor = THREE.MathUtils.clamp(1 - Math.abs(elev - 0.06) / 0.26, 0, 1);
    const nightFactor = 1 - dayFactor;

    result.zenithColor.copy(_cNightZen).lerp(_cDayZen, dayFactor).lerp(_cSunsetZen, sunsetFactor * 0.55);
    result.horizonColor.copy(_cNightHor).lerp(_cDayHor, dayFactor).lerp(_cSunsetHor, sunsetFactor * 0.8);

    if (weatherFactor > 0.2) {
      _tmpColorA.setRGB(0.35, 0.4, 0.45).multiplyScalar(0.32 + dayFactor * 0.78);
      _tmpColorB.setRGB(0.56, 0.61, 0.66).multiplyScalar(0.35 + dayFactor * 0.75);
      result.zenithColor.lerp(_tmpColorA, weatherFactor * 0.72);
      result.horizonColor.lerp(_tmpColorB, weatherFactor * 0.75);
    }

    result.sunColor.copy(_cSunDay).lerp(_cSunSet, sunsetFactor * 0.88);
    material.uniforms.uZenithColor.value.copy(result.zenithColor);
    material.uniforms.uHorizonColor.value.copy(result.horizonColor);
    material.uniforms.uSunColor.value.copy(result.sunColor);
    material.uniforms.uNightFactor.value = nightFactor;
    material.uniforms.uSunsetFactor.value = sunsetFactor;
    material.uniforms.uCloudiness.value = 0.18 + weatherFactor * 0.75;

    result.hemiSky.copy(result.horizonColor).lerp(_cSkyTint, 0.25);
    result.hemiGround.copy(_cGroundNight).lerp(_cGroundDay, dayFactor * 0.45);
    result.sunIntensity = 0.22 + dayFactor * (1.52 - weatherFactor * 0.65) + sunsetFactor * 0.45;
    result.hemiIntensity = 0.42 + dayFactor * 0.44;
    result.fogDensity = 0.00022 + weatherFactor * 0.00125;
    result.isNight = nightFactor > 0.58;
    result.sunsetFactor = sunsetFactor;
    return result;
  };

  return {
    mesh,
    material,
    sunDir,
    noiseTex,
    update,
    dispose: () => {
      geo.dispose();
      material.dispose();
      if (!sharedNoiseTex) noiseTex.dispose();
    },
  };
}

export interface OceanSystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (
    time: number,
    stormFactor: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    horizonColor: THREE.Color,
    zenithColor: THREE.Color,
    nightFactor: number,
  ) => void;
  dispose: () => void;
}

/**
 * Gerstner-wave ocean shader with procedural normal sampling, Fresnel atmospheric reflection,
 * solar specular glitter, whitecaps, and TCG Anadolu wake foam.
 */
export function createOceanSystem(lowSpec: boolean, sharedNoiseTex?: THREE.DataTexture): OceanSystem {
  const noiseTex = sharedNoiseTex ?? createTileableNoiseTexture();
  const segs = lowSpec ? 48 : 80;
  const geo = new THREE.PlaneGeometry(18000, 18000, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStorm: { value: 0.1 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5) },
      uSunColor: { value: new THREE.Color('#fff5dc') },
      uHorizonColor: { value: new THREE.Color('#b6d4ec') },
      uZenithColor: { value: new THREE.Color('#2d6da8') },
      uDeepColor: { value: new THREE.Color('#092238') },
      uShallowColor: { value: new THREE.Color('#134f6e') },
      uFogDensity: { value: 0.00028 },
      uNight: { value: 0.0 },
      uNoiseTex: { value: noiseTex },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uStorm;
      varying vec3 vWorldPos;
      varying float vWaveHeight;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float amp = 0.55 + uStorm * 1.65;
        float w1 = sin(wp.x * 0.042 + wp.z * 0.025 + uTime * 1.15) * 0.55;
        float w2 = sin(wp.x * -0.028 + wp.z * 0.061 + uTime * 1.55) * 0.30;
        float h = (w1 + w2) * amp;
        wp.y += h;
        vWorldPos = wp.xyz;
        vWaveHeight = h;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uStorm;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uZenithColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform float uFogDensity;
      uniform float uNight;
      uniform sampler2D uNoiseTex;
      varying vec3 vWorldPos;
      varying float vWaveHeight;

      void main() {
        vec2 xz = vWorldPos.xz;
        float dist = length(cameraPosition - vWorldPos);

        vec2 uv1 = xz * 0.0085 + vec2(uTime * 0.018, -uTime * 0.011);
        vec2 uv2 = xz * 0.021 - vec2(uTime * 0.014, uTime * 0.022);
        vec3 s1 = texture2D(uNoiseTex, uv1).rgb;
        vec3 s2 = texture2D(uNoiseTex, uv2).rgb;

        float slope = (0.20 + uStorm * 0.34) / (1.0 + dist * 0.00055);
        vec3 N = normalize(vec3(
          ((s1.r - 0.5) + (s2.g - 0.5) * 0.65) * slope,
          1.0,
          ((s1.g - 0.5) + (s2.r - 0.5) * 0.65) * slope
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float ndv = max(dot(N, V), 0.0);
        float fresnel = clamp(pow(1.0 - ndv, 3.2), 0.08, 0.88);

        float crestFactor = smoothstep(-0.35, 1.15, vWaveHeight);
        vec3 waterBase = mix(uDeepColor, uShallowColor, crestFactor * 0.72) * (1.0 - uNight * 0.62);

        vec3 skyRefl = mix(uHorizonColor, uZenithColor, clamp(reflect(-V, N).y * 1.4, 0.0, 1.0));
        vec3 col = mix(waterBase, skyRefl, fresnel * 0.72);

        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0);
        col += uSunColor * spec * (1.25 - uNight * 0.8) * (1.0 / (1.0 + dist * 0.0003));

        float whitecap = smoothstep(0.62 - uStorm * 0.3, 1.05 - uStorm * 0.18, vWaveHeight + s2.b * 0.36);
        col = mix(col, mix(vec3(0.88, 0.93, 0.97), uHorizonColor, 0.25), whitecap * (0.28 + uStorm * 0.42));

        if (abs(xz.x) < 74.0 && xz.y > -500.0 && xz.y < 160.0) {
          float hullEdgeDist = abs(abs(xz.x) - 21.5);
          float alongHull = smoothstep(-146.0, -122.0, xz.y) * smoothstep(150.0, 122.0, xz.y);
          float sideFoam = smoothstep(9.5, 0.6, hullEdgeDist) * alongHull;

          float sternZ = -136.0 - xz.y;
          float wakeTrail = 0.0;
          if (sternZ > 0.0) {
            float spread = 17.5 + sternZ * 0.14;
            float wakeBand = smoothstep(spread, spread * 0.25, abs(xz.x));
            float wakeFade = smoothstep(380.0, 18.0, sternZ);
            wakeTrail = wakeBand * wakeFade * smoothstep(0.28, 0.72, s1.b);
          }

          float bowDist = abs(xz.y - (140.0 - abs(xz.x) * 1.1));
          float bowV = smoothstep(9.5, 0.6, bowDist) * smoothstep(48.0, 10.0, abs(xz.x));
          float bowWake = clamp((sideFoam * 0.85 + wakeTrail * 0.88 + bowV * 0.92) * (0.58 + s2.b * 0.5), 0.0, 1.0);
          vec3 foamColor = mix(vec3(0.92, 0.96, 1.0), vec3(0.32, 0.40, 0.50), uNight * 0.75);
          col = mix(col, foamColor, bowWake * 0.84);
        }

        float f = dist * uFogDensity;
        float fogAmt = 1.0 - exp(-f * f);
        col = mix(col, uHorizonColor, clamp(fogAmt, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = false;

  return {
    mesh,
    material,
    update: (time, stormFactor, sunDir, sunColor, horizonColor, zenithColor, nightFactor) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uStorm.value = stormFactor;
      material.uniforms.uSunDir.value.copy(sunDir);
      material.uniforms.uSunColor.value.copy(sunColor);
      material.uniforms.uHorizonColor.value.copy(horizonColor);
      material.uniforms.uZenithColor.value.copy(zenithColor);
      material.uniforms.uNight.value = nightFactor;
      material.uniforms.uFogDensity.value = 0.00024 + stormFactor * 0.00062;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
      if (!sharedNoiseTex) noiseTex.dispose();
    },
  };
}
