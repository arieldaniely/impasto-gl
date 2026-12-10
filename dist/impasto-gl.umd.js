/*!
 * ImpastoGL v1.0.0 — Real-Time 3D Oil Painting Engine for WebGL
 * https://github.com/arieldaniely/impasto-gl
 * MIT License — Copyright (c) 2026 Ariel Daniely
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ImpastoGL = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function () {
  'use strict';
/**
 * ImpastoGL — Real-Time 3D Oil Painting Engine for WebGL
 * https://github.com/arieldaniely/impasto-gl
 *
 * Zero-dependency WebGL1 GPU pipeline:
 * 1. Terrain-aware / painterly smart pointer distortion
 * 2. Color-aware Structure Tensor + Separable Gaussian Edge Tangent Flow (ETF)
 * 3. Procedural 3D Normal+Height+Alpha Impasto Brush Atlas (4 families x 4 variants)
 * 4. Multi-layer curved ribbon brushstrokes with 3D directional lighting & oil sheen
 * 5. Adaptive detail scaling for smooth framerates on both older and modern GPUs
 *
 * MIT License — Copyright (c) 2026 Ariel Daniely
 */

const VERSION = '1.0.0';

const PRESETS = Object.freeze({
  impasto: Object.freeze({
    brushScale: 1.0,
    relief: 1.15,
    specular: 0.24,
    canvasWeave: 1.0,
    vibrancy: 1.14,
    flowStrength: 1.0,
    curvature: 1.0,
    mouseStrength: 1.0,
  }),
  'palette-knife': Object.freeze({
    brushScale: 1.32,
    relief: 1.55,
    specular: 0.34,
    canvasWeave: 0.8,
    vibrancy: 1.22,
    flowStrength: 0.85,
    curvature: 0.65,
    mouseStrength: 1.1,
  }),
  impressionist: Object.freeze({
    brushScale: 0.9,
    relief: 1.02,
    specular: 0.16,
    canvasWeave: 1.15,
    vibrancy: 1.26,
    flowStrength: 0.92,
    curvature: 1.38,
    mouseStrength: 1.15,
  }),
  'fine-oil': Object.freeze({
    brushScale: 0.72,
    relief: 0.84,
    specular: 0.2,
    canvasWeave: 0.7,
    vibrancy: 1.08,
    flowStrength: 1.2,
    curvature: 0.9,
    mouseStrength: 0.9,
  }),
});

const DEFAULT_OPTIONS = {
  preset: 'impasto',
  brushScale: 1.0,
  relief: 1.15,
  specular: 0.24,
  canvasWeave: 1.0,
  vibrancy: 1.14,
  flowStrength: 1.0,
  curvature: 1.0,
  mouseStrength: 1.0,
  adaptiveQuality: true,
  maxDpr: 1.5,
  maxWidth: 1600,
  maxHeight: 960,
  playbackRate: 0.16,
  cropZoom: 0.895,
  focalY: 0.53,
  mobileFocalX: 0.28,
  desktopFocalX: 0.5,
  mobileBreakpoint: 760,
  autoPlay: true,
  respectReducedMotion: true,
  liveCanvas: false,
};

/**
 * Generates a 1024x1024 (4x4) procedural 3D oil impasto brush atlas.
 * R = paint height, G = normal X, B = normal Y, A = bristle opacity mask.
 */
