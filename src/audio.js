import { clamp } from './util.js';

// Everything is synthesized: V8 (two saws + sub + intake rasp), wind, tire
// scrape, crowd bed, nearest-rival hum, impact thuds. Starts on first gesture.
export class AudioSys {
  constructor() { this.ctx = null; this.muted = false; this.started = false; this._lastGear = 1; this._shiftCut = 0; }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.started = true;
    this.master = ctx.createGain(); this.master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.eGain = ctx.createGain(); this.eGain.gain.value = 0;
    const eFilter = ctx.createBiquadFilter(); eFilter.type = 'lowpass'; eFilter.frequency.value = 2600; eFilter.Q.value = 0.8;
    this.eGain.connect(eFilter); eFilter.connect(this.master);
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'sawtooth'; this.osc2.detune.value = 9;
    this.sub = ctx.createOscillator(); this.sub.type = 'square';
    const g1 = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain();
    g1.gain.value = 0.5; g2.gain.value = 0.35; g3.gain.value = 0.55;
    this.osc1.connect(g1); this.osc2.connect(g2); this.sub.connect(g3); g1.connect(this.eGain); g2.connect(this.eGain); g3.connect(this.eGain);
    this.osc1.start(); this.osc2.start(); this.sub.start();
    const noiseBuf = this._noise(2);
    const src = (filterType, freq, gain, Q) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; if (Q) f.Q.value = Q;
      const g = ctx.createGain(); g.gain.value = gain;
      s.connect(f); f.connect(g); g.connect(this.master); s.start();
      return { s, f, g };
    };
    this.rasp = src('bandpass', 800, 0, 1.2);
    this.wind = src('highpass', 700, 0);
    this.scr = src('highpass', 2400, 0);
    this.crowd = src('lowpass', 420, 0.018);
    this.opp = ctx.createOscillator(); this.opp.type = 'sawtooth';
    const oppLP = ctx.createBiquadFilter(); oppLP.type = 'lowpass'; oppLP.frequency.value = 900;
    this.oppGain = ctx.createGain(); this.oppGain.gain.value = 0;
    this.opp.connect(oppLP); oppLP.connect(this.oppGain); this.oppGain.connect(this.master); this.opp.start();
  }

  _noise(sec) {
    const n = this.ctx.sampleRate * sec, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = (w * 0.5 + last * 2.2) * 0.5; }
    return buf;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }

  update(car, dt, running, nearestDist, nearestV) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    const f = (1900 + car.rpm * 7300) / 60 * 4;
    if (car.gear !== this._lastGear) { this._shiftCut = car.gear > this._lastGear ? 0.09 : 0.05; this._lastGear = car.gear; }
    this._shiftCut = Math.max(0, this._shiftCut - dt);
    const cut = this._shiftCut > 0 ? 0.25 : 1;
    this.osc1.frequency.setTargetAtTime(f, t, 0.02);
    this.osc2.frequency.setTargetAtTime(f * 1.5, t, 0.02);
    this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.02);
    const load = running ? clamp(0.3 + car.rpm * 0.75, 0, 1) : 0;
    this.eGain.gain.setTargetAtTime((0.05 + load * 0.16) * cut * (running ? 1 : 0.4), t, 0.04);
    this.rasp.f.frequency.setTargetAtTime(clamp(f * 2.2, 300, 3600), t, 0.03);
    this.rasp.g.gain.setTargetAtTime(load * 0.05 * cut, t, 0.05);
    const sp = clamp(Math.abs(car.v) / 92, 0, 1);
    this.wind.g.gain.setTargetAtTime(sp * sp * sp * 0.14, t, 0.08);
    this.scr.g.gain.setTargetAtTime(clamp(car.scrape, 0, 1) * 0.16, t, 0.02);
    const g = clamp(1 - nearestDist / 80, 0, 1);
    this.oppGain.gain.setTargetAtTime(g * g * 0.05, t, 0.1);
    this.opp.frequency.setTargetAtTime(60 + nearestV * 3.4, t, 0.1);
  }

  thud(strength = 1) {
    if (!this.started || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = ctx.createGain(); g.gain.setValueAtTime(clamp(0.5 * strength, 0.1, 0.7), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.25);
  }

  crowdSwell() {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    this.crowd.g.gain.cancelScheduledValues(t); this.crowd.g.gain.setValueAtTime(0.10, t); this.crowd.g.gain.setTargetAtTime(0.018, t + 1.6, 1.4);
  }
}
