/**
 * Shared math, seeded PRNG, color, geometry, and canvas text utilities.
 * No external dependencies; scratch-friendly helpers avoid GC in hot loops.
 */

const EPS = 1e-9;
const SEG_EPS = 1e-7;

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function rand(min, max, rng = Math.random) {
  return min + (max - min) * rng();
}

function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.floor(seed * 1000) ^ 0x9e3779b9) >>> 0;
  }
  const str = String(seed ?? 'patang');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic PRNG (Mulberry32) returning numbers in [0, 1).
 */
export function createRng(seed = 1) {
  let state = normalizeSeed(seed);
  if (state === 0) state = 0x6d2b79f5;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex) {
  if (typeof hex !== 'string') {
    return { r: 255, g: 255, b: 255 };
  }
  let s = hex.trim();
  if (s.startsWith('#')) s = s.slice(1);
  if (s.length === 3) {
    s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  }
  const num = parseInt(s, 16);
  if (!Number.isFinite(num)) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function lerpColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(lerp(a.r, b.r, k));
  const g = Math.round(lerp(a.g, b.g, k));
  const bl = Math.round(lerp(a.b, b.b, k));
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Zero-allocation segment-segment intersection test writing into `out`.
 * Returns `out` when segments AB and CD intersect, otherwise null.
 */
export function segmentIntersectInto(ax, ay, bx, by, cx, cy, dx, dy, out) {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;

  const denom = rX * sY - rY * sX;
  if (denom > -EPS && denom < EPS) {
    return null;
  }

  const qpx = cx - ax;
  const qpy = cy - ay;
  const invDenom = 1 / denom;

  const t = (qpx * sY - qpy * sX) * invDenom;
  if (t < -SEG_EPS || t > 1 + SEG_EPS) {
    return null;
  }

  const u = (qpx * rY - qpy * rX) * invDenom;
  if (u < -SEG_EPS || u > 1 + SEG_EPS) {
    return null;
  }

  const ct = clamp(t, 0, 1);
  const cu = clamp(u, 0, 1);
  out.x = ax + ct * rX;
  out.y = ay + ct * rY;
  out.t = ct;
  out.u = cu;
  return out;
}

/**
 * Segment-segment intersection test returning { x, y, t, u } or null.
 */
export function segmentIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const out = { x: 0, y: 0, t: 0, u: 0 };
  return segmentIntersectInto(ax, ay, bx, by, cx, cy, dx, dy, out);
}

/**
 * Wraps text onto at most `maxLines` lines constrained to `maxWidth`.
 */
export function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  if (!text) return [];
  const cleaned = String(text).replace(/\s+/g, ' ').trim();
  if (!cleaned || maxLines <= 0) return [];

  if (!ctx || typeof ctx.measureText !== 'function') {
    return [cleaned];
  }

  const words = cleaned.split(' ');
  const lines = [];
  let current = '';

  const trimWithEllipsis = (str) => {
    let s = str.trim();
    if (!s) return '';
    if (ctx.measureText(s).width <= maxWidth) return s;
    const ell = '…';
    while (s.length > 1 && ctx.measureText(s + ell).width > maxWidth) {
      s = s.slice(0, -1);
    }
    return s.trim() + ell;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (!current) {
      // Single long word: slice cleanly to fit.
      if (lines.length === maxLines - 1) {
        const remaining = words.slice(i).join(' ');
        lines.push(trimWithEllipsis(remaining));
        return lines;
      }
      let chunk = '';
      for (let c = 0; c < word.length; c++) {
        const next = chunk + word[c];
        if (chunk && ctx.measureText(next).width > maxWidth) {
          lines.push(chunk);
          chunk = word[c];
          if (lines.length === maxLines - 1) {
            const rest = chunk + word.slice(c + 1) + (i < words.length - 1 ? ' ' + words.slice(i + 1).join(' ') : '');
            lines.push(trimWithEllipsis(rest));
            return lines;
          }
        } else {
          chunk = next;
        }
      }
      current = chunk;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        const remaining = words.slice(i).join(' ');
        lines.push(trimWithEllipsis(remaining));
        return lines;
      }
      current = word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(trimWithEllipsis(current));
  }

  return lines;
}
