// Transition Network figure: the action, the two crops, coarse-to-fine decoding of each crop
// (128 to 16,384 points), and the predicted scene. The point hierarchy is built from the captured
// scene by merging Morton-ordered pairs, so it shows the decoder's structure, not its output.
import { THREE, loadScene, makeGeometry, makeMaterial, webglOK, ease, ramp, clamp01 } from "./scene.js";
import { BRANCHES, makeState, applyState, fitCamera } from "./views.js";

const root = document.getElementById("dec");
const LEVELS = 7, NFINAL = 1 << 14;                 // 128 * 2^7 = 16,384
const R = 0.8;                                      // crop radius (m), same as the search figure
const STEP = BRANCHES[1].steps[0];                  // yellow box -> pallet C
const BEATS = [
  { label: "The action", short: "Action", dur: 2.4 },
  { label: "Crop", short: "Crop", dur: 1.9 },
  { label: "Predict each region", short: "Predict", dur: 5.6 },
  { label: "Predicted scene", short: "Result", dur: 2.4 },
];
const T0 = []; { let a = 0; for (const b of BEATS) { T0.push(a); a += b.dur; } }
const END = T0[3] + BEATS[3].dur;
const AREA = { x: [-3.55, 2.25], y: [-2.45, 0.7], z: [0, 0.6] };
const ACC = [0.333, 0.31, 0.851];

