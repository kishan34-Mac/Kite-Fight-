/**
 * Patang (diamond kite) palettes, physics, and canvas renderer.
 */

import { clamp, hexToRgb, wrapTextLines } from '../utils/math.js';

export const PLAYER_SWATCHES = [
  { name: 'Kesariya', primary: '#ff8a1e', secondary: '#ffd147', accent: '#3a1f14' },
  { name: 'Gulabi', primary: '#e0527a', secondary: '#ffb16b', accent: '#fff3dc' },
  { name: 'Morpankh', primary: '#12948a', secondary: '#ffd166', accent: '#fff3dc' },
  { name: 'Jamuni', primary: '#6d3fb8', secondary: '#ff9a3c', accent: '#fff3dc' },
  { name: 'Sindoor', primary: '#d93848', secondary: '#52c7b8', accent: '#fff3dc' },
];

export const RIVAL_PALETTES = [
  { name: 'Peela', primary: '#f5b700', secondary: '#ff6f3c', accent: '#3a1f14' },
  { name: 'Neela', primary: '#2d7dd2', secondary: '#97cc04', accent: '#fff3dc' },
  { name: 'Rani', primary: '#d81b60', secondary: '#ffd54f', accent: '#fff3dc' },
  { name: 'Hara', primary: '#2e9e5b', secondary: '#ffe066', accent: '#1e3528' },
  { name: 'Kesar', primary: '#f46036', secondary: '#ffe8a3', accent: '#3a1f14' },
  { name: 'Baingani', primary: '#7e3ff2', secondary: '#4dd0e1', accent: '#fff3dc' },
  { name: 'Firozi', primary: '#00a6b4', secondary: '#ff8c69', accent: '#fff3dc' },
  { name: 'Maroon', primary: '#9e2a4b', secondary: '#f4a261', accent: '#fff3dc' },
];

const BASE_HALF_W = 32; // width 64 at size 1
const BASE_TOP_Y = -39; // height 78 at size 1
const BASE_BOT_Y = 39;
const BASE_MID_Y = -4;
const TAIL_BOW_COUNT = 7;

function getReadableTextStyle(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const lumA = 0.299 * a.r + 0.587 * a.g + 0.114 * a.b;
  const lumB = 0.299 * b.r + 0.587 * b.g + 0.114 * b.b;
  const minLum = Math.min(lumA, lumB);
  if (minLum > 145) {
    return {
      fill: 'rgba(58, 31, 20, 0.96)',
      stroke: 'rgba(255, 246, 224, 0.85)',
    };
  }
  return {
    fill: 'rgba(255, 248, 232, 0.98)',
    stroke: 'rgba(42, 22, 12, 0.82)',
  };
}

export class Kite {
  constructor({
    id = 0,
    isPlayer = false,
    x = 0,
    y = 0,
    anchorX = 0,
    anchorY = 0,
    maxRopeLength = 520,
    colors = PLAYER_SWATCHES[0],
    wishText = '',
    size = 1,
  } = {}) {
    this.id = id;
    this.isPlayer = isPlayer;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.spin = 0;
    this.tailPhase = (typeof id === 'number' ? id * 1.37 : 0);

    this.alive = true;
    this.cut = false;
    this.colors = colors || PLAYER_SWATCHES[0];
    this.wishText = wishText ? String(wishText).slice(0, 28) : '';
    this.size = size;

    this.anchorX = anchorX;
    this.anchorY = anchorY;
    this.maxRopeLength = maxRopeLength;
    this.graceTimer = 0;

    this.falling = false;
    const seedPhase = typeof id === 'number' ? Math.abs(Math.sin(id * 12.9898 + 1.23)) : Math.random();
    this.fallVy = 55 + seedPhase * 30;
    this.fallSwayPhase = seedPhase * Math.PI * 2;
    this.fallSwaySpeed = 1.6 + (seedPhase * 1.1);
    this.fallSpinSpeed = (seedPhase > 0.5 ? 1 : -1) * (0.9 + seedPhase * 0.9);
    this.looseAge = 0;
    this.looted = false;
    this.isAttacking = false;

    this._windScratch = { wx: 38, wy: 0 };
    this._lastWindX = 38;
    this._lastWindY = 0;
    this._textStyle = getReadableTextStyle(this.colors.primary, this.colors.secondary);
    this._cachedWish = null;
    this._cachedWishLines = [];
  }

