function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpRgbCss(a, b, t) {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r}, ${g}, ${bl})`;
}

// Keyframe stops along session progress p (0..1)
// Horizon matches exact spec: 0.00 #7fc8f8 -> 0.45 #ffd89a -> 0.75 #ff9a6a -> 1.00 #e0527a
const SKY_STOPS = [
  {
    p: 0.0,
    top: hexToRgb('#348ad6'),
    mid: hexToRgb('#59aef0'),
    horizon: hexToRgb('#7fc8f8'),
    sunCore: hexToRgb('#fff9df'),
    sunGlow: hexToRgb('#ffd88a'),
  },
  {
    p: 0.45,
    top: hexToRgb('#4f88c9'),
    mid: hexToRgb('#e8b88c'),
    horizon: hexToRgb('#ffd89a'),
    sunCore: hexToRgb('#fff2c4'),
    sunGlow: hexToRgb('#ffb868'),
  },
  {
    p: 0.75,
    top: hexToRgb('#45447f'),
    mid: hexToRgb('#c8686f'),
    horizon: hexToRgb('#ff9a6a'),
    sunCore: hexToRgb('#ffe0a8'),
    sunGlow: hexToRgb('#ff7e4d'),
  },
  {
    p: 1.0,
    top: hexToRgb('#2a1d47'),
    mid: hexToRgb('#843262'),
    horizon: hexToRgb('#e0527a'),
    sunCore: hexToRgb('#ffd1a6'),
    sunGlow: hexToRgb('#ff5e6c'),
  },
];

const BUNTING_COLORS = [
  '#ff9a3c',
  '#e0527a',
  '#ffd166',
  '#2ec4b6',
  '#fff3dc',
  '#f15bb5',
];

function samplePalette(p) {
  const cp = clamp(p, 0, 1);
  let i = 0;
  while (i < SKY_STOPS.length - 2 && cp > SKY_STOPS[i + 1].p) {
    i++;
  }
  const a = SKY_STOPS[i];
  const b = SKY_STOPS[i + 1];
  const t = clamp((cp - a.p) / (b.p - a.p || 1), 0, 1);
  return { a, b, t };
}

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

export class Sky {
  constructor(W = 1280, H = 720, rng = Math.random) {
    this.W = Math.max(1, W);
    this.H = Math.max(1, H);
    this.rng = rng;
    this._windScratch = { wx: 38, wy: -6 };

    this.cloudSprites = [];
    this.clouds = [];
    this.skylineCanvas = null;
    this.buntingSpan = { x1: 0, y1: 0, x2: 0, y2: 0 };

    // Bird flock state
    this.flock = null;
    this.nextFlockTimer = 9; // First flock arrives early so short sessions still enjoy it

    this._initStars();
    this._buildCloudSprites();
    this._initClouds();
    this._buildSkyline();
  }

  _initStars() {
    this.stars = [];
    for (let i = 0; i < 42; i++) {
      this.stars.push({
        nx: this.rng(),
        ny: this.rng() * 0.48,
        r: 0.7 + this.rng() * 1.4,
        phase: this.rng() * Math.PI * 2,
      });
    }
  }

  _buildCloudSprites() {
    this.cloudSprites = [];
    const shapes = [
      { w: 220, h: 90, puffs: 6 },
      { w: 180, h: 76, puffs: 5 },
      { w: 260, h: 96, puffs: 7 },
      { w: 150, h: 66, puffs: 4 },
      { w: 240, h: 86, puffs: 6 },
    ];

    for (let s = 0; s < shapes.length; s++) {
      const cfg = shapes[s];
      const canvas = document.createElement('canvas');
      canvas.width = cfg.w;
      canvas.height = cfg.h;
      const c = canvas.getContext('2d');

      const baseY = cfg.h * 0.66;
      // Soft under-shadow puff layer
      for (let i = 0; i < cfg.puffs; i++) {
        const frac = cfg.puffs === 1 ? 0.5 : i / (cfg.puffs - 1);
        const cx = lerp(cfg.w * 0.22, cfg.w * 0.78, frac) + (this.rng() - 0.5) * 14;
        const arch = Math.sin(frac * Math.PI);
        const r = cfg.h * (0.24 + arch * 0.19) * (0.88 + this.rng() * 0.24);
        const cy = baseY - arch * cfg.h * 0.16 + 6;
        const g = c.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        g.addColorStop(0, 'rgba(255, 224, 198, 0.58)');
        g.addColorStop(1, 'rgba(255, 200, 175, 0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(cx, cy, r, 0, Math.PI * 2);
        c.fill();
      }

      // Bright fluffy sunlit top puffs
      for (let i = 0; i < cfg.puffs; i++) {
        const frac = cfg.puffs === 1 ? 0.5 : i / (cfg.puffs - 1);
        const cx = lerp(cfg.w * 0.2, cfg.w * 0.8, frac) + (this.rng() - 0.5) * 10;
        const arch = Math.sin(frac * Math.PI);
        const r = cfg.h * (0.22 + arch * 0.22) * (0.9 + this.rng() * 0.2);
        const cy = baseY - arch * cfg.h * 0.22 - 2;
        const g = c.createRadialGradient(cx - r * 0.15, cy - r * 0.2, r * 0.08, cx, cy, r);
        g.addColorStop(0, 'rgba(255, 251, 244, 0.88)');
        g.addColorStop(0.55, 'rgba(255, 244, 232, 0.45)');
        g.addColorStop(1, 'rgba(255, 240, 226, 0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(cx, cy, r, 0, Math.PI * 2);
        c.fill();
      }

      this.cloudSprites.push(canvas);
    }
  }

  _initClouds() {
    this.clouds = [];
    const total = 8;
    for (let i = 0; i < total; i++) {
      const spriteIdx = i % this.cloudSprites.length;
      const depth = 0.2 + (i % 4) * 0.11; // parallax factor
      this.clouds.push({
        spriteIdx,
        x: this.rng() * (this.W + 300) - 150,
        ny: 0.08 + this.rng() * 0.44,
        scale: 0.62 + depth * 1.1 + this.rng() * 0.22,
        speed: depth,
        alpha: 0.52 + depth * 0.45,
      });
    }
  }

  resize(W, H) {
    const nextW = Math.max(1, Math.round(W));
    const nextH = Math.max(1, Math.round(H));
    if (nextW === this.W && nextH === this.H && this.skylineCanvas) return;
    const scaleX = nextW / this.W;
    this.W = nextW;
    this.H = nextH;
    for (let i = 0; i < this.clouds.length; i++) {
      this.clouds[i].x *= scaleX;
    }
    this._buildSkyline();
  }

  _buildSkyline() {
    const W = this.W;
    const H = this.H;
    const stripH = Math.max(130, Math.min(220, Math.round(H * 0.26)));

    if (!this.skylineCanvas) {
      this.skylineCanvas = document.createElement('canvas');
    }
    this.skylineCanvas.width = W;
    this.skylineCanvas.height = stripH;
    const ctx = this.skylineCanvas.getContext('2d');
    ctx.clearRect(0, 0, W, stripH);

    // Deterministic silhouette generator independent of per-frame rng progression
    let seed = (W * 73856093) ^ (stripH * 19349663) ^ 0x51a7;
    const localRng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Background distant plum-brown skyline layer for soft atmospheric depth
    ctx.fillStyle = '#5c3130';
    ctx.beginPath();
    ctx.moveTo(0, stripH);
    let bx = -10;
    while (bx < W + 20) {
      const bw = 42 + localRng() * 78;
      const bh = stripH * (0.28 + localRng() * 0.3);
      const topY = stripH - bh;
      ctx.lineTo(bx, topY);
      ctx.lineTo(bx + bw, topY);
      // Occasional distant dome
      if (localRng() > 0.72) {
        const dx = bx + bw * 0.5;
        const dr = Math.min(22, bw * 0.28);
        ctx.arc(dx, topY, dr, Math.PI, 0);
        ctx.lineTo(bx + bw, topY);
      }
      bx += bw - 2;
    }
    ctx.lineTo(W + 20, stripH);
    ctx.closePath();
    ctx.fill();

    // Foreground warm dark sunset-ink rooftop terraces
    const buildings = [];
    let x = -6;
    while (x < W + 10) {
      const bw = 66 + localRng() * 98;
      const bh = stripH * (0.24 + localRng() * 0.34);
      const b = {
        x,
        w: bw,
        h: bh,
        topY: stripH - bh,
        tone: localRng() > 0.45 ? '#3a1f14' : '#311a14',
        hasTank: localRng() > 0.56,
        hasDome: localRng() > 0.74,
        hasAntenna: localRng() > 0.52,
        hasPerson: localRng() > 0.48,
        parapet: localRng() > 0.3,
      };
      buildings.push(b);
      x += bw - 1;
    }

    // Pick a broad mid-width terrace for the animated bunting strip
    let buntingIdx = Math.floor(buildings.length * 0.32);
    if (buntingIdx >= buildings.length - 1) buntingIdx = Math.max(0, buildings.length - 2);
    const bA = buildings[buntingIdx];
    const bB = buildings[Math.min(buildings.length - 1, buntingIdx + 1)];
    if (bA && bB) {
      const x1 = Math.max(16, bA.x + bA.w * 0.2);
      const x2 = Math.min(W - 16, bB.x + bB.w * 0.75);
      const y1 = H - (stripH - bA.topY) - 18;
      const y2 = H - (stripH - bB.topY) - 18;
      this.buntingSpan = { x1, y1, x2, y2 };
    }

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      ctx.fillStyle = b.tone;
      ctx.fillRect(b.x, b.topY, b.w, b.h + 2);

      // Rooftop parapet notches
      if (b.parapet) {
        ctx.fillRect(b.x, b.topY - 7, 7, 8);
        ctx.fillRect(b.x + b.w - 7, b.topY - 7, 7, 8);
        ctx.fillRect(b.x, b.topY - 5, b.w, 5);
      }

      // Small Indian chhatri / terrace dome
      if (b.hasDome && b.w > 78) {
        const dx = b.x + b.w * (0.28 + localRng() * 0.44);
        const dr = 12 + localRng() * 8;
        ctx.beginPath();
        ctx.arc(dx, b.topY - 4, dr, Math.PI, 0);
        ctx.fill();
        // Finial spire
        ctx.fillRect(dx - 1, b.topY - 4 - dr - 9, 2, 10);
      }

      // Overhead water tank on stilts
      if (b.hasTank) {
        const tw = 18 + localRng() * 12;
        const th = 14 + localRng() * 8;
        const tx = b.x + 12 + localRng() * Math.max(8, b.w - tw - 24);
        const ty = b.topY - th - 10;
        // Legs
        ctx.fillRect(tx + 2, ty + th, 2, 10);
        ctx.fillRect(tx + tw - 4, ty + th, 2, 10);
        // Tank body
        ctx.fillRect(tx, ty, tw, th);
        // Subtle cap rim
        ctx.fillRect(tx - 1, ty, tw + 2, 3);
      }

      // TV antenna silhouette
      if (b.hasAntenna) {
        const ax = b.x + 14 + localRng() * (b.w - 28);
        const ah = 22 + localRng() * 18;
        ctx.strokeStyle = b.tone;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ax, b.topY - 3);
        ctx.lineTo(ax, b.topY - 3 - ah);
        ctx.moveTo(ax - 7, b.topY - ah + 2);
        ctx.lineTo(ax + 7, b.topY - ah + 2);
        ctx.moveTo(ax - 4, b.topY - ah + 7);
        ctx.lineTo(ax + 4, b.topY - ah + 7);
        ctx.stroke();
      }

      // Subtle tiny warm lit windows
      const cols = Math.floor((b.w - 18) / 16);
      const rows = Math.floor((b.h - 24) / 18);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (localRng() > 0.78) {
            const wx = b.x + 10 + c * 16;
            const wy = b.topY + 14 + r * 18;
            ctx.fillStyle =
              localRng() > 0.5
                ? 'rgba(255, 207, 118, 0.48)'
                : 'rgba(255, 168, 92, 0.34)';
            ctx.fillRect(wx, wy, 4 + localRng() * 2, 6);
          }
        }
      }

      // Tiny person silhouette standing on rooftop holding kite string
      if (b.hasPerson && b.w > 64) {
        const px = b.x + b.w * (0.25 + localRng() * 0.5);
        const py = b.topY - 5;
        ctx.fillStyle = b.tone;
        // Body
        ctx.fillRect(px - 2.2, py - 11, 4.4, 11);
        // Head
        ctx.beginPath();
        ctx.arc(px, py - 14.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
        // Raised arm holding string
        ctx.strokeStyle = b.tone;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px + 1, py - 9);
        ctx.lineTo(px + 7, py - 16);
        ctx.stroke();
        // Faint diagonal kite line rising into sunset sky
        ctx.strokeStyle = 'rgba(255, 236, 204, 0.14)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px + 7, py - 16);
        ctx.lineTo(px + 34 + localRng() * 18, Math.max(2, py - 70 - localRng() * 35));
        ctx.stroke();
      }
    }

    // Ground the very bottom edge cleanly with dark ink
    ctx.fillStyle = '#2b1610';
    ctx.fillRect(0, stripH - 4, W, 6);
  }

  _spawnFlock() {
    const dir = this.rng() > 0.3 ? 1 : -1;
    const count = 5 + Math.floor(this.rng() * 3); // 5-7 birds
    const y = this.H * (0.12 + this.rng() * 0.28);
    const x = dir === 1 ? -40 : this.W + 40;
    const speed = (38 + this.rng() * 18) * dir;
    const birds = [];
    for (let i = 0; i < count; i++) {
      const rank = i === 0 ? 0 : Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      birds.push({
        ox: -rank * 16 * dir + (this.rng() - 0.5) * 4,
        oy: side * rank * 11 + (this.rng() - 0.5) * 3,
        phase: this.rng() * Math.PI * 2,
      });
    }
    this.flock = { x, y, speed, dir, birds };
  }

  update(dt, t, windObj, reducedMotion = false) {
    const wind = readWind(windObj, this.W * 0.5, this.H * 0.3, t, this._windScratch);
    const motionScale = reducedMotion ? 0.3 : 1.0;

    for (let i = 0; i < this.clouds.length; i++) {
      const cl = this.clouds[i];
      const sprite = this.cloudSprites[cl.spriteIdx];
      const drawW = sprite.width * cl.scale;
      cl.x += (wind.wx * 0.32 + 8) * cl.speed * motionScale * dt;
      if (cl.x > this.W + drawW * 0.65) {
        cl.x = -drawW * 0.65;
      } else if (cl.x < -drawW * 0.65) {
        cl.x = this.W + drawW * 0.65;
      }
    }

    // Occasional bird flock every ~25s
    if (!this.flock) {
      this.nextFlockTimer -= dt;
      if (this.nextFlockTimer <= 0) {
        this._spawnFlock();
        this.nextFlockTimer = 23 + this.rng() * 5;
      }
    } else {
      const flockScale = reducedMotion ? 0.55 : 1.0;
      this.flock.x += this.flock.speed * flockScale * dt;
      this.flock.y += Math.sin(t * 0.9) * 3 * dt;
      if (
        (this.flock.dir === 1 && this.flock.x > this.W + 140) ||
        (this.flock.dir === -1 && this.flock.x < -140)
      ) {
        this.flock = null;
      }
    }
  }

  drawBackground(ctx, p, t) {
    const W = this.W;
    const H = this.H;
    const cp = clamp(p, 0, 1);
    const { a, b, t: kt } = samplePalette(cp);

    // 1. Sky gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, lerpRgbCss(a.top, b.top, kt));
    grad.addColorStop(0.55, lerpRgbCss(a.mid, b.mid, kt));
    grad.addColorStop(1, lerpRgbCss(a.horizon, b.horizon, kt));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 2. Subtle emerging stars late in the session (p > 0.62)
    if (cp > 0.62) {
      const starBase = clamp((cp - 0.62) / 0.38, 0, 1) * 0.65;
      for (let i = 0; i < this.stars.length; i++) {
        const st = this.stars[i];
        const twinkle = 0.6 + 0.4 * Math.sin(t * 2.1 + st.phase);
        ctx.fillStyle = `rgba(255, 245, 224, ${(starBase * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(st.nx * W, st.ny * H, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Sun disc low on the right, gently sinking with progress p
    const sunX = W * 0.78;
    const sunY = lerp(H * 0.42, H * 0.79, cp);
    const sunR = clamp(Math.min(W, H) * 0.068, 34, 62);
    const haloR = sunR * 4.4;

    const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.25, sunX, sunY, haloR);
    const gr = Math.round(lerp(a.sunGlow[0], b.sunGlow[0], kt));
    const gg = Math.round(lerp(a.sunGlow[1], b.sunGlow[1], kt));
    const gb = Math.round(lerp(a.sunGlow[2], b.sunGlow[2], kt));
    halo.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, 0.58)`);
    halo.addColorStop(0.32, `rgba(${gr}, ${gg}, ${gb}, 0.24)`);
    halo.addColorStop(1, `rgba(${gr}, ${gg}, ${gb}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Inner sun disc
    ctx.fillStyle = lerpRgbCss(a.sunCore, b.sunCore, kt);
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // 4. Pre-rendered soft fluffy clouds drifting with wind
    for (let i = 0; i < this.clouds.length; i++) {
      const cl = this.clouds[i];
      const sprite = this.cloudSprites[cl.spriteIdx];
      const dw = sprite.width * cl.scale;
      const dh = sprite.height * cl.scale;
      ctx.save();
      ctx.globalAlpha = cl.alpha * lerp(0.95, 0.72, cp);
      ctx.drawImage(sprite, cl.x - dw * 0.5, cl.ny * H - dh * 0.5, dw, dh);
      ctx.restore();
    }

    // 5. Distant bird flock V-formation
    if (this.flock) {
      const f = this.flock;
      ctx.save();
      ctx.strokeStyle = 'rgba(58, 31, 20, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let i = 0; i < f.birds.length; i++) {
        const bird = f.birds[i];
        const bx = f.x + bird.ox;
        const by = f.y + bird.oy;
        const flap = Math.sin(t * 7.5 + bird.phase) * 3.8;
        ctx.beginPath();
        ctx.moveTo(bx - 5.5, by - flap);
        ctx.quadraticCurveTo(bx - 2.2, by - 2.5, bx, by);
        ctx.quadraticCurveTo(bx + 2.2, by - 2.5, bx + 5.5, by - flap);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawForeground(ctx, p, t, windObj) {
    if (!this.skylineCanvas) this._buildSkyline();
    const W = this.W;
    const H = this.H;
    const stripH = this.skylineCanvas.height;

    // Warm horizon glow right behind rooftops
    const haze = ctx.createLinearGradient(0, H - stripH * 1.15, 0, H);
    haze.addColorStop(0, 'rgba(255, 160, 100, 0)');
    haze.addColorStop(1, `rgba(255, 128, 92, ${lerp(0.12, 0.24, clamp(p, 0, 1)).toFixed(3)})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, H - stripH * 1.15, W, stripH * 1.15);

    // Pre-rendered Indian rooftop skyline silhouette
    ctx.drawImage(this.skylineCanvas, 0, H - stripH);

    // Animated colorful triangular bunting flags swaying along a terrace edge
    const { x1, y1, x2, y2 } = this.buntingSpan;
    const span = x2 - x1;
    if (span > 40) {
      const wind = readWind(windObj, (x1 + x2) * 0.5, (y1 + y2) * 0.5, t, this._windScratch);
      const swayBase = clamp(wind.wx * 0.08, -8, 12);
      const flagCount = Math.max(7, Math.min(18, Math.floor(span / 16)));
      const sag = 10 + Math.sin(t * 2.2) * 1.4;

      ctx.save();
      // Support poles at both ends
      ctx.strokeStyle = '#3a1f14';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + 22);
      ctx.lineTo(x1, y1);
      ctx.moveTo(x2, y2 + 22);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // String curve
      ctx.strokeStyle = 'rgba(255, 243, 220, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i <= flagCount; i++) {
        const u = i / flagCount;
        const px = lerp(x1, x2, u);
        const py = lerp(y1, y2, u) + Math.sin(u * Math.PI) * sag;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Triangular pennants swaying in wind
      for (let i = 0; i < flagCount; i++) {
        const u0 = i / flagCount;
        const u1 = (i + 1) / flagCount;
        const um = (u0 + u1) * 0.5;
        const px0 = lerp(x1, x2, u0);
        const py0 = lerp(y1, y2, u0) + Math.sin(u0 * Math.PI) * sag;
        const px1 = lerp(x1, x2, u1);
        const py1 = lerp(y1, y2, u1) + Math.sin(u1 * Math.PI) * sag;
        const pmx = lerp(x1, x2, um);
        const pmy = lerp(y1, y2, um) + Math.sin(um * Math.PI) * sag;
        const flutter = Math.sin(t * 6.2 + i * 0.9) * 3.5;
        const tipX = pmx + swayBase * 0.55 + flutter;
        const tipY = pmy + 13 + Math.abs(flutter) * 0.2;

        ctx.fillStyle = BUNTING_COLORS[i % BUNTING_COLORS.length];
        ctx.beginPath();
        ctx.moveTo(px0 + 0.6, py0);
        ctx.lineTo(px1 - 0.6, py1);
        ctx.lineTo(tipX, tipY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