async function init() {
  const stage = root.querySelector(".dx-stage");
  const canvas = stage.querySelector("canvas");
  const svg = stage.querySelector(".dx-svg");
  const labels = stage.querySelector(".dx-labels");
  const chipN = stage.querySelector(".dx-chip .n"), chipT = stage.querySelector(".dx-chip .t"), chip = stage.querySelector(".dx-chip");
  const bar = buildBar(root.querySelector(".dx-bar"));
  if (!webglOK()) { root.classList.add("failed"); return; }

  const { meta, buf } = await loadScene();
  const SS = makeState(meta);
  const from = SS.HOME[STEP.box].clone(), to = SS.CELL(STEP.cell);
  const after = SS.placeAfter([STEP], 1);

  // renderer: full scene + two decoded crops
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(0xffffff, 1);
  const scene = new THREE.Scene();
  const mat = makeMaterial(meta);
  const full = new THREE.Points(makeGeometry(buf), mat); full.frustumCulled = false; scene.add(full);
  const omat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 600 }, uTint: { value: 0 }, uAcc: { value: new THREE.Vector3(...ACC) } },
    vertexShader: `attribute vec3 color; attribute float size; varying vec3 vCol; uniform float uPx, uTint; uniform vec3 uAcc;
      void main() { vCol = mix(color, uAcc, uTint); vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = max(size * uPx / -mv.z, 1.5); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vCol; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(vCol, 1.0); }`,
  });
  const crops = [from, to].map(c => {
    const H = buildHierarchy(sampleCrop(meta, buf, c, after));
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(NFINAL * 3), col = new Float32Array(NFINAL * 3), siz = new Float32Array(NFINAL);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(siz, 1).setUsage(THREE.DynamicDrawUsage));
    const pts = new THREE.Points(g, omat); pts.frustumCulled = false; scene.add(pts);
    return { H, g, pos, col, siz, pts, center: c };
  });
  const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.3, 60);

  // overlay pieces
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, cls) => { const e = document.createElementNS(NS, tag); e.setAttribute("class", cls); svg.append(e); return e; };
  const halo = mk("path", "arc-halo"), line = mk("path", "arc-line");
  const tags = ["Pickup region", "Putdown region"].map(txt => {
    const d = document.createElement("div"); d.className = "dx-tag"; d.innerHTML = `<b>${txt}</b><span></span>`; labels.append(d); return d;
  });

  let W = 1, Hh = 1, dpr = 1, dirty = true;
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, r.width); Hh = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, Hh, false);
    svg.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
    const px = Hh * dpr / (2 * Math.tan(THREE.MathUtils.degToRad(15)));
    mat.uniforms.uPx.value = px; omat.uniforms.uPx.value = px;
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage); resize();
  const proj = v => { const q = v.clone().project(cam); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * Hh]; };

  function setCrop(c, sigma) {
    // sigma in [0, 7]: 0 = 128 seeds, 7 = 16,384 points; each point splits into two children per stage
    const s = Math.min(LEVELS, Math.max(0, sigma));
    const lvl = LEVELS - Math.floor(s), f = lvl === 0 ? 0 : ease(s - Math.floor(s));
    const L0 = c.H[lvl], L1 = c.H[Math.max(0, lvl - 1)], sh1 = Math.max(0, lvl - 1);
    // seeds are drawn larger so the sparse levels read as a cloud; floor points are already large
    const grow = l => Math.cbrt(2 ** l), g0 = grow(lvl), g1 = grow(sh1);
    for (let i = 0; i < NFINAL; i++) {
      const a = i >> lvl, b = i >> sh1;
      for (let k = 0; k < 3; k++) {
        c.pos[i * 3 + k] = L0.p[a * 3 + k] * (1 - f) + L1.p[b * 3 + k] * f;
        c.col[i * 3 + k] = L0.c[a * 3 + k] * (1 - f) + L1.c[b * 3 + k] * f;
      }
      c.siz[i] = Math.min(0.075, L0.s[a] * g0) * (1 - f) + Math.min(0.075, L1.s[b] * g1) * f;
    }
    c.g.attributes.position.needsUpdate = c.g.attributes.color.needsUpdate = c.g.attributes.size.needsUpdate = true;
  }

  function draw(t, clock) {
    const beat = t < T0[1] ? 0 : t < T0[2] ? 1 : t < T0[3] ? 2 : 3;
    const u = clamp01((t - T0[beat]) / BEATS[beat].dur);
    // camera: from the side, so the two regions sit left and right; slow sway for depth
    fitCamera(cam, W / Hh, { area: AREA, az: -Math.PI / 2 + 0.12 * Math.sin(clock * 0.25), el: 0.66, margin: 0.8 });

    let S, keep = 2, ring = 0, imag = 0, sigma = -1, arc = 0;
    if (beat <= 1 && !(beat === 1 && u > 0.92)) {
      S = SS.blank(); S.mute = 0;
      const m = beat === 0 ? ramp(u, 0.05, 0.3) : 1 - ramp(u, 0.0, 0.4);
      const c = meta.cells[STEP.cell];
      S.feet.push([from.x, from.y, meta.boxHalf + 0.05, m]); S.cells.push([c[0], c[1], 0.235, m]);
      arc = beat === 0 ? ramp(u, 0.15, 0.55) : 1 - ramp(u, 0, 0.35);
      if (beat === 1) { ring = ramp(u, 0.1, 0.4); imag = ramp(u, 0.1, 0.5); keep = 1 - ramp(u, 0.45, 0.9); }
    } else {
      S = SS.blank(after); S.mute = 0;
      if (beat === 1) { ring = 1; imag = 1; keep = 0; }
      if (beat === 2) { ring = 1; imag = 1; keep = 0; sigma = LEVELS * clamp01((u - 0.07) / 0.86); }
      if (beat === 3) { ring = 1 - 0.6 * ramp(u, 0.15, 0.6); imag = 1 - ramp(u, 0.15, 0.7); }
    }
    S.imag = imag; S.mute = 0.85 * imag;
    S.crops = [[from.x, from.y, ring], [to.x, to.y, ring]];
    applyState(mat, S);
    mat.uniforms.uKeep.value = keep;
    mat.uniforms.uCrop.value.forEach(v => { v.z = R; });
    crops.forEach(c => { c.pts.visible = sigma >= 0; if (sigma >= 0) setCrop(c, sigma); });
    omat.uniforms.uTint.value = sigma >= 0 ? 0.75 * (1 - clamp01(sigma / 2.5)) : 0;
    renderer.render(scene, cam);

    // arc for the action
    if (arc > 0.001) {
      const h = 0.5 + 0.2 * from.distanceTo(to), P = [];
      const a = from.clone().setZ(from.z + meta.boxHalf), b = to.clone();
      for (let i = 0; i <= 40; i++) { const k = i / 40 * Math.min(1, arc * 1.4), p = a.clone().lerp(b, k); p.z += 4 * h * k * (1 - k); P.push(proj(p)); }
      const d = "M" + P.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L");
      halo.setAttribute("d", d); line.setAttribute("d", d);
    }
    halo.style.opacity = line.style.opacity = arc;
    // region tags with point counts
    const n = sigma >= 0 ? 128 << Math.min(LEVELS, Math.floor(sigma + 1e-6)) : NFINAL;
    tags.forEach((tg, i) => {
      const c = i ? to : from;
      const q = proj(new THREE.Vector3(c.x, c.y - R * 0.2, 0.05).add(new THREE.Vector3(0, 0, 0)));
      const top = proj(new THREE.Vector3(c.x, c.y + R, 0));
      tg.style.opacity = beat === 0 ? 0 : beat === 1 ? ramp(u, 0.3, 0.6) : beat === 3 ? 1 - ramp(u, 0.2, 0.6) : 1;
      tg.style.transform = `translate(${q[0].toFixed(1)}px, ${(Math.min(q[1], top[1]) - 14).toFixed(1)}px) translate(-50%, -100%)`;
      tg.querySelector("span").textContent = beat === 2 ? `${n.toLocaleString("en-US")} points` : beat === 1 ? "cut out" : "";
    });
    chipN.textContent = beat + 1; chipT.textContent = BEATS[beat].label;
    chip.classList.toggle("imag", beat >= 1);
    bar.update(t);
  }

  // plays once when scrolled into view
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = reduce ? END : 0;
  let playing = false, visible = false, played = false, clock = 0, last = performance.now();
  const setPlaying = p => { playing = p; bar.setPlaying(p); };
  new IntersectionObserver(es => {
    visible = es[0].isIntersecting;
    if (visible && !played && !reduce) { played = true; t = 0; setPlaying(true); }
  }, { threshold: 0.4 }).observe(root);
  bar.onToggle = () => { if (!playing && t >= END - 0.01) t = 0; setPlaying(!playing); };
  bar.onSeek = i => { t = T0[i] + 0.001; setPlaying(true); dirty = true; };
  bar.setPlaying(false);
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (visible || dirty) {
      clock += dt;
      if (playing) { t += dt; if (t >= END) { t = END; setPlaying(false); } }
      draw(t, clock);
      dirty = false;
    }
    requestAnimationFrame(loop);
  }
  draw(t, 0);
  root.classList.add("ready");
  requestAnimationFrame(loop);
}

