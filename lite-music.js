(function () {
  'use strict';
  // Native looping audio avoids creating an AudioContext on mobile.
  class LiteMusic {
    constructor() {
      this.mode = 'external'; this.playing = false; this.ctx = null;
      this.localCandidate = { url: 'music/song.mp3', name: 'song.mp3' };
      this.audio = new Audio();
      this.audio.preload = 'none';
      this.audio.loop = true;
      this.audio.src = this.localCandidate.url;
      this.unlocked = false; this.level = 0;
      const unlock = () => { this.unlocked = true; };
      ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (name) {
        window.addEventListener(name, unlock, { capture: true, passive: true });
      });
    }
    on() {}
    probeLocal() { return Promise.resolve(this.localCandidate); }
    setExternal() {}
    start() {
      if (!this.unlocked || !this.audio.paused) return Promise.resolve();
      const p = this.audio.play();
      if (p && p.then) return p.then(() => { this.playing = true; }).catch(() => { this.playing = false; });
      this.playing = true;
      return Promise.resolve();
    }
    pause() { this.audio.pause(); this.playing = false; }
    chime() {}
    info() { return { playing: this.playing, mode: this.mode, title: 'أغنيتك' }; }
    sampleLevel(dt) {
      const t = this.audio.currentTime || 0;
      const target = this.playing ? 0.38 + 0.17 * Math.sin(t * 2.4) : 0;
      this.level += (target - this.level) * (1 - Math.exp(-dt * 4));
      return this.level;
    }
  }
  window.GardenMusic = LiteMusic;
})();
