import { CONFIG } from './Config';

export type GameplayAction = 'left' | 'right' | 'jump' | 'roll' | 'hoverboard';

export interface InputHandlers {
  onAnyUserGesture?: () => void;
  onToggleMute?: () => void;
  onPauseOrBack?: () => void;
  onQuickRestart?: () => void;
  onConfirm?: () => void;
  isMenuNavigationActive?: () => boolean;
  onMenuMove?: (delta: number) => void;
  onGameplayAction?: (action: GameplayAction) => boolean;
  onAutoPause?: () => void;
}

const PREVENT_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', ' ']);

export class InputManager {
  private canvas: HTMLCanvasElement;
  private handlers: InputHandlers = {};
  private queue: Array<{ action: GameplayAction; time: number }> = [];

  private lastSpaceTime = 0;
  private lastTapTime = 0;

  // Active pointer swipe state (supports touch, pen, and mouse drag for desktop testing)
  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private swipeTriggered = false;
  private maxMoveDist = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerCancel);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setHandlers(handlers: InputHandlers): void {
    this.handlers = { ...this.handlers, ...handlers };
  }

  clearQueue(): void {
    this.queue.length = 0;
  }

  enqueue(action: GameplayAction): void {
    const now = performance.now();
    this._prune(now);
    if (this.queue.length >= CONFIG.INPUT_BUFFER_MAX) {
      this.queue.shift();
    }
    this.queue.push({ action, time: now });
  }

  peekNext(): GameplayAction | null {
    this._prune(performance.now());
    return this.queue.length ? this.queue[0].action : null;
  }

  popNext(): GameplayAction | null {
    this._prune(performance.now());
    return this.queue.length ? this.queue.shift()!.action : null;
  }

  private _prune(now: number): void {
    while (this.queue.length && now - this.queue[0].time > CONFIG.INPUT_BUFFER_TTL_MS) {
      this.queue.shift();
    }
  }

  private _isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private _dispatchGameplay(action: GameplayAction): void {
    const handled = this.handlers.onGameplayAction?.(action) ?? false;
    if (!handled && action !== 'hoverboard') {
      this.enqueue(action);
    }
  }

  private _onKeyDown = (e: KeyboardEvent): void => {
    if (this._isTypingTarget(e.target)) return;

    if (PREVENT_KEYS.has(e.code) || PREVENT_KEYS.has(e.key)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.handlers.onAnyUserGesture?.();
    const code = e.code;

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

    if (code === 'ArrowLeft' || code === 'KeyA') {
      this._dispatchGameplay('left');
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this._dispatchGameplay('right');
    } else if (code === 'ArrowUp' || code === 'KeyW') {
      this._dispatchGameplay('jump');
    } else if (code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpaceTime <= CONFIG.DOUBLE_TAP_MS) {
        this.lastSpaceTime = 0;
        this._dispatchGameplay('hoverboard');
      } else {
        this.lastSpaceTime = now;
        this._dispatchGameplay('jump');
      }
    } else if (code === 'ArrowDown' || code === 'KeyS' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this._dispatchGameplay('roll');
    } else if (code === 'KeyE') {
      this._dispatchGameplay('hoverboard');
    }
  };

  private _onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.handlers.onAnyUserGesture?.();
    this.activePointerId = e.pointerId;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.swipeTriggered = false;
    this.maxMoveDist = 0;
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;

    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxMoveDist) this.maxMoveDist = dist;

    // Immediate swipe trigger as soon as threshold is exceeded (no waiting for finger lift)
    if (!this.swipeTriggered && dist >= CONFIG.SWIPE_THRESHOLD_PX) {
      this.swipeTriggered = true;
      if (Math.abs(dx) > Math.abs(dy)) {
        this._dispatchGameplay(dx > 0 ? 'right' : 'left');
      } else {
        this._dispatchGameplay(dy > 0 ? 'roll' : 'jump');
      }
    }
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;
    const wasTap = !this.swipeTriggered && this.maxMoveDist < CONFIG.TAP_MAX_MOVE_PX;
    this.activePointerId = null;

    if (wasTap) {
      const now = performance.now();
      if (now - this.lastTapTime <= CONFIG.DOUBLE_TAP_MS) {
        this.lastTapTime = 0;
        this._dispatchGameplay('hoverboard');
      } else {
        this.lastTapTime = now;
      }
    }
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    if (this.activePointerId === e.pointerId) {
      this.activePointerId = null;
    }
  };

  private _onBlur = (): void => {
    this.activePointerId = null;
    this.clearQueue();
    this.handlers.onAutoPause?.();
  };

  private _onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.activePointerId = null;
      this.clearQueue();
      this.handlers.onAutoPause?.();
    }
  };
}