// phase bar
function buildBar(el) {
  const list = el.querySelector(".hx-phases");
  list.innerHTML = BEATS.map((b, i) => `<li><button type="button"><span class="n">${i + 1}</span><span class="lbl">${b.label}</span><span class="lbl-s">${b.short}</span><span class="trk"><span class="fill"></span></span></button></li>`).join("");
  const btns = [...list.querySelectorAll("button")], play = el.querySelector(".hx-play");
  const api = {
    onSeek: null, onToggle: null,
    setPlaying(p) { play.setAttribute("aria-label", p ? "Pause" : "Play"); play.classList.toggle("paused", !p); },
    update(t) {
      btns.forEach((b, i) => {
        const t1 = i + 1 < BEATS.length ? T0[i + 1] : END;
        b.querySelector(".fill").style.transform = `scaleX(${clamp01((t - T0[i]) / (t1 - T0[i]))})`;
        b.classList.toggle("on", t >= T0[i] && (t < t1 || (i === BEATS.length - 1)));
        b.classList.toggle("past", t >= t1);
      });
    },
  };
  play.addEventListener("click", () => api.onToggle && api.onToggle());
  btns.forEach((b, i) => b.addEventListener("click", () => api.onSeek && api.onSeek(i)));
  return api;
}

// data
// All captured points inside the crop, in the scene *after* the action (moved box at its new cell,
// floor under its old position in-painted), sampled to 16,384 points.
function sampleCrop(meta, buf, c, place) {
  const n = meta.count, dv = new DataView(buf), u8 = new Uint8Array(buf);
  const boxPos = {};
  meta.boxes.forEach((b, i) => {
    if (place[i]) { const k = meta.cells[place[i]]; boxPos[i] = [k[0], k[1], k[2] + meta.boxHalf]; }
    else boxPos[i] = b.home;
  });
  const moved = new Set(Object.keys(place).map(Number).filter(i => true));
  const P = [], C = [], Sz = [];
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    let x = dv.getInt16(o, true) / 1000, y = dv.getInt16(o + 2, true) / 1000, z = dv.getInt16(o + 4, true) / 1000;
    const ga = u8[o + 12], gb = u8[o + 13], kind = u8[o + 14];
    let r = u8[o + 6], g = u8[o + 7], b = u8[o + 8], sz;
    if (kind === 1) {
      const bp = boxPos[ga]; x += bp[0]; y += bp[1]; z += bp[2]; sz = 0.022;
    } else {
      // floor next to a box that has left its home shows the in-painted colour
      if ((ga < 255 && moved.has(ga)) || (gb < 255 && moved.has(gb))) { r = u8[o + 9]; g = u8[o + 10]; b = u8[o + 11]; }
      sz = z < 0.02 ? 0.05 : 0.021;
    }
    if (Math.hypot(x - c.x, y - c.y) > R || z > 1.4) continue;
    P.push(x, y, z); C.push(r / 255, g / 255, b / 255); Sz.push(sz);
  }
  const m = P.length / 3;
  const idx = Array.from({ length: m }, (_, i) => i);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = m - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const pick = idx.slice(0, NFINAL);
  while (pick.length < NFINAL) pick.push(pick[pick.length % m]);
  const fp = new Float32Array(NFINAL * 3), fc = new Float32Array(NFINAL * 3), fs = new Float32Array(NFINAL);
  pick.forEach((k, i) => { for (let a = 0; a < 3; a++) { fp[i * 3 + a] = P[k * 3 + a]; fc[i * 3 + a] = C[k * 3 + a]; } fs[i] = Sz[k]; });
  return { p: fp, c: fc, s: fs };
}

