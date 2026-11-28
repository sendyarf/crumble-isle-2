// Keyboard, mouse and pointer lock. Turns raw events into the two things the game wants each frame:
// the held controls, and one-shot actions (slot picks, pause, confirm, mute) queued and consumed.
import { HOTBAR } from './config.js';

const LOOK_SENSITIVITY = 0.0022;

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.look = { x: 0, y: 0 };
    this.mineHeld = false;
    this.minePressed = false;
    this.placeHeld = false;
    this.placePressed = false;
    this.slotPicks = [];
    this.wheelDelta = 0;
    this.actions = { pause: false, confirm: false, mute: false, restart: false };
    this.locked = false;
    this.enabled = true;

    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mineHeld = false; this.placeHeld = false; });
    canvas.addEventListener('mousedown', (event) => this.onMouseDown(event));
    window.addEventListener('mouseup', (event) => this.onMouseUp(event));
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.wheelDelta += Math.sign(event.deltaY);
    }, { passive: false });
    document.addEventListener('mousemove', (event) => this.onMouseMove(event));
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.mineHeld = false;
        this.placeHeld = false;
        if (wasLocked) this.onUnlock?.();
      }
    });
  }

  requestLock() {
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      const request = this.canvas.requestPointerLock();
      if (request && request.catch) request.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) document.exitPointerLock();
  }

  onKeyDown(event) {
    if (event.code === 'Tab') event.preventDefault();
    if (event.repeat) {
      this.keys.add(event.code);
      return;
    }
    this.keys.add(event.code);
    if (event.code === 'Escape') this.actions.pause = true;
    if (event.code === 'KeyM') this.actions.mute = true;
    if (event.code === 'KeyR') this.actions.restart = true;
    if (event.code === 'Enter' || event.code === 'Space') {
      if (!this.locked) this.actions.confirm = true;
    }
    const digit = Number.parseInt(event.code.replace('Digit', ''), 10);
    if (Number.isInteger(digit) && digit >= 1 && digit <= HOTBAR.length) this.slotPicks.push(digit - 1);
  }

  onMouseDown(event) {
    if (!this.locked) return;
    if (event.button === 0) {
      this.mineHeld = true;
      this.minePressed = true;
    }
    if (event.button === 2) {
      this.placeHeld = true;
      this.placePressed = true;
    }
  }

  onMouseUp(event) {
    if (event.button === 0) this.mineHeld = false;
    if (event.button === 2) this.placeHeld = false;
  }

  onMouseMove(event) {
    if (!this.locked) return;
    const dx = event.movementX ?? 0;
    const dy = event.movementY ?? 0;
    this.yaw -= dx * LOOK_SENSITIVITY;
    this.pitch -= dy * LOOK_SENSITIVITY;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    this.look.x += dx * LOOK_SENSITIVITY;
    this.look.y += dy * LOOK_SENSITIVITY;
  }

  /** The held movement controls for this frame. */
  movement() {
    const keys = this.keys;
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    return {
      forward,
      strafe,
      jump: keys.has('Space'),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    };
  }

  /** Number keys picked since the last frame, oldest first. */
  takeSlotPicks() {
    return this.slotPicks.splice(0, this.slotPicks.length);
  }

  /** Wheel notches scrolled since the last frame (+1 is one notch down the hotbar). */
  takeWheel() {
    const delta = this.wheelDelta;
    this.wheelDelta = 0;
    return delta;
  }

  takeActions() {
    const actions = { ...this.actions };
    this.actions.pause = false;
    this.actions.confirm = false;
    this.actions.mute = false;
    this.actions.restart = false;
    return actions;
  }

  takeMinePress() {
    const pressed = this.minePressed;
    this.minePressed = false;
    return pressed;
  }

  takePlacePress() {
    const pressed = this.placePressed;
    this.placePressed = false;
    return pressed;
  }
}
