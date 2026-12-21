import { Wind } from './Wind.js';
import { Kite, PLAYER_SWATCHES } from './Kite.js';
import { Rope } from './Rope.js';
import { RivalManager } from './Rivals.js';
import { ContactManager } from './Contacts.js';
import { Sky } from './Sky.js';
import { ParticleSystem } from './Particles.js';
import { AudioEngine } from './Audio.js';
import { InputController } from './input.js';
import { clamp, createRng } from '../utils/math.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_LIVES = 3;
const DEFAULT_DURATION = 180;
const DEFAULT_WISH = 'Is saal sab achha';

const BEST_SCORE_KEY = 'patang_best_v1';

const LOOT_RADIUS = 56;
const LOOT_RADIUS_SQ = LOOT_RADIUS * LOOT_RADIUS;
const LOOT_SCORE = 5;
const RIVAL_CUT_SCORE = 10;
const STREAK_CUT_SCORE = 20;
const STREAK_WINDOW = 20;

const RESPAWN_DELAY = 1.5;
const PLAYER_GRACE_DURATION = 2.0;
const POP_DURATION = 1.2;
const TOAST_DURATION = 3.0;
const HUD_NOTIFY_INTERVAL = 0.1;
const CUT_SHAKE_DURATION = 0.22;

function readBestScore() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeBestScore(score) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = Math.max(0, Math.floor(score));
    window.localStorage.setItem(BEST_SCORE_KEY, String(clean));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function parseUrlFlags() {
  const flags = {
    duration: DEFAULT_DURATION,
    debugEnabled: false,
    godmode: false,
    seed: null,
  };

  if (typeof window === 'undefined') return flags;

  const params = new URLSearchParams(window.location.search);

  const timeRaw = params.get('time');
  if (timeRaw !== null) {
    const parsedTime = Number(timeRaw);
    if (Number.isFinite(parsedTime) && parsedTime > 0) {
      flags.duration = Math.max(1, Math.round(parsedTime));
    }
  }

  flags.debugEnabled = params.get('debug') === '1';
  flags.godmode =
    params.get('godmode') === '1' ||
    (flags.debugEnabled && params.get('godmode') !== '0');

  const seedRaw = params.get('seed');
  if (seedRaw !== null && seedRaw.trim() !== '') {
    const parsedSeed = Number(seedRaw);
    if (Number.isFinite(parsedSeed)) {
      flags.seed = parsedSeed | 0;
    } else {
      let hash = 2166136261;
      for (let i = 0; i < seedRaw.length; i++) {
        hash ^= seedRaw.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      flags.seed = hash | 0;
    }
  }

  return flags;
}

/**
 * Manual scale-bounce easing for the "वो काटा!" pop banner.
 * p goes from 0 (start) to 1 (end).
 */
function computePopTransform(p) {
  const t = clamp(p, 0, 1);
  let scale;
  if (t < 0.18) {
    // Overshoot pop-in: 0.35 -> 1.18
    const u = t / 0.18;
    const easeOut = 1 - Math.pow(1 - u, 3);
    scale = 0.35 + (1.18 - 0.35) * easeOut;
  } else if (t < 0.32) {
    // Settle back: 1.18 -> 0.96
    const u = (t - 0.18) / 0.14;
    const smooth = u * u * (3 - 2 * u);
    scale = 1.18 + (0.96 - 1.18) * smooth;
  } else if (t < 0.45) {
    // Micro rebound: 0.96 -> 1.0
    const u = (t - 0.32) / 0.13;
    const smooth = u * u * (3 - 2 * u);
    scale = 0.96 + (1.0 - 0.96) * smooth;
  } else {
    scale = 1.0 + Math.sin(((t - 0.45) / 0.55) * Math.PI) * 0.04;
  }

  let alpha = 1;
  if (t < 0.08) {
    alpha = t / 0.08;
  } else if (t > 0.72) {
    alpha = clamp(1 - (t - 0.72) / 0.28, 0, 1);
  }

  return { scale, alpha };
}

function normalizeColors(colors) {
  const fallback =
    Array.isArray(PLAYER_SWATCHES) && PLAYER_SWATCHES.length > 0
      ? PLAYER_SWATCHES[0]
      : { name: 'Saffron', primary: '#ff9a3c', secondary: '#e0527a', accent: '#fff3dc' };

  if (!colors || typeof colors !== 'object') {
    return { ...fallback };
  }

  return {
    name: colors.name || fallback.name,
    primary: colors.primary || fallback.primary,
    secondary: colors.secondary || fallback.secondary,
    accent: colors.accent || fallback.accent,
  };
}

export class Game {
  constructor(canvas) {
    if (!canvas) {
      throw new Error('Game requires a canvas element');
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.destroyed = false;

    // Parse URL flags once on initialization.
    const flags = parseUrlFlags();
    this.sessionDuration = flags.duration;
    this.debugEnabled = flags.debugEnabled;
    this.godmode = flags.godmode;
    this.seed = flags.seed;

    // PRNG & wind (seeded when ?seed= is provided).
    this.rng = this.seed !== null ? createRng(this.seed) : Math.random;
    this.wind = this.seed !== null ? new Wind(this.seed) : new Wind();

    // Dimensions & DPR
    this.dpr = 1;
    this.W = 1;
    this.H = 1;
    this.anchorX = 0.5;
    this.anchorY = 10;
    this.maxRopeLength = 500;

    // Accessibility: reduced motion preference
    this.reducedMotion = false;
    this._motionQuery = null;
    this._onMotionChange = (e) => {
      this.reducedMotion = Boolean(e.matches);
    };
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        this._motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.reducedMotion = Boolean(this._motionQuery.matches);
        if (typeof this._motionQuery.addEventListener === 'function') {
          this._motionQuery.addEventListener('change', this._onMotionChange);
        } else if (typeof this._motionQuery.addListener === 'function') {
          this._motionQuery.addListener(this._onMotionChange);
        }
      } catch {
        this.reducedMotion = false;
      }
    }

    // Core subsystems
    this.sky = new Sky(800, 600, this.rng);
    this.particles = new ParticleSystem(300);
    this.audio = new AudioEngine();
    this.rivalManager = new RivalManager(this.wind, this.rng);
    this.contacts = new ContactManager();
    this.input = new InputController(this.canvas, {
      onPointerDown: (x, y, isTouch) => this._handlePointerDown(x, y, isTouch),
      onPauseToggle: () => {
        if (this.phase === 'playing' || this.phase === 'paused') {
          this.togglePause();
        }
      },
      onMuteToggle: () => {
        this.toggleMute();
      },
    });

    // Reusable scratch objects (zero per-frame allocations in hot loops)
    this._bridleScratch = { x: 0, y: 0 };
    this._rivalBridleScratch = { x: 0, y: 0 };
    this._kiteDrawOpts = { kheench: false, reducedMotion: false };
    this._contactOpts = {
      kheench: false,
      playerGrace: false,
      godmode: this.godmode,
      onRivalCut: (rival, point) => this._handleRivalCut(rival, point),
      onPlayerCut: (rival, point) => this._handlePlayerCut(rival, point),
    };
    this._rivalCallbacks = {
      onFirstSpawn: () => {
        this._showToast('नई पतंग आ गई! पेंच लड़ाओ', TOAST_DURATION);
      },
    };
    this._windOut = { wx: 0, wy: 0 };

    // Game session state
    this.phase = 'intro';
    this.endReason = null;
    this.score = 0;
    this.lives = MAX_LIVES;
    this.streak = 0;
    this.bestStreak = 0;
    this.bestScore = readBestScore();
    this.kitesCut = 0;
    this.kitesLooted = 0;
    this.timeLeft = this.sessionDuration;
    this.elapsed = 0;
    this.ambientTime = 0;
    this.lastCutElapsed = -Infinity;

    this.wishText = DEFAULT_WISH;
    this.colors = normalizeColors(null);

    this.playerKite = null;
    this.playerRope = null;
    this.respawnTimer = 0;
    this.rivals = [];
    this.looseKites = [];
    this.looseRopes = [];

    // Pop banner ("वो काटा!") & toast state
    this.popState = null; // { text, id, elapsed, duration, scale, alpha }
    this._nextPopId = 1;
    this.toastText = null;
    this.toastTimer = 0;

    // Camera shake state
    this.cutShakeTimer = 0;
    this.shakeX = 0;
    this.shakeY = 0;

    // Loop & timing state
    this._rafId = null;
    this._lastFrameTime = 0;
    this._accumulator = 0;
    this._notifyTimer = 0;
    this._fpsSmooth = 60;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;
    this._lastKheench = false;
    this._nextPlayerKiteId = 1;

    // Subscriptions
    this._listeners = new Set();

    // Event bindings
    this._onResize = () => this.resize();
    this._onVisibilityChange = () => {
      if (document.hidden && this.phase === 'playing') {
        this.setPaused(true);
      }
    };
    this._onLoop = (now) => this._loop(now);

    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    // Initial sizing & sky pre-render
    this.resize();
    this._syncCursorStyle();

    // Start rAF loop so intro sky/clouds/birds/bunting animate immediately.
    this._lastFrameTime = performance.now();
    this._rafId = requestAnimationFrame(this._onLoop);
  }

  // ---- Public API ----

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    try {
      fn(this.getSnapshot());
    } catch {
      // Keep subscriber errors from breaking game initialization.
    }
    return () => {
      this._listeners.delete(fn);
    };
  }

  getSnapshot() {
    const contactList = this._readDebugContacts();
    return {
      phase: this.phase,
      score: this.score,
      lives: this.lives,
      maxLives: MAX_LIVES,
      timeLeft: Math.max(0, this.timeLeft),
      sessionDuration: this.sessionDuration,
      streak: this.streak,
      bestStreak: this.bestStreak,
      bestScore: this.bestScore,
      kitesCut: this.kitesCut,
      kitesLooted: this.kitesLooted,
      muted: this.audio.isMuted(),
      endReason: this.endReason,
      wishText: this.wishText,
      colors: { ...this.colors },
      isTouch: Boolean(this.input.isTouchDevice),
      kheench: Boolean(this.input.isKheench()),
      popText: this.popState
        ? {
            text: this.popState.text,
            id: this.popState.id,
            scale: this.popState.scale,
            alpha: this.popState.alpha,
          }
        : null,
      toast: this.toastText,
      debugEnabled: this.debugEnabled,
      godmode: this.godmode,
      debugInfo: {
        fps: Math.round(this._fpsSmooth),
        rivalCount: this.rivals.length,
        contacts: contactList,
      },
    };
  }

  startSession(options = {}) {
    if (this.destroyed) return;
    // Guard against double-start when already actively playing.
    if (this.phase === 'playing') return;

    const rawWish = typeof options.wishText === 'string' ? options.wishText.trim() : '';
    this.wishText = (rawWish || DEFAULT_WISH).slice(0, 28);
    this.colors = normalizeColors(options.colors);

    this._resetSessionState();
    this.audio.unlock();
    this.phase = 'playing';
    this._syncCursorStyle();
    this._lastFrameTime = performance.now();
    this._accumulator = 0;
    this._notify(true);
  }

  restartSession() {
    if (this.destroyed) return;
    const wishText = this.wishText;
    const colors = { ...this.colors };
    this._resetSessionState();
    this.wishText = wishText;
    this.colors = colors;
    this.audio.unlock();
    this.phase = 'playing';
    this._syncCursorStyle();
    this._lastFrameTime = performance.now();
    this._accumulator = 0;
    this._notify(true);
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.setPaused(true);
    } else if (this.phase === 'paused') {
      this.setPaused(false);
    }
  }

  setPaused(paused) {
    if (this.destroyed) return;
    const shouldPause = Boolean(paused);

    if (shouldPause && this.phase === 'playing') {
      this.phase = 'paused';
      this.input.setTouchPull(false);
      this.audio.updateScrape(false);
      this.audio.updateWind(0, false);
      this._syncCursorStyle();
      this._notify(true);
    } else if (!shouldPause && this.phase === 'paused') {
      this.phase = 'playing';
      this._lastFrameTime = performance.now();
      this._accumulator = 0;
      this._syncCursorStyle();
      this._notify(true);
    }
  }

  toggleMute() {
    if (this.destroyed) return;
    this.audio.toggleMute();
    this._notify(true);
  }

  setTouchPull(down) {
    if (this.destroyed) return;
    const active = Boolean(down) && this.phase === 'playing';
    this.input.setTouchPull(active);
    const kheench = this.input.isKheench();
    if (kheench !== this._lastKheench) {
      this._lastKheench = kheench;
      this._notify(true);
    }
  }

  spawnDebugRival() {
    if (this.destroyed) return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    const rival = this.rivalManager.spawnRival(
      this.W,
      this.H,
      this.elapsed,
      this.anchorX,
      this.anchorY
    );
    if (rival) {
      this.rivals.push(rival);
      this._notify(true);
    }
  }

  resize() {
    if (this.destroyed) return;

    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(1, Math.round(rect.width || window.innerWidth || 800));
    const H = Math.max(1, Math.round(rect.height || window.innerHeight || 600));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.W = W;
    this.H = H;
    this.dpr = dpr;

    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    this.anchorX = W * 0.5;
    this.anchorY = H + 10;
    this.maxRopeLength = Math.min(H * 0.88, 720);

    this.sky.resize(W, H);
    this.input.setSize(W, H);

    // Keep player kite anchored & in bounds
    if (this.playerKite && !this.playerKite.cut) {
      this.playerKite.setAnchor(this.anchorX, this.anchorY, this.maxRopeLength);
      this._clampKiteInBounds(this.playerKite, true);
      if (this.playerRope && !this.playerRope.cut) {
        this.playerKite.getBridle(this._bridleScratch);
        this.playerRope.setEndpoints(
          this.anchorX,
          this.anchorY,
          this._bridleScratch.x,
          this._bridleScratch.y
        );
      }
    }

    // Keep rival kites anchored & in bounds
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      const isLeft = r.side === 'left' || (typeof r.side === 'number' && r.side < 0);
      r.anchorX = isLeft ? -60 : W + 60;
      r.anchorY = H + 20;
      const rivalMaxL = Math.hypot(W + 120, H + 40);
      if (r.kite && !r.kite.cut) {
        r.kite.setAnchor(r.anchorX, r.anchorY, rivalMaxL);
        this._clampKiteInBounds(r.kite, false);
        if (r.rope && !r.rope.cut) {
          r.kite.getBridle(this._rivalBridleScratch);
          r.rope.setEndpoints(
            r.anchorX,
            r.anchorY,
            this._rivalBridleScratch.x,
            this._rivalBridleScratch.y
          );
        }
      }
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }

    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);

    if (this._motionQuery) {
      try {
        if (typeof this._motionQuery.removeEventListener === 'function') {
          this._motionQuery.removeEventListener('change', this._onMotionChange);
        } else if (typeof this._motionQuery.removeListener === 'function') {
          this._motionQuery.removeListener(this._onMotionChange);
        }
      } catch {
        // Ignore listener removal errors.
      }
      this._motionQuery = null;
    }

    this.input.destroy();
    this.audio.destroy();
    this._listeners.clear();
    this.canvas.style.cursor = '';
  }

  // ---- Internal Session Management ----

  _resetSessionState() {
    if (this.seed !== null) {
      this.rng = createRng(this.seed);
      this.wind.reset(this.seed);
      this.rivalManager = new RivalManager(this.wind, this.rng);
    } else {
      this.wind.reset();
      this.rivalManager.reset();
    }

    this.contacts.reset();
    this.particles.reset();

    this.endReason = null;
    this.score = 0;
    this.lives = MAX_LIVES;
    this.streak = 0;
    this.bestStreak = 0;
    this.kitesCut = 0;
    this.kitesLooted = 0;
    this.timeLeft = this.sessionDuration;
    this.elapsed = 0;
    this.lastCutElapsed = -Infinity;

    this.rivals.length = 0;
    this.looseKites.length = 0;
    this.looseRopes.length = 0;

    this.popState = null;
    this.toastText = null;
    this.toastTimer = 0;
    this.respawnTimer = 0;
    this.cutShakeTimer = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this._notifyTimer = 0;
    this._lastKheench = false;

    this.input.setTouchPull(false);
    this._spawnPlayerKite(false);
    this.input.resetTarget(this.W * 0.5, clamp(this.H * 0.34, 80, this.H * 0.55));
  }

  _spawnPlayerKite(withGrace) {
    const startX = this.anchorX;
    const startY = clamp(this.H * 0.42, 90, this.H - 80);

    const kite = new Kite({
      id: this._nextPlayerKiteId++,
      isPlayer: true,
      x: startX,
      y: startY,
      anchorX: this.anchorX,
      anchorY: this.anchorY,
      maxRopeLength: this.maxRopeLength,
      colors: { ...this.colors },
      wishText: this.wishText,
      size: 1,
    });

    if (withGrace) {
      // Launch upward gently from near the anchor with blinking grace protection.
      kite.y = Math.min(this.anchorY - 50, this.H - 35);
      kite.vy = -180;
      kite.graceTimer = PLAYER_GRACE_DURATION;
    }

    kite.getBridle(this._bridleScratch);
    const rope = new Rope({
      anchorX: this.anchorX,
      anchorY: this.anchorY,
      endX: this._bridleScratch.x,
      endY: this._bridleScratch.y,
      segments: 35,
      color: '#fff8ea',
      isPlayer: true,
      pinAnchor: true,
    });

    this.playerKite = kite;
    this.playerRope = rope;
  }

  _endSession(reason) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.endReason = reason;
    this.timeLeft = reason === 'time' ? 0 : Math.max(0, this.timeLeft);

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      writeBestScore(this.bestScore);
    }

    this.input.setTouchPull(false);
    this.audio.updateScrape(false);
    this.audio.updateWind(0, false);
    this._syncCursorStyle();
    this._notify(true);
  }

  _syncCursorStyle() {
    if (!this.canvas) return;
    const hideSystemCursor = this.phase === 'playing' && !this.input.isTouchDevice;
    this.canvas.style.cursor = hideSystemCursor ? 'none' : '';
    this.canvas.classList.toggle('patang-hide-cursor', hideSystemCursor);
  }

  // ---- Input & Gameplay Events ----

  _handlePointerDown(x, y) {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    // Only allow looting when NOT in an active pench contact.
    if (!this.contacts.isAnyActive()) {
      for (let i = this.looseKites.length - 1; i >= 0; i--) {
        const kite = this.looseKites[i];
        if (!kite || kite.isPlayer || kite.looted) continue;
        const dx = x - kite.x;
        const dy = y - kite.y;
        if (dx * dx + dy * dy <= LOOT_RADIUS_SQ) {
          this._lootKite(kite, i);
          break;
        }
      }
    }
  }

  _lootKite(kite, index) {
    kite.looted = true;
    this.looseKites.splice(index, 1);

    this.score += LOOT_SCORE;
    this.kitesLooted += 1;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      writeBestScore(this.bestScore);
    }

    const colorList = [
      kite.colors?.primary || '#ff9a3c',
      kite.colors?.secondary || '#e0527a',
      kite.colors?.accent || '#fff3dc',
    ];
    this.particles.spawnConfetti(kite.x, kite.y, colorList, 24, this.reducedMotion);
    this.audio.playLoot();

    const wish = kite.wishText || 'Khush raho!';
    this._showToast(`लूट ली! उनकी wish: ${wish}`, TOAST_DURATION);
    this._notify(true);
  }

  _handleRivalCut(rival, point) {
    if (!rival || !rival.kite || rival.kite.cut) return;

    const idx = this.rivals.indexOf(rival);
    if (idx !== -1) {
      this.rivals.splice(idx, 1);
    }

    this.contacts.remove(rival.id);

    // Update streak: increments if within 20s of last rival cut, else resets to 1.
    if (this.elapsed - this.lastCutElapsed <= STREAK_WINDOW) {
      this.streak += 1;
    } else {
      this.streak = 1;
    }
    this.lastCutElapsed = this.elapsed;
    if (this.streak > this.bestStreak) {
      this.bestStreak = this.streak;
    }

    const pointsAwarded = this.streak >= 3 ? STREAK_CUT_SCORE : RIVAL_CUT_SCORE;
    this.score += pointsAwarded;
    this.kitesCut += 1;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      writeBestScore(this.bestScore);
    }

    // Release rival kite into loose falling pool & release both ends of rival rope.
    const cutKite = rival.kite;
    cutKite.cut = true;
    cutKite.alive = false;
    cutKite.falling = true;
    if (typeof cutKite.fallVy !== 'number' || cutKite.fallVy < 40) {
      cutKite.fallVy = 55 + this.rng() * 30;
    }
    this.looseKites.push(cutKite);

    if (rival.rope) {
      rival.rope.releaseCut(true);
      this.looseRopes.push(rival.rope);
    }

    // Effects: confetti, spark burst, pop text, camera bump, audio.
    const cx = point ? point.x : cutKite.x;
    const cy = point ? point.y : cutKite.y;
    const confettiColors = [
      cutKite.colors?.primary || '#ff9a3c',
      cutKite.colors?.secondary || '#e0527a',
      cutKite.colors?.accent || '#fff3dc',
    ];
    this.particles.spawnSpark(cx, cy, '#fff3dc', 10);
    this.particles.spawnConfetti(cutKite.x, cutKite.y, confettiColors, 18, this.reducedMotion);

    this.popState = {
      text: 'वो काटा!',
      id: this._nextPopId++,
      elapsed: 0,
      duration: POP_DURATION,
      scale: 0.35,
      alpha: 0,
    };

    if (!this.reducedMotion) {
      this.cutShakeTimer = CUT_SHAKE_DURATION;
    }

    const isBigStreak = this.streak >= 3;
    this.audio.playSnap();
    this.audio.playCheer(isBigStreak);
    if (isBigStreak || this.rng() < 0.65) {
      this.audio.playShout();
    }

    this._notify(true);
  }

  _handlePlayerCut(_rival, point) {
    if (!this.playerKite || this.playerKite.cut) return;
    if (this.godmode || this.playerKite.graceTimer > 0) return;

    this.contacts.reset();

    const cutKite = this.playerKite;
    cutKite.cut = true;
    cutKite.alive = false;
    cutKite.falling = true;
    if (typeof cutKite.fallVy !== 'number' || cutKite.fallVy < 40) {
      cutKite.fallVy = 55 + this.rng() * 30;
    }
    this.looseKites.push(cutKite);
    this.playerKite = null;

    if (this.playerRope) {
      // Keep anchor pinned so the player's reel/anchor line drifts & fades naturally.
      this.playerRope.releaseCut(false);
      this.looseRopes.push(this.playerRope);
      this.playerRope = null;
    }

    const cx = point ? point.x : cutKite.x;
    const cy = point ? point.y : cutKite.y;
    this.particles.spawnSpark(cx, cy, '#ff9a3c', 10);

    if (!this.reducedMotion) {
      this.cutShakeTimer = CUT_SHAKE_DURATION;
    }

    this.lives = Math.max(0, this.lives - 1);
    this.streak = 0;
    this.lastCutElapsed = -Infinity;

    this.audio.playSnap();
    this.audio.playLose();
    this._showToast('कट गई 😢', TOAST_DURATION);

    if (this.lives <= 0) {
      this._endSession('lives');
    } else {
      this.respawnTimer = RESPAWN_DELAY;
      this._notify(true);
    }
  }

  _showToast(message, duration = TOAST_DURATION) {
    this.toastText = message;
    this.toastTimer = duration;
    this._notify(true);
  }

  // ---- Main Loop ----

  _loop(now) {
    if (this.destroyed) return;
    this._rafId = requestAnimationFrame(this._onLoop);

    const rawDt = (now - this._lastFrameTime) / 1000;
    this._lastFrameTime = now;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, MAX_FRAME_DT);

    // Track smoothed FPS for debug overlay
    this._fpsFrames += 1;
    this._fpsElapsed += dt;
    if (this._fpsElapsed >= 0.4) {
      const measured = this._fpsFrames / this._fpsElapsed;
      this._fpsSmooth = this._fpsSmooth * 0.65 + measured * 0.35;
      this._fpsFrames = 0;
      this._fpsElapsed = 0;
    }

    if (this.phase === 'playing') {
      this._accumulator += dt;
      while (this._accumulator >= FIXED_DT) {
        this._stepPlaying(FIXED_DT);
        this._accumulator -= FIXED_DT;
        if (this.phase !== 'playing') {
          this._accumulator = 0;
          break;
        }
      }
    } else if (this.phase === 'intro' || this.phase === 'ended') {
      this._stepAmbient(dt);
    }

    this._render();

    // Throttled steady HUD updates (~10/sec) while playing.
    if (this.phase === 'playing') {
      this._notifyTimer += dt;
      if (this._notifyTimer >= HUD_NOTIFY_INTERVAL) {
        this._notifyTimer = 0;
        this._notify(false);
      }
    }
  }

  _stepAmbient(dt) {
    this.ambientTime += dt;
    this.wind.update(dt, this.ambientTime);
    this.sky.update(dt, this.ambientTime, this.wind, this.reducedMotion);
    this.particles.update(dt, this.wind, this.ambientTime);

    // Let loose kites/ropes keep drifting cleanly on the end screen.
    this._updateLooseEntities(dt, this.ambientTime);
  }

  _stepPlaying(dt) {
    this.elapsed += dt;
    this.ambientTime += dt;
    this.timeLeft -= dt;

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this._endSession('time');
      return;
    }

    // Update toast & pop banner timers
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastTimer = 0;
        this.toastText = null;
        this._notify(true);
      }
    }

    if (this.popState) {
      this.popState.elapsed += dt;
      const p = this.popState.elapsed / this.popState.duration;
      if (p >= 1) {
        this.popState = null;
        this._notify(true);
      } else {
        const { scale, alpha } = computePopTransform(p);
        this.popState.scale = scale;
        this.popState.alpha = alpha;
      }
    }

    // Update input (keyboard movement) & kheench discrete change notify
    this.input.updateKeyboard(dt, this.W, this.H);
    const kheench = this.input.isKheench();
    if (kheench !== this._lastKheench) {
      this._lastKheench = kheench;
      this._notify(true);
    }

    // Wind & Sky
    this.wind.update(dt, this.elapsed);
    this.sky.update(dt, this.ambientTime, this.wind, this.reducedMotion);

    // Respawn player kite if waiting after cut
    if (!this.playerKite && this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawnTimer = 0;
        this._spawnPlayerKite(true);
      }
    }

    // Update player kite & rope
    let kiteSpeed = 0;
    if (this.playerKite && !this.playerKite.cut) {
      if (this.playerKite.graceTimer > 0) {
        this.playerKite.graceTimer = Math.max(0, this.playerKite.graceTimer - dt);
      }

      this._kiteDrawOpts.kheench = kheench;
      this._kiteDrawOpts.reducedMotion = this.reducedMotion;
      this._kiteDrawOpts.W = this.W;
      this._kiteDrawOpts.H = this.H;

      this.playerKite.updateFlying(
        dt,
        this.elapsed,
        this.input.targetX,
        this.input.targetY,
        this.wind,
        this._kiteDrawOpts
      );
      this._clampKiteInBounds(this.playerKite, true);

      kiteSpeed = Math.hypot(this.playerKite.vx, this.playerKite.vy);

      if (this.playerRope && !this.playerRope.cut) {
        this.playerKite.getBridle(this._bridleScratch);
        this.playerRope.setEndpoints(
          this.anchorX,
          this.anchorY,
          this._bridleScratch.x,
          this._bridleScratch.y
        );
        this.playerRope.update(dt, this.wind, this.elapsed, kheench);
      }
    }

    // Update rivals & AI
    this.rivalManager.update(
      dt,
      this.elapsed,
      this.ambientTime,
      this.W,
      this.H,
      this.playerRope,
      this.playerKite,
      this.rivals,
      this._rivalCallbacks
    );

    // Contacts / Pench detection
    if (this.playerRope && !this.playerRope.cut && this.playerKite && !this.playerKite.cut) {
      this._contactOpts.kheench = kheench;
      this._contactOpts.playerGrace = this.playerKite.graceTimer > 0;
      this._contactOpts.godmode = this.godmode;
      this.contacts.update(dt, this.playerRope, this.rivals, this._contactOpts);
    } else {
      this.contacts.update(dt, null, this.rivals, this._contactOpts);
    }

    // Loose falling kites, fading ropes, and particles
    this._updateLooseEntities(dt, this.elapsed);
    this.particles.update(dt, this.wind, this.elapsed);

    // Audio modulation
    const anyContact = this.contacts.isAnyActive();
    this.audio.updateWind(kiteSpeed, true);
    this.audio.updateScrape(anyContact);

    // Camera shake (<= 2px during active contact + kheench, brief bump on cut)
    if (this.reducedMotion) {
      this.cutShakeTimer = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    } else {
      let amp = 0;
      if (anyContact && kheench) {
        amp = 1.6;
      }
      if (this.cutShakeTimer > 0) {
        this.cutShakeTimer = Math.max(0, this.cutShakeTimer - dt);
        const bump = (this.cutShakeTimer / CUT_SHAKE_DURATION) * 2.0;
        amp = Math.max(amp, bump);
      }
      if (amp > 0) {
        this.shakeX = (Math.random() * 2 - 1) * amp;
        this.shakeY = (Math.random() * 2 - 1) * amp;
      } else {
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }
  }

  _updateLooseEntities(dt, t) {
    // Prune looted or off-screen falling kites
    for (let i = this.looseKites.length - 1; i >= 0; i--) {
      const kite = this.looseKites[i];
      const keep = kite.updateFalling(dt, t, this.wind, this.W, this.H);
      if (!keep || kite.looted) {
        this.looseKites.splice(i, 1);
      }
    }

    // Prune dead faded ropes
    for (let i = this.looseRopes.length - 1; i >= 0; i--) {
      const rope = this.looseRopes[i];
      rope.update(dt, this.wind, t, false);
      if (rope.isDone()) {
        this.looseRopes.splice(i, 1);
      }
    }
  }

  _clampKiteInBounds(kite, enforceRopeLength) {
    const minX = 20;
    const maxX = Math.max(minX, this.W - 20);
    const minY = 40;
    const maxY = Math.max(minY, this.H - 20);

    if (kite.x < minX) {
      kite.x = minX;
      if (kite.vx < 0) kite.vx = 0;
    } else if (kite.x > maxX) {
      kite.x = maxX;
      if (kite.vx > 0) kite.vx = 0;
    }

    if (kite.y < minY) {
      kite.y = minY;
      if (kite.vy < 0) kite.vy = 0;
    } else if (kite.y > maxY) {
      kite.y = maxY;
      if (kite.vy > 0) kite.vy = 0;
    }

    if (enforceRopeLength && kite.maxRopeLength > 0) {
      const dx = kite.x - kite.anchorX;
      const dy = kite.y - kite.anchorY;
      const dist = Math.hypot(dx, dy);
      if (dist > kite.maxRopeLength && dist > 0.0001) {
        const inv = 1 / dist;
        const nx = dx * inv;
        const ny = dy * inv;
        kite.x = kite.anchorX + nx * kite.maxRopeLength;
        kite.y = kite.anchorY + ny * kite.maxRopeLength;
        const radial = kite.vx * nx + kite.vy * ny;
        if (radial > 0) {
          kite.vx -= radial * nx;
          kite.vy -= radial * ny;
        }
      }
    }
  }

  // ---- Rendering ----

  _render() {
    const ctx = this.ctx;
    if (!ctx) return;

    const progress =
      this.phase === 'intro'
        ? 0.22 + Math.sin(this.ambientTime * 0.05) * 0.04
        : clamp(this.elapsed / this.sessionDuration, 0, 1);

    const t = this.phase === 'playing' ? this.elapsed : this.ambientTime;
    const kheench = this.phase === 'playing' && this.input.isKheench();

    ctx.save();
    if (this.shakeX !== 0 || this.shakeY !== 0) {
      ctx.translate(this.shakeX, this.shakeY);
    }

    // 1. Sky gradient, sun, clouds, birds
    this.sky.drawBackground(ctx, progress, this.ambientTime);

    // 2. Cut fading ropes
    for (let i = 0; i < this.looseRopes.length; i++) {
      this.looseRopes[i].draw(ctx, false);
    }

    // 3. Rival ropes & kites
    this._kiteDrawOpts.kheench = false;
    this._kiteDrawOpts.reducedMotion = this.reducedMotion;
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (r.rope) r.rope.draw(ctx, false);
      if (r.kite) r.kite.draw(ctx, t, this._kiteDrawOpts);
    }

    // 4. Player rope & kite
    if (this.playerRope) {
      this.playerRope.draw(ctx, kheench);
    }
    if (this.playerKite) {
      this._kiteDrawOpts.kheench = kheench;
      this._kiteDrawOpts.reducedMotion = this.reducedMotion;
      this.playerKite.draw(ctx, t, this._kiteDrawOpts);
    }

    // 5. Loose falling kites (with subtle lootable glow on cut rival kites)
    for (let i = 0; i < this.looseKites.length; i++) {
      const kite = this.looseKites[i];
      if (!kite.isPlayer && !kite.looted && this.phase === 'playing') {
        this._drawLootHalo(ctx, kite, t);
      }
      this._kiteDrawOpts.kheench = false;
      this._kiteDrawOpts.reducedMotion = this.reducedMotion;
      kite.draw(ctx, t, this._kiteDrawOpts);
    }

    // 6. Pench contact sparks & mini progress meters
    if (this.phase === 'playing' || this.phase === 'paused') {
      this.contacts.draw(ctx, this.rivals, t);
    }

    // 7. Particles (confetti & sparks)
    this.particles.draw(ctx);

    // 8. Foreground skyline silhouettes & swaying bunting
    this.sky.drawForeground(ctx, progress, this.ambientTime, this.wind);

    ctx.restore();

    // 9. Desktop-only custom ring cursor drawn unshaken during active play
    if (this.phase === 'playing' && !this.input.isTouchDevice && this.input.pointerInside) {
      this._drawCustomCursor(ctx, this.input.targetX, this.input.targetY, kheench);
    }
  }

  _drawLootHalo(ctx, kite, t) {
    const pulse = 0.55 + Math.sin(t * 7 + kite.id) * 0.25;
    ctx.save();
    ctx.globalAlpha = pulse * 0.45;
    ctx.strokeStyle = '#fff3dc';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(kite.x, kite.y, 34 * kite.size, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawCustomCursor(ctx, x, y, kheench) {
    const radius = kheench ? 14 : 8; // 28px diameter while kheench, 16px resting
    ctx.save();
    // Outer ink contrast ring
    ctx.beginPath();
    ctx.arc(x, y, radius + 1.2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(58, 31, 20, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner cream ring
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = kheench ? '#ff9a3c' : '#fff3dc';
    ctx.lineWidth = kheench ? 2.2 : 1.7;
    ctx.stroke();

    // Tiny center dot
    ctx.beginPath();
    ctx.arc(x, y, kheench ? 2.2 : 1.6, 0, Math.PI * 2);
    ctx.fillStyle = kheench ? '#fff3dc' : 'rgba(58, 31, 20, 0.8)';
    ctx.fill();
    ctx.restore();
  }

  // ---- Debug & Notification Helpers ----

  _readDebugContacts() {
    if (!this.debugEnabled) return [];
    const raw = this.contacts.getAll();
    const out = [];
    if (!raw) return out;

    const pushEntry = (id, c) => {
      if (!c) return;
      out.push({
        id,
        meterPlayer: Number((c.meterPlayer || 0).toFixed(2)),
        meterRival: Number((c.meterRival || 0).toFixed(2)),
        active: Boolean(c.active),
        rivalColor: c.rivalColor || null,
      });
    };

    if (raw instanceof Map) {
      raw.forEach((value, key) => pushEntry(key, value));
    } else if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i++) {
        const entry = raw[i];
        pushEntry(entry?.rivalId ?? entry?.id ?? i, entry);
      }
    } else if (typeof raw === 'object') {
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        pushEntry(k, raw[k]);
      }
    }

    return out;
  }

  _notify(immediate) {
    if (this._listeners.size === 0) return;
    if (immediate) {
      this._notifyTimer = 0;
    }
    const snapshot = this.getSnapshot();
    this._listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {
        // Ignore subscriber errors.
      }
    });
  }
}