function buildHierarchy(F) {
  const n = NFINAL;
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], F.p[i * 3 + c]); mx[c] = Math.max(mx[c], F.p[i * 3 + c]); }
  const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const code = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const q = [0, 1, 2].map(c => Math.min(1023, Math.floor((F.p[i * 3 + c] - mn[c]) / ext * 1023)));
    let k = 0;
    for (let b = 9; b >= 0; b--) for (let c = 0; c < 3; c++) k = k * 2 + ((q[c] >> b) & 1);
    code[i] = k;
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => code[a] - code[b]);
  const L = [{ p: new Float32Array(n * 3), c: new Float32Array(n * 3), s: new Float32Array(n) }];
  order.forEach((k, i) => { for (let c = 0; c < 3; c++) { L[0].p[i * 3 + c] = F.p[k * 3 + c]; L[0].c[i * 3 + c] = F.c[k * 3 + c]; } L[0].s[i] = F.s[k]; });
  for (let l = 1; l <= LEVELS; l++) {
    const prev = L[l - 1], m = n >> l, cur = { p: new Float32Array(m * 3), c: new Float32Array(m * 3), s: new Float32Array(m) };
    for (let j = 0; j < m; j++) {
      for (let c = 0; c < 3; c++) {
        cur.p[j * 3 + c] = (prev.p[2 * j * 3 + c] + prev.p[(2 * j + 1) * 3 + c]) / 2;
        cur.c[j * 3 + c] = (prev.c[2 * j * 3 + c] + prev.c[(2 * j + 1) * 3 + c]) / 2;
      }
      cur.s[j] = (prev.s[2 * j] + prev.s[2 * j + 1]) / 2;
    }
    L.push(cur);
  }
  return L;
}

if (root) init().catch(e => { console.error(e); root.classList.add("failed"); });
