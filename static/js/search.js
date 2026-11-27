// Search tree figure. Left: the observed scene. Right: four branches of predicted scenes.
// One WebGL canvas covers the figure and each tile is a scissored viewport, redrawn only when it changes.
import { THREE, loadScene, makeGeometry, makeMaterial, webglOK, ramp, clamp01, NBOX } from "./scene.js";
import { COLOR, BRANCHES, WIN, DEPTH, makeState, applyState, fitCamera } from "./views.js";

const root = document.getElementById("hx");

// timeline (seconds)
const T = {
  propose: 1.3,                                   // candidates appear on the observed scene
  cand: r => 1.5 + r * 0.5,
  edge: r => 2.7 + r * 0.3,                       // root -> first node edge starts growing
  node: (r, k) => 4.4 + k * 1.85 + r * 0.26,      // imagined node (r, k) starts
  CHECK: 1.2,                                     // check result, relative to node start
  choose: 12.4,
  act: 14.9, land: 16.5,
  reset: 19.6, END: 20.6,
};
const PHASES = [
  { label: "Propose", short: "Propose", t: 0 },
  { label: "Imagine and check", short: "Imagine", t: T.node(0, 0) - 0.4 },
  { label: "Choose", short: "Choose", t: T.choose },
  { label: "Act", short: "Act", t: T.act },
];
const ICON = {
  ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.8 8.4l2.7 2.7 5.7-6.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bad: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.8 4.8l6.4 6.4M11.2 4.8l-6.4 6.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};
const chip = s => `<i class="sw ${COLOR[s.box]}"></i><span class="ar">→</span><b>${s.pal}</b>`;

// DOM
function build() {
  const rows = root.querySelector(".hx-rows");
  rows.innerHTML = BRANCHES.map((b, r) => `
    <li class="hx-row" data-r="${r}">
      <p class="hx-rowhead"><span class="rk">${r + 1}</span>${chip(b.steps[0])}<span class="sc">${b.steps[0].p.toFixed(2)}</span></p>
      <div class="hx-nodes">${Array.from({ length: DEPTH }, (_, k) => `
        <div class="hx-node" data-r="${r}" data-k="${k}" tabindex="-1"><span class="chk"></span></div>`).join("")}
      </div>
      <p class="hx-sum"></p>
    </li>`).join("");
  const labels = root.querySelector(".hx-labels");
  const mk = cls => { const d = document.createElement("div"); d.className = cls; labels.append(d); return d; };
  const edgeLabels = BRANCHES.map(b => b.steps.map((s, k) => {
    const d = mk("hx-act" + (k === 0 ? " first" : ""));
    d.innerHTML = k === 0 ? `<span class="rk">${BRANCHES.indexOf(b) + 1}</span>${chip(s)}<span class="sc">${s.p.toFixed(2)}</span>` : chip(s);
    return d;
  }));
  const candBadges = BRANCHES.map((b, r) => { const d = mk("hx-cand"); d.textContent = r + 1; return d; });
  const palTags = ["A", "B", "C"].map(n => { const d = mk("hx-pal"); d.textContent = n; return d; });
  return { rows, edgeLabels, candBadges, palTags };
}