function createImpastoBrushAtlas() {
  const size = 1024;
  const cols = 4;
  const rows = 4;
  const cell = size / cols;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  function hash1(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function noise1(x, seed) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash1(i + seed * 97.3) * (1 - u) + hash1(i + 1 + seed * 97.3) * u;
  }

  function fbm1(x, seed) {
    return (
      noise1(x, seed) * 0.55 +
      noise1(x * 2.13 + 7.1, seed + 13.7) * 0.3 +
      noise1(x * 4.37 + 19.4, seed + 31.1) * 0.15
    );
  }

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  const heightBuf = new Float32Array(cell * cell);
  const alphaBuf = new Float32Array(cell * cell);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const seed = row * 19.37 + col * 7.13 + 1.5;
      const bristleFreq = row === 1 ? 34 : row === 0 ? 26 : row === 2 ? 18 : 22;
      const bristleProfile = new Float32Array(cell);
      const startEdge = new Float32Array(cell);
      const endEdge = new Float32Array(cell);

      for (let py = 0; py < cell; py++) {
        const v = (py / (cell - 1)) * 2 - 1;
        const b1 = fbm1(v * bristleFreq * 0.5 + 10.0, seed);
        const b2 = fbm1(v * bristleFreq * 1.15 + 37.0, seed + 4.3);
        bristleProfile[py] = b1 * 0.6 + b2 * 0.4;

        const jStart = fbm1(v * 9.0 + 3.1, seed + 11.2);
        const jEnd = fbm1(v * 14.0 + 17.7, seed + 23.9);
        startEdge[py] = -0.86 + (jStart - 0.5) * (row === 2 ? 0.34 : 0.16);
        endEdge[py] = 0.84 + (jEnd - 0.5) * (row === 1 ? 0.4 : row === 2 ? 0.36 : 0.24);
      }

      for (let py = 0; py < cell; py++) {
        const v = (py / (cell - 1)) * 2 - 1;
        const bProf = bristleProfile[py];
        const sEdge = startEdge[py];
        const eEdge = endEdge[py];

        for (let px = 0; px < cell; px++) {
          const u = (px / (cell - 1)) * 2 - 1;
          let mask = 0;
          let h = 0;

          if (row === 0) {
            const sweep = (u * u - 0.35) * (0.18 + col * 0.065) + u * (col - 1.5) * 0.12;
            const width = 0.85 + (fbm1(u * 4.0 + 5.0, seed + 2.0) - 0.5) * 0.28;
            const across = (v - sweep) / width;
            const along = u + (across < 0 ? 0.18 : -0.16) * across;
            const bristle = fbm1(across * bristleFreq * 0.49 + u * (0.81 + col * 0.29) + 14.0, seed);
            const edgeNoise = (bristle - 0.5) * 0.15;
            const r = Math.hypot(along * (u > 0 ? 1.13 : 0.98), across * 1.14) + edgeNoise;
            const dryTail = smoothstep(0.17, 0.94, u) * (1.0 - bristle);
            const shoulder = 1.0 - smoothstep(0.66, 0.93, r);
            mask = shoulder * (1.0 - 0.62 * dryTail);

            // Thick paint collects on the loaded edge and breaks into bristles toward the tail.
            const bead = Math.exp(-Math.pow((r - 0.72) / 0.092, 2));
            const loadedEdge = smoothstep(-0.65, 0.55, across - u * 0.34);
            const grooves = smoothstep(0.22, 0.78, bristle) * (0.85 + 0.15 * loadedEdge);
            h = mask * (0.35 + grooves * 0.39 + bead * loadedEdge * 0.40);
          } else if (row === 1) {
            const taper =
              0.72 * (1.0 - 0.42 * smoothstep(-0.2, 0.95, u)) * (0.78 + 0.22 * smoothstep(-0.95, -0.3, u));
            const sideDist = taper - Math.abs(v);
            const startDist = u - sEdge;
            const endDist = eEdge - u;
            const env =
              smoothstep(-0.03, 0.12, sideDist) *
              smoothstep(-0.04, 0.15, startDist) *
              smoothstep(-0.08, 0.28, endDist);
            const streaks = smoothstep(0.16, 0.72, bProf + 0.18 * (1.0 - smoothstep(0.1, 0.9, u)));
            mask = smoothstep(0.14, 0.75, env * (0.45 + 0.75 * streaks));
            const ridge = Math.exp(-Math.pow(Math.abs(sideDist - 0.06) / 0.09, 2)) * 0.22;
            h = mask * (0.42 + bProf * 0.46 + ridge);
          } else if (row === 2) {
            const wobble = (fbm1(Math.atan2(v, u) * 2.5 + 8.0, seed + 5.7) - 0.5) * 0.26;
            const lobe = (fbm1(u * 5.0 - v * 3.0 + 11.0, seed + 17.3) - 0.5) * 0.22;
            const r = Math.hypot(u * 0.98, v * 1.18) + wobble + lobe;
            const body = 1.0 - smoothstep(0.56, 0.88, r);
            const bristleCut = (bProf - 0.45) * 0.36;
            mask = smoothstep(0.16, 0.76, body + bristleCut * smoothstep(0.35, 0.85, r));
            const mound = Math.max(0, 1.0 - r * r) * 0.35;
            const rim = Math.exp(-Math.pow((r - 0.62) / 0.12, 2)) * 0.3;
            h = mask * (0.48 + mound + rim + (bProf - 0.5) * 0.34);
          } else {
            // A broken palette-knife swipe for stones, leaves, and broad foreground marks.
            const skew = (col - 1.5) * 0.13;
            const taper = 0.79 - (0.39 + col * 0.065) * smoothstep(-0.21, 0.92, u);
            const across = v - skew * u;
            const side = taper - Math.abs(across) + (bProf - 0.5) * 0.19;
            const end = Math.min(u - sEdge - across * 0.26, eEdge - u + across * 0.39);
            const scrape = smoothstep(0.23, 0.93, u) * (1.0 - bProf);
            mask = smoothstep(-0.035, 0.12, Math.min(side, end)) * (1.0 - scrape * 0.74);
            const lip = Math.exp(-Math.pow((side - 0.083) / 0.105, 2)) * smoothstep(-0.22, 0.40, across);
            const striation = fbm1(across * 9.5 + u * 0.65 + 25.0, seed);
            h = mask * (0.37 + striation * 0.33 + lip * 0.44);
          }

          const idx = py * cell + px;
          heightBuf[idx] = Math.max(0, Math.min(1, h));
          alphaBuf[idx] = Math.max(0, Math.min(1, mask));
        }
      }

      const normalStrength = row === 0 ? 5.2 : row === 2 ? 5.8 : 4.6;
      const ox = col * cell;
      const oy = row * cell;

      for (let py = 0; py < cell; py++) {
        const ym = Math.max(0, py - 1);
        const yp = Math.min(cell - 1, py + 1);
        for (let px = 0; px < cell; px++) {
          const xm = Math.max(0, px - 1);
          const xp = Math.min(cell - 1, px + 1);

          const tl = heightBuf[ym * cell + xm];
          const t  = heightBuf[ym * cell + px];
          const tr = heightBuf[ym * cell + xp];
          const l  = heightBuf[py * cell + xm];
          const r  = heightBuf[py * cell + xp];
          const bl = heightBuf[yp * cell + xm];
          const b  = heightBuf[yp * cell + px];
          const br = heightBuf[yp * cell + xp];

          const dx = tr + 2 * r + br - (tl + 2 * l + bl);
          const dy = bl + 2 * b + br - (tl + 2 * t + tr);

          let nx = -dx * normalStrength;
          let ny = -dy * normalStrength;
          const invLen = 1.0 / Math.hypot(nx, ny, 1.0);
          nx *= invLen;
          ny *= invLen;

          const idx = py * cell + px;
          const out = ((oy + py) * size + (ox + px)) * 4;
          data[out]     = Math.round(heightBuf[idx] * 255);
          data[out + 1] = Math.round((nx * 0.5 + 0.5) * 255);
          data[out + 2] = Math.round((ny * 0.5 + 0.5) * 255);
          data[out + 3] = Math.round(alphaBuf[idx] * 255);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeDefaultTerrainCanvas() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 4, 4);
  return c;
}

const terrainMotionGLSL = `
  uniform vec2 crop;
  uniform vec2 cropCenter;
  uniform float cropZoom;
  uniform float aspect;
  uniform vec2 cursor;
  uniform vec2 stroke;
  uniform float pressure;
  uniform float time;
  uniform float hasTerrainMap;
  uniform float mouseStrength;

  vec2 sourceAt(vec2 point) {
    return cropCenter + (point - 0.5) * crop * cropZoom;
  }

  float materialFalloff(float here, float underCursor, float dist, float radius) {
    return here * mix(0.24, 1.0, underCursor) * (1.0 - smoothstep(0.015, radius, dist));
  }

  vec4 computeDisplacement(vec2 scr, sampler2D tMap) {
    vec2 scale = vec2(aspect, 1.0);
    vec2 src = sourceAt(scr);
    vec2 offset = (scr - cursor) * scale;

    vec2 trail = stroke * 0.82;
    float trailLen2 = max(dot(trail, trail), 0.0001);
    float behind = clamp(dot(-offset, trail) / trailLen2, 0.0, 1.0);
    float dist = length(offset + trail * behind) + behind * 0.028;
    vec2 sweep = clamp(stroke * 1.28 + offset * 0.14, vec2(-0.092), vec2(0.092));

    if (hasTerrainMap < 0.5) {
      // Universal painterly fluid/swirl distortion for any image or video without a terrain map
      float falloff = 1.0 - smoothstep(0.01, 0.36, dist);
      float ripple = 0.85 + 0.15 * sin(src.x * 42.0 + src.y * 34.0 + time * 1.2);
      vec2 curl = vec2(-offset.y, offset.x) * (stroke.x * 1.35 - stroke.y * 1.05);
      vec2 disp = (sweep * 0.58 + curl * 0.42) * falloff * ripple * pressure * mouseStrength / scale;
      float tilt = (sweep.x * 3.4 - sweep.y * 1.4) * falloff * pressure * mouseStrength;
      return vec4(disp, 0.0, tilt);
    }

    vec3 terrain = texture2D(tMap, src).rgb;
    vec3 touched = texture2D(tMap, sourceAt(cursor)).rgb;

    float trunk = smoothstep(0.09, 0.74, min(terrain.r, min(terrain.g, terrain.b)));
    float grass = materialFalloff(terrain.r * (1.0 - trunk), touched.r, dist, 0.31);
    float trees = materialFalloff(terrain.g * (1.0 - trunk), touched.g, dist, 0.28);
    float ridge = materialFalloff(terrain.b * (1.0 - trunk), touched.b, dist, 0.38);
    float sky = (1.0 - max(terrain.r, max(terrain.g, terrain.b)))
      * (1.0 - smoothstep(0.0, 0.46, dist));

    float tufts = 0.84 + 0.16 * sin(src.x * 96.0 + src.y * 28.0 + time * 1.1);
    float rooted = 1.0 - smoothstep(0.88, 1.0, src.y) * 0.76;
    vec2 bend = vec2(sweep.x * 1.24, sweep.y * 0.46 + abs(sweep.x) * 0.34) * grass * tufts * rooted;

    float branches = 0.76 + 0.24 * sin(src.x * 48.0 - src.y * 34.0 + time * 0.8);
    vec2 sway = (vec2(sweep.x * 0.56, sweep.y * 0.26)
      + vec2(-offset.y, offset.x) * sweep.x * 0.58) * trees * branches;

    float alongRidge = dot(sweep, vec2(0.94, -0.34));
    vec2 moveRidge = vec2(0.94, -0.34) * clamp(alongRidge, -0.024, 0.024) * ridge * 0.06;

    vec2 curl = vec2(-offset.y, offset.x) * (stroke.x * 0.65 - stroke.y * 0.45);
    vec2 drift = (sweep * 0.15 + curl * 0.28) * sky;

    vec2 disp = (bend + sway + moveRidge + drift) * (1.0 - trunk) * pressure * mouseStrength / scale;
    float bendTilt = (sweep.x * grass * rooted * 5.2 + sweep.x * trees * 2.2) * pressure * mouseStrength;
    return vec4(disp, grass, bendTilt);
  }
`;

const fullscreenVS = `
  attribute vec2 position;
  varying vec2 screen;
  void main() {
    screen = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const warpFS = `
  precision highp float;
  uniform sampler2D previousFrame;
  uniform sampler2D currentFrame;
  uniform sampler2D terrainMap;
  uniform float dissolve;
  varying vec2 screen;
  ${terrainMotionGLSL}

  void main() {
    vec4 disp = computeDisplacement(screen, terrainMap);
    vec2 uv = sourceAt(screen - disp.xy);
    vec3 frame = mix(texture2D(previousFrame, uv).rgb, texture2D(currentFrame, uv).rgb, dissolve);
    gl_FragColor = vec4(frame, 1.0);
  }
`;

const tensorFS = `
  precision highp float;
  uniform sampler2D warpedFrame;
  uniform vec2 texel;
  varying vec2 screen;

  vec3 sampleWarped(vec2 uv) {
    return texture2D(warpedFrame, vec2(uv.x, 1.0 - uv.y)).rgb;
  }

  void main() {
    vec2 uv = screen;
    vec3 tl = sampleWarped(uv + vec2(-texel.x, -texel.y));
    vec3 t  = sampleWarped(uv + vec2(0.0,      -texel.y));
    vec3 tr = sampleWarped(uv + vec2( texel.x, -texel.y));
    vec3 l  = sampleWarped(uv + vec2(-texel.x,  0.0));
    vec3 r  = sampleWarped(uv + vec2( texel.x,  0.0));
    vec3 bl = sampleWarped(uv + vec2(-texel.x,  texel.y));
    vec3 b  = sampleWarped(uv + vec2(0.0,       texel.y));
    vec3 br = sampleWarped(uv + vec2( texel.x,  texel.y));

    vec3 gx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl);
    vec3 gy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr);

    float Jxx = dot(gx, gx);
    float Jyy = dot(gy, gy);
    float Jxy = dot(gx, gy);
    float energy = sqrt(Jxx + Jyy);

    float gain = 1.85;
    gl_FragColor = vec4(
      clamp(Jxx * gain, 0.0, 1.0),
      clamp(Jyy * gain, 0.0, 1.0),
      clamp(Jxy * gain * 0.5 + 0.5, 0.0, 1.0),
      clamp(energy * 0.85, 0.0, 1.0)
    );
  }
