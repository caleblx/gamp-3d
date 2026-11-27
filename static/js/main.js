// Architecture diagram, results charts, BibTeX copy and the contents sidebar.
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const fmt = (v, d) => v.toFixed(d);

  // architecture
  function arch() {
    const host = document.getElementById("arch-svg");
    if (!host) return;
    const svg = el("svg", { viewBox: "0 0 1062 418", role: "img", "aria-label": "GAMP-3D architecture diagram" });
    const defs = el("defs", {}, svg);
    const mk = el("marker", { id: "ah", viewBox: "0 0 8 8", refX: "7", refY: "4", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0.8 L7,4 L0,7.2", fill: "none", stroke: "#86868b", "stroke-width": "1.3", "stroke-linecap": "round", "stroke-linejoin": "round" }, mk);
    const box = (g, x, y, w, h, t1, t2, cls = "") => {
      const b = el("g", { class: "a-box " + cls }, g);
      el("rect", { x, y, width: w, height: h, rx: 9 }, b);
      if (t2) {
        el("text", { x: x + w / 2, y: y + h / 2 - 7 }, b).textContent = t1;
        el("text", { x: x + w / 2, y: y + h / 2 + 9, class: "sub" }, b).textContent = t2;
      } else el("text", { x: x + w / 2, y: y + h / 2 }, b).textContent = t1;
      return b;
    };
    const line = (g, pts, arrow = true) => el("path", { d: "M" + pts.map(p => p.join(",")).join("L"), class: "a-line", "marker-end": arrow ? "url(#ah)" : "" }, g);
    const label = (g, x, y, t) => { el("text", { x, y, class: "a-label" }, g).textContent = t; };

    // shared input + backbone
    const shared = el("g", {}, svg);
    const cp = el("clipPath", { id: "cloudclip" }, defs); el("rect", { x: 0, y: 138, width: 140, height: 105, rx: 10 }, cp);
    el("image", { href: "static/img/cloud.jpg", x: 0, y: 138, width: 140, height: 105, preserveAspectRatio: "xMidYMid slice", "clip-path": "url(#cloudclip)" }, shared);
    el("rect", { x: 0, y: 138, width: 140, height: 105, rx: 10, fill: "none", stroke: "#e5e5ea" }, shared);
    const t1 = el("text", { x: 70, y: 262, "text-anchor": "middle", "font-size": "12", fill: "#424245" }, shared); t1.textContent = "Fused RGB point cloud";
    const t2 = el("text", { x: 70, y: 278, "text-anchor": "middle", "font-size": "10.5", fill: "#86868b" }, shared); t2.textContent = "from posed RGB-D views";
    line(shared, [[142, 190], [168, 190]]);
    const bb = el("g", { class: "a-box shared" }, shared);
    el("rect", { x: 172, y: 40, width: 58, height: 306, rx: 11 }, bb);
    const vt = el("text", { x: 201, y: 193, transform: "rotate(-90 201 193)" }, bb); vt.textContent = "Shared PTv3 encoder";
    const vt2 = el("text", { x: 218, y: 193, transform: "rotate(-90 218 193)", class: "sub" }, bb); vt2.textContent = "scene tokens";

    const C1 = 372, C2 = 532, C3 = 692, CO = 856, WC = 142, WO = 200;
    const rows = { policy: 40, consistency: 170, transition: 290 }, RH = 56;
    const mid = k => rows[k] + RH / 2;

    // policy
    const P = el("g", { class: "a-row", "data-k": "policy" }, svg);
    label(P, 246, rows.policy - 9, "Policy Network");
    line(P, [[230, mid("policy")], [244, mid("policy")]]);
    box(P, 246, rows.policy, 104, RH, "Adapter", "256 state tokens");
    line(P, [[350, mid("policy")], [C1 - 2, mid("policy")]]);
    box(P, C1, rows.policy, WC, RH, "Scene Entity Parser", "100 queries");
    line(P, [[C1 + WC, mid("policy")], [C2 - 2, mid("policy")]]);
    box(P, C2, rows.policy, WC, RH, "Shared Mask Decoder", "masks + attributes");
    line(P, [[C2 + WC, mid("policy")], [C3 - 2, mid("policy")]]);
    box(P, C3, rows.policy, WC, RH, "Action Scorer", "task-conditioned");
    line(P, [[C3 + WC, mid("policy")], [CO - 2, mid("policy")]]);
    box(P, CO, rows.policy, WO, RH, "Pickup and putdown masks", "entity masks, pair scores", "out");

    // language (policy + consistency)
    const Lg = el("g", { class: "a-lang" }, svg);
    box(Lg, C2 + 34, 116, C3 + WC - C2 - 34, 34, "Goal text  ·  frozen RoBERTa-base", null, "lang");
    line(Lg, [[C3 + WC / 2, 116], [C3 + WC / 2, rows.policy + RH + 2]]);
    line(Lg, [[C2 + WC / 2 + 20, 150], [C2 + WC / 2 + 20, rows.consistency - 2]]);

    // consistency
    const Cn = el("g", { class: "a-row", "data-k": "consistency" }, svg);
    label(Cn, 246, rows.consistency - 9, "Consistency Network");
    line(Cn, [[230, mid("consistency")], [244, mid("consistency")]]);
    box(Cn, 246, rows.consistency, 104, RH, "Adapter", "256 state tokens");
    line(Cn, [[350, mid("consistency")], [C2 - 2, mid("consistency")]]);
    box(Cn, C2, rows.consistency, WC, RH, "Aggregator", "1 query, cross-attention");
    line(Cn, [[C2 + WC, mid("consistency")], [C3 - 2, mid("consistency")]]);
    box(Cn, C3, rows.consistency, WC, RH, "Linear", null);
    line(Cn, [[C3 + WC, mid("consistency")], [CO - 2, mid("consistency")]]);
    box(Cn, CO, rows.consistency, WO, RH, "Consistency probability", "is the goal still reachable?", "out");

    // transition
    const Tn = el("g", { class: "a-row", "data-k": "transition" }, svg);
    label(Tn, 246, rows.transition - 9, "Transition Network");
    line(Tn, [[230, mid("transition")], [244, mid("transition")]]);
    box(Tn, 246, rows.transition, 104, RH, "Adapter", "256 state tokens");
    line(Tn, [[350, mid("transition")], [C1 - 2, mid("transition")]]);
    box(Tn, C1, rows.transition, WC, RH, "Latent Dynamics", "state + action tokens");
    box(Tn, C1, 372, WC, 40, "Action Encoder", "candidate masks", "lang");
    line(Tn, [[C1 + WC / 2, 372], [C1 + WC / 2, rows.transition + RH + 2]]);
    line(Tn, [[C1 + WC, mid("transition")], [C2 - 2, mid("transition")]]);
    box(Tn, C2, rows.transition, WC, RH, "Seed Decoders", "64 points per region");
    line(Tn, [[C2 + WC, mid("transition")], [C3 - 2, mid("transition")]]);
    box(Tn, C3, rows.transition, WC, RH, "Point Decoder", "128 → 16,384 points");
    line(Tn, [[C3 + WC, mid("transition")], [CO - 2, mid("transition")]]);
    box(Tn, CO, rows.transition, WO, RH, "Next-state crops", "pickup and putdown regions", "out");

    host.appendChild(svg);
    const fig = document.getElementById("arch");
    fig.dataset.k = "all";
    const tabs = [...fig.querySelectorAll(".arch-tabs button")];
    const set = k => { fig.dataset.k = k; tabs.forEach(b => b.setAttribute("aria-selected", b.dataset.k === k)); };
    tabs.forEach(b => b.addEventListener("click", () => set(b.dataset.k)));
    svg.querySelectorAll(".a-row").forEach(r => {
      r.addEventListener("mouseenter", () => { if (fig.dataset.sticky !== "1") fig.dataset.k = r.dataset.k; });
      r.addEventListener("mouseleave", () => { fig.dataset.k = tabs.find(b => b.getAttribute("aria-selected") === "true").dataset.k; });
    });
  }

  // charts
  const C = { gamp: "#554fd9", ramp: "#a1a1a6", ptr: "#d2d2d7", inv: "#2a78d6", con: "#eb6834", dead: "#9a9aa0" };
  const DATA = {
    valid: {
      cats: ["1–10", "11–20", "21–30", "All"],
      series: [
        { k: "GAMP-3D", c: C.gamp, v: [99.4, 98.9, 98.1, 98.7] },
        { k: "RAMP-3D", c: C.ramp, v: [97.9, 97.1, 94.4, 96.8] },
        { k: "2D-pointer", c: C.ptr, v: [42.4, 39.2, 43.1, 41.4] },
      ],
    },
    err: {
      cats: ["Pallet cell", "Box (stacking)", "All"],
      series: [
        { k: "GAMP-3D", c: C.gamp, v: [0.081, 0.069, 0.074], sd: [0.08, 0.07, 0.07] },
        { k: "RAMP-3D", c: C.ramp, v: [0.167, 0.124, 0.142], sd: [0.11, 0.08, 0.09] },
        { k: "2D-pointer", c: C.ptr, v: [0.125, 0.132, 0.129], sd: [0.06, 0.07, 0.07] },
      ],
    },
    fail: {
      rows: [
        { k: "RAMP-3D", s: "reactive", v: [15, 55, 11] },
        { k: "GAMP-3D", s: "reactive", v: [1, 39, 7] },
        { k: "GAMP-3D", s: "D = 1, B = 4", v: [0, 7, 0] },
        { k: "GAMP-3D", s: "D = 4, B = 4", v: [0, 2, 0], best: true },
        { k: "GAMP-3D", s: "D = 6, B = 4", v: [0, 11, 0] },
      ],
      types: [{ k: "Invalid action", c: C.inv }, { k: "Constraint violation", c: C.con }, { k: "Dead end", c: C.dead }],
    },
  };

  function tip(fig) {
    let t = fig.querySelector(".tip");
    if (!t) { t = document.createElement("div"); t.className = "tip"; fig.appendChild(t); }
    return {
      show(html, x, y) { t.innerHTML = html; t.style.left = x + "px"; t.style.top = y + "px"; t.classList.add("on"); fig.classList.add("hovering"); },
      hide() { t.classList.remove("on"); fig.classList.remove("hovering"); fig.querySelectorAll(".mark.hl").forEach(m => m.classList.remove("hl")); },
    };
  }
  function legend(fig, items, before) {
    const ul = document.createElement("ul"); ul.className = "c-leg";
    ul.innerHTML = items.map(i => `<li><i class="${i.line ? "ln" : ""}" style="background:${i.c}"></i>${i.k}</li>`).join("");
    fig.insertBefore(ul, before || null);
  }
  function tableToggle(fig, head, rows) {
    const b = document.createElement("button"); b.type = "button"; b.className = "tbl-toggle"; b.textContent = "Show as table";
    const t = document.createElement("table"); t.className = "data-tbl"; t.hidden = true;
    t.innerHTML = `<thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>`;
    b.addEventListener("click", () => { t.hidden = !t.hidden; b.textContent = t.hidden ? "Show as table" : "Hide table"; });
    fig.append(b, t);
  }
  const roundedTop = (x, y, w, h, r) => {             // bar with 4px rounded data end (top), square base
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  };
  const roundedRight = (x, y, w, h, r) => {
    r = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  };

  function chartValid() {
    const fig = document.getElementById("ch-valid"); if (!fig) return;
    const D = DATA.valid, W = 760, H = 300, m = { l: 36, r: 8, t: 22, b: 30 };
    const cap = fig.querySelector("figcaption");
    legend(fig, D.series, cap.nextSibling);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Grouped bar chart of one-step validity" });
    const ih = H - m.t - m.b, iw = W - m.l - m.r, y = v => m.t + ih * (1 - v / 100);
    const ax = el("g", { class: "c-axis" }, svg);
    [0, 25, 50, 75, 100].forEach(v => {
      el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === 0 ? "base" : "" }, ax);
      el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, ax).textContent = v;
    });
    const gw = iw / D.cats.length, bw = Math.min(46, (gw - 34) / 3), gap = 2;
    const T = tip(fig);
    D.cats.forEach((cat, ci) => {
      const gx = m.l + gw * ci + (gw - (bw * 3 + gap * 2)) / 2;
      el("text", { x: m.l + gw * ci + gw / 2, y: H - 8, "text-anchor": "middle", class: "c-cat" + (cat === "All" ? "" : "") }, svg).textContent = cat === "All" ? "All scenes" : cat + " boxes";
      D.series.forEach((s, si) => {
        const v = s.v[ci], x = gx + si * (bw + gap);
        const p = el("path", { d: roundedTop(x, y(v), bw, y(0) - y(v), 4), fill: s.c, class: "mark" }, svg);
        el("text", { x: x + bw / 2, y: y(v) - 6, "text-anchor": "middle", class: "c-val" + (si === 0 ? " strong" : "") }, svg).textContent = fmt(v, 1);
        const hit = el("rect", { x, y: m.t, width: bw + gap, height: ih, class: "hit" }, svg);
        hit.addEventListener("mouseenter", () => { p.classList.add("hl"); T.show(`<b>${s.k}</b><br><span class="k">${cat === "All" ? "All scenes" : cat + " boxes"}</span> ${fmt(v, 1)}%`, (x + bw / 2) / W * fig.clientWidth, y(v) / H * svg.clientHeight + svg.offsetTop); });
        hit.addEventListener("mouseleave", T.hide);
      });
    });
    fig.insertBefore(svg, cap.nextSibling.nextSibling);
    tableToggle(fig, ["Boxes", ...D.series.map(s => s.k)], D.cats.map((c, i) => [c, ...D.series.map(s => fmt(s.v[i], 1))]));
  }

  function chartErr() {
    const fig = document.getElementById("ch-err"); if (!fig) return;
    const D = DATA.err, W = 760, rowH = 19, gH = rowH * 3 + 2 * 2, gGap = 22, m = { l: 112, r: 70, t: 4, b: 26 };
    const H = m.t + D.cats.length * gH + (D.cats.length - 1) * gGap + m.b;
    const cap = fig.querySelector("figcaption");
    legend(fig, D.series, cap.nextSibling);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Bar chart of putdown error" });
    const iw = W - m.l - m.r, x = v => m.l + iw * v / 0.2;
    const ax = el("g", { class: "c-axis" }, svg);
    [0, 0.05, 0.1, 0.15, 0.2].forEach(v => {
      el("line", { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b + 4, class: v === 0 ? "base" : "" }, ax);
      el("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, ax).textContent = v === 0 ? "0" : fmt(v, 2) + " m";
    });
    const T = tip(fig);
    D.cats.forEach((cat, ci) => {
      const gy = m.t + ci * (gH + gGap);
      el("text", { x: m.l - 12, y: gy + gH / 2 + 4, "text-anchor": "end", class: "c-cat" }, svg).textContent = cat;
      D.series.forEach((s, si) => {
        const v = s.v[ci], yy = gy + si * (rowH + 2);
        const p = el("path", { d: roundedRight(x(0), yy, x(v) - x(0), rowH, 4), fill: s.c, class: "mark" }, svg);
        el("text", { x: x(v) + 6, y: yy + rowH / 2 + 4, class: "c-val" + (si === 0 ? " strong" : "") }, svg).textContent = fmt(v, 3);
        const hit = el("rect", { x: m.l, y: yy - 1, width: iw, height: rowH + 2, class: "hit" }, svg);
        hit.addEventListener("mouseenter", () => { p.classList.add("hl"); T.show(`<b>${s.k}</b> · ${cat}<br>${fmt(v, 3)} m <span class="k">± ${fmt(s.sd[ci], 2)}</span>`, x(v) / W * fig.clientWidth, yy / H * svg.clientHeight + svg.offsetTop); });
        hit.addEventListener("mouseleave", T.hide);
      });
    });
    fig.insertBefore(svg, cap.nextSibling.nextSibling);
    tableToggle(fig, ["Putdown target", ...D.series.map(s => s.k + " (m)")], D.cats.map((c, i) => [c, ...D.series.map(s => `${fmt(s.v[i], 3)} ± ${fmt(s.sd[i], 2)}`)]));
  }

  function chartFail() {
    const fig = document.getElementById("ch-fail"); if (!fig) return;
    const D = DATA.fail, W = 760, rowH = 26, gap = 12, m = { l: 150, r: 86, t: 4, b: 26 };
    const H = m.t + D.rows.length * rowH + (D.rows.length - 1) * gap + m.b;
    const cap = fig.querySelector("figcaption");
    legend(fig, D.types, cap.nextSibling);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Stacked bar chart of failed rollouts" });
    const iw = W - m.l - m.r, x = v => m.l + iw * v / 90;
    const ax = el("g", { class: "c-axis" }, svg);
    [0, 20, 40, 60, 80].forEach(v => {
      el("line", { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b + 4, class: v === 0 ? "base" : "" }, ax);
      el("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, ax).textContent = v;
    });
    const T = tip(fig);
    D.rows.forEach((r, ri) => {
      const yy = m.t + ri * (rowH + gap);
      const lab = el("text", { x: m.l - 12, y: yy + rowH / 2 - 2, "text-anchor": "end", class: "c-cat" }, svg); lab.textContent = r.k;
      el("text", { x: m.l - 12, y: yy + rowH / 2 + 12, "text-anchor": "end", class: "c-cat sub" }, svg).textContent = r.s;
      let acc = 0;
      const total = r.v.reduce((a, b) => a + b, 0);
      const segs = r.v.map((v, ti) => ({ v, ti })).filter(s => s.v > 0);
      segs.forEach((s, si) => {
        const x0 = x(acc) + (si > 0 ? 1 : 0), x1 = x(acc + s.v) - (si < segs.length - 1 ? 1 : 0);
        const last = si === segs.length - 1;
        const d = last ? roundedRight(x0, yy, Math.max(1, x1 - x0), rowH, 4) : `M${x0},${yy}H${x1}V${yy + rowH}H${x0}Z`;
        const p = el("path", { d, fill: D.types[s.ti].c, class: "mark" }, svg);
        const hit = el("rect", { x: x0, y: yy, width: Math.max(8, x1 - x0), height: rowH, class: "hit" }, svg);
        hit.addEventListener("mouseenter", () => { p.classList.add("hl"); T.show(`<b>${r.k}</b> <span class="k">${r.s}</span><br>${D.types[s.ti].k}: ${s.v} of 500`, (x0 + x1) / 2 / W * fig.clientWidth, yy / H * svg.clientHeight + svg.offsetTop); });
        hit.addEventListener("mouseleave", T.hide);
        acc += s.v;
      });
      el("text", { x: x(total) + 8, y: yy + rowH / 2 + 4, class: "c-val" + (r.best ? " strong" : "") }, svg).textContent = `${total}  (${fmt(total / 5, 1)}%)`;
    });
    fig.insertBefore(svg, cap.nextSibling.nextSibling);
    tableToggle(fig, ["Planner", ...D.types.map(t => t.k), "Total"], D.rows.map(r => [`${r.k}, ${r.s}`, ...r.v, r.v.reduce((a, b) => a + b, 0)]));
  }

  function lineChart(host, o) {
    const W = 360, H = 230, m = { l: 40, r: 64, t: 12, b: 28 };
    const h4 = document.createElement("h4"); h4.textContent = o.title; host.appendChild(h4);
    const ul = document.createElement("ul"); ul.className = "c-leg";
    ul.innerHTML = o.series.map(s => `<li><i class="ln" style="background:${s.c}"></i>${s.k}</li>`).join("");
    host.appendChild(ul);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.title });
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const x = v => m.l + iw * (v - o.x[0]) / (o.x[o.x.length - 1] - o.x[0]);
    const y = v => m.t + ih * (1 - (v - o.y[0]) / (o.y[1] - o.y[0]));
    const ax = el("g", { class: "c-axis" }, svg);
    o.yt.forEach(v => {
      el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === o.y[0] ? "base" : "" }, ax);
      el("text", { x: m.l - 7, y: y(v) + 4, "text-anchor": "end" }, ax).textContent = o.yf(v);
    });
    o.x.forEach(v => { el("text", { x: x(v), y: H - 9, "text-anchor": "middle" }, ax).textContent = v; });
    el("text", { x: W - m.r + 8, y: H - 9 }, ax).textContent = "N";
    const cross = el("line", { y1: m.t, y2: m.t + ih, stroke: "#86868b", "stroke-width": 1, "stroke-dasharray": "2 3", opacity: 0 }, svg);
    const dots = [];
    o.series.forEach(s => {
      const pts = s.v.map((v, i) => v == null ? null : [x(o.x[i]), y(v)]).filter(Boolean);
      el("path", { d: "M" + pts.map(p => p.map(n => n.toFixed(1)).join(",")).join("L"), fill: "none", stroke: s.c, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", class: "mark" }, svg);
      pts.forEach(p => el("circle", { cx: p[0], cy: p[1], r: 2.6, fill: s.c, stroke: "#ffffff", "stroke-width": 1.5 }, svg));
      const lp = pts[pts.length - 1];
      el("text", { x: lp[0] + 8, y: lp[1] + 4 + (s.dy || 0), class: "c-val strong", fill: "#1d1d1f" }, svg).textContent = o.vf(s.v[s.v.length - 1]);
      dots.push(el("circle", { r: 4.5, fill: s.c, stroke: "#fff", "stroke-width": 2, opacity: 0 }, svg));
    });
    host.appendChild(svg);
    host.style.position = "relative";
    const T = tip(host);
    const hit = el("rect", { x: m.l, y: m.t, width: iw, height: ih, class: "hit" }, svg);
    hit.addEventListener("mousemove", e => {
      const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
      let bi = 0; o.x.forEach((v, i) => { if (Math.abs(x(v) - px) < Math.abs(x(o.x[bi]) - px)) bi = i; });
      const cx = x(o.x[bi]);
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("opacity", 1);
      o.series.forEach((s, si) => {
        const v = s.v[bi];
        if (v == null) { dots[si].setAttribute("opacity", 0); return; }
        dots[si].setAttribute("cx", cx); dots[si].setAttribute("cy", y(v)); dots[si].setAttribute("opacity", 1);
      });
      const rows = o.series.filter(s => s.v[bi] != null).map(s => `<span class="k">${s.k}</span> ${o.vf(s.v[bi])}`).join("<br>");
      host.querySelector(".tip").innerHTML = `<b>N = ${o.x[bi]}</b><br>${rows}`;
      T.show(`<b>N = ${o.x[bi]}</b><br>${rows}`, cx / W * r.width, svg.offsetTop + m.t);
      host.classList.remove("hovering");
    });
    hit.addEventListener("mouseleave", () => { T.hide(); cross.setAttribute("opacity", 0); dots.forEach(d => d.setAttribute("opacity", 0)); });
  }

  function chartDrift() {
    const fig = document.getElementById("ch-drift"); if (!fig) return;
    const N = [0, 1, 2, 3, 4, 6, 8];
    lineChart(document.getElementById("ch-drift-a"), {
      title: "Valid action rate (%)", x: N, y: [60, 100], yt: [60, 70, 80, 90, 100], yf: v => v, vf: v => fmt(v, 1),
      series: [{ k: "1-step lookahead", c: C.gamp, v: [99.96, 99.43, 98.20, 93.95, 87.08, 80.18, 73.50], dy: -4 },
               { k: "Greedy", c: C.ramp, v: [98.83, 98.11, 96.48, 90.44, 85.38, 77.06, 68.78], dy: 6 }],
    });
    lineChart(document.getElementById("ch-drift-b"), {
      title: "Consistency predictor (%)", x: N, y: [80, 100], yt: [80, 85, 90, 95, 100], yf: v => v, vf: v => fmt(v, 1),
      series: [{ k: "Balanced accuracy", c: C.gamp, v: [99.7, 99.6, 99.3, 98.9, 98.5, 95.8, 89.8] },
               { k: "AU-ROC", c: C.ramp, v: [99.8, 99.3, 98.8, 97.9, 97.1, 93.1, 83.1] }],
    });
    lineChart(document.getElementById("ch-drift-c"), {
      title: "Chamfer distance of predicted crops (m)", x: N, y: [0, 0.06], yt: [0, 0.02, 0.04, 0.06], yf: v => v === 0 ? "0" : fmt(v, 2), vf: v => fmt(v, 3),
      series: [{ k: "Putdown", c: C.gamp, v: [null, 0.028, 0.032, 0.035, 0.038, 0.046, 0.051], dy: -3 },
               { k: "Pickup", c: C.ramp, v: [null, 0.023, 0.030, 0.032, 0.035, 0.040, 0.043], dy: 7 }],
    });
    tableToggle(fig, ["N", "Valid, greedy", "Valid, lookahead", "Consistency bal. acc.", "Consistency AU-ROC", "Chamfer pickup (m)", "Chamfer putdown (m)"],
      N.map((n, i) => [n, [98.83, 98.11, 96.48, 90.44, 85.38, 77.06, 68.78][i], [99.96, 99.43, 98.20, 93.95, 87.08, 80.18, 73.50][i],
        [99.7, 99.6, 99.3, 98.9, 98.5, 95.8, 89.8][i], [99.8, 99.3, 98.8, 97.9, 97.1, 93.1, 83.1][i],
        ["–", 0.023, 0.030, 0.032, 0.035, 0.040, 0.043][i], ["–", 0.028, 0.032, 0.035, 0.038, 0.046, 0.051][i]]));
  }

  // bibtex
  function copy() {
    document.querySelectorAll(".copy").forEach(b => b.addEventListener("click", async () => {
      const txt = document.getElementById(b.dataset.copy).textContent;
      try { await navigator.clipboard.writeText(txt); b.textContent = "Copied"; }
      catch (e) { b.textContent = "Select and copy"; }
      setTimeout(() => { b.textContent = "Copy"; }, 1600);
    }));
  }

  // contents sidebar: appears once the hero and stats have scrolled away, highlights the current section
  function toc() {
    const nav = document.getElementById("toc"), title = nav && nav.querySelector(".toc-title");
    const anchor = document.querySelector("#abstract p");
    if (!nav || !anchor) return;
    const PIN = 48;                                   // where the menu stays once the abstract has scrolled past
    // offset from an element's top to its cap height (Inter metrics)
    const capTop = el => { const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.2;
      return (lh - 1.211 * fs) / 2 + (0.969 - 0.727) * fs; };
    const links = [...nav.querySelectorAll("ol a")];
    // the title takes you back to the top of the page
    title.addEventListener("click", e => {
      e.preventDefault();
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    });
    const targets = links.map(a => document.getElementById(a.getAttribute("href").slice(1)));
    let raf = 0;
    const update = () => {
      raf = 0;
      // the menu's first line sits level with the first line of the abstract text, then pins to the top of the window
      const top = Math.max(PIN, anchor.getBoundingClientRect().top + capTop(anchor) - capTop(title));
      nav.style.top = top + "px";
      const line = innerHeight * 0.3;
      let cur = 0;
      targets.forEach((t, i) => { if (t && t.getBoundingClientRect().top <= line) cur = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = targets.length - 1;
      links.forEach((a, i) => a.classList.toggle("on", i === cur));
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(update); };
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    update();
  }

  arch(); chartValid(); chartErr(); chartFail(); chartDrift(); copy(); toc();
})();
