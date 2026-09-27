import { clamp } from '../core/math.js';

// Keyboard (WASD / arrows) + gamepad. Produces smoothed, analog-like driver
// inputs: steer in [-1, 1] (+ = left), throttle and brake in [0, 1].
export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.pressed = new Set();
    this.steer = 0; this.throttle = 0; this.brake = 0;
    this.gamepad = null;
    this.usingPad = false;
    target.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.usingPad = false;
    });
    target.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', e => { this.gamepad = e.gamepad.index; });
  }

  down(...codes) { return codes.some(c => this.keys.has(c)); }
  // one-shot key presses since the last frame
  took(code) { if (this.pressed.has(code)) { this.pressed.delete(code); return true; } return false; }
  endFrame() { this.pressed.clear(); }

  pad() {
    if (this.gamepad === null || !navigator.getGamepads) return null;
    const p = navigator.getGamepads()[this.gamepad];
    return p && p.connected ? p : null;
  }

  update(dt) {
    let steerT = (this.down('KeyA', 'ArrowLeft') ? 1 : 0) - (this.down('KeyD', 'ArrowRight') ? 1 : 0);
    let thr = this.down('KeyW', 'ArrowUp') ? 1 : 0;
    let brk = this.down('KeyS', 'ArrowDown', 'Space') ? 1 : 0;
    const p = this.pad();
    if (p) {
      const x = p.axes[0] || 0;
      const dz = Math.abs(x) < 0.08 ? 0 : (Math.abs(x) - 0.08) / 0.92;
      const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
      if (dz > 0 || rt > 0.05 || lt > 0.05) this.usingPad = true;
      if (this.usingPad) {
        this.steer = -Math.sign(x) * Math.pow(dz, 1.4);
        this.throttle = Math.max(thr, rt);
        this.brake = Math.max(brk, lt);
        return;
      }
    }
    // keyboard: ramp like a driver's hands — quick to centre, progressive to lock
    const rate = steerT === 0 ? 5.5 : Math.sign(steerT) !== Math.sign(this.steer) && this.steer !== 0 ? 7 : 2.4;
    this.steer += clamp(steerT - this.steer, -rate * dt, rate * dt);
    this.throttle += clamp(thr - this.throttle, -8 * dt, 5 * dt);
    this.brake += clamp(brk - this.brake, -8 * dt, 6 * dt);
  }
}