`;

const blurTensorFS = `
  precision highp float;
  uniform sampler2D inputTex;
  uniform vec2 direction;
  varying vec2 screen;

  void main() {
    vec2 uv = vec2(screen.x, 1.0 - screen.y);
    vec4 sum = vec4(0.0);
    sum += texture2D(inputTex, uv - direction * 4.0) * 0.055;
    sum += texture2D(inputTex, uv - direction * 3.0) * 0.088;
    sum += texture2D(inputTex, uv - direction * 2.0) * 0.122;
    sum += texture2D(inputTex, uv - direction * 1.0) * 0.151;
    sum += texture2D(inputTex, uv)                   * 0.168;
    sum += texture2D(inputTex, uv + direction * 1.0) * 0.151;
    sum += texture2D(inputTex, uv + direction * 2.0) * 0.122;
    sum += texture2D(inputTex, uv + direction * 3.0) * 0.088;
    sum += texture2D(inputTex, uv + direction * 4.0) * 0.055;
    gl_FragColor = sum;
  }
`;

const pigmentGLSL = `
  float luminance(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  vec3 oilPigment(vec3 c, float saturation) {
    float luma = luminance(c);
    // Lift the dark midtones without washing out the deepest shadows.
    float lift = smoothstep(0.035, 0.22, luma) * (1.0 - smoothstep(0.28, 0.65, luma));
    float warmLight = smoothstep(0.015, 0.18, c.r - c.b);
    float blue = smoothstep(0.040, 0.22, c.b - c.r);
    float olive = smoothstep(-0.055, 0.025, c.g - c.b) * lift;
    float violet = smoothstep(0.018, 0.11, min(c.r, c.b) - c.g);
    return clamp(mix(vec3(luma), c, saturation)
      + lift * vec3(0.048, 0.050, 0.028)
      + blue * vec3(0.018, 0.006, 0.017)
      + olive * vec3(0.036, 0.043, -0.003)
      + warmLight * vec3(0.098, 0.058, -0.030)
      + violet * vec3(0.083, 0.005, 0.102), 0.0, 1.0);
  }
`;

const underpaintFS = `
  precision highp float;
  uniform sampler2D warpedFrame;
  uniform sampler2D tensorMap;
  uniform vec2 viewport;
  uniform float vibrancy;
  varying vec2 screen;
  ${pigmentGLSL}

  vec3 sampleFBO(sampler2D tex, vec2 p) {
    return texture2D(tex, vec2(p.x, 1.0 - p.y)).rgb;
  }

  void main() {
    vec4 t = texture2D(tensorMap, vec2(screen.x, 1.0 - screen.y));
    float Jxx = t.r;
    float Jyy = t.g;
    float Jxy = t.b * 2.0 - 1.0;
    float angle = 0.5 * atan(2.0 * Jxy, Jxx - Jyy + 0.00001) + 1.5707963;
    vec2 dir = vec2(cos(angle), sin(angle)) * (mix(6.0, 2.2, smoothstep(0.05, 0.35, t.a)) / viewport);

    // Avoid carrying a pale cloud or a bright flower into a darker neighbor.
    vec3 center = sampleFBO(warpedFrame, screen);
    vec3 nearA = sampleFBO(warpedFrame, screen + dir);
    vec3 nearB = sampleFBO(warpedFrame, screen - dir);
    vec3 farA = sampleFBO(warpedFrame, screen + dir * 2.0);
    vec3 farB = sampleFBO(warpedFrame, screen - dir * 2.0);
    vec4 weights = vec4(0.24, 0.24, 0.13, 0.13) * (1.0 - smoothstep(0.045, 0.19,
      vec4(distance(center, nearA), distance(center, nearB),
           distance(center, farA), distance(center, farB))));
    vec3 c = center * (1.0 - dot(weights, vec4(1.0)))
      + nearA * weights.x + nearB * weights.y + farA * weights.z + farB * weights.w;
    gl_FragColor = vec4(oilPigment(c, vibrancy), 1.0);
  }
`;

const brushVS = `
  precision highp float;

  attribute vec4 aAnchor;
  attribute vec4 aLocal;

  uniform sampler2D warpedFrame;
  uniform sampler2D tensorMap;
  uniform sampler2D terrainMap;
  uniform vec2 viewport;
  uniform float brushScale;
  uniform float reliefScale;
  uniform float vibrancy;
  uniform float flowStrength;
  uniform float curvatureScale;
  ${terrainMotionGLSL}
  ${pigmentGLSL}

  varying vec2 vAtlasUv;
  varying vec2 vLocal;
  varying vec3 vColorStart;
  varying vec3 vColorMid;
  varying vec3 vColorEnd;
  varying float vAngle;
  varying float vRelief;
  varying float vAlphaScale;
  varying float vSeed;

  vec2 fboUv(vec2 p) {
    return vec2(clamp(p.x, 0.002, 0.998), clamp(1.0 - p.y, 0.002, 0.998));
  }

  vec4 readTensor(vec2 p) {
    return texture2D(tensorMap, fboUv(p));
  }

  vec3 extractFlow(vec4 t) {
    float Jxx = t.r;
    float Jyy = t.g;
    float Jxy = t.b * 2.0 - 1.0;
    float diff = Jxx - Jyy;
    float disc = sqrt(diff * diff + 4.0 * Jxy * Jxy);
    float angle = 0.5 * atan(2.0 * Jxy, diff + 0.00001) + 1.5707963;
    float coh = disc / max(Jxx + Jyy + 0.004, 0.004);
    return vec3(cos(angle), sin(angle), clamp(coh, 0.0, 1.0));
  }

  vec3 enhanceOilPigment(vec3 c, vec3 tint) {
    return clamp(oilPigment(c, vibrancy) + tint, 0.0, 1.0);
  }

  void main() {
    vec2 baseAnchor = aAnchor.xy;
    float layer = aAnchor.z;
    float seed = aAnchor.w;
    float seed2 = aLocal.w;

    vec4 disp = computeDisplacement(baseAnchor, terrainMap);
    vec2 anchor = baseAnchor + disp.xy;

    vec2 srcUv = sourceAt(baseAnchor);
    vec3 terrain = hasTerrainMap > 0.5 ? texture2D(terrainMap, srcUv).rgb : vec3(0.0);
    float trunk = hasTerrainMap > 0.5
      ? smoothstep(0.09, 0.74, min(terrain.r, min(terrain.g, terrain.b)))
      : 0.0;
    float grass = terrain.r * (1.0 - trunk);
    float trees = terrain.g * (1.0 - trunk);
    float ridge = terrain.b * (1.0 - trunk);
    float sky = hasTerrainMap > 0.5 ? (1.0 - max(terrain.r, max(terrain.g, terrain.b))) : 0.0;

    vec4 tensor = readTensor(anchor);
    vec3 flow = extractFlow(tensor);
    float coh = flow.z;
    float detail = tensor.a;
    vec3 cMid = texture2D(warpedFrame, fboUv(anchor)).rgb;
    float luma = luminance(cMid);
    float cloud = sky * smoothstep(0.22, 0.68, luma);
    float purple = smoothstep(0.021, 0.085, min(cMid.r, cMid.b) - cMid.g) * (1.0 - sky);
    float contour = smoothstep(0.12, 0.44, detail);
    float warmMark = smoothstep(0.02, 0.18, cMid.r - cMid.b);
    float knife = smoothstep(0.33, 0.78, grass) * (1.0 - purple) * (1.0 - smoothstep(0.45, 0.82, seed2));

    float regAngle;
    if (hasTerrainMap > 0.5) {
      // The sky uses a slowly varying field in source space, stable across frames and crops.
      float skyAngle = -0.36 + 0.42 * sin(srcUv.x * 6.5 + srcUv.y * 8.0)
        + 0.24 * sin(srcUv.x * 16.0 - srcUv.y * 13.0) + (seed - 0.5) * 0.48;
      float ridgeAngle = -0.08 + (seed - 0.5) * 0.28;
      float treeAngle = 0.45 + (seed - 0.5) * 1.45;
      float grassAngle = -1.12 + (seed - 0.5) * 0.66 + knife * (0.29 + 0.19 * sin(srcUv.x * 22.0)) + disp.w;
      float trunkAngle = 1.48 + (seed - 0.5) * 0.18;
      regAngle = skyAngle * sky + ridgeAngle * ridge + treeAngle * trees + grassAngle * grass;
      regAngle = mix(regAngle, trunkAngle, trunk);
    } else {
      regAngle = -0.28 + (seed - 0.5) * 0.65 + disp.w * 0.4;
    }

    vec2 regDir = vec2(cos(regAngle), sin(regAngle));
    vec2 tangent = flow.xy;
    if (dot(tangent, regDir) < 0.0) tangent = -tangent;

    float flowTrust = smoothstep(0.05, 0.46, coh) * smoothstep(0.014, 0.14, detail);
    flowTrust *= mix(0.90, 0.58, trees) * mix(1.0, 0.72, sky);
    flowTrust = clamp(flowTrust * flowStrength, 0.0, 0.96);
    vec2 dir = normalize(mix(regDir, tangent, flowTrust));

    float ca = cos(disp.w * 0.35);
    float sa = sin(disp.w * 0.35);
    dir = vec2(dir.x * ca - dir.y * sa, dir.x * sa + dir.y * ca);
    vec2 perp = vec2(-dir.y, dir.x);

    float minDim = min(viewport.x, viewport.y);
    float unit = max(minDim / 720.0, 0.55) * brushScale;

    float len;
    float wid;
    float brushRow = 0.0;
    float relief = 1.0;
    float alphaScale = 0.96;

    if (layer < 0.25) {
      len = mix(78.0, 128.0, seed) * unit;
      wid = mix(30.0, 48.0, seed2) * unit;
      len *= mix(1.0, 1.56, sky) * mix(1.0, 0.73, max(trees, contour * (1.0 - sky)));
      wid *= mix(1.0, 1.60, sky) * (1.0 - 0.26 * contour * (1.0 - sky));
      brushRow = trees > 0.45 ? 2.0 : (grass > 0.50 ? 3.0 : 0.0);
      relief = (0.99 + 0.55 * sky + cloud * 0.18 + 0.26 * knife - 0.30 * ridge) * reliefScale;
      alphaScale = 0.81 + 0.15 * sky;
    } else if (layer < 0.75) {
      len = mix(36.0, 62.0, seed) * unit;
      wid = mix(14.0, 24.0, seed2) * unit;
      len *= mix(1.0, 1.46, sky) * mix(1.0, 0.53, max(max(trees, trunk), purple));
      wid *= mix(1.0, 1.38, sky) * (1.0 - 0.23 * trunk + 0.33 * knife);
      wid *= mix(1.04, 0.68, contour * (1.0 - sky));
      brushRow = max(trees, purple) > 0.36 ? 2.0 : (knife > 0.48 ? 3.0 : (grass > 0.42 ? 1.0 : 0.0));
      relief = (0.98 + 0.35 * sky + 0.35 * knife + 0.22 * trees - 0.26 * ridge) * reliefScale;
      // Keep the dry blue sky and flat bright patches from turning into a carpet of identical dabs.
      float skyMarks = smoothstep(0.12, 0.80, seed) * (0.36 + 0.31 * cloud + 0.32 * contour);
      alphaScale = mix(0.92, skyMarks, sky);
      alphaScale *= 1.0 - contour * (0.17 + 0.25 * purple) * (1.0 - sky);
    } else {
      float detailGate = smoothstep(0.032, 0.135, detail + grass * 0.08 + trees * 0.09 + trunk * 0.12);
      float active = detailGate * (1.0 - sky * 0.94);
      float dab = max(trees, purple);

      len = mix(13.0, 26.0, seed) * unit * active;
      wid = mix(5.4, 11.0, seed2) * unit * active;
      len *= mix(1.0, 1.28, grass) * mix(1.0, 0.54, dab);
      wid *= mix(1.0, 0.67, grass * (1.0 - dab)) * mix(1.0, 1.19, dab);
      brushRow = dab > 0.36 ? 2.0 : (grass > 0.42 ? 1.0 : 3.0);
      relief = (1.20 + 0.24 * warmMark + 0.28 * purple - 0.34 * ridge) * reliefScale;
      alphaScale = 0.90 * smoothstep(0.08, 0.35, active);
    }

    vec2 stepUv = dir * (len * 0.42) / viewport;
    vec3 flowFwd = extractFlow(readTensor(anchor + stepUv));
    vec3 flowBack = extractFlow(readTensor(anchor - stepUv));
    vec2 dFwd = dot(flowFwd.xy, dir) < 0.0 ? -flowFwd.xy : flowFwd.xy;
    vec2 dBack = dot(flowBack.xy, dir) < 0.0 ? -flowBack.xy : flowBack.xy;
    float curve = clamp((dot(dFwd, perp) - dot(dBack, perp)) * 0.55, -0.38, 0.38) * flowTrust;
    float sweep = sky * (0.17 * sin(srcUv.x * 8.0 + srcUv.y * 12.0) + (seed2 - 0.5) * 0.34);
    curve = (curve + sweep + (seed2 - 0.5) * 0.16 * (1.0 - flowTrust * 0.5)) * curvatureScale;

    float s = aLocal.x;
    float t = aLocal.y;
    float arcOffset = (s * s - 0.35) * curve * len * 0.36;
    vec2 pixelOffset = dir * (s * len * 0.5) + perp * (t * wid * 0.5 + arcOffset);

    vec2 finalScreen = anchor + pixelOffset / viewport;
    gl_Position = vec4(finalScreen.x * 2.0 - 1.0, 1.0 - finalScreen.y * 2.0, 0.0, 1.0);

    vec3 cBack = texture2D(warpedFrame, fboUv(anchor - stepUv * 0.85)).rgb;
    vec3 cFwd = texture2D(warpedFrame, fboUv(anchor + stepUv * 0.85)).rgb;

    cBack = mix(cBack, cMid, smoothstep(0.075, 0.23, distance(cBack, cMid)));
    cFwd  = mix(cFwd,  cMid, smoothstep(0.075, 0.23, distance(cFwd, cMid)));

    // Keep temperature consistent along a stroke. Neighboring strokes can mix warmer and cooler pigment.
    float variation = 0.29 + 0.71 * max(max(sky, grass), max(trees, purple));
    float tinge = (seed - 0.5) * variation;
    vec3 temperature = mix(vec3(0.125, 0.044, -0.052), vec3(0.135, 0.071, -0.024), warmMark);
    vec3 tint = tinge * temperature + (seed2 - 0.5) * variation * vec3(0.127, 0.110, 0.096);
    vec3 drag = (0.35 + 0.65 * max(sky, grass)) * mix(vec3(0.030, 0.021, 0.044),
      vec3(0.077, 0.052, 0.016), warmMark);

    vColorMid   = enhanceOilPigment(cMid, tint);
    vColorStart = enhanceOilPigment(cBack, tint + (seed2 - 0.16) * drag);
    vColorEnd   = enhanceOilPigment(cFwd, tint - (0.70 - seed2 * 0.47) * drag);

    float flipS = seed < 0.5 ? -s : s;
    float col = aLocal.z;
    vAtlasUv = (vec2(col, brushRow) + vec2(0.5 + flipS * 0.46, 0.5 + t * 0.46)) / 4.0;
    vLocal = vec2(s, t);
    vAngle = atan(dir.y, dir.x) + s * curve * 0.45;
    vRelief = relief;
    vAlphaScale = alphaScale;
    vSeed = seed;
  }
`;

const brushFS = `
  precision highp float;

  uniform sampler2D brushAtlas;
  uniform float specularStrength;

  varying vec2 vAtlasUv;
  varying vec2 vLocal;
  varying vec3 vColorStart;
  varying vec3 vColorMid;
  varying vec3 vColorEnd;
  varying float vAngle;
  varying float vRelief;
  varying float vAlphaScale;
  varying float vSeed;

  void main() {
    vec4 atlas = texture2D(brushAtlas, vAtlasUv);
    float mask = atlas.a * vAlphaScale;
    if (mask < 0.03) discard;

    float height = atlas.r;
    vec2 tn = (atlas.gb * 2.0 - 1.0) * vRelief;
    if (vSeed < 0.5) tn.x = -tn.x;

    float ca = cos(vAngle);
    float sa = sin(vAngle);
    vec3 N = normalize(vec3(
      tn.x * ca - tn.y * sa,
      tn.x * sa + tn.y * ca,
      1.0
    ));

    vec3 Lkey  = normalize(vec3(0.60, -0.58, 0.55));
    vec3 Lfill = normalize(vec3(-0.55, -0.45, 0.70));
    vec3 Hkey  = normalize(Lkey + vec3(0.0, 0.0, 1.0));

    float diffKey = dot(N, Lkey);
    float diffFill = dot(N, Lfill);

    vec3 pigment = vLocal.x < 0.0
      ? mix(vColorStart, vColorMid, vLocal.x + 1.0)
      : mix(vColorMid, vColorEnd, vLocal.x);

    float groove = height - 0.45;
    // Simulate exposed pigment on the bristle ridges and cooler paint in the grooves.
    pigment += groove * (vec3(0.084, 0.070, 0.048) + pigment * 0.27);
    float lightSlope = diffKey - Lkey.z;
    float shade = 1.0 + max(lightSlope, 0.0) * 0.48 + min(lightSlope, 0.0) * 0.33
      + (diffFill - Lfill.z) * 0.09;
    vec3 color = pigment * clamp(shade, 0.69, 1.36);

    float litRidge = smoothstep(Lkey.z + 0.035, 0.96, diffKey) * smoothstep(0.38, 0.73, height);
    color += mix(vec3(0.074, 0.064, 0.054), pigment * 0.34, 0.54) * litRidge;

    float spec = pow(max(dot(N, Hkey), 0.0), 24.0) * smoothstep(0.47, 0.96, height)
      * mix(0.29, 0.56, smoothstep(0.19, 0.76, dot(pigment, vec3(0.299, 0.587, 0.114))))
      * specularStrength;
    vec3 specTint = mix(vec3(1.0, 0.95, 0.86), pigment + vec3(0.35), 0.44);
    color += specTint * spec;

    float edgeBand = smoothstep(0.14, 0.46, atlas.a) * (1.0 - smoothstep(0.58, 0.91, atlas.a));
    float rimShadow = (1.0 - smoothstep(-0.06, 0.40, diffKey)) * edgeBand * 0.15;
    color *= vec3(1.0) - rimShadow * vec3(1.0, 0.91, 0.78);

    color = color - max(color - 0.84, 0.0) * 0.28;

    float coverage = smoothstep(0.08, 0.73, atlas.a);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), coverage * vAlphaScale);
  }