// main
async function init() {
  const body = root.querySelector(".hx-body");
  const canvas = root.querySelector("canvas");
  const svg = root.querySelector(".hx-svg");
  const rootTile = root.querySelector(".hx-root");
  const rootChip = rootTile.querySelector(".hx-chip span");
  const D = build();
  const nodes = [...root.querySelectorAll(".hx-node")];
  const nodeAt = (r, k) => nodes[r * DEPTH + k];
  const bar = buildBar(root.querySelector(".hx-bar"));

  if (!webglOK()) { root.classList.add("failed"); return; }
  const { meta, buf } = await loadScene();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setClearColor(0xffffff, 1);
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const mat = makeMaterial(meta);
  const geo = makeGeometry(buf);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  const N = meta.count;
  const SS = makeState(meta);

  // svg pieces
  const NS = "http://www.w3.org/2000/svg";
  const path = cls => { const p = document.createElementNS(NS, "path"); p.setAttribute("class", cls); svg.append(p); return p; };
  const rootEdges = BRANCHES.map(() => path("e-root"));
  const nodeEdges = BRANCHES.map(b => b.steps.map((_, k) => (k ? path("e-node") : null)));
  const arcs = BRANCHES.map(() => ({ halo: path("arc-halo"), line: path("arc-line") }));
  const actArc = { halo: path("arc-halo"), line: path("arc-line win") };
  const warnRings = [];
  for (let i = 0; i < 12; i++) { const c = document.createElementNS(NS, "circle"); c.setAttribute("class", "warn"); svg.append(c); warnRings.push(c); }

  // layout
  let W = 1, H = 1, dpr = 1, views = [];
  const cams = new Map();
  const vf = THREE.MathUtils.degToRad(30);
  function rectOf(el) {
    const a = el.getBoundingClientRect(), b = body.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
  }
  function camFor(key, rect, opts) {
    const cam = new THREE.PerspectiveCamera(30, rect.w / rect.h, 0.5, 80);
    fitCamera(cam, rect.w / rect.h, opts);
    cams.set(key, cam);
    return cam;
  }
  function layout() {
    const b = body.getBoundingClientRect();
    W = Math.max(1, b.width); H = Math.max(1, b.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const rr = rectOf(rootTile);
    views = [{ key: "root", rect: rr, cam: camFor("root", rr, { margin: 0.97 }) }];
    nodes.forEach(n => {
      const rc = rectOf(n);
      views.push({ key: `${n.dataset.r},${n.dataset.k}`, r: +n.dataset.r, k: +n.dataset.k, rect: rc, cam: camFor(`${n.dataset.r},${n.dataset.k}`, rc, { margin: 1.0 }) });
    });
    renderer.setScissorTest(false); renderer.clear();
    lastKey.clear(); dirty = true;
  }
  const lastKey = new Map();
  let dirty = true;

  const proj = (v, view) => {
    const q = v.clone().project(view.cam);
    return [view.rect.x + (q.x + 1) / 2 * view.rect.w, view.rect.y + (1 - q.y) / 2 * view.rect.h];
  };
  function arcD(a, b, view, f = 1) {
    const h = 0.5 + 0.2 * a.distanceTo(b), P = [];
    for (let i = 0; i <= 32; i++) {
      const u = i / 32 * f, p = a.clone().lerp(b, u); p.z += 4 * h * u * (1 - u);
      P.push(proj(p, view));
    }
    return { d: "M" + P.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L"), apex: proj(a.clone().lerp(b, 0.5).setZ((a.z + b.z) / 2 + h), view) };
  }

  // state of one tile at time t
  const boxTop = i => new THREE.Vector3(0, 0, meta.boxHalf);
  function rootState(t) {
    const S = SS.blank();
    S.mute = 0;
    const info = { arcs: [], chip: "Observed scene", cls: "" };
    if (t >= T.cand(0) && t < T.choose + 0.9) {
      BRANCHES.forEach((b, r) => {
        const a = ramp(t, T.cand(r), T.cand(r) + 0.45) * (1 - ramp(t, T.choose + 0.2, T.choose + 0.9));
        if (a <= 0) return;
        const s = b.steps[0], c = meta.cells[s.cell], h = SS.HOME[s.box];
        if (!S.feet.some(f => f[0] === h.x && f[1] === h.y)) S.feet.push([h.x, h.y, meta.boxHalf + 0.05, a]);
        S.cells.push([c[0], c[1], 0.235, a]);
        info.arcs.push({ r, a: SS.HOME[s.box].clone().add(boxTop()), b: SS.CELL(s.cell), f: a, op: a });
      });
    }
    if (t >= T.choose + 1.2) {
      const s = BRANCHES[WIN].steps[0], c = meta.cells[s.cell];
      const a = ramp(t, T.choose + 1.2, T.choose + 1.7) * (1 - ramp(t, T.land - 0.2, T.land + 0.4));
      if (a > 0) {
        const h = SS.HOME[s.box];
        S.feet.push([h.x, h.y, meta.boxHalf + 0.05, a * (1 - ramp(t, T.act + 0.1, T.act + 0.4))]);
        S.cells.push([c[0], c[1], 0.235, a]);
      }
      if (t < T.land + 0.6) info.win = { a: SS.HOME[s.box].clone().add(boxTop()), b: SS.CELL(s.cell), f: ramp(t, T.choose + 1.2, T.choose + 1.9), op: 1 - ramp(t, T.land, T.land + 0.6) };
      if (t >= T.act) {
        const f = ramp(t, T.act + 0.2, T.land);
        const A = SS.HOME[s.box], B = SS.CELL(s.cell);
        const p = A.clone().lerp(B, f); p.z += 4 * (0.5 + 0.2 * A.distanceTo(B)) * f * (1 - f);
        S.pos[s.box] = p; S.away[s.box] = ramp(f, 0, 0.3);
        info.chip = t < T.land ? "Executing" : "Executed"; info.cls = "real";
        // reset: the executed box returns for the next loop
        if (t >= T.reset) {
          const u = ramp(t, T.reset, T.END - 0.1);
          if (u < 0.5) S.rev[s.box] = 1.25 * (1 - u * 2);
          else { S.pos[s.box] = A.clone(); S.away[s.box] = 1 - (u - 0.5) * 2; S.rev[s.box] = u >= 1 ? 2 : 1.25 * (u - 0.5) * 2; }
        }
      }
    }
    return { S, info };
  }

  function nodeState(r, k, t) {
    const b = BRANCHES[r], s = b.steps[k];
    if (!s) return null;
    const t0 = T.node(r, k), u = t - t0;
    if (u < 0) return null;
    const P = SS.placeAfter(b.steps, k);
    const S = SS.blank(P);
    const from = S.pos[s.box].clone(), to = SS.CELL(s.cell);
    S.imag = 1; S.mute = 0.3;
    const out = ramp(u, 0.3, 0.6), inn = ramp(u, 0.62, 1.05);
    if (u < 0.61) { S.rev[s.box] = 1.25 * (1 - out); S.away[s.box] = out; }
    else { S.pos[s.box] = to; S.away[s.box] = 1; S.rev[s.box] = inn >= 1 ? 2 : 1.25 * inn; }
    const checked = u >= T.CHECK;
    const bad = checked && !!s.warn;
    S.crops = [[from.x, from.y, ramp(u, 0.2, 0.35) * 0.9], [to.x, to.y, ramp(u, 0.2, 0.35) * 0.9]];
    S.bad = bad ? 1 : 0;
    const fade = t >= T.reset ? 1 - ramp(t, T.reset, T.reset + 0.6) : 1;
    return { S, u, checked, bad, draw: ramp(u, 0, 0.3) * fade, from, to, warn: bad ? s.warn : null };
  }

  // render
  function renderView(view, S, drawFrac, size) {
    const { x, y, w, h } = view.rect;
    const yy = H - y - h;
    renderer.setScissorTest(true);
    renderer.setViewport(x, yy, w, h); renderer.setScissor(x, yy, w, h);
    renderer.clear();
    if (drawFrac > 0 && S) {
      applyState(mat, S);
      mat.uniforms.uPx.value = h * dpr / (2 * Math.tan(vf / 2));
      mat.uniforms.uSize.value = size;
      geo.setDrawRange(0, Math.floor(N * drawFrac));
      renderer.render(scene, view.cam);
    }
  }

  let hover = null;
  function draw(t) {
    // root tile (or the hovered imagined scene, shown large)
    const R = rootState(t);
    const rv = views[0];
    let rootS = R.S, chipText = R.info.chip, chipCls = R.info.cls, hv = null;
    if (hover) {
      const n = nodeState(hover.r, hover.k, Math.max(t, T.node(hover.r, hover.k) + 2));
      if (n) { hv = n; rootS = n.S; chipText = `Imagined · branch ${hover.r + 1}, step ${hover.k + 1}`; chipCls = "imag"; }
    }
    const rk = hover ? `h${hover.r},${hover.k}` : rootKey(t);
    if (lastKey.get("root") !== rk || dirty) { renderView(rv, rootS, 1, 1); lastKey.set("root", rk); }
    rootChip.textContent = chipText;
    rootTile.className = "hx-root " + chipCls;

    // root overlays: candidate arcs + badges, pallet tags
    const showArcs = !hover;
    BRANCHES.forEach((b, r) => {
      const a = R.info.arcs.find(x => x.r === r);
      const A = arcs[r], bd = D.candBadges[r];
      if (!a || !showArcs) { A.halo.style.opacity = A.line.style.opacity = 0; bd.style.opacity = 0; return; }
      const { d, apex } = arcD(a.a, a.b, rv, a.f);
      A.halo.setAttribute("d", d); A.line.setAttribute("d", d);
      A.halo.style.opacity = A.line.style.opacity = a.op;
      // badge at the arc's apex; nudge the two arcs that share a box apart
      bd.style.opacity = a.op;
      bd.style.transform = `translate(${apex[0].toFixed(1)}px, ${apex[1].toFixed(1)}px) translate(-50%, -50%)`;
    });
    if (R.info.win && showArcs) {
      const { d } = arcD(R.info.win.a, R.info.win.b, rv, R.info.win.f);
      actArc.halo.setAttribute("d", d); actArc.line.setAttribute("d", d);
      actArc.halo.style.opacity = actArc.line.style.opacity = R.info.win.op;
    } else actArc.halo.style.opacity = actArc.line.style.opacity = 0;
    meta.pallets.forEach((p, i) => {
      const q = proj(new THREE.Vector3(p.center[0] - 0.62, p.center[1], 0.05), rv);
      D.palTags[i].style.transform = `translate(${q[0].toFixed(1)}px, ${q[1].toFixed(1)}px) translate(-50%, -50%)`;
    });

    // tree
    let ring = 0;
    const warnList = [];
    BRANCHES.forEach((b, r) => {
      const rowEl = D.rows.children[r];
      const badAt = b.steps.findIndex(s => s.warn);
      const badT = badAt >= 0 ? T.node(r, badAt) + T.CHECK : Infinity;
      // root -> first node edge
      const n0 = views[1 + r * DEPTH];
      const e = ramp(t, T.edge(r), T.edge(r) + 0.6) * (t >= T.reset ? 1 - ramp(t, T.reset, T.reset + 0.6) : 1);
      const x0 = rv.rect.x + rv.rect.w + 1, y0 = rv.rect.y + rv.rect.h / 2;
      const x1 = n0.rect.x - 1, y1 = n0.rect.y + n0.rect.h / 2;
      const mx = (x0 + x1) / 2;
      const re = rootEdges[r];
      re.setAttribute("d", `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`);
      re.style.strokeDasharray = "1000"; re.style.strokeDashoffset = String(1000 * (1 - e));
      re.style.opacity = e > 0 ? 1 : 0;
      const lab0 = D.edgeLabels[r][0];
      lab0.style.opacity = ramp(t, T.edge(r) + 0.3, T.edge(r) + 0.6) * (t >= T.reset ? 1 - ramp(t, T.reset, T.reset + 0.5) : 1);
      lab0.style.transform = `translate(${(x1 - 10).toFixed(1)}px, ${(y1 - 8).toFixed(1)}px) translate(-100%, -100%)`;

      for (let k = 0; k < DEPTH; k++) {
        const view = views[1 + r * DEPTH + k], el = nodeAt(r, k);
        const n = nodeState(r, k, t);
        const cut = t >= badT && k > badAt;
        // edge between node k-1 and k
        if (k > 0 && b.steps[k]) {
          const pv = views[r * DEPTH + k];
          const ee = ramp(t, T.node(r, k) - 0.45, T.node(r, k)) * (t >= T.reset ? 1 - ramp(t, T.reset, T.reset + 0.6) : 1);
          const ax = pv.rect.x + pv.rect.w + 1, ay = pv.rect.y + pv.rect.h / 2, bx = view.rect.x - 1;
          const ne = nodeEdges[r][k];
          ne.setAttribute("d", `M${ax},${ay} L${ax + (bx - ax) * ee},${ay}`);
          ne.style.opacity = ee > 0 ? 1 : 0;
          const lab = D.edgeLabels[r][k];
          lab.style.opacity = ramp(ee, 0.5, 1);
          lab.style.transform = `translate(${((ax + bx) / 2).toFixed(1)}px, ${(ay - 7).toFixed(1)}px) translate(-50%, -100%)`;
        }
        const key = n ? (n.u < 1.3 || t >= T.reset ? `a${t.toFixed(3)}` : `s${n.bad ? 1 : 0}`) : "empty";
        if (lastKey.get(view.key) !== key || dirty) {
          renderView(view, n?.S, n ? n.draw : 0, 1.45);
          lastKey.set(view.key, key);
        }
        const live = !!n && t < T.reset + 0.6;
        el.className = "hx-node" + (live ? " live" : "") + (n && n.checked && t < T.reset ? (n.bad ? " bad" : " ok") : "") +
          (cut && t < T.reset ? " cut" : "") + (hover && hover.r === r && hover.k === k ? " hov" : "");
        el.querySelector(".chk").innerHTML = n && n.checked ? (n.bad ? ICON.bad : ICON.ok) : "";
        if (n && n.warn && t < T.reset) for (const bi of n.warn) warnList.push({ v: new THREE.Vector3(n.S.pos[bi].x, n.S.pos[bi].y, n.S.pos[bi].z), view, r: Math.max(5, view.rect.w * 0.07) });
      }
      // outcome column
      const sumEl = rowEl.querySelector(".hx-sum");
      const lastT = T.node(r, b.steps.length - 1) + T.CHECK;
      const shownSum = !b.bad && t >= T.choose + r * 0.12 && t < T.reset;
      sumEl.innerHTML = shownSum ? `<span class="lbl">Σ</span>${b.sum.toFixed(2)}` : (b.bad && t >= lastT && t < T.reset ? `<span class="x">Dead end</span><span class="why"><i class="sw yellow"></i>no pallet left</span>` : "");
      rowEl.classList.toggle("win", r === WIN && t >= T.choose + 0.9 && t < T.reset);
      rowEl.classList.toggle("lose", r !== WIN && t >= T.choose + 0.9 && t < T.reset);
      rowEl.classList.toggle("dead", t >= badT && t < T.reset);
      rowEl.classList.toggle("shown", t >= T.edge(r) && t < T.reset + 0.6);
      re.classList.toggle("win", r === WIN && t >= T.choose + 0.9 && t < T.reset);
      re.classList.toggle("dead", t >= badT && t < T.reset);
      lab0.classList.toggle("win", r === WIN && t >= T.choose + 0.9 && t < T.reset);
      lab0.classList.toggle("dead", t >= badT && t < T.reset);
    });
    // hovered node on the large tile: ring the warned boxes there too
    if (hv && hv.warn) for (const bi of hv.warn) warnList.push({ v: hv.S.pos[bi].clone(), view: rv, r: rv.rect.w * 0.045 });
    warnRings.forEach((c, i) => {
      const w = warnList[i];
      if (!w) { c.style.opacity = 0; return; }
      const q = proj(w.v, w.view);
      c.setAttribute("cx", q[0].toFixed(1)); c.setAttribute("cy", q[1].toFixed(1)); c.setAttribute("r", w.r.toFixed(1));
      c.style.opacity = 1;
    });
    root.classList.toggle("peek", !!hv);
    root.classList.toggle("pre", t < T.edge(0));
    bar.update(t);
    dirty = false;
  }
  function rootKey(t) {
    const anim = (t >= T.cand(0) && t < T.cand(3) + 0.6) || (t >= T.choose && t < T.land + 0.7) || t >= T.reset;
    return anim ? `a${t.toFixed(3)}` : t < T.cand(0) ? "obs" : t < T.choose ? "cand" : "done";
  }

  // playback
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = reduce ? T.land + 1 : 0;
  let playing = !reduce, visible = true, last = performance.now();
  const setPlaying = p => { playing = p; bar.setPlaying(p); };
  setPlaying(playing);
  bar.onToggle = () => { if (!playing && t >= T.END - 0.05) t = 0; setPlaying(!playing); };
  bar.onSeek = tt => { t = tt; draw(t); };
  let resumeAfterHover = false;
  const peek = (r, k) => {
    if (!nodeState(r, k, t)) return false;
    if (!hover) resumeAfterHover = playing;
    hover = { r, k }; setPlaying(false); draw(t); return true;
  };
  const unpeek = () => { if (!hover) return; hover = null; if (resumeAfterHover) setPlaying(true); draw(t); };
  nodes.forEach(n => {
    const r = +n.dataset.r, k = +n.dataset.k;
    n.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") peek(r, k); });
    n.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") unpeek(); });
    // touch: tap a scene to enlarge it, tap it again (or anywhere else) to go back
    n.addEventListener("click", e => {
      if (e.pointerType === "mouse") return;
      e.stopPropagation();
      if (hover && hover.r === r && hover.k === k) unpeek(); else peek(r, k);
    });
  });
  document.addEventListener("click", e => { if (hover && !e.target.closest(".hx-node")) unpeek(); });
  new ResizeObserver(() => { layout(); draw(t); }).observe(body);
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.05 }).observe(root);
  layout();
  root.classList.add("ready");
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (playing && visible && !document.hidden) {
      t += dt;
      if (t >= T.END) t = 0;
      draw(t);
    } else if (dirty) draw(t);
    requestAnimationFrame(loop);
  }
  draw(t);
  requestAnimationFrame(loop);
}

