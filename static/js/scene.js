// Point-cloud scene loader and shader.
import * as THREE from "./vendor/three.module.min.js";

THREE.ColorManagement.enabled = false;        // colours are authored in display (sRGB) space

export const BG = [1, 1, 1];                  // --bg
export const PURPLE = [0.333, 0.31, 0.851];   // #554fd9 (--accent)
export const RED = [0.878, 0.224, 0.243];     // #e0393e (--bad)
export const NBOX = 8;

let cache = null;
export function loadScene(base = "static/data/") {
  if (!cache) cache = Promise.all([
    fetch(base + "scene.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch(base + "scene.bin").then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  ]).then(([meta, buf]) => ({ meta, buf }));
  return cache;
}

export function makeGeometry(buf) {
  const g = new THREE.BufferGeometry();
  const i16 = new THREE.InterleavedBuffer(new Int16Array(buf), 8);
  const u8 = new THREE.InterleavedBuffer(new Uint8Array(buf), 16);
  g.setAttribute("position", new THREE.InterleavedBufferAttribute(i16, 3, 0, false));
  g.setAttribute("color", new THREE.InterleavedBufferAttribute(u8, 3, 6, true));
  g.setAttribute("color2", new THREE.InterleavedBufferAttribute(u8, 3, 9, true));
  g.setAttribute("meta", new THREE.InterleavedBufferAttribute(u8, 4, 12, false));
  return g;
}

const VERT = /* glsl */`
  attribute vec3 color; attribute vec3 color2; attribute vec4 meta;
  uniform vec4 uBox[${NBOX}];      // xyz = centre, w = reveal (>=1.5: fully shown, no glow)
  uniform float uAway[${NBOX}];
  uniform vec4 uCrop[2];           // x, y, radius, strength
  uniform vec4 uHi[${NBOX}];       // per-box tint: rgb, strength (action masks, warnings)
  uniform vec4 uCell[4];           // target-cell masks: x, y, half-size, strength
  uniform vec4 uFoot[4];           // pickup masks drawn as a square ring on the floor: x, y, half-size, strength
  uniform float uImag, uMute, uBad, uPx, uRadius, uSize;
  uniform float uKeep;             // inside active crops, only points with rank below this survive (>=1: all)
  uniform vec2 uCenter;
  uniform vec3 uBg, uPurple, uRed;
  varying vec3 vCol;
  void main() {
    vec3 p = position * 0.001;
    vec3 col = color;
    float kind = meta.z;
    float hide = 0.0, glow = 0.0, size = 0.03;
    if (kind > 0.5) {
      int g = int(meta.x + 0.5);
      vec4 b = uBox[g];
      p += b.xyz;
      float r = (meta.w + 0.5) / 256.0;
      hide = step(b.w, r);
      glow = (b.w < 1.5) ? 1.0 - smoothstep(0.0, 0.22, b.w - r) : 0.0;
      size = 0.022;
      vec4 h = uHi[g];
      col = mix(col, h.rgb, h.a);
    } else {
      float a = 0.0;
      if (meta.x < 254.5) a = max(a, uAway[int(meta.x + 0.5)]);
      if (meta.y < 254.5) a = max(a, uAway[int(meta.y + 0.5)]);
      col = mix(color, color2, a);
      size = p.z < 0.02 ? 0.05 : 0.021;
      if (p.z > 0.03 && p.z < 0.22) for (int i = 0; i < 4; i++) {
        vec2 q = abs(p.xy - uCell[i].xy);
        float inside = (1.0 - smoothstep(uCell[i].z - 0.02, uCell[i].z, max(q.x, q.y)));
        col = mix(col, uPurple, 0.72 * uCell[i].w * inside);
      }
      if (p.z < 0.03) for (int i = 0; i < 4; i++) {
        vec2 q = abs(p.xy - uFoot[i].xy);
        float m = max(q.x, q.y), h = uFoot[i].z;
        float rr = smoothstep(h - 0.015, h + 0.005, m) * (1.0 - smoothstep(h + 0.085, h + 0.105, m));
        col = mix(col, uPurple, 0.92 * rr * uFoot[i].w);
      }
    }
    // crop cut-out: dissolve the contents of the active crops (coarse points last)
    if (uKeep < 1.0) {
      float rk = (meta.w + 0.5) / 256.0;
      for (int i = 0; i < 2; i++)
        if (uCrop[i].w > 0.5 && distance(p.xy, uCrop[i].xy) < uCrop[i].z && rk >= uKeep) hide = 1.0;
    }
    // imagination: everything outside the two predicted crops is carried over (shown muted)
    float inCrop = 0.0, ring = 0.0;
    for (int i = 0; i < 2; i++) {
      float d = distance(p.xy, uCrop[i].xy);
      inCrop = max(inCrop, uCrop[i].w * (1.0 - smoothstep(uCrop[i].z - 0.08, uCrop[i].z, d)));
      if (p.z < 0.03) ring = max(ring, uCrop[i].w * (1.0 - smoothstep(0.012, 0.032, abs(d - uCrop[i].z))));
    }
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 muted = mix(vec3(lum), uBg, 0.5);
    col = mix(col, muted, uImag * (1.0 - inCrop) * uMute);
    vec3 accent = mix(uPurple, uRed, uBad);
    col = mix(col, accent, ring * 0.9);
    col = mix(col, mix(accent, vec3(1.0), 0.35), glow * 0.85);
    col = mix(col, uBg, smoothstep(uRadius - 1.4, uRadius, distance(p.xy, uCenter)));
    vCol = col;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = max(size * uSize * uPx / -mv.z, 1.0);
    gl_Position = projectionMatrix * mv;
    if (hide > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const FRAG = /* glsl */`
  varying vec3 vCol;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(vCol, 1.0);
  }`;

export function makeMaterial(meta) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      uBox: { value: Array.from({ length: NBOX }, () => new THREE.Vector4(0, 0, 0, 2)) },
      uAway: { value: new Array(NBOX).fill(0) },
      uCrop: { value: [new THREE.Vector4(0, 0, 0.85, 0), new THREE.Vector4(0, 0, 0.85, 0)] },
      uHi: { value: Array.from({ length: NBOX }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uCell: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0.25, 0)) },
      uFoot: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0.3, 0)) },
      uImag: { value: 0 }, uMute: { value: 0.8 }, uBad: { value: 0 }, uPx: { value: 600 }, uRadius: { value: meta.radius }, uSize: { value: 1 }, uKeep: { value: 2 },
      uCenter: { value: new THREE.Vector2(...meta.center) },
      uBg: { value: new THREE.Vector3(...BG) }, uPurple: { value: new THREE.Vector3(...PURPLE) },
      uRed: { value: new THREE.Vector3(...RED) },
    },
  });
}

export function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) { return false; }
}

export const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
export const ramp = (t, a, b) => ease((t - a) / (b - a));
export const clamp01 = x => Math.max(0, Math.min(1, x));
export { THREE };
