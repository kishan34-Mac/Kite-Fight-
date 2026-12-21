/**
 * Verlet string physics (manjha / dor) using Float64Arrays for zero GC.
 */

import { clamp } from '../utils/math.js';

const CONSTRAINT_ITERATIONS = 6;
const VERLET_DAMPING = 0.995;
const GRAVITY_Y = 260;
const CUT_FADE_SEC = 2.5;

export class Rope {
  constructor({
    anchorX = 0,
    anchorY = 0,
    endX = 0,
    endY = 0,
    segments = 35,
    color = '#ffffff',
    isPlayer = false,
    pinAnchor = true,
  } = {}) {
    const segCount = Math.max(2, Math.floor(segments));
    this.count = segCount + 1;
    this.px = new Float64Array(this.count);
    this.py = new Float64Array(this.count);
    this.ox = new Float64Array(this.count);
    this.oy = new Float64Array(this.count);
    this._sway = new Float64Array(this.count);

    const inv = 1 / segCount;
    for (let i = 0; i < this.count; i++) {
      this._sway[i] = Math.sin(Math.PI * i * inv);
    }

    this.isPlayer = isPlayer;
    this.color = color;
    this.cut = false;
    this.alpha = 1;
    this.cutAge = 0;
    this.pinAnchor = pinAnchor;
    this.pinEnd = true;
    this.anchorX = anchorX;
    this.anchorY = anchorY;
    this.endX = endX;
    this.endY = endY;
    this._lastRestLen = 10;
    this._windScratch = { wx: 0, wy: 0 };

    this.reset(anchorX, anchorY, endX, endY);
  }

  reset(ax, ay, ex, ey) {
    this.anchorX = ax;
    this.anchorY = ay;
    this.endX = ex;
    this.endY = ey;
    this.cut = false;
    this.alpha = 1;
    this.cutAge = 0;
    this.pinEnd = true;

    const n = this.count;
    const inv = 1 / (n - 1);
    const straightDist = Math.hypot(ex - ax, ey - ay);
    this._lastRestLen = Math.max(straightDist * 1.04, 60) * inv;

    for (let i = 0; i < n; i++) {
      const f = i * inv;
      const sag = Math.sin(Math.PI * f) * Math.min(28, straightDist * 0.06);
      const x = ax + (ex - ax) * f;
      const y = ay + (ey - ay) * f + sag;
      this.px[i] = x;
      this.py[i] = y;
      this.ox[i] = x;
      this.oy[i] = y;
    }
  }

  setEndpoints(ax, ay, ex, ey) {
    this.anchorX = ax;
    this.anchorY = ay;
    this.endX = ex;
    this.endY = ey;
  }

  releaseCut(releaseAnchor = false) {
    if (this.cut) return;
    this.cut = true;
    this.cutAge = 0;
    this.pinEnd = false;
    if (releaseAnchor) {
      this.pinAnchor = false;
    }

    // Subtle recoil snap on cut end.
    const n = this.count;
    const recoilStart = Math.max(1, n - 8);
    for (let i = recoilStart; i < n; i++) {
      const factor = (i - recoilStart + 1) / (n - recoilStart);
      this.ox[i] = this.px[i] + (this.isPlayer ? -1.4 : 1.4) * factor;
      this.oy[i] = this.py[i] - 1.2 * factor;
    }
  }