// phase bar
function buildBar(el) {
  const list = el.querySelector(".hx-phases");
  list.innerHTML = PHASES.map((p, i) => `<li><button type="button" data-i="${i}"><span class="n">${i + 1}</span><span class="lbl">${p.label}</span><span class="lbl-s">${p.short}</span><span class="trk"><span class="fill"></span></span></button></li>`).join("");
  const btns = [...list.querySelectorAll("button")];
  const play = el.querySelector(".hx-play");
  const api = {
    onSeek: null, onToggle: null,
    setPlaying(p) { play.setAttribute("aria-label", p ? "Pause" : "Play"); play.classList.toggle("paused", !p); },
    update(t) {
      btns.forEach((b, i) => {
        const t0 = PHASES[i].t, t1 = i + 1 < PHASES.length ? PHASES[i + 1].t : T.reset;
        b.querySelector(".fill").style.transform = `scaleX(${clamp01((t - t0) / (t1 - t0))})`;
        b.classList.toggle("on", t >= t0 && t < t1);
        b.classList.toggle("past", t >= t1);
      });
    },
  };
  play.addEventListener("click", () => api.onToggle && api.onToggle());
  btns.forEach((b, i) => b.addEventListener("click", () => api.onSeek && api.onSeek(PHASES[i].t + (i === 0 ? 0 : 0.01))));
  return api;
}

if (root) init().catch(err => { console.error(err); root.classList.add("failed"); });
