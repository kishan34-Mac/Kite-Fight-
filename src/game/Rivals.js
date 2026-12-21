/**
 * Rival kite roster, wishes, difficulty scaling, spawning, and AI.
 */

import { clamp, rand } from '../utils/math.js';
import { Kite, RIVAL_PALETTES } from './Kite.js';
import { Rope } from './Rope.js';

export const RIVAL_WISHES = [
  'Maa ko ghumane le jaunga',
  'Is saal gym pakka',
  'Pehli salary ka sapna',
  'Dadi ke haath ke laddoo',
  'Board exam mein 90%',
  'Bhai ki shaadi mein naachna',
  'Nayi cycle chahiye',
  'Sab khush rahein',
  'Delhi se Mumbai trip',
  'Papa ka chashma ban jaaye',
  'Ek guitar seekhni hai',
  'Chhat par roz shaam',
  'Kuch accha likhna hai',
  'Chhutki ko cycle sikhani hai',
  'Naya ghar, naye parde',
  'Dosto ke saath Goa',
  'Tilkut khaate rehna',
  'Subah 6 baje uthna',
  'Maths se dosti',
  'Ek chhota business',
  'Dil se maaf karna',
  'Kutta paalna hai',
  'Rail ka lamba safar',
  'Mausi ko phone karna',
];

export class RivalManager {
  constructor(wind, rng = Math.random) {
    this.wind = wind;
    this.rng = rng;
    this.nextId = 1;
    this.respawnTimer = 0.5;
    this.hasSpawnedAny = false;
    this._paletteCursor = 0;
    this._wishCursor = 0;
    this._nextSide = 0;
    this._bridleScratch = { x: 0, y: 0 };
    this._shuffleCursors();
  }

  _shuffleCursors() {
    this._paletteCursor = Math.floor(this.rng() * RIVAL_PALETTES.length);
    this._wishCursor = Math.floor(this.rng() * RIVAL_WISHES.length);
    this._nextSide = this.rng() < 0.5 ? -1 : 1;
  }

  reset() {
    this.nextId = 1;
    this.respawnTimer = 0.6;
    this.hasSpawnedAny = false;
    this._shuffleCursors();
  }

  getMaxConcurrent(elapsed) {
    if (elapsed >= 120) return 4;
    if (elapsed >= 60) return 3;
    return 2;
  }

  getDifficultyLevel(elapsed) {
    return Math.floor(Math.max(0, elapsed) / 45);
  }

  spawnRival(W, H, elapsed = 0, playerAnchorX = W * 0.5, playerAnchorY = H + 10) {
    const id = this.nextId++;
    const side = this._nextSide; // -1 = left (-60), 1 = right (W+60)
    this._nextSide = side < 0 ? 1 : -1;

    const anchorX = side < 0 ? -60 : W + 60;
    const anchorY = H + 20;

    // Pick palette and wish cycling without immediate repeats.
    const colors = RIVAL_PALETTES[this._paletteCursor % RIVAL_PALETTES.length];
    this._paletteCursor++;
    const wishText = RIVAL_WISHES[this._wishCursor % RIVAL_WISHES.length];
    this._wishCursor++;

    const size = rand(0.85, 1.1, this.rng);
    const diffLevel = this.getDifficultyLevel(elapsed);
    const strength = Math.min(0.95, 0.55 + 0.08 * diffLevel);

    // Spawn at a safe horizontal distance from player's anchor / center rope.
    let startX = side < 0
      ? rand(48, Math.max(70, Math.min(180, W * 0.24)), this.rng)
      : rand(Math.min(W - 70, Math.max(W - 180, W * 0.76)), Math.max(W - 48, 80), this.rng);

    if (Math.abs(startX - playerAnchorX) < 110) {
      startX = side < 0
        ? clamp(playerAnchorX - 140, 36, W - 36)
        : clamp(playerAnchorX + 140, 36, W - 36);
    }

    const startY = rand(Math.min(80, H * 0.14), Math.max(120, H * 0.42), this.rng);
    const maxRopeLength = Math.max(
      Math.hypot(W * 0.85, H * 0.78),
      Math.hypot(startX - anchorX, startY - anchorY) * 1.35,
      Math.hypot(playerAnchorX - anchorX, playerAnchorY - anchorY) * 0.9
    );

    const kite = new Kite({
      id: 1000 + id,
      isPlayer: false,
      x: startX,
      y: startY,
      anchorX,
      anchorY,
      maxRopeLength,
      colors,
      wishText,
      size,
    });

    kite.getBridle(this._bridleScratch);
    const rope = new Rope({
      anchorX,
      anchorY,
      endX: this._bridleScratch.x,
      endY: this._bridleScratch.y,
      segments: 35,
      color: colors.primary,
      isPlayer: false,
      pinAnchor: true,
    });

    return {
      id,
      kite,
      rope,
      anchorX,
      anchorY,
      side,
      strength,
      aiState: 'wander',
      aiTimer: rand(7, 11, this.rng),
      wanderX: startX,
      wanderY: startY,
      wanderTimer: rand(0.9, 1.8, this.rng),
    };
  }