  setAnchor(ax, ay, maxL) {
    this.anchorX = ax;
    this.anchorY = ay;
    this.maxRopeLength = maxL;
  }

  /**
   * Computes the bridle attachment point (~12px * size below center along axis).
   */
  getBridle(out) {
    const a = this.angle + (this.falling ? this.spin : 0);
    const d = 12 * this.size;
    out.x = this.x - Math.sin(a) * d;
    out.y = this.y + Math.cos(a) * d;
    return out;
  }

  updateFlying(dt, t, targetX, targetY, windObj, opts = {}) {
    if (dt <= 0) return;
    const W = opts.W ?? 1280;
    const H = opts.H ?? 720;
    const kheench = !!opts.kheench;

    if (this.graceTimer > 0) {
      this.graceTimer = Math.max(0, this.graceTimer - dt);
    }

    // Clamp target within the tether circle radius L around anchor.
    let tx = targetX;
    let ty = targetY;
    const tdx = tx - this.anchorX;
    const tdy = ty - this.anchorY;
    const tDist = Math.hypot(tdx, tdy);
    const maxL = Math.max(60, this.maxRopeLength);
    if (tDist > maxL && tDist > 1e-6) {
      const s = maxL / tDist;
      tx = this.anchorX + tdx * s;
      ty = this.anchorY + tdy * s;
    }

    let wx = 38;
    let wy = 0;
    if (windObj) {
      windObj.sample(this.x, this.y, t, this._windScratch);
      wx = this._windScratch.wx;
      wy = this._windScratch.wy;
    }
    this._lastWindX = wx;
    this._lastWindY = wy;

    const stiffness = kheench ? 11.5 : (this.isPlayer ? 8.2 : 6.2);
    const damping = kheench ? 6.0 : (this.isPlayer ? 5.1 : 4.4);
    const windFactor = kheench ? 0.28 : 0.42;
    const gravity = this.isPlayer ? 22 : 16;
    const idNum = typeof this.id === 'number' ? this.id : 0;
    const flutter = 18 * Math.sin(t * 3.1 + idNum);

    const ax = (tx - this.x) * stiffness - this.vx * damping + wx * windFactor + flutter;
    const ay = (ty - this.y) * stiffness - this.vy * damping + wy * windFactor + gravity;

    // Semi-implicit Euler integration.
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Hard tether clamp: project back onto circle and remove outward velocity.
    const dx = this.x - this.anchorX;
    const dy = this.y - this.anchorY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxL && dist > 1e-6) {
      const nx = dx / dist;
      const ny = dy / dist;
      this.x = this.anchorX + nx * maxL;
      this.y = this.anchorY + ny * maxL;
      const outward = this.vx * nx + this.vy * ny;
      if (outward > 0) {
        this.vx -= outward * nx;
        this.vy -= outward * ny;
      }
    }