  update(dt, windObj, t = 0, tension = false) {
    if (dt <= 0) return;

    const sdt = Math.min(dt, 0.033);
    const dtSq = sdt * sdt;
    const stepScale = sdt * 60;

    if (this.cut) {
      this.cutAge += dt;
      this.alpha = clamp(1 - this.cutAge / CUT_FADE_SEC, 0, 1);
    }

    const n = this.count;
    const px = this.px;
    const py = this.py;
    const ox = this.ox;
    const oy = this.oy;
    const sway = this._sway;
    const windOut = this._windScratch;

    const gravScale = this.cut ? 0.52 : (tension ? 0.14 : 0.28);
    const gravStep = GRAVITY_Y * gravScale * dtSq;
    const looseFree = this.cut && !this.pinAnchor && !this.pinEnd;

    // Verlet integration step.
    for (let i = 0; i < n; i++) {
      if ((i === 0 && this.pinAnchor) || (i === n - 1 && this.pinEnd)) {
        continue;
      }

      const x = px[i];
      const y = py[i];
      const vx = (x - ox[i]) * VERLET_DAMPING;
      const vy = (y - oy[i]) * VERLET_DAMPING;

      ox[i] = x;
      oy[i] = y;

      let windX = 0;
      let windY = 0;
      if (windObj) {
        windObj.sample(x, y, t, windOut);
        const factor = looseFree ? (0.45 + 0.55 * sway[i]) : (tension ? sway[i] * 0.55 : sway[i]);
        windX = windOut.wx * 0.02 * factor * stepScale;
        windY = windOut.wy * 0.02 * factor * stepScale;
      }

      px[i] = x + vx + windX;
      py[i] = y + vy + gravStep + windY;
    }

    // Rest segment length updates while rope is intact.
    let restLen = this._lastRestLen;
    if (!this.cut) {
      const straightDist = Math.hypot(this.endX - this.anchorX, this.endY - this.anchorY);
      const slack = tension ? 1.008 : 1.04;
      restLen = Math.max(straightDist * slack, 60) / (n - 1);
      this._lastRestLen = restLen;
    }

    // Iterative distance constraints + endpoint pins.
    const pinA = this.pinAnchor;
    const pinB = this.pinEnd;
    const ax = this.anchorX;
    const ay = this.anchorY;
    const ex = this.endX;
    const ey = this.endY;

    for (let iter = 0; iter < CONSTRAINT_ITERATIONS; iter++) {
      if (pinA) {
        px[0] = ax;
        py[0] = ay;
      }
      if (pinB) {
        px[n - 1] = ex;
        py[n - 1] = ey;
      }

      for (let i = 0; i < n - 1; i++) {
        const x0 = px[i];
        const y0 = py[i];
        const x1 = px[i + 1];
        const y1 = py[i + 1];

        const dx = x1 - x0;
        const dy = y1 - y0;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-6) continue;

        const diff = (dist - restLen) / dist;
        const fixed0 = pinA && i === 0;
        const fixed1 = pinB && i + 1 === n - 1;

        if (fixed0 && fixed1) {
          continue;
        } else if (fixed0) {
          px[i + 1] -= dx * diff;
          py[i + 1] -= dy * diff;
        } else if (fixed1) {
          px[i] += dx * diff;
          py[i] += dy * diff;
        } else {
          const halfX = dx * diff * 0.5;
          const halfY = dy * diff * 0.5;
          px[i] += halfX;
          py[i] += halfY;
          px[i + 1] -= halfX;
          py[i + 1] -= halfY;
        }
      }
    }

    if (pinA) {
      px[0] = ax;
      py[0] = ay;
      ox[0] = ax;
      oy[0] = ay;
    }
    if (pinB) {
      px[n - 1] = ex;
      py[n - 1] = ey;
      ox[n - 1] = ex;
      oy[n - 1] = ey;
    }
  }

  _traceCurve(ctx) {
    const n = this.count;
    const px = this.px;
    const py = this.py;

    ctx.beginPath();
    ctx.moveTo(px[0], py[0]);
    for (let i = 1; i < n - 1; i++) {
      const mx = (px[i] + px[i + 1]) * 0.5;
      const my = (py[i] + py[i + 1]) * 0.5;
      ctx.quadraticCurveTo(px[i], py[i], mx, my);
    }
    ctx.lineTo(px[n - 1], py[n - 1]);
  }

  draw(ctx, tension = false) {
    if (this.alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    this._traceCurve(ctx);

    if (this.isPlayer) {
      // Faint 3px outer glow.
      ctx.strokeStyle = tension ? 'rgba(255, 252, 240, 0.36)' : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = tension ? 3.4 : 3.0;
      ctx.stroke();

      // Crisp inner dor.
      ctx.strokeStyle = tension ? 'rgba(255, 255, 255, 0.98)' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = tension ? 1.65 : 1.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = this.color;
      ctx.lineWidth = tension ? 1.45 : 1.1;
      ctx.globalAlpha = this.alpha * (tension ? 0.95 : 0.78);
      ctx.stroke();

      if (tension) {
        ctx.strokeStyle = 'rgba(255, 248, 232, 0.35)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  isDone() {
    return this.cut && this.alpha <= 0;
  }
}
