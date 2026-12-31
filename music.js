/* GardenMusic — the soundtrack of the lily garden.
 *
 * A tiny generative composer built on the Web Audio API: no audio files needed.
 * 8-bar romantic progression in D major (76 BPM) with a soft pad, a warm bass,
 * a music-box arpeggio, a singing celesta melody and starry sparkles, all glued
 * together by a synthetic hall reverb.
 *
 * It can also play the visitor's own song: pick a file in the UI, drop a file at
 * web/music/song.mp3 (auto-detected), or call setExternal(url, name).
 */
(function () {
  'use strict';

  const BPM = 76;
  const BEAT = 60 / BPM;
  const BAR = BEAT * 4;
  const EIGHTH = BEAT / 2;
  const LOOKAHEAD = 0.55;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // D major: D – A/C# – Bm7 – G – D/F# – Em7 – A7 – D
  const CHORDS = [
    { bass: 38, pad: [50, 57, 64, 66], arp: [62, 66, 69, 74, 78, 81] },
    { bass: 37, pad: [49, 57, 64, 69], arp: [61, 64, 69, 73, 76, 81] },
    { bass: 47, pad: [54, 57, 62, 66], arp: [59, 62, 66, 69, 71, 74] },
    { bass: 43, pad: [55, 59, 62, 66], arp: [55, 59, 62, 67, 71, 74] },
    { bass: 42, pad: [54, 57, 62, 66], arp: [54, 57, 62, 66, 69, 74] },
    { bass: 40, pad: [52, 55, 59, 62, 64], arp: [52, 59, 64, 67, 71, 74] },
    { bass: 45, pad: [52, 57, 61, 64, 67], arp: [57, 61, 64, 67, 69, 73] },
    { bass: 38, pad: [50, 57, 62, 66, 69], arp: [62, 66, 69, 74, 78, 81] },
  ];

  // melody: [eighth index, MIDI note, length in eighths]
  const MELODY = [
    [[0, 78, 3], [3, 81, 1], [4, 83, 2], [6, 81, 2]],
    [[0, 76, 3], [3, 73, 1], [4, 76, 2], [6, 81, 2]],
    [[0, 83, 3], [3, 81, 1], [4, 78, 2], [6, 74, 2]],
    [[0, 79, 2], [2, 78, 1], [3, 74, 1], [4, 71, 4]],
    [[0, 78, 3], [3, 81, 1], [4, 86, 2], [6, 83, 2]],
    [[0, 83, 2], [2, 79, 2], [4, 76, 2], [6, 79, 2]],
    [[0, 81, 3], [3, 79, 1], [4, 76, 2], [6, 73, 2]],
    [[0, 74, 2], [2, 78, 2], [4, 81, 4]],
  ];
  const ARP_PATTERNS = [
    [0, 1, 2, 3, 4, 3, 2, 1],
    [0, 2, 1, 3, 4, 2, 3, 1],
    [0, 1, 2, 4, 3, 4, 2, 1],
    [0, 2, 3, 2, 4, 5, 4, 2],
  ];
  const PENTA = [74, 76, 78, 81, 83, 86, 88, 90, 93, 95];
  const STARS = [88, 90, 93, 95, 98, 100, 102];
  const LOCAL_SONGS = ['music/song.mp3', 'music/song.m4a', 'music/song.ogg', 'music/song.wav', 'music/song.mp4', 'music/bgm.mp3'];

  function makeReverbImpulse(ctx, seconds, decay) {
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      let seed = (0x9e3779b9 ^ (ch * 0x51ed270b)) >>> 0;
      for (let i = 0; i < len; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const rnd = (seed / 4294967296) * 2 - 1;
        const t = i / len;
        const a = 0.22 + 0.58 * (1 - t); // darker tail
        lp += (rnd - lp) * a;
        const fadeIn = Math.min(1, i / (rate * 0.012));
        data[i] = lp * Math.pow(1 - t, decay) * fadeIn * 0.9;
      }
    }
    return buf;
  }

  // ---------------------------------------------------------------- voices
  function pluck(ctx, dest, note, when, dur, vel, opts) {
    if (!dest) return;
    const o = opts || {};
    const f = hz(note);
    const partials = o.partials || [[1, 1, 1], [2, 0.34, 0.62], [3.01, 0.11, 0.42], [4.98, 0.035, 0.25]];
    const attack = o.attack || 0.006;
    const pan = o.pan || 0;
    const out = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (out) { out.pan.value = clamp(pan, -1, 1); out.connect(dest); }
    const target = out || dest;
    for (let i = 0; i < partials.length; i++) {
      const [ratio, level, decayMul] = partials[i];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * ratio;
      const g = ctx.createGain();
      const peak = Math.max(vel * level, 0.0003);
      const dec = clamp(dur * (o.sustain || 1) + 0.22, 0.18, 4) * decayMul;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, when + attack + dec);
      osc.connect(g);
      g.connect(target);
      osc.start(when);
      osc.stop(when + attack + dec + 0.06);
    }
  }

  function padChord(ctx, dest, notes, when, dur, vel) {
    if (!dest) return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, when);
    bus.gain.linearRampToValueAtTime(vel, when + 0.85);
    bus.gain.setValueAtTime(vel, when + dur - 0.3);
    bus.gain.linearRampToValueAtTime(0.0001, when + dur + 1.25);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(560, when);
    lp.frequency.linearRampToValueAtTime(1150, when + dur * 0.55);
    lp.frequency.linearRampToValueAtTime(680, when + dur + 1.0);
    lp.connect(bus);
    bus.connect(dest);
    for (let i = 0; i < notes.length; i++) {
      const f = hz(notes[i]);
      const tri = ctx.createOscillator();
      tri.type = 'triangle';
      tri.frequency.value = f;
      tri.detune.value = -5;
      const tg = ctx.createGain();
      tg.gain.value = 0.55;
      tri.connect(tg); tg.connect(lp);
      tri.start(when); tri.stop(when + dur + 1.35);

      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.value = f;
      saw.detune.value = 7;
      const sg = ctx.createGain();
      sg.gain.value = 0.16;
      saw.connect(sg); sg.connect(lp);
      saw.start(when); saw.stop(when + dur + 1.35);
    }
  }

  function bassNote(ctx, dest, note, when, dur, vel) {
    if (!dest) return;
    const f = hz(note);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vel, when + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    g.connect(dest);
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const g1 = ctx.createGain(); g1.gain.value = 0.85; o1.connect(g1); g1.connect(g);
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.32; o2.connect(g2); g2.connect(g);
    const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = f * 3;
    const g3 = ctx.createGain(); g3.gain.value = 0.10; o3.connect(g3); g3.connect(g);
    o1.start(when); o2.start(when); o3.start(when);
    const end = when + dur + 0.05;
    o1.stop(end); o2.stop(end); o3.stop(end);
  }

  // ---------------------------------------------------------------- engine
  class GardenMusic {
    constructor() {
      this.ctx = null;
      this.nodes = null;
      this.built = false;
      this.playing = false;
      this.volume = 0.72;
      this.mode = 'synth';
      this.external = null;      // { el, url, name }
      this.localCandidate = null; // auto-detected music/song.*
      this.level = 0;
      this._bar = 0;
      this._nextBarTime = 0;
      this._timer = null;
      this._chimeStep = 0;
      this._freq = null;
      this._time = null;
      this._ref = 0.03;
      this._extHeard = false;
      this._extSilent = 0;
      this._handlers = {};
      this._wasStarted = false;
      this.SYNTH_TITLE = 'لحن الحديقة';
      this.SYNTH_SUB = 'موسيقى مولّدة لحظيًا · D Major · 76 BPM';
    }

    on(evt, cb) {
      (this._handlers[evt] || (this._handlers[evt] = [])).push(cb);
      return this;
    }

    _emit(evt, data) {
      const list = this._handlers[evt];
      if (list) for (const cb of list) { try { cb(data); } catch (e) { console.error(e); } }
    }

    info() {
      if (this.mode === 'external' && this.external) {
        return { playing: this.playing, mode: 'external', title: this.external.name, sub: 'أغنيتك · تشغيل مباشر من جهازك' };
      }
      return {
        playing: this.playing, mode: 'synth', title: this.SYNTH_TITLE, sub: this.SYNTH_SUB,
        hasLocal: !!this.localCandidate,
      };
    }

    // ---- graph ---------------------------------------------------------
    _buildGraph() {
      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = this._masterLevel();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 22;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.008;
      comp.release.value = 0.28;
      const bus = ctx.createGain();       // melodic dry sum
      const bassBus = ctx.createGain();   // bass stays dry & tight
      const revSend = ctx.createGain();   // reverb send
      revSend.gain.value = 0.55;
      const conv = ctx.createConvolver();
      conv.buffer = makeReverbImpulse(ctx, 2.9, 2.4);
      const revOut = ctx.createGain();
      revOut.gain.value = 0.62;
      const drive = ctx.createGain();     // makeup gain for the gentle synth voices
      drive.gain.value = 1.6;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.7;

      // synth voices → drive → compressor → analyser → master volume → speakers.
      // The analyser sits BEFORE the volume knob, so the visuals follow the song,
      // not the slider. External songs join at the compressor input (no drive).
      bus.connect(drive);
      bus.connect(revSend);
      revSend.connect(conv);
      conv.connect(revOut);
      revOut.connect(drive);
      bassBus.connect(drive);
      drive.connect(comp);
      comp.connect(analyser);
      analyser.connect(master);
      master.connect(ctx.destination);

      // gentle master tone shaping
      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 5200;
      shelf.gain.value = -2.5;

      this.nodes = { master, comp, bus, bassBus, revSend, conv, revOut, drive, analyser, shelf };
      this._freq = new Uint8Array(analyser.frequencyBinCount);
      this._time = new Float32Array(analyser.fftSize);
      this.built = true;
      this._wireExternal();
    }

    /** Route an external <audio> element through the WebAudio graph (for volume + analysis). */
    _wireExternal() {
      const ext = this.external;
      if (!this.ctx || !this.built || !ext || ext.wired || ext.direct) return;
      const onFileProtocol = window.location && window.location.protocol === 'file:';
      const isInline = /^(blob:|data:)/.test(ext.url);
      if (onFileProtocol && !isInline) {
        // Chromium silences MediaElementSource for file:// media (opaque origin),
        // so a song auto-detected in web/music/ plays directly through the element;
        // the visuals then breathe with a gentle synthetic pulse instead of the analyser.
        ext.direct = true;
        ext.wired = false;
        ext.el.volume = clamp(this.volume, 0, 1);
        return;
      }
      try {
        ext.source = this.ctx.createMediaElementSource(ext.el);
        ext.source.connect(this.nodes.comp);
        ext.wired = true;
        ext.direct = false;
        ext.el.volume = 1;
      } catch (err) {
        // very old browsers: play the element directly, visuals keep a gentle synthetic pulse
        ext.wired = false;
        ext.direct = true;
        ext.el.volume = clamp(this.volume, 0, 1);
      }
    }

    /** Last-resort rescue: if a graph-wired song stays silent (e.g. CORS rules),
     *  swap in a plain <audio> element at the same position so it is still heard. */
    _fallbackToDirect() {
      const ext = this.external;
      if (!ext || ext.direct || !ext.wired) return;
      const t = ext.el.currentTime || 0;
      try { ext.el.removeEventListener('error', ext.onError); ext.el.pause(); } catch (e) { /* ignore */ }
      try { if (ext.source) ext.source.disconnect(); } catch (e) { /* ignore */ }
      try { ext.el.removeAttribute('src'); ext.el.load(); } catch (e) { /* ignore */ }
      const next = this._makeExternal(ext.url, ext.name, { direct: true, objectUrl: ext.objectUrl });
      this.external = next;
      const el = next.el;
      el.volume = clamp(this.volume, 0, 1);
      const seek = () => { try { if (t > 0.1 && isFinite(el.duration)) el.currentTime = Math.min(t, Math.max(0, el.duration - 0.3)); } catch (e) { /* ignore */ } };
      el.addEventListener('loadedmetadata', seek, { once: true });
      if (this.playing) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
      this._emit('state', this.info());
    }

    _masterLevel() {
      return Math.pow(clamp(this.volume, 0, 1), 1.5) * 0.95;
    }

    _ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC({ latencyHint: 'interactive' });
      }
      if (!this.built) this._buildGraph();
      return true;
    }

    // ---- transport -----------------------------------------------------
    start() {
      if (!this._ensureContext()) return Promise.resolve();
      const ctx = this.ctx;
      this.playing = true;
      this._emit('state', this.info());
      // Kick the external element synchronously as well: iOS Safari only unlocks media when
      // play() is called straight from the user-gesture handler, not from a later .then().
      if (this.mode === 'external' && this.external) {
        if (!this.external.wired) this.external.el.volume = clamp(this.volume, 0, 1);
        try {
          const p = this.external.el.play();
          if (p && p.catch) p.catch(() => {});
        } catch (err) { /* ignore */ }
      }
      const resumed = ctx.state !== 'running'
        ? Promise.resolve(ctx.resume()).catch(() => {})
        : Promise.resolve();
      return resumed.then(() => {
        if (!this.playing) return undefined;
        if (this.mode === 'external' && this.external) {
          if (!this.external.wired) this.external.el.volume = clamp(this.volume, 0, 1);
          const p = this.external.el.play();
          this._emit('state', this.info());
          return p && p.catch ? p.catch(() => {}) : undefined;
        }
        this._wasStarted = true;
        if (!this._timer) {
          this._nextBarTime = ctx.currentTime + 0.08;
          this._bar = 0;
          this._timer = setInterval(() => this._schedule(), 100);
          this._schedule();
        }
        return undefined;
      });
    }

    pause() {
      this.playing = false;
      if (this.mode === 'external' && this.external) {
        try { this.external.el.pause(); } catch (e) { /* ignore */ }
      }
      if (this.ctx && this.ctx.state === 'running') {
        try { const p = this.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
      }
      this._emit('state', this.info());
    }

    toggle() {
      if (this.playing) { this.pause(); return Promise.resolve(); }
      return this.start();
    }

    _schedule() {
      const ctx = this.ctx;
      if (!ctx || !this.playing || this.mode !== 'synth' || !this.built) return;
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (this._nextBarTime < now + 0.02) this._nextBarTime = now + 0.06;
      let guard = 0;
      while (this._nextBarTime < now + LOOKAHEAD && guard++ < 8) {
        this.scheduleBar(this._bar, this._nextBarTime);
        this._bar++;
        this._nextBarTime += BAR;
      }
    }

    /** Schedule one bar (8 beats-of-eighths) of the composition at ctx time `when`. */
    scheduleBar(bar, when) {
      const ctx = this.ctx;
      if (!ctx) return;
      const N = this.nodes;
      const chord = CHORDS[bar % 8];
      const loop = Math.floor(bar / 8);
      const human = (i) => when + i * EIGHTH + 0.004 * Math.sin(bar * 3.1 + i * 1.7);

      // pad (sustains across the bar, releases into the next chord)
      padChord(ctx, N.bus, chord.pad, when, BAR * 0.99, 0.052);

      // bass: root on 1 and 3, little pickup on odd bars
      bassNote(ctx, N.bassBus, chord.bass, when, BEAT * 1.95, 0.30);
      bassNote(ctx, N.bassBus, chord.bass, when + BEAT * 2, BEAT * 1.55, 0.24);
      if (bar % 2 === 1) bassNote(ctx, N.bassBus, chord.bass + 7, when + BEAT * 3.5, BEAT * 0.5, 0.15);

      // music-box arpeggio
      const pat = ARP_PATTERNS[(bar + (loop % 2) * 2) % ARP_PATTERNS.length];
      for (let i = 0; i < 8; i++) {
        if (i === 3 && bar % 4 === 2) continue; // breath
        const note = chord.arp[pat[i] % chord.arp.length];
        const vel = (i % 2 === 0 ? 0.088 : 0.054) * (i === 0 ? 1.15 : 1);
        pluck(ctx, N.bus, note + 12, human(i), 0.5, vel, {
          pan: i % 2 === 0 ? -0.32 : 0.32, sustain: 0.75,
          partials: [[1, 1, 1], [2, 0.2, 0.55], [4.01, 0.04, 0.3]],
        });
      }

      // celesta melody
      const mel = MELODY[bar % 8];
      for (let k = 0; k < mel.length; k++) {
        const [idx, note, len] = mel[k];
        const t = human(idx);
        pluck(ctx, N.bus, note, t, len * EIGHTH, 0.17, { pan: -0.08, sustain: 0.9 });
        if (loop % 2 === 1 && k === 0) {
          pluck(ctx, N.bus, note + 12, t + 0.02, len * EIGHTH * 0.8, 0.05, { pan: 0.3, sustain: 0.7 });
        }
      }
      if (loop % 2 === 1 && (bar % 8 === 3 || bar % 8 === 7)) {
        // a small answering phrase at the end of the bar
        pluck(ctx, N.bus, bar % 8 === 3 ? 86 : 90, human(6), 0.5, 0.08, { pan: 0.35 });
        pluck(ctx, N.bus, bar % 8 === 3 ? 83 : 86, human(7), 0.5, 0.07, { pan: 0.2 });
      }

      // starry sparkles (deterministic-ish pseudo random from bar index)
      if (bar % 2 === 1 || loop % 2 === 1) {
        const s1 = (bar * 2654435761) >>> 0;
        const count = loop % 2 === 1 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const r = ((s1 >>> (k * 7)) % 1000) / 1000;
          const note = STARS[(s1 >>> (k * 5 + 3)) % STARS.length];
          const slot = Math.floor(((r * 997) % 8));
          pluck(ctx, N.bus, note, human(slot) + 0.05, 0.4, 0.045, { pan: r * 1.6 - 0.8, sustain: 0.6 });
        }
      }
    }

    /** A harp-like chime that answers a click / bloom pulse. */
    chime(strength) {
      if (!this.ctx || !this.built || this.mode !== 'synth' || this.ctx.state !== 'running') return 0;
      const ctx = this.ctx, N = this.nodes;
      const s = strength === undefined ? 1 : clamp(strength, 0.2, 1.5);
      const note = PENTA[this._chimeStep % PENTA.length];
      const extra = PENTA[(this._chimeStep + 2) % PENTA.length];
      this._chimeStep++;
      const t = ctx.currentTime + 0.015;
      pluck(ctx, N.bus, note, t, 1.1, 0.20 * s, { pan: -0.15, sustain: 1.15, attack: 0.008 });
      pluck(ctx, N.bus, extra + 12, t + 0.075, 0.9, 0.07 * s, { pan: 0.3, sustain: 1.0 });
      return note;
    }

    // ---- volume --------------------------------------------------------
    setVolume(v) {
      this.volume = clamp(v, 0, 1);
      const g = this._masterLevel();
      if (this.nodes && this.ctx) {
        const t = this.ctx.currentTime;
        this.nodes.master.gain.cancelScheduledValues(t);
        this.nodes.master.gain.setTargetAtTime(g, t, 0.04);
      }
      if (this.external && this.external.el && !this.external.wired) this.external.el.volume = clamp(this.volume, 0, 1);
      this._emit('volume', this.volume);
    }

    // ---- external songs ------------------------------------------------
    _releaseExternal() {
      const ext = this.external;
      if (!ext) return;
      try { ext.el.removeEventListener('error', ext.onError); ext.el.pause(); } catch (e) { /* ignore */ }
      try { if (ext.source) ext.source.disconnect(); } catch (e) { /* ignore */ }
      try { ext.el.removeAttribute('src'); ext.el.load(); } catch (e) { /* ignore */ }
      if (ext.objectUrl) { try { URL.revokeObjectURL(ext.url); } catch (e) { /* ignore */ } }
      this.external = null;
    }

    _makeExternal(url, name, extra) {
      const el = new Audio();
      el.preload = 'auto';
      el.loop = true;
      el.src = url;
      const ext = Object.assign({
        el, url, name: name || 'أغنيتي', objectUrl: /^blob:/.test(url),
        wired: false, direct: false, source: null, onError: null,
      }, extra || {});
      ext.onError = () => {
        if (this.external !== ext) return;
        this._emit('error', { name: ext.name });
        // never leave the garden silent: fall back to the generative tune
        this.useSynth();
        this.start();
      };
      el.addEventListener('error', ext.onError);
      return ext;
    }

    /** Play the visitor's own song (blob URL, http URL or relative path). */
    setExternal(url, name) {
      this._releaseExternal();
      this.external = this._makeExternal(url, name);
      this.mode = 'external';
      this._extHeard = false;
      this._extSilent = 0;
      this.external.el.volume = clamp(this.volume, 0, 1);
      if (this.built) this._wireExternal();
      this._emit('state', this.info());
    }

    /** Back to the generative garden tune. */
    useSynth() {
      this._releaseExternal();
      this.mode = 'synth';
      this._emit('state', this.info());
    }

    /** Look for web/music/song.* next to the page; resolves to {url, name} or null. */
    probeLocal() {
      return new Promise((resolve) => {
        let i = 0;
        const next = () => {
          if (i >= LOCAL_SONGS.length) { resolve(null); return; }
          const url = LOCAL_SONGS[i++];
          const el = new Audio();
          let done = false;
          const finish = (ok) => {
            if (done) return;
            done = true;
            el.removeAttribute('src');
            try { el.load(); } catch (e) { /* ignore */ }
            if (ok) resolve({ url, name: decodeURIComponent(url.split('/').pop()) });
            else next();
          };
          el.preload = 'metadata';
          el.addEventListener('canplaythrough', () => finish(true), { once: true });
          el.addEventListener('loadeddata', () => finish(true), { once: true });
          el.addEventListener('error', () => finish(false), { once: true });
          setTimeout(() => finish(false), 2500);
          el.src = url;
          try { el.load(); } catch (e) { finish(false); }
        };
        next();
      });
    }

    // ---- reactive level -----------------------------------------------
    /** Smoothed loudness / beat energy of whatever is playing, in 0..1.
     *  Works for the generative tune and for the visitor's own song: the signal
     *  is measured before the volume knob and auto-levelled against its own
     *  recent loudness, so the visuals dance to the music at any volume. */
    sampleLevel(dt) {
      let target = 0;
      const canvasRunning = this.ctx && this.built && this.ctx.state === 'running';
      const usingGraph = canvasRunning && (this.mode === 'synth' || (this.mode === 'external' && this.external && this.external.wired));
      if (this.playing && usingGraph) {
        const an = this.nodes.analyser;
        if (!this._time || this._time.length !== an.fftSize) this._time = new Float32Array(an.fftSize);
        an.getFloatTimeDomainData(this._time);
        const td = this._time;
        let sum = 0;
        for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
        const rms = Math.sqrt(sum / td.length);
        // watchdog: a graph-wired external song that produces no signal at all while
        // its element is advancing (CORS / opaque-origin quirk) is re-attached directly
        if (this.mode === 'external' && this.external && this.external.wired) {
          const el = this.external.el;
          const advancing = !el.paused && !el.ended && el.readyState >= 2 && el.currentTime > 0.25;
          if (rms > 0.004) { this._extHeard = true; this._extSilent = 0; }
          else if (advancing && !this._extHeard) {
            this._extSilent += dt;
            if (this._extSilent > 1.6) this._fallbackToDirect();
          } else { this._extSilent = 0; }
        }
        // automatic reference: jumps up with loud passages, relaxes slowly
        const kRef = rms > this._ref ? 1 - Math.exp(-dt * 2.4) : 1 - Math.exp(-dt * 0.12);
        this._ref = Math.max(this._ref + (rms - this._ref) * kRef, 0.008);
        target = clamp((rms / this._ref - 0.4) / 0.62, 0, 1);
      } else if (this.playing && this.mode === 'external' && this.external) {
        // un-wired <audio> element in an ancient browser: gentle synthetic breathing
        const t = this.external.el.currentTime || 0;
        target = 0.42 + 0.25 * Math.sin(t * 2.4) * Math.sin(t * 0.9 + 1.3);
      }
      const k = 1 - Math.exp(-dt * (target > this.level ? 7 : 2.2));
      this.level += (target - this.level) * k;
      return this.level;
    }
  }

  window.GardenMusic = GardenMusic;
  window.GARDEN_MUSIC_META = { BPM, BEAT, BAR, CHORDS, MELODY };
})();
