const MUTE_KEY = 'patang_mute';

function readStoredMute() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredMute(muted) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors (private browsing / restricted iframes)
  }
}

export class AudioEngine {
  constructor() {
    this.muted = readStoredMute();
    this.ctx = null;
    this.noiseBuffer = null;

    // Continuous beds
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;

    this.scrapeSource = null;
    this.scrapeFilter = null;
    this.scrapeLfo = null;
    this.scrapeLfoGain = null;
    this.scrapeAmpGain = null;
    this.scrapeGate = null;

    this.destroyed = false;
  }

  _canPlay() {
    return !this.destroyed && !this.muted && this.ctx !== null && this.ctx.state === 'running';
  }

  unlock() {
    if (this.destroyed) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this._buildSharedNodes();
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore resume errors
      }
    }
  }

  _buildSharedNodes() {
    const ctx = this.ctx;
    if (!ctx) return;

    // Shared 2-second white noise buffer
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    // 1. Wind bed: white noise -> bandpass (300-900Hz) -> gain (0.03-0.09)
    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 1.6;

    const windGain = ctx.createGain();
    windGain.gain.value = 0;

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSource.start();

    this.windSource = windSource;
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 2. Scrape (pench): noise -> highpass 2500Hz -> gain pulsing at ~14Hz, peak 0.05
    const scrapeSource = ctx.createBufferSource();
    scrapeSource.buffer = buffer;
    scrapeSource.loop = true;

    const scrapeFilter = ctx.createBiquadFilter();
    scrapeFilter.type = 'highpass';
    scrapeFilter.frequency.value = 2500;
    scrapeFilter.Q.value = 0.8;

    const scrapeAmpGain = ctx.createGain();
    scrapeAmpGain.gain.value = 0.5;

    const scrapeLfo = ctx.createOscillator();
    scrapeLfo.type = 'sine';
    scrapeLfo.frequency.value = 14;

    const scrapeLfoGain = ctx.createGain();
    scrapeLfoGain.gain.value = 0.5;

    const scrapeGate = ctx.createGain();
    scrapeGate.gain.value = 0;

    scrapeLfo.connect(scrapeLfoGain);
    scrapeLfoGain.connect(scrapeAmpGain.gain);

    scrapeSource.connect(scrapeFilter);
    scrapeFilter.connect(scrapeAmpGain);
    scrapeAmpGain.connect(scrapeGate);
    scrapeGate.connect(ctx.destination);

    scrapeSource.start();
    scrapeLfo.start();

    this.scrapeSource = scrapeSource;
    this.scrapeFilter = scrapeFilter;
    this.scrapeLfo = scrapeLfo;
    this.scrapeLfoGain = scrapeLfoGain;
    this.scrapeAmpGain = scrapeAmpGain;
    this.scrapeGate = scrapeGate;
  }

  setMuted(m) {
    this.muted = Boolean(m);
    writeStoredMute(this.muted);
    if (this.muted && this.ctx) {
      const now = this.ctx.currentTime;
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.scrapeGate) this.scrapeGate.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateWind(kiteSpeed = 0, active = false) {
    if (!this.ctx || !this.windGain || !this.windFilter || this.destroyed) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active || this.ctx.state !== 'running') {
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const norm = Math.max(0, Math.min(1, kiteSpeed / 520));
    const freq = 300 + norm * 600; // 300-900Hz
    const gain = 0.03 + norm * 0.06; // 0.03-0.09
    this.windFilter.frequency.setTargetAtTime(freq, now, 0.08);
    this.windGain.gain.setTargetAtTime(gain, now, 0.1);
  }

  updateScrape(active = false) {
    if (!this.ctx || !this.scrapeGate || this.destroyed) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active || this.ctx.state !== 'running') {
      this.scrapeGate.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    // Pulsing envelope peaks at 0.05
    this.scrapeGate.gain.setTargetAtTime(0.05, now, 0.04);
  }

  playSnap() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 60ms highpass noise burst
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.2, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    nSrc.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    nSrc.start(now, Math.random() * 1.5, 0.07);

    // Sine 900 -> 200Hz drop over 120ms, gain 0.2
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.12);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.2, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playCheer(isStreak = false) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const peak = isStreak ? 0.19 : 0.12;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(peak * 0.65, now + 0.52);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.92);
  }

  playLoot() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const notes = [
      { freq: 660, start: 0, dur: 0.11 },
      { freq: 880, start: 0.085, dur: 0.15 },
    ];

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.linearRampToValueAtTime(0.14, now + n.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.01);
    }
  }

  playLose() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.5);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  playShout() {
    if (this.muted || this.destroyed) return;
    try {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      const synth = window.speechSynthesis;
      const voices = synth.getVoices();
      const hiVoice = voices.find((v) => v.lang && v.lang.toLowerCase() === 'hi-in')
        || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('hi-in'));
      if (!hiVoice) return;

      const utter = new SpeechSynthesisUtterance('वो काटा');
      utter.voice = hiVoice;
      utter.lang = 'hi-IN';
      utter.volume = 0.6;
      utter.rate = 1.08;
      synth.cancel();
      synth.speak(utter);
    } catch {
      // Ignore synthesis errors safely
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;

    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore
    }

    try {
      if (this.windSource) this.windSource.stop();
      if (this.scrapeSource) this.scrapeSource.stop();
      if (this.scrapeLfo) this.scrapeLfo.stop();
    } catch {
      // Ignore stop errors
    }

    if (this.ctx) {
      try {
        const res = this.ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore close errors
      }
      this.ctx = null;
    }

    this.noiseBuffer = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    this.scrapeSource = null;
    this.scrapeFilter = null;
    this.scrapeLfo = null;
    this.scrapeLfoGain = null;
    this.scrapeAmpGain = null;
    this.scrapeGate = null;
  }
}