`;

const finishFS = `
  precision highp float;
  uniform sampler2D paintedFrame;
  uniform sampler2D warpedFrame;
  uniform vec2 viewport;
  uniform float canvasWeave;
  uniform float vibrancy;
  varying vec2 screen;
  ${pigmentGLSL}

  void main() {
    vec2 uv = vec2(screen.x, 1.0 - screen.y);
    vec3 col = texture2D(paintedFrame, uv).rgb;
    vec3 source = texture2D(warpedFrame, uv).rgb;
    // A light glaze restores small, strongly colored accents after the broad strokes.
    float violet = smoothstep(0.018, 0.091, min(source.r, source.b) - source.g);
    float gold = smoothstep(0.06, 0.24, source.r - source.b);
    float accent = max(violet * 0.63, gold * 0.29) * smoothstep(0.11, 0.33, luminance(source));
    col = mix(col, oilPigment(source, vibrancy), accent);
    float paintedLuma = luminance(col);
    float contrast = (paintedLuma - 0.29) * (1.0 - smoothstep(0.66, 1.0, paintedLuma));
    col += contrast * 0.12;
    vec2 px = screen * viewport;

    float weft = sin(px.x * 1.45) * 0.5 + 0.5;
    float warp = sin(px.y * 1.45 + 0.7) * 0.5 + 0.5;
    float weave = ((weft * 0.55 + warp * 0.45) - 0.5) * 0.015;
    float grain = (fract(sin(dot(floor(px * 0.75), vec2(127.1, 311.7))) * 43758.5453) - 0.5) * 0.008;

    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    float weaveStrength = mix(1.0, 0.45, smoothstep(0.45, 0.88, luma)) * canvasWeave;

    gl_FragColor = vec4(clamp(col + (weave + grain) * weaveStrength, 0.0, 1.0), 1.0);
  }
