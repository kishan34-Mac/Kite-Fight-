function readWind(windObj, x, y, t, out) {
  if (windObj && typeof windObj.sample === 'function') {
    windObj.sample(x, y, t, out);
    return out;
  }
  if (windObj && typeof windObj.get === 'function') {
    const w = windObj.get(x, y, t);
    out.wx = w.wx;
    out.wy = w.wy;
    return out;
  }
  if (windObj && typeof windObj.wx === 'number') {
    out.wx = windObj.wx;
    out.wy = windObj.wy || 0;
    return out;
  }
  out.wx = 38;
  out.wy = -6;
  return out;
}

const DEFAULT_CONFETTI = ['#ff9a3c', '#e0527a', '#ffd166', '#2ec4b6', '#fff3dc'];

export class ParticleSystem {
  constructor(maxCount = 300) {
    this.maxCount = Math.max(1, maxCount);
    this.items = [];
    this._windScratch = { wx: 38, wy: -6 };
  }

  reset() {
    this.items.length = 0;
  }

  _push(particle) {
    if (this.items.length >= this.maxCount) {
      // Evict oldest particle to keep hard cap and let new feedback show
      this.items.shift();
    }
    this.items.push(particle);
  }

  spawnConfetti(x, y, colors, count = 24, reducedMotion = false) {
    const palette =
      Array.isArray(colors) && colors.length > 0 ? colors : DEFAULT_CONFETTI;

    if (reducedMotion) {
      this._push({
        type: 'ring',
        x,
        y,
        r: 10,
        maxR: 68,
        life: 0,
        maxLife: 0.65,
        color: palette[0] || '#fff3dc',
      });
      return;
    }

    const total = Math.max(1, count);
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.6;
      const speed = 75 + Math.random() * 195;
      this._push({
        type: 'confetti',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 95,
        w: 6 + Math.random() * 5,
        h: 3.5 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterSpeed: 6 + Math.random() * 6,
        life: 0,
        maxLife: 1.3 + Math.random() * 0.9,
        color: palette[i % palette.length],
      });
    }
  }

  spawnSpark(x, y, color = '#fff3dc', count = 6) {
    const total = Math.max(1, count);
    for (let i = 0; i < total; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 150;
      this._push({
        type: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: 5 + Math.random() * 6,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.18,
        color,
      });
    }
  }

  update(dt, windObj, t = 0) {
    const wind = this._windScratch;
    let write = 0;

    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        continue;
      }

      if (p.type === 'confetti') {
        readWind(windObj, p.x, p.y, t, wind);
        const drag = Math.max(0, 1 - 1.9 * dt);
        p.vx = p.vx * drag + (wind.wx * 0.95 + Math.sin(t * p.flutterSpeed + p.flutterPhase) * 85) * dt;
        p.vy = p.vy * drag + (180 + wind.wy * 0.35) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      } else if (p.type === 'spark') {
        const drag = Math.max(0, 1 - 5.5 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else if (p.type === 'ring') {
        const frac = p.life / p.maxLife;
        const eased = 1 - Math.pow(1 - frac, 2);
        p.r = 10 + (p.maxR - 10) * eased;
      }

      this.items[write++] = p;
    }

    this.items.length = write;
  }

  draw(ctx) {
    if (this.items.length === 0) return;

    ctx.save();
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      const frac = p.life / p.maxLife;
      const alpha = Math.max(0, 1 - frac * frac);

      if (p.type === 'confetti') {
        const flutterScale = 0.25 + 0.75 * Math.abs(Math.cos(p.rot * 1.6 + p.flutterPhase));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, flutterScale);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      } else if (p.type === 'spark') {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const dx = (p.vx / speed) * p.len;
        const dy = (p.vy / speed) * p.len;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - dx * 0.5, p.y - dy * 0.5);
        ctx.lineTo(p.x + dx * 0.5, p.y + dy * 0.5);
        ctx.stroke();
      } else if (p.type === 'ring') {
        ctx.globalAlpha = Math.max(0, (1 - frac) * 0.65);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * (1 - frac * 0.5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
