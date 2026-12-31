/* إهداء · كل عامٍ وأنتِ أجمل — cinematic New Year experience.
 * Three acts, no buttons:
 *   overture → golden title over a starry sky
 *   letter   → heartfelt Arabic letter on ivory paper (manual navigation)
 *   garden   → living ASCII lily bouquet (WebGL2) that answers the cursor, with music
 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1e-9; return [v[0] / l, v[1] / l, v[2] / l]; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ------------------------------------------------------------------ DOM
  const body = document.body;
  const skyCanvas = $('#sky');
  const fxCanvas = $('#fx');
  const stageCanvas = $('#view');
  const stageFallback = $('#stageFallback');
  const garden = $('#garden');
  const auraEl = $('#aura');
  const letter = $('#letter');
  const letterLight = $('#letterLight');
  const letterProgress = $('#letterProgress');
  const pipsEl = $('#pips');
  const ov = $('#overture');
  const ovGlow = $('#ovGlow');
  const wipeEl = $('#wipe');
  const bloomWipe = $('#bloomWipe');
  const scriptTL = $('#scriptTL');
  const scriptBR = $('#scriptBR');

  // ------------------------------------------------------------------ year & dates
  const nowDate = new Date();
  const newYear = nowDate.getMonth() === 0 ? nowDate.getFullYear() : nowDate.getFullYear() + 1;
  const arDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
  const newYearAr = arDigits(newYear);
  const prevYearAr = arDigits(newYear - 1);
  const ovYearEl = $('#ovYear'), gYearEl = $('#gYear'), letterDateEl = $('#letterDate');
  if (ovYearEl) ovYearEl.textContent = newYearAr;
  if (gYearEl) gYearEl.textContent = newYearAr;
  if (letterDateEl) letterDateEl.textContent = `ديسمبر ${prevYearAr} — يناير ${newYearAr}`;

  // handwritten corner notes (Latin script like the reference letters)
  if (scriptTL) scriptTL.textContent = 'Bonne année\nmon amour';
  if (scriptBR) scriptBR.textContent = 'I love you\nforever & always';

  // ------------------------------------------------------------------ meta + renderer
  const DEFAULT_META = {
    lilyBloom: [1, 1, 1, 1, 1, 1, 1, 1, 1], bloomStart: 0.10, bloomTime: 2.8, bloomStagger: 0.35,
    bloomBreath: 0.018, spinSpeed: 18, cameraTilt: 30, turn: 82, focal: 2740, cameraDistance: 17,
    centerHeight: 1.05, butterflyAt: [0.6, 1.5, 1.2], butterflyHeading: [0, 0, 1],
    butterflyWings: -12, wingCenter: -12, wingSwing: 24, wingRate: 0.8, hover: 0.03, hoverRate: 0.35,
  };
  const S = window.LILY_SCENE;
  const META = (S && S.meta) ? S.meta : DEFAULT_META;
  let renderer = null;
  let fallbackMode = false;

  function showFallback() {
    fallbackMode = true;
    if (stageFallback && !(window.LILY_LITE && window.LilyLite)) {
      stageFallback.src = stageFallback.dataset.src;
      stageFallback.hidden = false;
    }
    if (stageCanvas) stageCanvas.style.display = 'none';
  }
  if (S && S.meta && window.LilyRenderer) {
    try {
      renderer = new window.LilyRenderer(stageCanvas, { transparent: true });
    } catch (err) {
      console.warn('WebGL2 renderer unavailable — showing the poster fallback instead.', err);
      renderer = null;
      showFallback();
    }
  } else {
    showFallback();
  }

  // ------------------------------------------------------------------ acts & timeline
  let act = 'overture';       // 'overture' | 'letter' | 'garden'
  let time = 0;
  let lastTime = performance.now();
  let fps = 60;
  let overtureT = 0;

  // ------------------------------------------------------------------ letter structure
  const beatEls = Array.from(document.querySelectorAll('.beat'));
  const beatsTotal = beatEls.length;
  beatEls.forEach((el) => Array.from(el.querySelectorAll('.rv')).forEach((n, k) => n.style.setProperty('--i', k)));
  const pipEls = beatEls.map(() => { const i = document.createElement('i'); pipsEl.appendChild(i); return i; });
  let beatIndex = -1, beatT = 0, beatDwell = 6, beatLeaveTimers = [];

  function beatDwellTime(el) {
    const words = (el.textContent.trim().match(/\S+/g) || []).length;
    return clamp(1.8 + words * 0.21, 5, 11.5);
  }

  function setBeat(i, reset) {
    if (i < 0 || i >= beatsTotal) return;
    if (i === beatIndex && !reset) return;
    beatLeaveTimers.forEach(clearTimeout);
    beatLeaveTimers = [];
    if (beatIndex >= 0 && beatIndex < beatsTotal) {
      const oldEl = beatEls[beatIndex];
      oldEl.classList.remove('is-active');
      oldEl.classList.add('is-leaving');
      beatLeaveTimers.push(setTimeout(() => oldEl.classList.remove('is-leaving'), 950));
    }
    beatIndex = i;
    beatT = 0;
    beatDwell = beatDwellTime(beatEls[i]);
    const el = beatEls[i];
    el.classList.remove('is-leaving');
    void el.offsetWidth;               // restart the reveal choreography cleanly
    el.classList.add('is-active');
    pipEls.forEach((p, k) => p.classList.toggle('on', k === i));
    if (letterProgress) letterProgress.style.transform = 'scaleX(0)';
  }

  function nextBeat() {
    if (act !== 'letter' || !letter || letter.classList.contains('is-leaving')) return;
    if (beatIndex >= beatsTotal - 1) { enterGarden(); return; }
    setBeat(beatIndex + 1);
  }
  function prevBeat() {
    if (act !== 'letter' || letter.classList.contains('is-leaving')) return;
    if (beatIndex > 0) setBeat(beatIndex - 1);
  }

  // ------------------------------------------------------------------ overture cue timeline
  const overtureCues = [
    { at: 0.30, run: false, fn: () => ov.classList.add('show-kicker') },
    { at: 0.65, run: false, fn: () => ov.classList.add('show-title') },
    { at: 1.80, run: false, fn: () => ov.classList.add('show-orn') },
    { at: 2.25, run: false, fn: () => ov.classList.add('show-sub') },
    { at: 2.70, run: false, fn: () => { const w = innerWidth, h = innerHeight; launchFirework(w * 0.24, h * 0.26, { pal: 'rose', size: 1.0 }); } },
    { at: 3.65, run: false, fn: () => { const w = innerWidth, h = innerHeight; launchFirework(w * 0.78, h * 0.22, { pal: 'gold', size: 1.05 }); } },
    { at: 4.55, run: false, fn: () => { const w = innerWidth, h = innerHeight; launchFirework(w * 0.58, h * 0.38, { pal: 'mixed', size: 0.9 }); launchFirework(w * 0.14, h * 0.34, { pal: 'champagne', size: 0.8 }); } },
    { at: 5.55, run: false, fn: () => { const w = innerWidth, h = innerHeight; launchFirework(w * 0.86, h * 0.36, { pal: 'gold', size: 0.9 }); } },
  ];
  let wipeTimer = 0, letterTimer = 0, bloomWipeTimer = 0;
  let introWipeTimer = 0, introEnterTimer = 0, introLeaving = false;

  // Keep the original transition choreography, starting only on user input.
  function requestLetter() {
    if (act !== 'overture' || introLeaving) return;
    introLeaving = true;
    ov.classList.add('is-leaving');
    introWipeTimer = setTimeout(startWipe, 450);
    introEnterTimer = setTimeout(() => {
      introLeaving = false;
      enterLetter();
    }, 950);
  }

  function startWipe() {
    if (!wipeEl) return;
    wipeEl.classList.remove('is-running');
    void wipeEl.offsetWidth;
    wipeEl.classList.add('is-running');
    clearTimeout(wipeTimer);
    wipeTimer = setTimeout(() => wipeEl.classList.remove('is-running'), 1700);
  }

  function updateOverture(dt) {
    overtureT += dt;
    for (const cue of overtureCues) {
      if (!cue.run && overtureT >= cue.at) { cue.run = true; cue.fn(); }
    }
  }

  // ------------------------------------------------------------------ act transitions
  function enterLetter() {
    if (act === 'garden') return;
    if (act === 'letter' && letter.classList.contains('is-active')) return;
    act = 'letter';
    body.dataset.act = 'letter';
    clearTimeout(wipeTimer);
    if (wipeEl) wipeEl.classList.remove('is-running');
    ov.classList.add('is-gone');
    clearTimeout(letterTimer);
    letter.classList.remove('is-gone', 'is-leaving');
    letter.classList.add('is-active');
    setBeat(0, true);
  }

  function enterGarden(immediate) {
    if (act === 'garden') return;
    act = 'garden';
    body.dataset.act = 'garden';
    clearTimeout(wipeTimer);
    clearTimeout(letterTimer);
    clearTimeout(bloomWipeTimer);
    if (wipeEl) wipeEl.classList.remove('is-running');
    ov.classList.add('is-gone');
    beatLeaveTimers.forEach(clearTimeout);
    beatLeaveTimers = [];
    // paper dissolves while a rose bloom of light sweeps across
    letter.classList.remove('is-active', 'is-gone');
    letter.classList.add('is-leaving');
    letterTimer = setTimeout(() => {
      letter.classList.remove('is-leaving');
      letter.classList.add('is-gone');
    }, immediate ? 60 : 1500);
    if (!immediate && bloomWipe) {
      bloomWipe.classList.remove('is-running');
      void bloomWipe.offsetWidth;
      bloomWipe.classList.add('is-running');
      bloomWipeTimer = setTimeout(() => bloomWipe.classList.remove('is-running'), 2100);
    }
    resetGardenSim();
    garden.classList.add('is-on');
    if (window.LilyLite) window.LilyLite.show();
  }

  // ------------------------------------------------------------------ music (no UI, auto-start + unlock on first gesture)
  const music = new window.GardenMusic();
  let userPaused = false;

  function ensureLocalSong() {
    if (music.localCandidate && music.mode === 'synth') {
      music.setExternal(music.localCandidate.url, music.localCandidate.name);
    }
  }
  function startMusic() {
    if (userPaused) return;
    ensureLocalSong();
    try {
      const p = music.start();
      if (p && p.catch) p.catch(() => {});
    } catch (err) { /* audio unavailable — the visuals still work */ }
  }
  function toggleMusic() {
    if (music.playing && !userPaused) { userPaused = true; music.pause(); }
    else { userPaused = false; startMusic(); }
  }
  function onFirstGesture() {
    if (userPaused) return;
    if (music.playing && music.ctx && music.ctx.state === 'running') return;
    startMusic();
  }
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) => {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  });
  if (window.LILY_LITE) {
    ['pointerup', 'touchend', 'click'].forEach((ev) => {
      window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
    });
  }
  if (music.on) {
    music.on('error', (d) => console.warn('audio error', d));
  }
  music.probeLocal().then((cand) => {
    if (!cand) return;
    music.localCandidate = cand;
    if (music.mode === 'synth') music.setExternal(cand.url, cand.name);
    if (music.playing) startMusic();
  }).catch(() => {});
  startMusic();

  // ------------------------------------------------------------------ sky (stars, shooting stars, fireworks)
  const skyCtx = skyCanvas.getContext('2d');
  const sky = { W: 0, H: 0, stars: [], rockets: [], sparks: [], meteors: [], nextMeteor: 2.4 };

  const FW_PALETTES = {
    gold: [[255, 230, 176], [255, 201, 120], [255, 244, 220]],
    rose: [[255, 208, 228], [255, 143, 196], [255, 238, 246]],
    mixed: [[255, 226, 180], [255, 176, 210], [217, 184, 255], [255, 245, 230]],
    champagne: [[247, 230, 200], [255, 255, 255], [255, 217, 142]],
  };
  const PAL_KEYS = Object.keys(FW_PALETTES);

  function rebuildStars() {
    const W = sky.W, H = sky.H;
    const n = Math.round(clamp((W * H) / 6200, 90, 340));
    sky.stars = [];
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      const tint = r < 0.15 ? 'rose' : r < 0.46 ? 'warm' : 'cool';
      sky.stars.push({
        x: Math.random(), y: Math.random(), r: rnd(0.45, 1.85) * (W > 700 ? 1 : 0.82),
        a: rnd(0.32, 0.95), ph: rnd(0, TAU), tw: rnd(0.4, 2.1), depth: rnd(0.25, 1.5),
        tint, cross: Math.random() < 0.055,
      });
    }
  }

  const CANVAS_SCALE = window.LILY_LITE ? 0.45 : 0.8;
  function resizeSky() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * CANVAS_SCALE;
    sky.W = Math.max(1, window.innerWidth);
    sky.H = Math.max(1, window.innerHeight);
    skyCanvas.width = Math.round(sky.W * dpr);
    skyCanvas.height = Math.round(sky.H * dpr);
    skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildStars();
  }

  /** Launch a firework rocket from below; it climbs and bursts at (x, y) in CSS pixels. */
  function launchFirework(x, y, opts) {
    opts = opts || {};
    const pal = FW_PALETTES[opts.pal] || FW_PALETTES[PAL_KEYS[(Math.random() * PAL_KEYS.length) | 0]];
    const W = sky.W, H = sky.H;
    const y0 = H + 6;
    sky.rockets.push({
      x0: x + rnd(-26, 26), y0, x1: x, y1: y, x: x, y: y0, px: x, py: y0,
      age: 0, dur: rnd(0.72, 1.02), pal, size: opts.size || 1, emit: 0,
    });
  }

  function explode(x, y, pal, size) {
    const small = sky.W < 700;
    const n = Math.round(64 * size * (small ? 0.68 : 1));
    const base = rnd(95, 150) * size * (small ? 0.72 : 1) * Math.min(1.25, sky.H / 800 + 0.25);
    const ring = Math.random() < 0.45;
    for (let i = 0; i < n; i++) {
      const ang = ring ? (i / n) * TAU + rnd(-0.06, 0.06) : rnd(0, TAU);
      const sp = ring ? base * rnd(0.78, 0.98) : base * Math.pow(Math.random(), 0.55) * rnd(0.72, 1.12);
      const col = pal[(Math.random() * pal.length) | 0];
      sky.sparks.push({
        x, y, px: x, py: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        age: 0, life: rnd(0.9, 1.9), size: rnd(1.0, 2.3), col, tw: rnd(3, 9), ph: rnd(0, TAU),
      });
    }
    sky.sparks.push({ x, y, px: x, py: y, vx: 0, vy: 0, age: 0, life: 0.36, size: 24 * size, col: [255, 246, 228], flash: true });
    if (sky.sparks.length > 1500) sky.sparks.splice(0, sky.sparks.length - 1500);
  }

  function drawSky(dt) {
    const g = skyCtx, W = sky.W, H = sky.H;
    g.clearRect(0, 0, W, H);
    const t = time;
    const px = ptr ? ptr.nx : 0, py = ptr ? ptr.ny : 0;
    g.globalCompositeOperation = 'lighter';

    // --- stars (twinkle + gentle pointer parallax)
    for (let i = 0; i < sky.stars.length; i++) {
      const s = sky.stars[i];
      const sx = s.x * W - px * 16 * s.depth;
      const sy = s.y * H - py * 11 * s.depth;
      const tw = 0.55 + 0.45 * Math.sin(t * s.tw + s.ph);
      const a = s.a * tw;
      if (a < 0.04) continue;
      const c = s.tint === 'warm' ? '255,236,212' : s.tint === 'rose' ? '255,205,228' : '222,232,255';
      g.fillStyle = `rgba(${c},${a.toFixed(3)})`;
      g.beginPath(); g.arc(sx, sy, s.r, 0, TAU); g.fill();
      if (s.r > 1.2 || s.cross) {
        g.fillStyle = `rgba(${c},${(a * 0.24).toFixed(3)})`;
        g.beginPath(); g.arc(sx, sy, s.r * 3.2, 0, TAU); g.fill();
        if (s.cross) {
          g.strokeStyle = `rgba(${c},${(a * 0.5).toFixed(3)})`;
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(sx - s.r * 4.6, sy); g.lineTo(sx + s.r * 4.6, sy);
          g.moveTo(sx, sy - s.r * 4.6); g.lineTo(sx, sy + s.r * 4.6);
          g.stroke();
        }
      }
    }

    // --- shooting stars
    sky.nextMeteor -= dt;
    if (sky.nextMeteor <= 0) {
      sky.nextMeteor = rnd(3.4, 7.8);
      const fromLeft = Math.random() < 0.5;
      sky.meteors.push({
        x: fromLeft ? rnd(0.04, 0.42) * W : rnd(0.58, 0.96) * W, y: rnd(0.03, 0.3) * H,
        vx: fromLeft ? rnd(250, 400) : rnd(-400, -250), vy: rnd(105, 180), age: 0, life: rnd(0.7, 1.15),
      });
    }
    for (let i = sky.meteors.length - 1; i >= 0; i--) {
      const m = sky.meteors[i];
      m.age += dt;
      if (m.age >= m.life) { sky.meteors.splice(i, 1); continue; }
      const k = m.age / m.life;
      const hx = m.x + m.vx * m.age, hy = m.y + m.vy * m.age;
      const tx = hx - m.vx * 0.24, ty = hy - m.vy * 0.24;
      const a = Math.sin(Math.PI * k);
      const grad = g.createLinearGradient(hx, hy, tx, ty);
      grad.addColorStop(0, `rgba(255,244,228,${(0.9 * a).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,190,220,0)');
      g.strokeStyle = grad; g.lineWidth = 1.8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(tx, ty); g.stroke();
    }

    // --- firework rockets
    for (let i = sky.rockets.length - 1; i >= 0; i--) {
      const r = sky.rockets[i];
      r.age += dt;
      const p = clamp(r.age / r.dur, 0, 1);
      const e = 1 - Math.pow(1 - p, 2.1);
      r.px = r.x; r.py = r.y;
      r.x = r.x0 + (r.x1 - r.x0) * p;
      r.y = r.y0 + (r.y1 - r.y0) * e;
      r.emit += dt;
      if (r.emit > 0.014) {
        r.emit = 0;
        sky.sparks.push({
          x: r.x + rnd(-2, 2), y: r.y + rnd(0, 7), px: r.x, py: r.y,
          vx: rnd(-14, 14), vy: rnd(12, 46), age: 0, life: rnd(0.3, 0.62),
          size: rnd(0.8, 1.7), col: [255, 214, 160], tw: 0, ph: 0,
        });
      }
      const col = r.pal[0];
      g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.75)`; g.lineWidth = 2.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(r.px, r.py); g.lineTo(r.x, r.y); g.stroke();
      g.fillStyle = 'rgba(255,248,235,0.95)';
      g.beginPath(); g.arc(r.x, r.y, 2.2, 0, TAU); g.fill();
      g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.3)`;
      g.beginPath(); g.arc(r.x, r.y, 8, 0, TAU); g.fill();
      if (p >= 1) { explode(r.x1, r.y1, r.pal, r.size); sky.rockets.splice(i, 1); }
    }

    // --- firework sparks
    for (let i = sky.sparks.length - 1; i >= 0; i--) {
      const s = sky.sparks[i];
      s.age += dt;
      if (s.age >= s.life) { sky.sparks.splice(i, 1); continue; }
      const k = s.age / s.life;
      if (s.flash) {
        const a = Math.pow(1 - k, 2);
        const R = s.size * (0.7 + k * 1.8) * 2.2;
        const gr = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
        gr.addColorStop(0, `rgba(255,250,238,${(0.9 * a).toFixed(3)})`);
        gr.addColorStop(0.35, `rgba(255,214,170,${(0.35 * a).toFixed(3)})`);
        gr.addColorStop(1, 'rgba(255,180,210,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(s.x, s.y, R, 0, TAU); g.fill();
        continue;
      }
      s.px = s.x; s.py = s.y;
      s.vy += 46 * dt;
      s.vx *= 1 - 1.15 * dt; s.vy *= 1 - 0.9 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const fade = 1 - k;
      const tw = s.tw ? (0.62 + 0.38 * Math.sin(s.age * s.tw * 6.283 + s.ph)) : 1;
      const a = fade * fade * tw;
      g.strokeStyle = `rgba(${s.col[0]},${s.col[1]},${s.col[2]},${(a * 0.85).toFixed(3)})`;
      g.lineWidth = s.size * (0.45 + 0.55 * fade);
      g.beginPath(); g.moveTo(s.px, s.py); g.lineTo(s.x, s.y); g.stroke();
      g.fillStyle = `rgba(${s.col[0]},${s.col[1]},${s.col[2]},${(a * 0.26).toFixed(3)})`;
      g.beginPath(); g.arc(s.x, s.y, s.size * 3 * fade + 0.6, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------------ fx overlay (viewport pixels)
  const fxCtx = fxCanvas.getContext('2d');
  const fx = { W: 0, H: 0 };
  const FX_COLS = [[255, 150, 205], [255, 196, 228], [255, 244, 250], [255, 216, 168]];
  const HEART_PATH = new Path2D('M0 6 C -8.2 0 -12.5 -5 -12.5 -9.2 C -12.5 -12.8 -9.9 -15 -7 -15 C -4.3 -15 -1.6 -13.4 0 -10.6 C 1.6 -13.4 4.3 -15 7 -15 C 9.9 -15 12.5 -12.8 12.5 -9.2 C 12.5 -5 8.2 0 0 6 Z');
  const motes = [];
  const particles = [];
  const hearts = [];
  const ripples = [];
  let auraSX = 0, auraSY = 0, auraA = 0, lastTrailX = -999, lastTrailY = -999, gardenFade = 0;

  function resizeFx() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * CANVAS_SCALE;
    fx.W = Math.max(1, window.innerWidth);
    fx.H = Math.max(1, window.innerHeight);
    fxCanvas.width = Math.round(fx.W * dpr);
    fxCanvas.height = Math.round(fx.H * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    motes.length = 0;
    const n = fx.W < 700 ? 24 : 38;
    for (let i = 0; i < n; i++) {
      const col = FX_COLS[(Math.random() * FX_COLS.length) | 0];
      motes.push({
        x: rnd(0, fx.W), y: rnd(0, fx.H), vx: rnd(-6, 12), vy: rnd(10, 30), r: rnd(1.1, 3.4),
        a: rnd(0.14, 0.42), ph: rnd(0, TAU), tw: rnd(0.6, 1.8), col,
      });
    }
  }

  function spawnTrail(x, y, n) {
    for (let i = 0; i < n; i++) {
      if (particles.length > 140) particles.shift();
      const col = FX_COLS[(Math.random() * FX_COLS.length) | 0];
      const ang = rnd(0, TAU), sp = rnd(8, 52);
      particles.push({
        x: x + rnd(-5, 5), y: y + rnd(-5, 5), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 16,
        life: 0, max: rnd(0.5, 1.15), size: rnd(0.9, 2.6), col,
      });
    }
  }
  function spawnBurst(x, y, n) {
    for (let i = 0; i < n; i++) {
      if (particles.length > 200) particles.shift();
      const col = FX_COLS[(Math.random() * FX_COLS.length) | 0];
      const ang = rnd(0, TAU), sp = rnd(60, 290);
      particles.push({
        x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 26,
        life: 0, max: rnd(0.55, 1.3), size: rnd(1.2, 3.6), col,
      });
    }
  }
  function spawnHearts(x, y, n) {
    for (let i = 0; i < n; i++) {
      if (hearts.length > 40) hearts.shift();
      const rose = Math.random() < 0.6;
      hearts.push({
        x: x + rnd(-18, 18), y: y + rnd(-10, 10), vx: rnd(-26, 26), vy: rnd(-72, -26),
        life: 0, max: rnd(1.5, 2.6), size: rnd(0.5, 1.05), rot: rnd(-0.5, 0.5), vr: rnd(-0.7, 0.7),
        ph: rnd(0, TAU), col: rose ? [255, 128, 184] : [255, 208, 150],
      });
    }
  }

  function drawFx(dt) {
    const g = fxCtx, W = fx.W, H = fx.H, t = time;
    g.clearRect(0, 0, W, H);
    gardenFade = damp(gardenFade, act === 'garden' ? 1 : 0, 2.4, dt);

    // garden-only layer: pollen motes + pointer aura
    if (gardenFade > 0.01) {
      const mf = gardenFade;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const sp = 0.75 + musicLevel * 1.4;
        m.x += (m.vx + Math.sin(t * 0.35 + m.ph) * 12) * dt * sp;
        m.y -= m.vy * dt * sp;
        if (m.y < -20) { m.y = H + 20; m.x = rnd(0, W); }
        if (m.x < -20) m.x = W + 20; else if (m.x > W + 20) m.x = -20;
        const tw = 0.55 + 0.45 * Math.sin(t * m.tw + m.ph);
        g.fillStyle = `rgba(${m.col[0]},${m.col[1]},${m.col[2]},${(m.a * (0.5 + 0.7 * musicLevel) * tw * mf).toFixed(3)})`;
        g.beginPath(); g.arc(m.x, m.y, m.r, 0, TAU); g.fill();
      }
      auraSX = damp(auraSX, ptr.x, 10, dt);
      auraSY = damp(auraSY, ptr.y, 10, dt);
      auraA = damp(auraA, ptrActive, 5, dt);
      const aA = auraA * mf;
      if (aA > 0.01) {
        const R = 280 + 24 * Math.sin(t * 1.6) + musicLevel * 80;
        const grad = g.createRadialGradient(auraSX, auraSY, 0, auraSX, auraSY, R);
        grad.addColorStop(0, `rgba(255,214,236,${(0.15 * aA).toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(255,138,200,${(0.11 * aA).toFixed(3)})`);
        grad.addColorStop(0.68, `rgba(255,105,180,${(0.04 * aA).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,105,180,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(auraSX, auraSY, R, 0, TAU); g.fill();
      }
    }

    // ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.age += dt;
      if (r.age < 0) continue;
      const k = r.age / r.life;
      if (k >= 1) { ripples.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - k, 3);
      const rad = 24 + e * (r.big ? 300 : 220);
      const alpha = (1 - k) * (1 - k) * 0.5;
      g.lineWidth = (1 - k) * 4.5 + 1.1;
      g.strokeStyle = `rgba(255,168,214,${alpha.toFixed(3)})`;
      g.beginPath(); g.arc(r.x, r.y, rad, 0, TAU); g.stroke();
    }

    // floating hearts
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.life += dt;
      const k = h.life / h.max;
      if (k >= 1) { hearts.splice(i, 1); continue; }
      h.vy += 12 * dt;
      h.vx += Math.sin(t * 2.2 + h.ph) * 20 * dt;
      h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vr * dt;
      const fade = Math.sin(Math.PI * Math.min(1, k * 1.15));
      const sc = h.size * (0.7 + 0.5 * fade);
      g.save();
      g.translate(h.x, h.y); g.rotate(h.rot); g.scale(sc, sc);
      g.fillStyle = `rgba(${h.col[0]},${h.col[1]},${h.col[2]},${(0.85 * fade).toFixed(3)})`;
      g.fill(HEART_PATH);
      g.restore();
    }

    // sparkles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { particles.splice(i, 1); continue; }
      p.vy += 34 * dt;
      p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 0.9 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const fade = 1 - k;
      const tw = 0.65 + 0.35 * Math.sin(t * 20 + i * 3.3);
      const sz = p.size * (0.55 + 0.75 * fade);
      g.fillStyle = `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${(0.2 * fade * fade * tw).toFixed(3)})`;
      g.beginPath(); g.arc(p.x, p.y, sz * 2.7, 0, TAU); g.fill();
      g.fillStyle = `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${(0.95 * fade * fade * tw).toFixed(3)})`;
      g.beginPath(); g.arc(p.x, p.y, sz, 0, TAU); g.fill();
    }
  }

  // ------------------------------------------------------------------ garden layout (side vs stacked)
  const mqSide = window.matchMedia('(min-width: 1000px) and (min-aspect-ratio: 4/3)');
  function layoutGarden() {
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    // wide desktops use side columns; phones held sideways get the same treatment
    // (the bouquet fills the full height there, so stacked copy would sit on top of it)
    const side = mqSide.matches || (H <= 600 && W >= H * 1.25);
    garden.classList.toggle('layout-side', side);
    if (side) {
      const compact = H <= 600;
      const goff = clamp(W * 0.042, compact ? 14 : 16, 96);
      const colT = Math.min(W * (compact ? 0.27 : 0.275), 470);
      const colQ = Math.min(W * (compact ? 0.25 : 0.25), 390);
      const gfs = clamp(Math.min(colT * 0.2, H * (compact ? 0.105 : 0.1)), compact ? 29 : 44, 100);
      garden.style.setProperty('--goff', goff.toFixed(1) + 'px');
      garden.style.setProperty('--gcol-t', colT.toFixed(1) + 'px');
      garden.style.setProperty('--gcol-q', colQ.toFixed(1) + 'px');
      garden.style.setProperty('--gfs', gfs.toFixed(1) + 'px');
    } else {
      const gfs = clamp(Math.min(W * 0.148, H * 0.072), 32, 80);
      garden.style.setProperty('--gfs', gfs.toFixed(1) + 'px');
    }
  }

  // ------------------------------------------------------------------ garden simulation
  const STAGE_W = 1080, STAGE_H = 1920;
  const targetBloom = new Float32Array(9).fill(1);
  targetBloom.set((META.lilyBloom || DEFAULT_META.lilyBloom).slice(0, 9));
  const bloom = new Float32Array(9);
  const bloomDelay = new Float32Array(9);
  const bloomPhase = new Float32Array(9);
  for (let i = 0; i < 9; i++) {
    bloomDelay[i] = i * META.bloomStagger;
    bloomPhase[i] = i * 0.7;
    bloom[i] = META.bloomStart;
  }

  let bloomClock = 0, yaw = META.turn, spinVel = META.spinSpeed, yawOffset = 0, tiltOffset = 0;
  let zoom = 1, zoomTarget = 1, panX = 0, panY = 0;
  let ptrX = STAGE_W / 2, ptrY = STAGE_H / 2, ptrActive = 0, lastMoveTime = -10, pointerOver = false;
  let smoothNX = 0, smoothNY = 0, dragD = null, pulseAge = 9, brightness = 1, frameNo = 0;
  let musicLevel = 0, nextFwAt = 0, fwDelayTimers = [];

  const flyHome = (META.butterflyAt || DEFAULT_META.butterflyAt).slice();
  const flyHeadingHome = (META.butterflyHeading || DEFAULT_META.butterflyHeading).slice();
  const flyPos = flyHome.slice(), flyTarget = flyHome.slice(), flyPrev = flyHome.slice(), flyVel = [0, 0, 0];
  let flyHeading = flyHeadingHome.slice();
  let flySpeedS = 0, wingPhase = 0, flyFlare = 0;

  const renderState = {
    yawDeg: META.turn, tiltDeg: META.cameraTilt, zoom: 1, bloom,
    wingDeg: META.butterflyWings, flyAt: [0, 0, 0], flyHeading: flyHeading.slice(),
    panX: 0, panY: 0, brightness: 1, doReadback: false,
  };

  let liteDrag = 0;
  function resetGardenSim() {
    liteDrag = 0;
    bloomClock = 0; pulseAge = 9; yaw = META.turn; spinVel = META.spinSpeed;
    yawOffset = 0; tiltOffset = 0; zoom = 1; zoomTarget = 1; panX = 0; panY = 0;
    smoothNX = 0; smoothNY = 0; ptrActive = 0; dragD = null;
    body.classList.remove('is-dragging');
    flyPos[0] = flyHome[0]; flyPos[1] = flyHome[1]; flyPos[2] = flyHome[2];
    flyHeading = flyHeadingHome.slice();
    flyFlare = 1; flySpeedS = 0;
    for (let i = 0; i < 9; i++) bloom[i] = META.bloomStart;
    fwDelayTimers.forEach(clearTimeout);
    fwDelayTimers = [];
    nextFwAt = time + 2.8;
    // a small celebratory volley as the garden materialises
    const W = sky.W, H = sky.H;
    fwDelayTimers.push(setTimeout(() => launchFirework(W * 0.5, H * 0.28, { pal: 'mixed', size: 1.15 }), 550));
    fwDelayTimers.push(setTimeout(() => launchFirework(W * 0.22, H * 0.24, { pal: 'rose', size: 0.9 }), 1050));
    fwDelayTimers.push(setTimeout(() => launchFirework(W * 0.78, H * 0.26, { pal: 'gold', size: 0.95 }), 1500));
  }

  function pulseBell() {
    if (pulseAge >= 0.95) return 0;
    const p = clamp(pulseAge / 0.95, 0, 1);
    return Math.pow(Math.sin(Math.PI * p), 1.35);
  }

  function stagePoint(e) {
    const stage = fallbackMode ? $('#stageWrap') : stageCanvas;
    const r = stage.getBoundingClientRect();
    const w = r.width || 1, h = r.height || 1;
    return [
      clamp(((e.clientX - r.left) / w) * STAGE_W, 0, STAGE_W),
      clamp(((e.clientY - r.top) / h) * STAGE_H, 0, STAGE_H),
    ];
  }

  /** World-space point (on the plane z≈1.55) that sits under stage pixel (px, py). */
  function pointerToGarden(px, py) {
    const tilt = META.cameraTilt * DEG;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const wz = 1.55;
    const depth0 = META.cameraDistance - (st * 1.65 + ct * wz);
    const sc0 = (META.focal * zoom) / depth0;
    const panYNow = -META.centerHeight + panY;
    const wx = (px - STAGE_W / 2) / sc0 + panX;
    const camY = (STAGE_H / 2 - py) / sc0 + panYNow;
    const wy = (camY + st * wz) / ct;
    return [clamp(wx, -2.05, 2.05), clamp(wy, 0.12, 3.3), wz];
  }

  function doPulse(sx, sy) {
    pulseAge = 0;
    flyFlare = 1;
    try { music.chime(1); } catch (err) { /* ignore */ }
    ripples.push({ x: sx, y: sy, age: 0, life: 0.95 });
    ripples.push({ x: sx, y: sy, age: -0.14, life: 1.2 });
    spawnBurst(sx, sy, 16);
    spawnHearts(sx, sy, 6);
  }

  function replayBloom() {
    if (act !== 'garden') return;
    bloomClock = 0;
    pulseAge = 9;
    flyFlare = 1;
    const cx = fx.W / 2, cy = fx.H * 0.46;
    ripples.push({ x: cx, y: cy, age: 0, life: 1.4 });
    spawnBurst(cx, cy, 22);
    spawnHearts(cx, cy - 30, 8);
  }

  function updateGarden(dt) {
    bloomClock += dt;
    if (pulseAge < 5) pulseAge += dt;
    musicLevel = music.sampleLevel(dt);
    const bell = pulseBell();
    if (auraEl) {
      auraEl.style.opacity = (0.5 + 0.34 * musicLevel + 0.26 * bell).toFixed(3);
      auraEl.style.transform = `translate(-50%, -50%) scale(${(1 + 0.09 * musicLevel + 0.07 * bell).toFixed(3)})`;
    }

    // rotation with drag inertia
    if (!dragD) {
      spinVel = damp(spinVel, META.spinSpeed, 1.35, dt);
      yaw = ((yaw + spinVel * dt) % 360 + 360) % 360;
    }

    // pointer exploration weight
    const exploring = pointerOver && (time - lastMoveTime < 2.8);
    ptrActive = damp(ptrActive, exploring ? 1 : 0, exploring ? 4.5 : 1.8, dt);
    const nx = clamp((ptrX / STAGE_W - 0.5) * 2, -1, 1);
    const ny = clamp((ptrY / STAGE_H - 0.5) * 2, -1, 1);
    smoothNX = damp(smoothNX, exploring && !dragD ? nx * ptrActive : 0, 4.2, dt);
    smoothNY = damp(smoothNY, exploring && !dragD ? ny * ptrActive : 0, 4.2, dt);
    yawOffset = smoothNX * 11;
    tiltOffset = -smoothNY * 5;
    panX = damp(panX, -smoothNX * 0.085, 5, dt);
    panY = damp(panY, -smoothNY * 0.055, 5, dt);
    zoom = damp(zoom, zoomTarget, 8, dt);
    garden.style.setProperty('--gx', smoothNX.toFixed(4));
    garden.style.setProperty('--gy', smoothNY.toFixed(4));
    if (window.LilyLite) {
      if (!dragD) liteDrag = damp(liteDrag, 0, 0.7, dt);
      const opening = 0.88 + 0.12 * smooth(0, 3.5, bloomClock);
      window.LilyLite.update(-smoothNX * 7 + liteDrag * 5, -smoothNY * 4,
        liteDrag * 3, zoom * opening * (1 - bell * 0.035));
    }

    // bloom timeline + click pulse
    const contraction = 1 - 0.34 * bell;
    for (let i = 0; i < 9; i++) {
      const gk = smooth(0, 1, clamp((bloomClock - bloomDelay[i]) / META.bloomTime, 0, 1));
      const breath = META.bloomBreath * Math.sin(TAU * 0.18 * time + bloomPhase[i]);
      const full = META.bloomStart + (clamp(targetBloom[i] + breath, 0, 1) - META.bloomStart) * gk;
      bloom[i] = META.bloomStart + (full - META.bloomStart) * contraction;
    }
    brightness = (1 + 0.26 * Math.exp(-pulseAge * 4.6) * (pulseAge < 2 ? 1 : 0)) * (1.1 + 0.1 * musicLevel);

    // butterfly: follows the cursor, returns home when idle
    const idleW = 1 - ptrActive;
    const ix = flyHome[0] + 0.24 * Math.sin(time * 0.31);
    const iy = flyHome[1] + 0.09 * Math.sin(time * 0.47 + 1.1);
    const iz = flyHome[2] + 0.22 * Math.cos(time * 0.24);
    const gp = pointerToGarden(ptrX, ptrY);
    flyTarget[0] = gp[0] * ptrActive + ix * idleW;
    flyTarget[1] = gp[1] * ptrActive + iy * idleW;
    flyTarget[2] = gp[2] * ptrActive + iz * idleW;
    flyPrev[0] = flyPos[0]; flyPrev[1] = flyPos[1]; flyPrev[2] = flyPos[2];
    const kFly = 1 - Math.exp(-dt * 3.1);
    flyPos[0] += (flyTarget[0] - flyPos[0]) * kFly;
    flyPos[1] += (flyTarget[1] - flyPos[1]) * kFly;
    flyPos[2] += (flyTarget[2] - flyPos[2]) * kFly;
    flyVel[0] = (flyPos[0] - flyPrev[0]) / dt;
    flyVel[1] = (flyPos[1] - flyPrev[1]) / dt;
    flyVel[2] = (flyPos[2] - flyPrev[2]) / dt;
    const flySpeed = Math.hypot(flyVel[0], flyVel[1], flyVel[2]);
    flySpeedS = damp(flySpeedS, flySpeed, 6, dt);
    const speedN = clamp(flySpeedS / 2.0, 0, 1.6);
    const heading = norm3([
      flyHeadingHome[0] + flyVel[0] * 0.42,
      flyHeadingHome[1] + flyVel[1] * 0.42 + 0.08 * Math.sin(time * 0.9),
      flyHeadingHome[2] + flyVel[2] * 0.42,
    ]);
    const kHead = 1 - Math.exp(-dt * 5);
    flyHeading[0] += (heading[0] - flyHeading[0]) * kHead;
    flyHeading[1] += (heading[1] - flyHeading[1]) * kHead;
    flyHeading[2] += (heading[2] - flyHeading[2]) * kHead;
    flyHeading = norm3(flyHeading);

    flyFlare = damp(flyFlare, 0, 3.4, dt);
    wingPhase += TAU * META.wingRate * (0.8 + 0.95 * speedN + 1.15 * flyFlare) * dt;
    const wingDeg = META.wingCenter + META.wingSwing * (1 + 0.3 * flyFlare) * Math.sin(wingPhase) + 16 * flyFlare;
    const hoverBob = META.hover * 1.8 * Math.sin(TAU * META.hoverRate * time);

    // ambient fireworks (a little denser when the music swells)
    if (time >= nextFwAt) {
      nextFwAt = time + rnd(2.4, 4.9) - musicLevel * 1.1;
      const W = sky.W, H = sky.H;
      const cnt = Math.random() < 0.3 ? 2 : 1;
      for (let k = 0; k < cnt; k++) {
        launchFirework(W * rnd(0.14, 0.86), H * rnd(0.12, 0.42), {
          pal: PAL_KEYS[(Math.random() * PAL_KEYS.length) | 0], size: rnd(0.75, 1.15),
        });
      }
    }

    renderState.yawDeg = yaw + yawOffset;
    renderState.tiltDeg = META.cameraTilt + tiltOffset;
    renderState.zoom = zoom;
    renderState.wingDeg = wingDeg;
    renderState.flyAt[0] = flyPos[0]; renderState.flyAt[1] = flyPos[1] + hoverBob; renderState.flyAt[2] = flyPos[2];
    renderState.flyHeading[0] = flyHeading[0]; renderState.flyHeading[1] = flyHeading[1]; renderState.flyHeading[2] = flyHeading[2];
    renderState.panX = panX; renderState.panY = panY;
    renderState.brightness = brightness;
  }

  function renderGarden(forceReadback) {
    if (!renderer) return;
    frameNo++;
    renderState.doReadback = !!forceReadback;
    renderer.render(renderState);
  }

  function capturePng() {
    if (!renderer || act !== 'garden') return;
    updateGarden(0.0001);
    renderGarden(true);
    const c = renderer.toPngCanvas([{ text: `lily bouquet · ${newYear}`, color: [210, 196, 180] }]);
    const name = `lily_bouquet_${Math.round(yaw)}deg.png`;
    if (c.toBlob) {
      c.toBlob((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 6000);
      }, 'image/png');
    } else {
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = name;
      a.click();
    }
  }

  // ------------------------------------------------------------------ pointer & input
  const ptr = { x: window.innerWidth / 2, y: window.innerHeight / 2, nx: 0, ny: 0, over: false, last: -10 };
  let down = null;
  let wheelAcc = 0, lastWheelAdvance = -10;

  function smoothPointer(dt) {
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    const tx = clamp((ptr.x / W - 0.5) * 2, -1, 1);
    const ty = clamp((ptr.y / H - 0.5) * 2, -1, 1);
    ptr.nx = damp(ptr.nx, ptr.over ? tx : 0, 4, dt);
    ptr.ny = damp(ptr.ny, ptr.over ? ty : 0, 4, dt);
    const nx = ptr.nx, ny = ptr.ny;
    ov.style.setProperty('--px', nx.toFixed(3));
    ov.style.setProperty('--py', ny.toFixed(3));
    if (ovGlow) {
      const sc = 1 + 0.05 * Math.sin(time * 0.8) + musicLevel * 0.1;
      ovGlow.style.transform = `translate(calc(-50% + ${(nx * 20).toFixed(1)}px), calc(-50% + ${(ny * 14).toFixed(1)}px)) scale(${sc.toFixed(3)})`;
    }
    if (letterLight) {
      letterLight.style.setProperty('--lx', (50 + nx * 20).toFixed(1) + '%');
      letterLight.style.setProperty('--ly', (38 + ny * 16).toFixed(1) + '%');
    }
  }

  function onPointerMove(e) {
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; ptr.last = time;
    if (act === 'garden') {
      const sp = stagePoint(e);
      ptrX = sp[0]; ptrY = sp[1]; pointerOver = true; lastMoveTime = time;
      if (Math.hypot(e.clientX - lastTrailX, e.clientY - lastTrailY) > 22) {
        lastTrailX = e.clientX; lastTrailY = e.clientY;
        if (particles.length < 110) spawnTrail(e.clientX, e.clientY, 1);
      }
      if (dragD && e.pointerId === dragD.id) {
        const now = performance.now();
        const dx = e.clientX - dragD.lastX, dy = e.clientY - dragD.lastY;
        const dtm = Math.max((now - dragD.lastT) / 1000, 0.004);
        dragD.lastX = e.clientX; dragD.lastY = e.clientY; dragD.lastT = now;
        dragD.dist += Math.abs(dx) + Math.abs(dy);
        if (dragD.dist > 5 && dx !== 0) {
          if (window.LILY_LITE) liteDrag = clamp(liteDrag + dx / 180, -1, 1);
          const dyaw = -dx * 0.42;        // dragging right spins the bouquet clockwise
          yaw = ((yaw + dyaw) % 360 + 360) % 360;
          const v = clamp(dyaw / dtm, -520, 520);
          dragD.vel = dragD.vel * 0.62 + v * 0.38;
          if (Math.abs(dx) > 2 && particles.length < 130) spawnTrail(e.clientX, e.clientY, 1);
        }
      }
    } else if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.lx, dy = e.clientY - down.ly;
      down.dist += Math.hypot(dx, dy);
      down.lx = e.clientX; down.ly = e.clientY;
      down.dy = e.clientY - down.y;
    }
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; ptr.last = time;
    if (act === 'garden') {
      const sp = stagePoint(e);
      ptrX = sp[0]; ptrY = sp[1]; pointerOver = true; lastMoveTime = time;
      dragD = {
        id: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(),
        dist: 0, vel: 0, sx: e.clientX, sy: e.clientY,
      };
      spinVel = 0;
      body.classList.add('is-dragging');
    } else if (act === 'letter' || act === 'overture') {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, dist: 0, dy: 0 };
    }
  }

  function onPointerUp(e) {
    if (act === 'garden' && dragD && e.pointerId === dragD.id) {
      const d = dragD;
      dragD = null;
      body.classList.remove('is-dragging');
      if (d.dist < 7 || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) {
        const sp = stagePoint(e);
        ptrX = sp[0]; ptrY = sp[1]; pointerOver = true; lastMoveTime = time;
        doPulse(e.clientX, e.clientY);
      } else {
        spinVel = clamp(d.vel, -460, 460);   // release with inertia
      }
    }
    if (down && e.pointerId === down.id) {
      const d = down;
      down = null;
      if (act === 'overture') {
        if (d.dist < 12 || d.dy < -46) requestLetter();
        return;
      }
      if (act !== 'letter') return;
      if (d.dist < 12) { nextBeat(); return; }       // tap / click advances the letter
      if (d.dy < -46) nextBeat();                     // swipe up (touch)
      else if (d.dy > 46) prevBeat();                 // swipe down
    }
  }

  function onPointerCancel(e) {
    if (dragD && e.pointerId === dragD.id) { dragD = null; body.classList.remove('is-dragging'); }
    if (down && e.pointerId === down.id) down = null;
  }

  function onWheel(e) {
    if (act === 'garden') {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomTarget = clamp(zoomTarget * Math.exp(-dy * 0.0012), 0.72, 1.45);
      lastMoveTime = time;
    } else if (act === 'overture') {
      e.preventDefault();
      if (e.deltaY > 0) requestLetter();
    } else if (act === 'letter') {
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheelAdvance < 650) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      wheelAcc += dy;
      if (Math.abs(wheelAcc) > 24) {
        const dir = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0;
        lastWheelAdvance = now;
        if (dir > 0) nextBeat(); else prevBeat();
      }
    }
  }

  function toggleFullscreen() {
    const anyEl = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (!anyEl) {
        const el = document.documentElement;
        const p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null);
        if (p && p.catch) p.catch(() => {});
      } else {
        const p = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen ? document.webkitExitFullscreen() : null);
        if (p && p.catch) p.catch(() => {});
      }
    } catch (err) { /* ignore */ }
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code || e.key;
    if (code === 'Space' || code === 'KeyM' || e.key === ' ') {
      e.preventDefault();
      toggleMusic();
      return;
    }
    if (code === 'KeyF') { e.preventDefault(); toggleFullscreen(); return; }
    if (code === 'KeyS') { e.preventDefault(); capturePng(); return; }
    if (act === 'letter') {
      if (code === 'ArrowDown' || code === 'ArrowLeft' || code === 'PageDown' || code === 'Enter' || code === 'NumpadEnter') {
        e.preventDefault(); nextBeat();
      } else if (code === 'ArrowUp' || code === 'ArrowRight' || code === 'PageUp' || code === 'Backspace') {
        e.preventDefault(); prevBeat();
      }
    } else if (act === 'garden') {
      switch (code) {
        case 'KeyB': e.preventDefault(); doPulse(ptr.x, ptr.y); break;
        case 'KeyR': e.preventDefault(); replayBloom(); break;
        case 'ArrowLeft': e.preventDefault(); spinVel = clamp(spinVel + 95, -460, 520); break;
        case 'ArrowRight': e.preventDefault(); spinVel = clamp(spinVel - 95, -520, 460); break;
        case 'ArrowUp': e.preventDefault(); zoomTarget = clamp(zoomTarget * 1.07, 0.72, 1.45); break;
        case 'ArrowDown': e.preventDefault(); zoomTarget = clamp(zoomTarget / 1.07, 0.72, 1.45); break;
        default: break;
      }
    } else if (act === 'overture') {
      if (code === 'Enter' || code === 'ArrowDown') { e.preventDefault(); requestLetter(); }
    }
  }

  // ------------------------------------------------------------------ debug / automation: jump between acts
  function skipTo(name, beatIdx) {
    clearTimeout(introWipeTimer); clearTimeout(introEnterTimer); introLeaving = false;
    if (window.LilyLite && name !== 'garden') window.LilyLite.hide();
    beatLeaveTimers.forEach(clearTimeout);
    beatLeaveTimers = [];
    clearTimeout(wipeTimer); clearTimeout(letterTimer); clearTimeout(bloomWipeTimer);
    fwDelayTimers.forEach(clearTimeout);
    fwDelayTimers = [];
    if (wipeEl) wipeEl.classList.remove('is-running');
    if (bloomWipe) bloomWipe.classList.remove('is-running');
    body.classList.remove('is-dragging');
    dragD = null; down = null;
    if (name === 'overture') {
      garden.classList.remove('is-on');
      letter.classList.remove('is-active', 'is-leaving', 'is-gone');
      ov.classList.remove('is-gone', 'is-leaving', 'show-kicker', 'show-title', 'show-orn', 'show-sub');
      overtureCues.forEach((c) => { c.run = false; });
      act = 'overture'; body.dataset.act = 'overture';
      overtureT = 0; beatIndex = -1;
      return;
    }
    if (name === 'letter') {
      const target = typeof beatIdx === 'number' ? clamp(beatIdx | 0, 0, beatsTotal - 1) : 0;
      garden.classList.remove('is-on');
      act = 'overture';
      enterLetter();
      if (target > 0) setBeat(target, true);
      return;
    }
    if (name === 'garden') {
      if (act === 'garden') { resetGardenSim(); garden.classList.add('is-on'); return; }
      act = 'overture';
      enterGarden(true);
      garden.classList.add('is-on');
    }
  }

  // ------------------------------------------------------------------ main loop
  let loopTick = 0, skyAcc = 0, fxAcc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (window.LILY_LITE && now - lastTime < 32) return;
    const raw = (now - lastTime) / 1000;
    lastTime = now;
    if (raw > 0) fps = fps * 0.92 + (1 / Math.max(raw, 0.0005)) * 0.08;
    const dt = clamp(raw, 0.001, 0.05);
    time += dt;

    smoothPointer(dt);

    if (act === 'overture') {
      updateOverture(dt);
    } else if (act === 'letter') {
      beatT += dt;
      const pr = clamp(beatT / beatDwell, 0, 1);
      if (letterProgress) letterProgress.style.transform = `scaleX(${pr.toFixed(4)})`;
    } else {
      updateGarden(dt);
    }

    // the starfield / fireworks layer runs at half rate while the garden's WebGL frame
    // gets the full budget (it is all soft glows, so 30 fps is indistinguishable there)
    loopTick++;
    skyAcc += dt;
    fxAcc += dt;
    const slow = act === 'garden' && (loopTick & 1) === 1;
    if (!slow) {
      drawSky(skyAcc);
      skyAcc = 0;
      drawFx(fxAcc);
      fxAcc = 0;
    }
    if (act === 'garden') renderGarden(false);
  }

  // ------------------------------------------------------------------ wiring + boot
  function onResize() {
    resizeSky();
    resizeFx();
    layoutGarden();
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('dblclick', () => { if (act === 'garden') toggleFullscreen(); });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', () => { dragD = null; down = null; body.classList.remove('is-dragging'); });
  document.addEventListener('mouseleave', () => { pointerOver = false; ptr.over = false; });
  if (mqSide.addEventListener) mqSide.addEventListener('change', layoutGarden);
  else if (mqSide.addListener) mqSide.addListener(layoutGarden);

  onResize();

  // debugging / automation hook
  window.__lily = {
    skipTo, nextBeat, prevBeat, enterLetter,
    setBeat: (i) => { if (act === 'letter') setBeat(i, true); },
    enterGarden: () => { if (act !== 'garden') skipTo('garden'); },
    launchFirework, doPulse, replayBloom, capturePng, toggleMusic, toggleFullscreen, layoutGarden,
    musicInfo: () => music.info(),
    music, get renderer() { return renderer; },
    get act() { return act; },
    get beat() { return beatIndex; },
    get state() {
      const r = stageCanvas.getBoundingClientRect();
      return {
        act, overtureT, beatIndex, beatT, beatDwell, beatTotal: beatsTotal,
        time, fps, musicLevel, fallback: fallbackMode, gardenFade,
        yaw, spinVel, yawOffset, tiltOffset, zoom, zoomTarget, panX, panY,
        ptrX, ptrY, ptrActive, pulseAge, frameNo, bloomClock,
        bloom: Array.from(bloom), flyPos: flyPos.slice(), flyHeading: flyHeading.slice(),
        music: {
          playing: music.playing, mode: music.mode, ctx: music.ctx ? music.ctx.state : 'none',
          title: music.info().title, local: !!music.localCandidate, userPaused,
        },
        sky: { stars: sky.stars.length, rockets: sky.rockets.length, sparks: sky.sparks.length, w: sky.W, h: sky.H },
        fx: { particles: particles.length, hearts: hearts.length, ripples: ripples.length, motes: motes.length },
        layout: garden.classList.contains('layout-side') ? 'side' : 'stacked',
        stageRect: { x: r.left, y: r.top, w: r.width, h: r.height },
        renderer: !!renderer,
      };
    },
  };

  requestAnimationFrame((t) => { lastTime = t; requestAnimationFrame(loop); });

})();
