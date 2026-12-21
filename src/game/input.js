const KEYBOARD_SPEED = 420; // px/s

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName ? el.tagName.toLowerCase() : '';
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
}

function isInteractiveTarget(el) {
  if (!el) return false;
  const tag = el.tagName ? el.tagName.toLowerCase() : '';
  return tag === 'button' || tag === 'a' || el.getAttribute?.('role') === 'button';
}

export class InputController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.W = 1280;
    this.H = 720;
    this.targetX = 640;
    this.targetY = 260;
    this.hasPointer = false;

    this.pointerKheench = false;
    this.touchButtonKheench = false;
    this.spaceKheench = false;
    this.kheench = false;
    this.pointerInside = false;

    this.keys = {
      ArrowLeft: false,
      ArrowRight: false,
      ArrowUp: false,
      ArrowDown: false,
    };

    this._coarseMq =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(pointer: coarse)')
        : null;
    this.isTouchDevice = this._coarseMq ? this._coarseMq.matches : false;

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);
    this._onMqChange = this._handleMqChange.bind(this);

    this._bindEvents();
  }

  _bindEvents() {
    if (this.canvas) {
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    }
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    if (this._coarseMq && this._coarseMq.addEventListener) {
      this._coarseMq.addEventListener('change', this._onMqChange);
    }
  }

  _handleMqChange(e) {
    this.isTouchDevice = e.matches;
  }

  _syncKheench() {
    this.kheench = Boolean(
      this.pointerKheench || this.touchButtonKheench || this.spaceKheench
    );
  }

  _coordsFromEvent(e) {
    if (!this.canvas) return { x: this.targetX, y: this.targetY };
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  _handlePointerMove(e) {
    const pos = this._coordsFromEvent(e);
    this.targetX = pos.x;
    this.targetY = pos.y;
    this.hasPointer = true;
    this.pointerInside = true;
  }

  _handlePointerDown(e) {
    const pos = this._coordsFromEvent(e);
    this.targetX = pos.x;
    this.targetY = pos.y;
    this.hasPointer = true;
    this.pointerInside = true;
    this.pointerKheench = true;
    this._syncKheench();

    const isTouch = e.pointerType === 'touch' || this.isTouchDevice;
    if (this.callbacks && typeof this.callbacks.onPointerDown === 'function') {
      this.callbacks.onPointerDown(pos.x, pos.y, isTouch);
    }
  }

  _handlePointerUp() {
    // Keep last targetX / targetY when releasing pointer
    this.pointerKheench = false;
    this._syncKheench();
  }

  _handlePointerLeave() {
    this.pointerInside = false;
    this.pointerKheench = false;
    this._syncKheench();
  }

  _handleKeyDown(e) {
    if (isTypingTarget(e.target)) return;

    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown'
    ) {
      e.preventDefault();
      this.keys[code] = true;
      this.hasPointer = true;
      return;
    }

    if (code === 'Space' || e.key === ' ') {
      if (isInteractiveTarget(e.target)) return;
      e.preventDefault();
      this.spaceKheench = true;
      this._syncKheench();
      return;
    }

    if (!e.repeat && (code === 'KeyP' || e.key === 'p' || e.key === 'P')) {
      if (this.callbacks && typeof this.callbacks.onPauseToggle === 'function') {
        this.callbacks.onPauseToggle();
      }
      return;
    }

    if (!e.repeat && (code === 'KeyM' || e.key === 'm' || e.key === 'M')) {
      if (this.callbacks && typeof this.callbacks.onMuteToggle === 'function') {
        this.callbacks.onMuteToggle();
      }
    }
  }

  _handleKeyUp(e) {
    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown'
    ) {
      this.keys[code] = false;
      return;
    }

    if (code === 'Space' || e.key === ' ') {
      this.spaceKheench = false;
      this._syncKheench();
    }
  }

  _handleBlur() {
    this.pointerKheench = false;
    this.spaceKheench = false;
    this.pointerInside = false;
    this.keys.ArrowLeft = false;
    this.keys.ArrowRight = false;
    this.keys.ArrowUp = false;
    this.keys.ArrowDown = false;
    this._syncKheench();
  }

  setSize(W, H) {
    this.W = Math.max(1, W);
    this.H = Math.max(1, H);
    if (this.targetX > this.W - 20) this.targetX = this.W - 20;
    if (this.targetX < 20) this.targetX = 20;
    if (this.targetY > this.H - 20) this.targetY = this.H - 20;
    if (this.targetY < 40) this.targetY = 40;
  }

  resetTarget(x, y) {
    this.targetX = x;
    this.targetY = y;
    this.hasPointer = true;
    this.pointerKheench = false;
    this.touchButtonKheench = false;
    this.spaceKheench = false;
    this._syncKheench();
  }

  setTouchPull(down) {
    this.touchButtonKheench = Boolean(down);
    this._syncKheench();
  }

  updateKeyboard(dt, W = this.W, H = this.H) {
    const dx = (this.keys.ArrowRight ? 1 : 0) - (this.keys.ArrowLeft ? 1 : 0);
    const dy = (this.keys.ArrowDown ? 1 : 0) - (this.keys.ArrowUp ? 1 : 0);
    if (dx === 0 && dy === 0) return;

    const len = Math.hypot(dx, dy) || 1;
    const step = KEYBOARD_SPEED * dt;
    this.targetX = Math.max(20, Math.min(W - 20, this.targetX + (dx / len) * step));
    this.targetY = Math.max(40, Math.min(H - 20, this.targetY + (dy / len) * step));
    this.hasPointer = true;
  }

  isKheench() {
    this._syncKheench();
    return this.kheench;
  }

  destroy() {
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    }
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);

    if (this._coarseMq && this._coarseMq.removeEventListener) {
      this._coarseMq.removeEventListener('change', this._onMqChange);
    }
  }
}
