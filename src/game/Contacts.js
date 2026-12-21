/**
 * Pench (rope-crossing) intersection detection, cut meters, sparks, and mini bars.
 */

import { clamp, segmentIntersectInto } from '../utils/math.js';

const CUT_THRESHOLD = 1.5;
const DECAY_RATE = 1.5;

export class ContactManager {
  constructor() {
    this._contacts = new Map();
    this._hitScratch = { x: 0, y: 0, t: 0, u: 0 };
    this._activeIds = new Set();
  }

  reset() {
    this._contacts.clear();
  }

  remove(rivalId) {
    this._contacts.delete(rivalId);
  }

  getAll() {
    const list = [];
    for (const entry of this._contacts.values()) {
      list.push(entry);
    }
    return list;
  }

  getActiveCount() {
    let count = 0;
    for (const entry of this._contacts.values()) {
      if (entry.active) count++;
    }
    return count;
  }

  isAnyActive() {
    for (const entry of this._contacts.values()) {
      if (entry.active) return true;
    }
    return false;
  }

  _findRopeIntersection(playerRope, rivalRope, outPoint) {
    const pCount = playerRope.count;
    const rCount = rivalRope.count;
    const ppx = playerRope.px;
    const ppy = playerRope.py;
    const rpx = rivalRope.px;
    const rpy = rivalRope.py;
    const hit = this._hitScratch;

    // Test every player segment against contiguous 2-segment rival chords
    // (~630 tests max, zero blind gaps along the rival rope).
    for (let i = 0; i < pCount - 1; i++) {
      const ax = ppx[i];
      const ay = ppy[i];
      const bx = ppx[i + 1];
      const by = ppy[i + 1];

      const aMinX = ax < bx ? ax : bx;
      const aMaxX = ax > bx ? ax : bx;
      const aMinY = ay < by ? ay : by;
      const aMaxY = ay > by ? ay : by;

      for (let j = 0; j < rCount - 1; j += 2) {
        const j2 = j + 2 < rCount ? j + 2 : rCount - 1;
        const cx = rpx[j];
        const cy = rpy[j];
        const dx = rpx[j2];
        const dy = rpy[j2];

        // Fast AABB rejection before exact intersection test.
        if (dx < aMinX && cx < aMinX) continue;
        if (dx > aMaxX && cx > aMaxX) continue;
        if (dy < aMinY && cy < aMinY) continue;
        if (dy > aMaxY && cy > aMaxY) continue;

        if (segmentIntersectInto(ax, ay, bx, by, cx, cy, dx, dy, hit)) {
          outPoint.x = hit.x;
          outPoint.y = hit.y;
          return true;
        }
      }
    }
    return false;
  }

  update(dt, playerRope, rivals, opts = {}) {
    if (dt <= 0) return;

    const kheench = !!opts.kheench;
    const playerGrace = !!opts.playerGrace;
    const godmode = !!opts.godmode;
    const onRivalCut = opts.onRivalCut;
    const onPlayerCut = opts.onPlayerCut;

    const canTestPlayer = playerRope && !playerRope.cut && playerRope.count > 1;
    const activeIds = this._activeIds;
    activeIds.clear();

    // Iterate over a shallow copy so cut callbacks can safely modify `rivals`.
    const snapshot = Array.isArray(rivals) ? rivals.slice() : [];
    let playerAlreadyCut = false;

    for (let i = 0; i < snapshot.length; i++) {
      const rival = snapshot[i];
      if (!rival || !rival.rope || rival.rope.cut || rival.kite?.falling) {
        this._contacts.delete(rival?.id);
        continue;
      }

      activeIds.add(rival.id);
      let entry = this._contacts.get(rival.id);
      if (!entry) {
        entry = {
          rivalId: rival.id,
          meterPlayer: 0,
          meterRival: 0,
          point: { x: 0, y: 0 },
          active: false,
          rivalColor: rival.kite?.colors?.primary || '#ff8a1e',
        };
        this._contacts.set(rival.id, entry);
      } else {
        entry.rivalColor = rival.kite?.colors?.primary || entry.rivalColor;
      }

      const hit = canTestPlayer && this._findRopeIntersection(playerRope, rival.rope, entry.point);

      if (hit) {
        entry.active = true;
        entry.meterRival += dt * (kheench ? 1.0 : 0.45);
        if (playerGrace || godmode) {
          entry.meterPlayer = 0;
        } else {
          entry.meterPlayer += dt * (rival.strength * 0.7);
        }

        const rivalReached = entry.meterRival >= CUT_THRESHOLD;
        const playerReached = !playerGrace && !godmode && entry.meterPlayer >= CUT_THRESHOLD;

        // Tie goes to the rival being cut.
        if (rivalReached) {
          const pt = { x: entry.point.x, y: entry.point.y };
          this._contacts.delete(rival.id);
          activeIds.delete(rival.id);
          if (typeof onRivalCut === 'function') {
            onRivalCut(rival, pt);
          }
        } else if (playerReached && !playerAlreadyCut) {
          playerAlreadyCut = true;
          const pt = { x: entry.point.x, y: entry.point.y };
          this._contacts.delete(rival.id);
          activeIds.delete(rival.id);
          if (typeof onPlayerCut === 'function') {
            onPlayerCut(rival, pt);
          }
        }
      } else {
        entry.active = false;
        entry.meterRival = Math.max(0, entry.meterRival - DECAY_RATE * dt);
        entry.meterPlayer = Math.max(0, entry.meterPlayer - DECAY_RATE * dt);
      }
    }

    // Prune stale contact entries no longer in `rivals`.
    for (const id of this._contacts.keys()) {
      if (!activeIds.has(id)) {
        this._contacts.delete(id);
      }
    }
  }