`;

function buildBrushGeometry() {
  let s = 0x51a7c3d9;
  function rand() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const layers = [
    { cols: 28, rows: 16, layerNorm: 0.0 },
    { cols: 50, rows: 29, layerNorm: 0.5 },
    { cols: 82, rows: 46, layerNorm: 1.0 },
  ];

  const strokes = [];
  const layerOffsets = [];

  for (const cfg of layers) {
    const startIndex = strokes.length;
    const list = [];
    for (let r = 0; r < cfg.rows; r++) {
      for (let c = 0; c < cfg.cols; c++) {
        // Stagger neighboring rows and vary the spacing without leaving empty bands.
        const stagger = (r % 2 - 0.5) * 0.34;
        list.push({
          u: (c + 0.5 + stagger + (rand() - 0.5) * 0.94) / cfg.cols,
          v: (r + 0.5 + (rand() - 0.5) * 1.16) / cfg.rows,
          layerNorm: cfg.layerNorm,
          seed: rand(),
          seed2: rand(),
          col: Math.floor(rand() * 4),
        });
      }
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    for (let i = 0; i < list.length; i++) strokes.push(list[i]);
    layerOffsets.push({ start: startIndex, count: list.length });
  }

  const totalStrokes = strokes.length;
  const vertices = new Float32Array(totalStrokes * 6 * 8);
  const indices = new Uint16Array(totalStrokes * 12);
  const localCoords = [
    [-1, -1], [-1, 1],
    [ 0, -1], [ 0, 1],
    [ 1, -1], [ 1, 1],
  ];

  let vPtr = 0;
  let iPtr = 0;
  for (let i = 0; i < totalStrokes; i++) {
    const st = strokes[i];
    const baseV = i * 6;
    for (let k = 0; k < 6; k++) {
      vertices[vPtr++] = st.u;
      vertices[vPtr++] = st.v;
      vertices[vPtr++] = st.layerNorm;
      vertices[vPtr++] = st.seed;
      vertices[vPtr++] = localCoords[k][0];
      vertices[vPtr++] = localCoords[k][1];
      vertices[vPtr++] = st.col;
      vertices[vPtr++] = st.seed2;
    }
    indices[iPtr++] = baseV + 0; indices[iPtr++] = baseV + 1; indices[iPtr++] = baseV + 2;
    indices[iPtr++] = baseV + 2; indices[iPtr++] = baseV + 1; indices[iPtr++] = baseV + 3;
    indices[iPtr++] = baseV + 2; indices[iPtr++] = baseV + 3; indices[iPtr++] = baseV + 4;
    indices[iPtr++] = baseV + 4; indices[iPtr++] = baseV + 3; indices[iPtr++] = baseV + 5;
  }

  return {
    vertices,
    indices,
    baseCount: layerOffsets[0].count + layerOffsets[1].count,
    detailCount: layerOffsets[2].count,
    totalStrokes,
  };
}

/**
 * Create a real-time interactive WebGL oil painting instance.
 * @param {object} userOptions
 */
function create(userOptions = {}) {
  const presetOpts = userOptions.preset && PRESETS[userOptions.preset]
    ? PRESETS[userOptions.preset]
    : PRESETS.impasto;
  const opts = { ...DEFAULT_OPTIONS, ...presetOpts, ...userOptions };

  const canvas = opts.canvas;
  if (!canvas || !(canvas instanceof HTMLCanvasElement)) {
    throw new Error('ImpastoGL.create: `canvas` must be an HTMLCanvasElement.');
  }

  const container = opts.container || canvas.parentElement || canvas;
  const interactionTarget = opts.interactionTarget || container;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    if (typeof opts.onFallback === 'function') opts.onFallback('webgl-unavailable');
    return null;
  }

  const maxVtf = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS);
  if (!maxVtf || maxVtf < 3) {
    if (typeof opts.onFallback === 'function') opts.onFallback('vtf-unavailable');
    return null;
  }

  gl.disable(gl.DITHER);
  gl.disable(gl.DEPTH_TEST);

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }

  function link(vsSrc, fsSrc, attribs, uniformNames) {
    const prog = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    attribs.forEach((name, idx) => gl.bindAttribLocation(prog, idx, name));
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    const u = {};
    for (const name of uniformNames) u[name] = gl.getUniformLocation(prog, name);
    return { prog, u };
  }

  let warpProg, tensorProg, blurProg, underpaintProg, brushProg, finishProg;
  try {
    warpProg = link(fullscreenVS, warpFS, ['position'], [
      'previousFrame', 'currentFrame', 'terrainMap', 'dissolve',
      'crop', 'cropCenter', 'cropZoom', 'aspect', 'cursor', 'stroke', 'pressure',
      'time', 'hasTerrainMap', 'mouseStrength',
    ]);
    tensorProg = link(fullscreenVS, tensorFS, ['position'], ['warpedFrame', 'texel']);
    blurProg = link(fullscreenVS, blurTensorFS, ['position'], ['inputTex', 'direction']);
    underpaintProg = link(fullscreenVS, underpaintFS, ['position'], [
      'warpedFrame', 'tensorMap', 'viewport', 'vibrancy',
    ]);
    brushProg = link(brushVS, brushFS, ['aAnchor', 'aLocal'], [
      'warpedFrame', 'tensorMap', 'terrainMap', 'brushAtlas', 'viewport',
      'brushScale', 'reliefScale', 'vibrancy', 'flowStrength', 'curvatureScale',
      'specularStrength', 'crop', 'cropCenter', 'cropZoom', 'aspect', 'cursor',
      'stroke', 'pressure', 'time', 'hasTerrainMap', 'mouseStrength',
    ]);
    finishProg = link(fullscreenVS, finishFS, ['position'], [
      'paintedFrame', 'warpedFrame', 'viewport', 'canvasWeave', 'vibrancy',
    ]);
  } catch (err) {
    if (typeof opts.onFallback === 'function') opts.onFallback('shader-error', err);
    return null;
  }

  const quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const geom = buildBrushGeometry();
  const brushVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, brushVBO);
  gl.bufferData(gl.ARRAY_BUFFER, geom.vertices, gl.STATIC_DRAW);

  const brushIBO = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, brushIBO);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

  function createTexture(unit, mipmap = false) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function createTarget(unit, width, height) {
    const tex = createTexture(unit, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, width, height, unit };
  }

  function resizeTarget(target, width, height) {
    if (target.width === width && target.height === height) return;
    target.width = width;
    target.height = height;
    gl.activeTexture(gl.TEXTURE0 + target.unit);
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  const videoTextures = [createTexture(0), createTexture(1)];
  const terrainTex = createTexture(2);
  let hasTerrain = Boolean(opts.terrainMap);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE,
    opts.terrainMap || makeDefaultTerrainCanvas()
  );

  const atlasTex = createTexture(3, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createImpastoBrushAtlas());
  gl.generateMipmap(gl.TEXTURE_2D);

  const warpedTarget = createTarget(4, 768, 432);
  const tensorA = createTarget(5, 256, 144);
  const tensorB = createTarget(6, 256, 144);
  const paintTarget = createTarget(7, 960, 540);

  let current = 0;
  let frames = 0;
  let sourceAspect = 16 / 9;
  let sourceEl = null;
  let isVideoSource = false;
  let destroyed = false;
  let readyFired = false;

  const pointer = { x: 0.5, y: 0.5, dx: 0, dy: 0, active: false, until: 0 };
  const brush = { x: 0.5, y: 0.5, dx: 0, dy: 0, pressure: 0 };

  let visible = true;
  let wantsPlayback = opts.autoPlay && !(opts.respectReducedMotion && reducedMotion.matches);
  let scheduled = 0;
  let lastDraw;
  let lastMediaTime;
  let lastCapture;
  let transitionStart;
  let transitionDuration = 1000 / (24 * Math.max(0.05, opts.playbackRate));
  let detailFraction = 1.0;
  let smoothFrameMs = 16.0;
  let activeStrokes = geom.totalStrokes;
  let videoFrameCallbackId = null;

  function isMotionReduced() {
    return opts.respectReducedMotion && reducedMotion.matches;
  }

  function uploadSourceTexture(el) {
    if (!el || destroyed) return false;
    const w = el.videoWidth || el.naturalWidth || el.width;
    const h = el.videoHeight || el.naturalHeight || el.height;
    if (!w || !h) return false;

    current = 1 - current;
    gl.activeTexture(gl.TEXTURE0 + current);
    gl.bindTexture(gl.TEXTURE_2D, videoTextures[current]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, el);
    sourceAspect = w / h;
    frames += 1;
    return true;
  }

  function drawFullscreen() {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function setMotionUniforms(u, cropX, cropY, posX, viewAspect, timeSec) {
    gl.uniform2f(u.crop, cropX, cropY);
    gl.uniform2f(u.cropCenter, cropX * 0.5 + (1 - cropX) * posX, cropY * 0.5 + (1 - cropY) * opts.focalY);
    gl.uniform1f(u.cropZoom, opts.cropZoom);
    gl.uniform1f(u.aspect, viewAspect);
    gl.uniform2f(u.cursor, brush.x, brush.y);
    gl.uniform2f(u.stroke, brush.dx, brush.dy);
    gl.uniform1f(u.pressure, brush.pressure);
    gl.uniform1f(u.time, timeSec);
    gl.uniform1f(u.hasTerrainMap, hasTerrain ? 1.0 : 0.0);
    gl.uniform1f(u.mouseStrength, opts.mouseStrength);
  }

  function renderFrame(blend, nowMs) {
    const cssW = container.clientWidth || canvas.clientWidth;
    const cssH = container.clientHeight || canvas.clientHeight;
    if (!cssW || !cssH || !canvas.width || !canvas.height) return;

    const viewAspect = cssW / cssH;
    const cropX = Math.min(1, viewAspect / sourceAspect);
    const cropY = Math.min(1, sourceAspect / viewAspect);
    const posX = cssW < opts.mobileBreakpoint ? opts.mobileFocalX : opts.desktopFocalX;
    const timeSec = nowMs * 0.001;

    const warpW = Math.min(896, Math.max(384, Math.round(canvas.width * 0.72)));
    const warpH = Math.min(504, Math.max(216, Math.round(canvas.height * 0.72)));
    resizeTarget(warpedTarget, warpW, warpH);
    resizeTarget(paintTarget, canvas.width, canvas.height);

    const prevUnit = frames > 1 ? 1 - current : current;

    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, terrainTex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, atlasTex);

    // Pass 1: Warp
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, warpedTarget.fb);
    gl.viewport(0, 0, warpedTarget.width, warpedTarget.height);
    gl.useProgram(warpProg.prog);
    gl.uniform1i(warpProg.u.previousFrame, prevUnit);
    gl.uniform1i(warpProg.u.currentFrame, current);
    gl.uniform1i(warpProg.u.terrainMap, 2);
    gl.uniform1f(warpProg.u.dissolve, blend);
    setMotionUniforms(warpProg.u, cropX, cropY, posX, viewAspect, timeSec);
    drawFullscreen();

    // Pass 2: Structure Tensor
    gl.bindFramebuffer(gl.FRAMEBUFFER, tensorA.fb);
    gl.viewport(0, 0, tensorA.width, tensorA.height);
    gl.useProgram(tensorProg.prog);
    gl.uniform1i(tensorProg.u.warpedFrame, 4);
    gl.uniform2f(tensorProg.u.texel, 1.0 / tensorA.width, 1.0 / tensorA.height);
    drawFullscreen();

    // Pass 3: Horizontal Blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, tensorB.fb);
    gl.viewport(0, 0, tensorB.width, tensorB.height);
    gl.useProgram(blurProg.prog);
    gl.uniform1i(blurProg.u.inputTex, 5);
    gl.uniform2f(blurProg.u.direction, 1.35 / tensorA.width, 0.0);
    drawFullscreen();

    // Pass 4: Vertical Blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, tensorA.fb);
    gl.viewport(0, 0, tensorA.width, tensorA.height);
    gl.useProgram(blurProg.prog);
    gl.uniform1i(blurProg.u.inputTex, 6);
    gl.uniform2f(blurProg.u.direction, 0.0, 1.35 / tensorA.height);
    drawFullscreen();

    // Pass 5a: Underpainting
    gl.bindFramebuffer(gl.FRAMEBUFFER, paintTarget.fb);
    gl.viewport(0, 0, paintTarget.width, paintTarget.height);
    gl.useProgram(underpaintProg.prog);
    gl.uniform1i(underpaintProg.u.warpedFrame, 4);
    gl.uniform1i(underpaintProg.u.tensorMap, 5);
    gl.uniform2f(underpaintProg.u.viewport, paintTarget.width, paintTarget.height);
    gl.uniform1f(underpaintProg.u.vibrancy, opts.vibrancy);
    drawFullscreen();

    // Pass 5b: Multi-layer Curved Impasto Brushstrokes
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(brushProg.prog);
    gl.uniform1i(brushProg.u.warpedFrame, 4);
    gl.uniform1i(brushProg.u.tensorMap, 5);
    gl.uniform1i(brushProg.u.terrainMap, 2);
    gl.uniform1i(brushProg.u.brushAtlas, 3);
    gl.uniform2f(brushProg.u.viewport, paintTarget.width, paintTarget.height);
    gl.uniform1f(brushProg.u.brushScale, opts.brushScale);
    gl.uniform1f(brushProg.u.reliefScale, opts.relief);
    gl.uniform1f(brushProg.u.vibrancy, opts.vibrancy);
    gl.uniform1f(brushProg.u.flowStrength, opts.flowStrength);
    gl.uniform1f(brushProg.u.curvatureScale, opts.curvature);
    gl.uniform1f(brushProg.u.specularStrength, opts.specular);
    setMotionUniforms(brushProg.u, cropX, cropY, posX, viewAspect, timeSec);

    gl.bindBuffer(gl.ARRAY_BUFFER, brushVBO);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, brushIBO);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    activeStrokes = geom.baseCount + Math.round(geom.detailCount * detailFraction);
    gl.drawElements(gl.TRIANGLES, activeStrokes * 12, gl.UNSIGNED_SHORT, 0);

    // Pass 6: Woven Linen Finish
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(finishProg.prog);
    gl.uniform1i(finishProg.u.paintedFrame, 7);
    gl.uniform1i(finishProg.u.warpedFrame, 4);
    gl.uniform1f(finishProg.u.vibrancy, opts.vibrancy);
    gl.uniform2f(finishProg.u.viewport, canvas.width, canvas.height);
    gl.uniform1f(finishProg.u.canvasWeave, opts.canvasWeave);
    drawFullscreen();
  }

  function scheduleDraw() {
    if (!scheduled && !destroyed) scheduled = requestAnimationFrame(draw);
  }

  function ease(val, target, elapsed) {
    return Math.abs(val - target) < 0.0003
      ? target
      : val + (target - val) * (1 - Math.exp(-elapsed / 84));
  }

  function draw(now) {
    scheduled = 0;
    if (destroyed) return;

    if (opts.liveCanvas && sourceEl && sourceEl instanceof HTMLCanvasElement) {
      uploadSourceTexture(sourceEl);
      transitionStart = undefined;
    }

    if (frames === 0) return;

    const rawElapsed = lastDraw ? now - lastDraw : 16.7;
    const elapsed = Math.min(45, rawElapsed);
    lastDraw = now;

    if (opts.adaptiveQuality && rawElapsed < 120) {
      smoothFrameMs = smoothFrameMs * 0.92 + rawElapsed * 0.08;
      if (smoothFrameMs > 26 && detailFraction > 0.35) {
        detailFraction = Math.max(0.35, detailFraction - 0.04);
      } else if (smoothFrameMs < 19 && detailFraction < 1.0) {
        detailFraction = Math.min(1.0, detailFraction + 0.02);
      }
    } else if (!opts.adaptiveQuality) {
      detailFraction = 1.0;
    }

    const engaged = !isMotionReduced() && (pointer.active || pointer.until > now);
    const pressure = engaged ? 1 : 0;
    brush.pressure = ease(brush.pressure, pressure, elapsed);
    brush.x = ease(brush.x, pointer.x, elapsed);
    brush.y = ease(brush.y, pointer.y, elapsed);
    brush.dx = ease(brush.dx, pointer.dx, elapsed);
    brush.dy = ease(brush.dy, pointer.dy, elapsed);
    pointer.dx *= Math.exp(-elapsed / 210);
    pointer.dy *= Math.exp(-elapsed / 210);

    const blend = transitionStart === undefined
      ? 1
      : Math.min(1, Math.max(0, (now - transitionStart) / transitionDuration));

    renderFrame(blend, now);

    if (!readyFired) {
      readyFired = true;
      if (typeof opts.onReady === 'function') opts.onReady(api);
    }

    const settling = brush.pressure !== pressure || (engaged && (
      brush.x !== pointer.x || brush.y !== pointer.y || Math.abs(brush.dx) + Math.abs(brush.dy) > 0.001
    ));
    if (blend < 1 || settling || pointer.until > now || (opts.liveCanvas && visible && !document.hidden)) {
      scheduleDraw();
    } else {
      lastDraw = undefined;
    }
  }

  function updatePlayback() {
    if (!isVideoSource || !sourceEl || destroyed) return;
    const shouldPlay = wantsPlayback && visible && !document.hidden;
    if (shouldPlay && sourceEl.paused) {
      sourceEl.play().catch(() => {
        if (visible && !document.hidden && sourceEl.paused) wantsPlayback = false;
        if (typeof opts.onPlaybackChange === 'function') opts.onPlaybackChange(wantsPlayback);
      });
    } else if (!shouldPlay) {
      sourceEl.pause();
    }
    if (typeof opts.onPlaybackChange === 'function') opts.onPlaybackChange(wantsPlayback);
  }

  function captureVideoFrame(now, mediaTime) {
    if (!isVideoSource || !sourceEl || destroyed) return;
    if (sourceEl.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || mediaTime === lastMediaTime) return;
    const rate = Math.max(0.05, opts.playbackRate);
    const defaultDissolve = 1000 / (24 * rate);
    const interval = lastMediaTime !== undefined ? ((mediaTime - lastMediaTime) * 1000) / rate : defaultDissolve;
    transitionDuration = interval > 50 && interval < 350 ? interval : defaultDissolve;
    transitionStart = frames > 0 && !isMotionReduced() ? now : undefined;
    lastMediaTime = mediaTime;
    lastCapture = now;
    if (uploadSourceTexture(sourceEl)) scheduleDraw();
  }

  const videoHandlers = {
    timeupdate: () => {
      const now = performance.now();
      if (!('requestVideoFrameCallback' in sourceEl) || lastCapture === undefined || now - lastCapture > 330) {
        captureVideoFrame(now, sourceEl.currentTime);
      }
    },
    seeked: () => captureVideoFrame(performance.now(), sourceEl.currentTime),
    loadeddata: () => captureVideoFrame(performance.now(), sourceEl.currentTime),
    loadedmetadata: () => updatePlayback(),
  };

  function detachVideoListeners() {
    if (!isVideoSource || !sourceEl) return;
    if (videoFrameCallbackId !== null && 'cancelVideoFrameCallback' in sourceEl) {
      sourceEl.cancelVideoFrameCallback(videoFrameCallbackId);
      videoFrameCallbackId = null;
    }
    sourceEl.removeEventListener('timeupdate', videoHandlers.timeupdate);
    sourceEl.removeEventListener('seeked', videoHandlers.seeked);
    sourceEl.removeEventListener('loadeddata', videoHandlers.loadeddata);
    sourceEl.removeEventListener('loadedmetadata', videoHandlers.loadedmetadata);
  }

  function attachSource(el) {
    detachVideoListeners();
    sourceEl = el || null;
    isVideoSource = Boolean(el && el instanceof HTMLVideoElement);
    lastMediaTime = undefined;
    lastCapture = undefined;
    transitionStart = undefined;

    if (!el) return;

    if (isVideoSource) {
      el.playbackRate = opts.playbackRate;
      el.defaultPlaybackRate = opts.playbackRate;

      if ('requestVideoFrameCallback' in el) {
        const onFrame = (now, meta) => {
          if (destroyed || sourceEl !== el) return;
          captureVideoFrame(now, meta.mediaTime);
          videoFrameCallbackId = el.requestVideoFrameCallback(onFrame);
        };
        videoFrameCallbackId = el.requestVideoFrameCallback(onFrame);
      }

      el.addEventListener('timeupdate', videoHandlers.timeupdate);
      el.addEventListener('seeked', videoHandlers.seeked);
      el.addEventListener('loadeddata', videoHandlers.loadeddata);
      el.addEventListener('loadedmetadata', videoHandlers.loadedmetadata);

      if (el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        captureVideoFrame(performance.now(), el.currentTime);
      } else if (opts.poster || el.poster) {
        const poster = new Image();
        poster.crossOrigin = 'anonymous';
        poster.src = opts.poster || el.poster;
        poster.decode().then(() => {
          if (!destroyed && frames === 0 && uploadSourceTexture(poster)) {
            updatePlayback();
            scheduleDraw();
          }
        }).catch(() => {});
      }
      updatePlayback();
    } else if (el instanceof HTMLImageElement) {
      const loadImg = () => {
        if (destroyed || sourceEl !== el) return;
        frames = 0;
        if (uploadSourceTexture(el)) scheduleDraw();
      };
      if (el.complete && el.naturalWidth > 0) loadImg();
      else el.addEventListener('load', loadImg, { once: true });
    } else if (el instanceof HTMLCanvasElement) {
      frames = 0;
      if (uploadSourceTexture(el)) scheduleDraw();
    }
  }

  function resize() {
    if (destroyed) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = Math.min(
      window.devicePixelRatio || 1,
      opts.maxDpr,
      opts.maxWidth / bounds.width,
      opts.maxHeight / bounds.height
    );
    canvas.width = Math.max(1, Math.round(bounds.width * scale));
    canvas.height = Math.max(1, Math.round(bounds.height * scale));
    scheduleDraw();
  }

  function pointAt(event) {
    if (destroyed || isMotionReduced()) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    if (!pointer.active && brush.pressure < 0.1) {
      brush.x = x;
      brush.y = y;
    }
    if (pointer.active) {
      const limit = (v) => Math.max(-0.13, Math.min(0.13, v));
      pointer.dx = limit(((x - pointer.x) * bounds.width) / bounds.height + pointer.dx * 0.62);
      pointer.dy = limit(y - pointer.y + pointer.dy * 0.62);
    }
    pointer.x = x;
    pointer.y = y;
    pointer.active = true;
    scheduleDraw();
  }

  function release() {
    pointer.active = false;
    scheduleDraw();
  }

  function onPointerUp(event) {
    if (event.pointerType === 'mouse' || isMotionReduced()) return;
    pointer.until = performance.now() + 380;
    release();
  }

  function onContextLost(e) {
    e.preventDefault();
    if (typeof opts.onFallback === 'function') opts.onFallback('context-lost');
  }

  function onReducedMotionChange() {
    pointer.active = false;
    pointer.until = 0;
    brush.pressure = 0;
    transitionStart = undefined;
    wantsPlayback = opts.autoPlay && !isMotionReduced();
    updatePlayback();
    scheduleDraw();
  }

  function onVisibilityChange() {
    updatePlayback();
    if (!document.hidden && opts.liveCanvas) scheduleDraw();
  }

  interactionTarget.addEventListener('pointermove', pointAt);
  interactionTarget.addEventListener('pointerdown', pointAt);
  interactionTarget.addEventListener('pointerleave', release);
  interactionTarget.addEventListener('pointercancel', release);
  interactionTarget.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('webglcontextlost', onContextLost);
  reducedMotion.addEventListener('change', onReducedMotionChange);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
    if (visible && opts.liveCanvas) scheduleDraw();
  });
  intersectionObserver.observe(interactionTarget);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  const api = {
    version: VERSION,
    setOptions(nextOpts = {}) {
      if (nextOpts.preset && PRESETS[nextOpts.preset]) {
        Object.assign(opts, PRESETS[nextOpts.preset]);
      }
      Object.assign(opts, nextOpts);
      if (isVideoSource && sourceEl && nextOpts.playbackRate !== undefined) {
        sourceEl.playbackRate = opts.playbackRate;
        sourceEl.defaultPlaybackRate = opts.playbackRate;
      }
      scheduleDraw();
      return api;
    },
    setSource(el) {
      attachSource(el);
      return api;
    },
    uploadFrame(el) {
      if (uploadSourceTexture(el || sourceEl)) {
        transitionStart = undefined;
        scheduleDraw();
      }
      return api;
    },
    setTerrainMap(mapEl) {
      hasTerrain = Boolean(mapEl);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, terrainTex);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE,
        mapEl || makeDefaultTerrainCanvas()
      );
      scheduleDraw();
      return api;
    },
    play() {
      wantsPlayback = true;
      updatePlayback();
      return api;
    },
    pause() {
      wantsPlayback = false;
      updatePlayback();
      return api;
    },
    isPlaying() {
      return wantsPlayback;
    },
    resize,
    render() {
      scheduleDraw();
      return api;
    },
    getStats() {
      return {
        fps: Math.round(1000 / Math.max(1, smoothFrameMs)),
        activeStrokes,
        totalStrokes: geom.totalStrokes,
        detailFraction: Number(detailFraction.toFixed(2)),
        width: canvas.width,
        height: canvas.height,
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (scheduled) cancelAnimationFrame(scheduled);
      detachVideoListeners();
      interactionTarget.removeEventListener('pointermove', pointAt);
      interactionTarget.removeEventListener('pointerdown', pointAt);
      interactionTarget.removeEventListener('pointerleave', release);
      interactionTarget.removeEventListener('pointercancel', release);
      interactionTarget.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      reducedMotion.removeEventListener('change', onReducedMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
    },
  };

  resize();
  if (opts.source) attachSource(opts.source);

  return api;
}

const ImpastoGL = {
  VERSION,
  PRESETS,
  create,
  createImpastoBrushAtlas,
};

return ImpastoGL;
}));
