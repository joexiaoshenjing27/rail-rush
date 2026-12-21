const BUFFER_MAX = 3;
const BUFFER_TTL_MS = 200;
const DOUBLE_SPACE_MS = 300;
const SWIPE_THRESHOLD = 32;

const PREVENT_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
  ' ',
]);

export class InputManager {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.queue = [];
    this.lastSpaceTime = 0;
    this.lastTapTime = 0;
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchActive = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onTouchStart = this._onTouchStart.bind(this);
    this._onTouchEnd = this._onTouchEnd.bind(this);

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('touchstart', this._onTouchStart, { passive: true });
    window.addEventListener('touchend', this._onTouchEnd, { passive: true });
  }

  setHandlers(handlers) {
    this.handlers = { ...this.handlers, ...handlers };
  }

  clearQueue() {
    this.queue.length = 0;
  }

  enqueue(action) {
    const now = performance.now();
    this._prune(now);
    if (this.queue.length >= BUFFER_MAX) {
      this.queue.shift();
    }
    this.queue.push({ action, time: now });
  }

  consume(predicate) {
    const now = performance.now();
    this._prune(now);
    for (let i = 0; i < this.queue.length; i++) {
      if (predicate(this.queue[i].action)) {
        const [item] = this.queue.splice(i, 1);
        return item.action;
      }
    }
    return null;
  }

  peekNext() {
    this._prune(performance.now());
    return this.queue.length ? this.queue[0].action : null;
  }

  popNext() {
    this._prune(performance.now());
    return this.queue.length ? this.queue.shift().action : null;
  }

  _prune(now) {
    while (this.queue.length && now - this.queue[0].time > BUFFER_TTL_MS) {
      this.queue.shift();
    }
  }

  _isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  _onKeyDown(e) {
    if (this._isTypingTarget(e.target)) return;

    if (PREVENT_KEYS.has(e.code) || PREVENT_KEYS.has(e.key)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.handlers.onAnyUserGesture?.();

    const code = e.code;

    // Global shortcuts
    if (code === 'KeyM') {
      this.handlers.onToggleMute?.();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      this.handlers.onPauseOrBack?.();
      return;
    }

    if (code === 'KeyR') {
      this.handlers.onQuickRestart?.();
      return;
    }

    if (code === 'Enter') {
      this.handlers.onConfirm?.();
      return;
    }

    // Menu navigation when not running
    if (this.handlers.isMenuNavigationActive?.()) {
      if (code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowLeft' || code === 'KeyA') {
        this.handlers.onMenuMove?.(-1);
        return;
      }
      if (code === 'ArrowDown' || code === 'KeyS' || code === 'ArrowRight' || code === 'KeyD') {
        this.handlers.onMenuMove?.(1);
        return;
      }
    }

    // Gameplay actions (immediate dispatch + buffer fallback)
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this._dispatchGameplay('left');
      return;
    }
    if (code === 'ArrowRight' || code === 'KeyD') {
      this._dispatchGameplay('right');
      return;
    }
    if (code === 'ArrowUp' || code === 'KeyW') {
      this._dispatchGameplay('jump');
      return;
    }
    if (code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpaceTime <= DOUBLE_SPACE_MS) {
        this.lastSpaceTime = 0;
        this._dispatchGameplay('hoverboard');
      } else {
        this.lastSpaceTime = now;
        this._dispatchGameplay('jump');
      }
      return;
    }
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this._dispatchGameplay('roll');
      return;
    }
    if (code === 'KeyE') {
      this._dispatchGameplay('hoverboard');
    }
  }

  _dispatchGameplay(action) {
    const handledImmediately = this.handlers.onGameplayAction?.(action);
    if (!handledImmediately && action !== 'hoverboard') {
      this.enqueue(action);
    }
  }

  _onBlur() {
    this.clearQueue();
    this.handlers.onWindowBlur?.();
  }

  _onTouchStart(e) {
    if (e.target && e.target.closest('button, input, textarea, select, .modal-card')) return;
    this.handlers.onAnyUserGesture?.();
    const touch = e.changedTouches[0];
    if (!touch) return;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchActive = true;
  }

  _onTouchEnd(e) {
    if (!this.touchActive) return;
    this.touchActive = false;
    const touch = e.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - this.touchStartX;
    const dy = touch.clientY - this.touchStartY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX < SWIPE_THRESHOLD && absY < SWIPE_THRESHOLD) {
      const now = performance.now();
      if (now - this.lastTapTime <= DOUBLE_SPACE_MS) {
        this.lastTapTime = 0;
        this._dispatchGameplay('hoverboard');
      } else {
        this.lastTapTime = now;
      }
      return;
    }

    if (absX > absY) {
      this._dispatchGameplay(dx > 0 ? 'right' : 'left');
    } else {
      this._dispatchGameplay(dy > 0 ? 'roll' : 'jump');
    }
  }
}