  _updateWanderTarget(rival, t, W, H) {
    const idSeed = rival.id * 7.31;
    const nx = this.wind ? this.wind.noise2D(idSeed, t * 0.18) : Math.sin(t * 0.6 + idSeed);
    const ny = this.wind ? this.wind.noise2D(idSeed + 23.7, t * 0.22) : Math.cos(t * 0.5 + idSeed);

    const minX = Math.max(46, W * 0.08);
    const maxX = Math.min(W - 46, W * 0.92);
    const spanX = maxX - minX;

    // Slight bias toward rival's side so they sweep organically into center.
    const centerBias = rival.side < 0 ? 0.34 : 0.66;
    const targetNormX = clamp(centerBias + nx * 0.36, 0.04, 0.96);
    rival.wanderX = minX + targetNormX * spanX;

    const minY = 56;
    const maxY = Math.max(minY + 60, H * 0.62);
    rival.wanderY = minY + (0.5 + 0.45 * ny) * (maxY - minY);
  }

  update(dt, elapsed, t, W, H, playerRope, playerKite, activeRivals, callbacks = {}) {
    if (dt <= 0) return;

    const maxConcurrent = this.getMaxConcurrent(elapsed);

    // Spawn new rivals when below cap after respawn delay.
    if (activeRivals.length < maxConcurrent) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        const pAx = playerKite ? playerKite.anchorX : W * 0.5;
        const pAy = playerKite ? playerKite.anchorY : H + 10;
        const rival = this.spawnRival(W, H, elapsed, pAx, pAy);
        activeRivals.push(rival);
        this.respawnTimer = 1.2;

        if (!this.hasSpawnedAny) {
          this.hasSpawnedAny = true;
          callbacks?.onFirstSpawn?.(rival);
        }
        callbacks?.onSpawn?.(rival);
      }
    }

    const playerAlive =
      playerKite &&
      playerKite.alive &&
      !playerKite.falling &&
      playerRope &&
      !playerRope.cut;

    // Precompute player rope midpoint for attacking rivals.
    let midX = W * 0.5;
    let midY = H * 0.45;
    if (playerAlive && playerRope.count > 2) {
      const midIdx = Math.floor(playerRope.count * 0.5);
      midX = playerRope.px[midIdx];
      midY = playerRope.py[midIdx];
    }

    for (let i = 0; i < activeRivals.length; i++) {
      const rival = activeRivals[i];
      if (!rival || !rival.kite || rival.kite.falling) continue;

      rival.aiTimer -= dt;
      rival.wanderTimer -= dt;

      let targetX = rival.wanderX;
      let targetY = rival.wanderY;
      let attacking = false;

      if (rival.aiState === 'attack') {
        if (!playerAlive || rival.aiTimer <= 0) {
          // Pull back toward own side after attack pass.
          rival.aiState = 'wander';
          rival.aiTimer = rand(7, 11, this.rng);
          rival.wanderX = rival.side < 0 ? W * rand(0.14, 0.34, this.rng) : W * rand(0.66, 0.86, this.rng);
          rival.wanderY = rand(72, Math.max(120, H * 0.38), this.rng);
          rival.wanderTimer = rand(1.4, 2.2, this.rng);
          targetX = rival.wanderX;
          targetY = rival.wanderY;
        } else {
          attacking = true;
          // Push 40px beyond the player rope midpoint opposite rival anchor side.
          const pushDir = rival.side < 0 ? 1 : -1;
          targetX = clamp(midX + pushDir * 40, 36, W - 36);
          targetY = clamp(midY - 12, 50, H * 0.65);
        }
      } else {
        if (rival.aiTimer <= 0 && playerAlive) {
          rival.aiState = 'attack';
          rival.aiTimer = rand(2.7, 3.3, this.rng);
          attacking = true;
          const pushDir = rival.side < 0 ? 1 : -1;
          targetX = clamp(midX + pushDir * 40, 36, W - 36);
          targetY = clamp(midY - 12, 50, H * 0.65);
        } else {
          if (rival.wanderTimer <= 0) {
            this._updateWanderTarget(rival, t, W, H);
            rival.wanderTimer = rand(1.0, 2.1, this.rng);
          }
          // Subtle continuous noise drift between wander picks.
          const drift = this.wind ? this.wind.noise2D(rival.id * 4.1, t * 0.35) * 28 : 0;
          targetX = clamp(rival.wanderX + drift, 36, W - 36);
          targetY = clamp(rival.wanderY, 52, H * 0.65);
        }
      }

      rival.kite.isAttacking = attacking;
      rival.kite.updateFlying(dt, t, targetX, targetY, this.wind, {
        W,
        H,
        kheench: attacking,
        reducedMotion: false,
      });

      rival.kite.getBridle(this._bridleScratch);
      rival.rope.setEndpoints(
        rival.anchorX,
        rival.anchorY,
        this._bridleScratch.x,
        this._bridleScratch.y
      );
      rival.rope.update(dt, this.wind, t, attacking);
    }
  }
}