    // Keep inside playable bounds.
    const minX = 20;
    const maxX = Math.max(minX + 10, W - 20);
    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx = 0;
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.vx > 0) this.vx = 0;
    }

    if (this.y < 40) {
      this.y = 40;
      if (this.vy < 0) this.vy = 0;
    } else {
      const maxY = Math.max(120, H - 36);
      if (this.y > maxY) {
        this.y = maxY;
        if (this.vy > 0) this.vy = 0;
      }
    }

    // Smoothly align tilt with velocity direction + wind + kheench pull.
    const speed = Math.hypot(this.vx, this.vy);
    const windTilt = clamp((wx - 38) * 0.0028, -0.22, 0.22);
    const rawVelAngle = Math.atan2(this.vx, Math.max(70, -this.vy + 110));
    const kheenchTilt = kheench ? (this.vx >= 0 ? -0.1 : 0.1) + clamp(this.vy * 0.0008, -0.06, 0.1) : 0;
    const targetAngle = clamp(rawVelAngle * 0.6 + windTilt + kheenchTilt, -0.9, 0.9);
    const blend = Math.min(1, 0.1 * (dt * 60));
    this.angle += (targetAngle - this.angle) * blend;
    this.angle = clamp(this.angle, -0.9, 0.9);

    this.tailPhase += dt * (4.4 + speed * 0.02 + Math.hypot(wx, wy) * 0.045);
  }

  updateFalling(dt, t, windObj, _W, H) {
    if (this.looted) return false;
    if (!this.falling) {
      this.falling = true;
      this.alive = false;
      this.cut = true;
      this.looseAge = 0;
    }
    if (dt <= 0) return this.y <= H + 120;

    this.looseAge += dt;

    let wx = 38;
    let wy = 0;
    if (windObj) {
      windObj.sample(this.x, this.y, t, this._windScratch);
      wx = this._windScratch.wx;
      wy = this._windScratch.wy;
    }
    this._lastWindX = wx;
    this._lastWindY = wy;

    this.fallSwayPhase += dt * this.fallSwaySpeed;
    const swayVx = Math.sin(this.fallSwayPhase) * 44;
    const swayVy = Math.cos(this.fallSwayPhase * 0.72) * 14;

    this.vx = wx * 0.34 + swayVx;
    this.vy = this.fallVy + wy * 0.22 + swayVy;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.spin += (this.fallSpinSpeed * 0.7 + Math.sin(this.fallSwayPhase * 1.15) * 1.2) * dt;
    this.tailPhase += dt * (5.2 + Math.hypot(wx, wy) * 0.04);

    return this.y <= H + 120 && !this.looted;
  }

  _drawTail(ctx, windFactor) {
    const s = 1;
    const step = 10.5 * s;
    const phase = this.tailPhase;
    const drift = clamp(windFactor * 0.09, -6, 9);

    ctx.save();
    // Delicate cotton thread connecting the paper bows.
    ctx.beginPath();
    ctx.moveTo(0, BASE_BOT_Y - 1);
    for (let i = 1; i <= TAIL_BOW_COUNT; i++) {
      const f = i / TAIL_BOW_COUNT;
      const bx = Math.sin(phase - i * 0.72) * (3.5 + f * 7.5) + drift * f * 1.15;
      const by = BASE_BOT_Y + i * step;
      ctx.lineTo(bx, by);
    }
    ctx.strokeStyle = 'rgba(58, 31, 20, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Seven rotated paper-bow rectangles along the sine curve.
    const c1 = this.colors.primary;
    const c2 = this.colors.secondary;
    for (let i = 1; i <= TAIL_BOW_COUNT; i++) {
      const f = i / TAIL_BOW_COUNT;
      const bx = Math.sin(phase - i * 0.72) * (3.5 + f * 7.5) + drift * f * 1.15;
      const by = BASE_BOT_Y + i * step;
      const rot = Math.cos(phase - i * 0.72) * 0.38 + clamp(windFactor * 0.005, -0.2, 0.28);

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);
      ctx.fillStyle = i % 2 === 1 ? c1 : c2;
      ctx.fillRect(-5.2, -2.1, 10.4, 4.2);
      ctx.strokeStyle = 'rgba(58, 31, 20, 0.25)';
      ctx.lineWidth = 0.6;
      ctx.strokeRect(-5.2, -2.1, 10.4, 4.2);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawWishText(ctx) {
    if (!this.wishText) return;
    ctx.save();
    ctx.font = "600 10px 'Hind', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    if (this._cachedWish !== this.wishText) {
      this._cachedWish = this.wishText;
      this._cachedWishLines = wrapTextLines(ctx, this.wishText.slice(0, 28), 54, 2);
    }
    const lines = this._cachedWishLines;
    if (lines.length === 0) {
      ctx.restore();
      return;
    }

    const fillStyle = this._textStyle.fill;
    const strokeStyle = this._textStyle.stroke;
    // Slight curved feel sitting cleanly above the kamani arch (apex ~ y = -8.5).
    const startY = lines.length === 1 ? -19.5 : -25;
    const lineStep = 10.5;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const baseY = startY + li * lineStep;
      const width = ctx.measureText(line).width;
      const maxArcW = Math.max(width, 1);
      let cursorX = -width * 0.5;
      const curveAmp = li === 0 ? 1.8 : 1.4;

      // Pass 1: subtle contrasting halo for legibility across both panels.
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 2.6;
      for (let ci = 0; ci < line.length; ci++) {
        const ch = line[ci];
        const chW = ctx.measureText(ch).width;
        const midX = cursorX + chW * 0.5;
        const norm = clamp(midX / (maxArcW * 0.55), -1, 1);
        const yOff = norm * norm * curveAmp;
        const rot = norm * 0.11;
        ctx.save();
        ctx.translate(midX, baseY + yOff);
        ctx.rotate(rot);
        ctx.strokeText(ch, 0, 0);
        ctx.restore();
        cursorX += chW;
      }

      // Pass 2: crisp glyph fill.
      cursorX = -width * 0.5;
      ctx.fillStyle = fillStyle;
      for (let ci = 0; ci < line.length; ci++) {
        const ch = line[ci];
        const chW = ctx.measureText(ch).width;
        const midX = cursorX + chW * 0.5;
        const norm = clamp(midX / (maxArcW * 0.55), -1, 1);
        const yOff = norm * norm * curveAmp;
        const rot = norm * 0.11;
        ctx.save();
        ctx.translate(midX, baseY + yOff);
        ctx.rotate(rot);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        cursorX += chW;
      }
    }
    ctx.restore();
  }

  draw(ctx, t = 0, opts = {}) {
    if (this.looted) return;
    const kheench = !!opts.kheench && this.isPlayer && !this.falling;
    const reducedMotion = !!opts.reducedMotion;

    ctx.save();

    // Grace-period blink after respawn.
    if (this.graceTimer > 0 && !this.falling) {
      ctx.globalAlpha = 0.45 + 0.55 * (Math.sin(t * 22) > 0 ? 1 : 0.15);
    }

    let drawX = this.x;
    let drawY = this.y;
    if (kheench && !reducedMotion) {
      drawX += Math.sin(t * 71.3) * 0.9;
      drawY += Math.cos(t * 89.7) * 0.9;
    }

    ctx.translate(drawX, drawY);
    ctx.rotate(this.angle + (this.falling ? this.spin : 0));
    ctx.scale(this.size, this.size);

    // 1. Paper-bow tail behind the kite body.
    this._drawTail(ctx, this._lastWindX);

    // 2. Soft subtle shadow for depth against sky.
    ctx.save();
    ctx.translate(2, 4);
    ctx.beginPath();
    ctx.moveTo(0, BASE_TOP_Y);
    ctx.lineTo(BASE_HALF_W, BASE_MID_Y);
    ctx.lineTo(0, BASE_BOT_Y);
    ctx.lineTo(-BASE_HALF_W, BASE_MID_Y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(58, 31, 20, 0.14)';
    ctx.fill();
    ctx.restore();

    // 3. Two-tone diamond split along the vertical spine.
    ctx.beginPath();
    ctx.moveTo(0, BASE_TOP_Y);
    ctx.lineTo(-BASE_HALF_W, BASE_MID_Y);
    ctx.lineTo(0, BASE_BOT_Y);
    ctx.closePath();
    ctx.fillStyle = this.colors.primary;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, BASE_TOP_Y);
    ctx.lineTo(BASE_HALF_W, BASE_MID_Y);
    ctx.lineTo(0, BASE_BOT_Y);
    ctx.closePath();
    ctx.fillStyle = this.colors.secondary;
    ctx.fill();

    // Classic small bottom tail triangle (puchha).
    ctx.beginPath();
    ctx.moveTo(-6, BASE_BOT_Y - 1);
    ctx.lineTo(6, BASE_BOT_Y - 1);
    ctx.lineTo(0, BASE_BOT_Y + 7);
    ctx.closePath();
    ctx.fillStyle = this.colors.accent || this.colors.primary;
    ctx.fill();

    // Crisp outline.
    ctx.beginPath();
    ctx.moveTo(0, BASE_TOP_Y);
    ctx.lineTo(BASE_HALF_W, BASE_MID_Y);
    ctx.lineTo(0, BASE_BOT_Y);
    ctx.lineTo(-BASE_HALF_W, BASE_MID_Y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(58, 31, 20, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 4. Thin curved horizontal bamboo spar (kamani).
    ctx.beginPath();
    ctx.moveTo(-BASE_HALF_W + 1, BASE_MID_Y);
    ctx.quadraticCurveTo(0, -13, BASE_HALF_W - 1, BASE_MID_Y);
    ctx.strokeStyle = 'rgba(92, 52, 24, 0.58)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // 5. Subtle vertical bamboo spine.
    ctx.beginPath();
    ctx.moveTo(0, BASE_TOP_Y + 1);
    ctx.lineTo(0, BASE_BOT_Y - 1);
    ctx.strokeStyle = 'rgba(92, 52, 24, 0.45)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // 6. Player's small curved wish text inside upper panel.
    if (this.isPlayer && this.wishText) {
      this._drawWishText(ctx);
    }

    // 7. Dark bridle point (kanne).
    ctx.beginPath();
    ctx.arc(0, 12, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#2d1810';
    ctx.fill();

    ctx.restore();
  }
}
