// Scenario and camera helpers shared by the figures. The scene is a real capture; the actions,
// scores and predicted scenes are scripted to illustrate the search.
import { THREE, NBOX, PURPLE, RED } from "./scene.js";

// box indices (scene.json order)
export const COLOR = ["red", "red", "yellow", "yellow", "yellow", "blue", "red", "blue"];
export const HEX = { red: "#d2453b", yellow: "#e6b42e", blue: "#2a9fa0" };
export const ROOT = { 6: "p0_r1_c0", 7: "p1_r0_c0" };            // already placed: red on A, blue on B
export const palOf = cell => ({ 0: "A", 1: "B", 2: "C" })[cell[1]];
const YELLOWS = [2, 3, 4];
const st = (box, cell, p, warn = null) => ({ box, cell, pal: palOf(cell), p, warn });

// Goal: one colour per pallet, no stacking. Pallet A holds red, B holds blue, C is still free.
// Branches are the policy's four best first actions, continued greedily in imagination.
export const BRANCHES = [
  // the policy's favourite: red onto the free pallet. Leaves the yellows without a pallet.
  { steps: [st(0, "p2_r0_c1", 0.34, YELLOWS)] },
  { steps: [st(2, "p2_r0_c1", 0.27), st(0, "p0_r2_c0", 0.61), st(3, "p2_r0_c0", 0.70), st(5, "p1_r0_c1", 0.78)] },
  { steps: [st(0, "p0_r2_c0", 0.24), st(1, "p0_r0_c1", 0.58), st(2, "p2_r0_c1", 0.66), st(5, "p1_r0_c1", 0.74)] },
  // fine first move, but the greedy continuation takes the same trap one step later
  { steps: [st(5, "p1_r0_c1", 0.15), st(0, "p2_r0_c1", 0.52, YELLOWS)] },
];
BRANCHES.forEach(b => {
  b.bad = b.steps.some(s => s.warn);
  b.sum = b.steps.reduce((a, s) => a + s.p, 0);
});
export const WIN = BRANCHES.reduce((w, b, i) => (!b.bad && (w < 0 || b.sum > BRANCHES[w].sum) ? i : w), -1);
export const DEPTH = 4;

// state -> uniforms
export function makeState(meta) {
  const HOME = meta.boxes.map(b => new THREE.Vector3(...b.home));
  const CELL = k => { const c = meta.cells[k]; return new THREE.Vector3(c[0], c[1], c[2] + meta.boxHalf); };
  // placement map: box -> cell key (absent = at home)
  function blank(place = ROOT) {
    const S = { pos: [], away: [], rev: new Array(NBOX).fill(2), hi: [], cells: [], feet: [], crops: [], imag: 0, mute: 0.35 };
    for (let i = 0; i < NBOX; i++) {
      S.pos[i] = place[i] ? CELL(place[i]) : HOME[i].clone();
      S.away[i] = place[i] ? 1 : 0;
      S.hi[i] = [0, 0, 0, 0];
    }
    return S;
  }
  const placeAfter = (steps, n) => {
    const P = { ...ROOT };
    for (let k = 0; k < n; k++) P[steps[k].box] = steps[k].cell;
    return P;
  };
  return { HOME, CELL, blank, placeAfter };
}

export function applyState(mat, S) {
  const U = mat.uniforms;
  for (let i = 0; i < NBOX; i++) {
    const p = S.pos[i];
    U.uBox.value[i].set(p.x, p.y, p.z, S.rev[i]);
    U.uAway.value[i] = S.away[i];
    U.uHi.value[i].set(...S.hi[i]);
  }
  for (let i = 0; i < 4; i++) {
    const c = S.cells[i]; c ? U.uCell.value[i].set(c[0], c[1], c[2], c[3]) : U.uCell.value[i].set(0, 0, 0.25, 0);
  }
  for (let i = 0; i < 4; i++) {
    const f = S.feet[i]; f ? U.uFoot.value[i].set(f[0], f[1], f[2], f[3]) : U.uFoot.value[i].set(0, 0, 0.3, 0);
  }
  for (let i = 0; i < 2; i++) {
    const r = S.crops[i]; r ? U.uCrop.value[i].set(r[0], r[1], 0.8, r[2]) : U.uCrop.value[i].set(0, 0, 0.8, 0);
  }
  U.uImag.value = S.imag; U.uMute.value = S.mute; U.uBad.value = S.bad || 0;
}

export const MASK = [...PURPLE];
export const WARN = [...RED];

// camera
// Frame the working area (boxes + pallets) from the side opposite the pallets.
export const AREA = { x: [-3.2, 2.15], y: [-2.35, 3.9], z: [0, 0.55] };
export function fitCamera(cam, aspect, { el = 1.08, az = Math.PI, margin = 0.94, area = AREA } = {}) {
  cam.aspect = aspect;
  cam.up.set(0, 0, 1);
  const corners = [];
  for (const x of area.x) for (const y of area.y) for (const z of area.z) corners.push(new THREE.Vector3(x, y, z));
  const T = new THREE.Vector3((area.x[0] + area.x[1]) / 2, (area.y[0] + area.y[1]) / 2, 0.15);
  const place = d => {
    cam.position.set(T.x + d * Math.cos(el) * Math.cos(az), T.y + d * Math.cos(el) * Math.sin(az), T.z + d * Math.sin(el));
    cam.lookAt(T); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  };
  let lo = 2, hi = 60;
  for (let it = 0; it < 30; it++) {
    const d = (lo + hi) / 2; place(d);
    const ok = corners.every(c => { const q = c.clone().project(cam); return Math.abs(q.x) <= margin && Math.abs(q.y) <= margin; });
    if (ok) hi = d; else lo = d;
  }
  place(hi);
  return hi;
}