  _drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  draw(ctx, _rivals, t = 0) {
    for (const entry of this._contacts.values()) {
      const hasMeter = entry.meterPlayer > 0.04 || entry.meterRival > 0.04;
      if (!entry.active && !hasMeter) continue;

      const px = entry.point.x;
      const py = entry.point.y;

      ctx.save();

      // Spark + subtle glow while actively crossing.
      if (entry.active) {
        const pulse = 1 + 0.22 * Math.sin(t * 34);
        const glowR = 13 * pulse;
        const grad = ctx.createRadialGradient(px, py, 1, px, py, glowR);
        grad.addColorStop(0, 'rgba(255, 250, 224, 0.92)');
        grad.addColorStop(0.45, 'rgba(255, 198, 92, 0.48)');
        grad.addColorStop(1, 'rgba(255, 154, 60, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, glowR, 0, Math.PI * 2);
        ctx.fill();

        // 4 short crisp spark lines radiating from contact point.
        ctx.strokeStyle = 'rgba(255, 252, 232, 0.95)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const baseRot = t * 14 + entry.rivalId * 1.1;
        for (let k = 0; k < 4; k++) {
          const ang = baseRot + k * (Math.PI * 0.5) + Math.sin(t * 41 + k * 2.3) * 0.35;
          const inner = 3.5;
          const outer = 8.5 + 3.5 * Math.abs(Math.sin(t * 53 + k * 1.7));
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(ang) * inner, py + Math.sin(ang) * inner);
          ctx.lineTo(px + Math.cos(ang) * outer, py + Math.sin(ang) * outer);
          ctx.stroke();
        }
      }

      // Two mini progress bars above intersection point.
      const barW = 36;
      const barH = 4;
      const padX = 4;
      const padY = 3.5;
      const gap = 2.5;
      const boxW = barW + padX * 2;
      const boxH = barH * 2 + gap + padY * 2;
      const bx = px - boxW * 0.5;
      const by = py - boxH - 12;

      ctx.globalAlpha = entry.active ? 1 : 0.72;
      this._drawRoundedRect(ctx, bx, by, boxW, boxH, 4.5);
      ctx.fillStyle = 'rgba(58, 31, 20, 0.72)';
      ctx.fill();

      // Player meter bar (blue-white).
      const pFrac = clamp(entry.meterPlayer / CUT_THRESHOLD, 0, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(bx + padX, by + padY, barW, barH);
      if (pFrac > 0) {
        ctx.fillStyle = '#d6f0ff';
        ctx.fillRect(bx + padX, by + padY, barW * pFrac, barH);
      }

      // Rival meter bar (rival color).
      const rFrac = clamp(entry.meterRival / CUT_THRESHOLD, 0, 1);
      const rY = by + padY + barH + gap;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(bx + padX, rY, barW, barH);
      if (rFrac > 0) {
        ctx.fillStyle = entry.rivalColor;
        ctx.fillRect(bx + padX, rY, barW * rFrac, barH);
      }

      ctx.restore();
    }
  }
}
