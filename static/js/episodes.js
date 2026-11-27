// Episode player: tabs, status chip and progress bar, synced to the timings in episodes.json.
(() => {
  const root = document.getElementById("ep");
  if (!root) return;
  const BASE = "static/episodes/";
  const tabs = root.querySelector(".ep-tabs"), goal = root.querySelector(".ep-goal b");
  const video = root.querySelector("video"), chip = root.querySelector(".ep-chip");
  const prog = root.querySelector(".ep-prog"), fill = prog.querySelector(".fill"), ticks = prog.querySelector(".ticks");
  const play = root.querySelector(".hx-play");
  let EP = [], cur = -1, visible = false, userPaused = false, lastKey = "";

  const setPlayIcon = () => { const p = !video.paused; play.classList.toggle("paused", !p); play.setAttribute("aria-label", p ? "Pause" : "Play"); };

  function load(i, autoplay) {
    cur = i; lastKey = "";
    const e = EP[i];
    [...tabs.children].forEach((b, j) => b.setAttribute("aria-selected", j === i));
    goal.textContent = e.goal;
    video.poster = BASE + e.id + ".jpg";
    video.src = BASE + e.id + ".mp4";
    ticks.innerHTML = e.moves.map(m => `<i style="left:${(100 * m.t / e.duration).toFixed(2)}%"></i>`).join("");
    if (autoplay && visible) video.play().catch(() => {});
    update();
  }

  function update() {
    if (cur < 0) return;
    const e = EP[cur], t = video.currentTime || 0, N = e.moves.length;
    fill.style.transform = `scaleX(${Math.min(1, t / e.duration)})`;
    let k = -1;
    e.moves.forEach((m, i) => { if (t >= m.t) k = i; });
    const done = t >= e.end;
    const m = k >= 0 && !done ? e.moves[k] : null;
    let phase, text;
    if (done) { phase = "done"; text = `<i class="ck"></i>Goal reached in ${N} moves`; }
    else if (!m) { phase = "start"; text = `${e.boxes} boxes`; }
    else if (t < m.act) {
      let i = 0; m.cands.forEach((c, j) => { if (t >= c.t) i = j; });
      const c = m.cands[i], M = m.cands.length;
      if (t < c.v) { phase = "imagine"; text = `<span class="dot"></span>Candidate ${i + 1} of ${M} · predicting the result`; }
      else if (c.ok) { phase = "check"; text = `<i class="ck"></i>Kept · goal still reachable`; }
      else { phase = "bad"; text = `<i class="x"></i>Rejected · ${c.why.charAt(0).toLowerCase() + c.why.slice(1)}`; }
      phase += i;
    }
    else { phase = "act"; text = `Executing move <b>${k + 1}</b> of ${N}`; }
    const key = [cur, k, phase, done].join("|");
    if (key === lastKey) return;
    lastKey = key;
    chip.innerHTML = text;
    root.dataset.phase = phase.replace(/\d+$/, "");
  }

  fetch(BASE + "episodes.json").then(r => r.json()).then(list => {
    EP = list;
    tabs.innerHTML = EP.map(e => `<button type="button" role="tab" aria-selected="false"><b>${e.family}</b><span>${e.boxes} boxes · ${e.moves.length} moves</span></button>`).join("");
    tabs.style.setProperty("--n", EP.length);
    [...tabs.children].forEach((b, i) => b.addEventListener("click", () => { userPaused = false; load(i, true); }));
    load(0, false);
  }).catch(err => { console.error(err); root.classList.add("failed"); });

  video.addEventListener("ended", () => { if (!userPaused) setTimeout(() => { if (video.ended) load((cur + 1) % EP.length, true); }, 1200); });
  ["play", "pause"].forEach(ev => video.addEventListener(ev, setPlayIcon));
  play.addEventListener("click", () => {
    if (video.paused) { userPaused = false; if (video.ended) video.currentTime = 0; video.play().catch(() => {}); }
    else { userPaused = true; video.pause(); }
  });
  prog.addEventListener("click", e => {
    const r = prog.getBoundingClientRect(), ep = EP[cur]; if (!ep) return;
    video.currentTime = Math.max(0, Math.min(ep.duration - 0.05, (e.clientX - r.left) / r.width * ep.duration)); update();
  });
  new IntersectionObserver(es => {
    visible = es[0].isIntersecting;
    if (visible && !userPaused && video.paused && !video.ended) video.play().catch(() => {});
    if (!visible && !video.paused) video.pause();
  }, { threshold: 0.35 }).observe(root);
  (function tick() { update(); requestAnimationFrame(tick); })();
})();
