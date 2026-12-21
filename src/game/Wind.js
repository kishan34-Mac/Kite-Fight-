/**
 * Seeded 2D value-noise wind field with scheduled gusts.
 * Zero external libraries; use sample(x, y, t, out) inside hot loops.
 */

import { createRng, rand } from '../utils/math.js';

const GRID_SIZE = 256;
const GRID_MASK = GRID_SIZE - 1;
const GUST_RAMP_SEC = 1.5;
const GUST_DECAY_SEC = 3.0;
const GUST_TOTAL_SEC = GUST_RAMP_SEC + GUST_DECAY_SEC;
const GUST_BOOST_WX = 70;

function smoothstep(f) {
  return f * f * (3 - 2 * f);
}

export class Wind {
  constructor(seed = 1) {
    this.seed = seed;
    this._perm = new Uint8Array(GRID_SIZE * 2);
    this._values = new Float64Array(GRID_SIZE);
    this._rng = createRng(seed);
    this.gustTimer = 10;
    this.gustElapsed = -1;
    this.gustFactor = 0;
    this.setSeed(seed);
  }

  setSeed(seed) {
    this.seed = seed;
    this._rng = createRng(seed);
    const perm = this._perm;
    const values = this._values;

    const p = new Uint8Array(GRID_SIZE);
    for (let i = 0; i < GRID_SIZE; i++) {
      p[i] = i;
      values[i] = this._rng() * 2 - 1;
    }
    // Fisher-Yates shuffle with seeded PRNG.
    for (let i = GRID_SIZE - 1; i > 0; i--) {
      const j = Math.floor(this._rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < GRID_SIZE; i++) {
      perm[i] = p[i];
      perm[i + GRID_SIZE] = p[i];
    }

    this.gustElapsed = -1;
    this.gustFactor = 0;
    this.gustTimer = rand(8, 14, this._rng);
  }

  reset(seed) {
    this.setSeed(seed !== undefined ? seed : this.seed);
  }

  _hashValue(ix, iy) {
    const x = ix & GRID_MASK;
    const y = iy & GRID_MASK;
    const idx = this._perm[(this._perm[x] + y) & GRID_MASK];
    return this._values[idx];
  }

  /**
   * Smooth 2D value noise returning roughly [-1, 1].
   */
  noise2D(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix);
    const fy = smoothstep(y - iy);

    const n00 = this._hashValue(ix, iy);
    const n10 = this._hashValue(ix + 1, iy);
    const n01 = this._hashValue(ix, iy + 1);
    const n11 = this._hashValue(ix + 1, iy + 1);

    const nx0 = n00 + (n10 - n00) * fx;
    const nx1 = n01 + (n11 - n01) * fx;
    return nx0 + (nx1 - nx0) * fy;
  }

  update(dt, _elapsed = 0) {
    if (dt <= 0) return;

    if (this.gustElapsed < 0) {
      this.gustTimer -= dt;
      if (this.gustTimer <= 0) {
        this.gustElapsed = 0;
        this.gustFactor = 0;
      } else {
        this.gustFactor = 0;
      }
      return;
    }

    this.gustElapsed += dt;
    if (this.gustElapsed <= GUST_RAMP_SEC) {
      this.gustFactor = smoothstep(this.gustElapsed / GUST_RAMP_SEC);
    } else if (this.gustElapsed <= GUST_TOTAL_SEC) {
      const decayT = (this.gustElapsed - GUST_RAMP_SEC) / GUST_DECAY_SEC;
      this.gustFactor = 1 - smoothstep(decayT);
    } else {
      this.gustElapsed = -1;
      this.gustFactor = 0;
      this.gustTimer = rand(8, 14, this._rng);
    }
  }

  /**
   * Zero-allocation wind sampler writing into `out.wx` and `out.wy`.
   */
  sample(x, y, t, out) {
    out.wx = 38 + 30 * this.noise2D(x * 0.002, t * 0.15) + this.gustFactor * GUST_BOOST_WX;
    out.wy = -6 + 14 * this.noise2D(y * 0.003 + 10, t * 0.2);
    return out;
  }

  get(x, y, t) {
    const out = { wx: 0, wy: 0 };
    return this.sample(x, y, t, out);
  }

  /**
   * Normalized gust intensity in [0, 1].
   */
  getGust() {
    return this.gustFactor;
  }
}
