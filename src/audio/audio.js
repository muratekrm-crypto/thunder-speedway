import { clamp, mulberry32 } from '../core/math.js';

// All sound is synthesised at load: no audio files.
//  * V8 engine: cross-plane firing pulses (uneven per bank -> the burble)
//    rendered into seamless loops at three rpms, crossfaded and pitched.
//  * Opponents: the same loops through HRTF panners with manual Doppler.
//  * Wind, tyre roar / scrub, crowd, impacts, backfire pops, spotter voice.

const C_SOUND = 343;

function engineBuffer(ctx, rpm, seed, { secs = 1.1, res = [190, 235], bright = 1 } = {}) {
  const sr = ctx.sampleRate;
  const cycle = 120 / rpm;
  const cycles = Math.max(4, Math.round(secs / cycle));
  const len = Math.round(cycles * cycle * sr);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const rng = mulberry32(seed);
  const fire = [0, 90, 180, 270, 360, 450, 540, 630];
  const bank = [0, 1, 1, 0, 1, 0, 0, 1];
  const amp = fire.map(() => 0.8 + rng() * 0.35);
  const pulseLen = Math.round(0.012 * sr);
  const t1 = 0.0024 * sr, t2 = 0.0007 * sr;
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 8; k++) {
      const jitter = (rng() - 0.5) * 0.02 * (cycle / 8);
      const start = Math.round(((c + fire[k] / 720) * cycle + jitter) * sr);
      const a = amp[k] * (0.88 + rng() * 0.24);
      const f1 = res[bank[k]] * (0.97 + rng() * 0.06), f2 = 820 * bright + rng() * 160;
      const w1 = (2 * Math.PI * f1) / sr, w2 = (2 * Math.PI * f2) / sr, ph = rng() * 6.28;
      for (let i = 0; i < pulseLen; i++) {
        const idx = (start + i) % len;
        const v = Math.exp(-i / t1) * Math.sin(w1 * i) + 0.55 * Math.exp(-i / t2) * Math.sin(w2 * i + ph) + (rng() - 0.5) * 0.25 * Math.exp(-i / t2);
        d[idx < 0 ? idx + len : idx] += a * v;
      }
    }
  }
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] = Math.tanh((d[i] / peak) * 1.6) * 0.8;
  return buf;
}

function noiseBuffer(ctx, secs = 2, color = 'pink', seed = 3) {
  const sr = ctx.sampleRate, len = Math.round(secs * sr);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const rng = mulberry32(seed);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = rng() * 2 - 1;
    if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
  }
  // crossfade the ends for a seamless loop
  const fade = Math.round(sr * 0.05);
  for (let i = 0; i < fade; i++) { const t = i / fade; d[len - fade + i] = d[len - fade + i] * (1 - t) + d[i] * t; }
  return buf;
}

class EngineVoice {
  constructor(sys, out, bufs, { gain = 1 } = {}) {
    const ctx = sys.ctx;
    this.sys = sys;
    this.bufs = bufs;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 2400; this.filter.Q.value = 0.7;
    this.filter.connect(this.out); this.out.connect(out);
    this.src = bufs.map(b => {
      const s = ctx.createBufferSource(); s.buffer = b.buf; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(this.filter);
      s.start(0, Math.random() * b.buf.duration);
      return { s, g, rpm: b.rpm };
    });
    this.base = gain;
  }
  set(rpm, load, level, doppler = 1) {
    const t = this.sys.ctx.currentTime;
    // crossfade between the nearest two loops
    const r = this.src;
    for (let i = 0; i < r.length; i++) {
      const lo = i > 0 ? r[i - 1].rpm : 0, hi = i < r.length - 1 ? r[i + 1].rpm : 1e9, c = r[i].rpm;
      let w = rpm <= c ? clamp((rpm - lo) / (c - lo), 0, 1) : clamp((hi - rpm) / (hi - c), 0, 1);
      if (i === 0 && rpm < c) w = 1; if (i === r.length - 1 && rpm > c) w = 1;
      r[i].g.gain.setTargetAtTime(w, t, 0.03);
      r[i].s.playbackRate.setTargetAtTime(clamp((rpm / c) * doppler, 0.3, 2.4), t, 0.03);
    }
    this.filter.frequency.setTargetAtTime(900 + load * 4200 + rpm * 0.15, t, 0.05);
    this.out.gain.setTargetAtTime(level * this.base * (0.55 + load * 0.45), t, 0.04);
  }
  stop() { this.src.forEach(x => { try { x.s.stop(); } catch (e) { /* already stopped */ } }); this.out.disconnect(); }
}

export class AudioSystem {
  constructor() {
    this.ctx = null; this.ready = false;
    this.muted = false;
    this.voices = [];
    this.lastSpot = 0;
    this.voiceOn = true;
  }

  // Must run from a user gesture.
  async start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    // engine loops (player gets a brighter, closer recording)
    const rpms = [2800, 5600, 8600];
    this.engBufs = rpms.map((rpm, i) => ({ rpm, buf: engineBuffer(ctx, rpm, 11 + i, { bright: 1.15 }) }));
    this.oppBufs = rpms.map((rpm, i) => ({ rpm, buf: engineBuffer(ctx, rpm, 31 + i, { res: [170, 215], bright: 0.9 }) }));
    this.player = new EngineVoice(this, this.master, this.engBufs, { gain: 0.9 });
    // road / wind / crowd beds
    const pink = noiseBuffer(ctx, 3, 'pink', 5), brown = noiseBuffer(ctx, 3, 'brown', 6);
    const bed = (buf, type, freq, q) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(this.master); s.start(0, Math.random() * 2);
      return { g, f };
    };
    this.wind = bed(pink, 'bandpass', 900, 0.5);
    this.road = bed(brown, 'lowpass', 180, 0.7);
    this.scrub = bed(pink, 'bandpass', 1300, 3);
    this.crowd = bed(pink, 'bandpass', 700, 0.4);
    this.noise = pink;
    this.ready = true;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  // player: vehicle; others: [{v, pos, vel}] nearest first; listener: {pos, vel, fwd}
  update(dt, { player, playerLevel = 1, others = [], listener, crowd = 0.2, onboard = false }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const L = this.ctx.listener;
    if (listener) {
      const p = listener.pos, f = listener.fwd, u = listener.up;
      if (L.positionX) {
        L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
        L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t);
        L.upX.setValueAtTime(u.x, t); L.upY.setValueAtTime(u.y, t); L.upZ.setValueAtTime(u.z, t);
      } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    }
    if (player) {
      const limiter = player.rpm > 9050 ? (Math.sin(t * 120) > 0 ? 0.55 : 1) : 1;
      this.player.set(player.rpm, player.throttle, playerLevel * limiter * (onboard ? 1.1 : 0.85));
      const sp = Math.max(0, player.vx);
      this.wind.g.gain.setTargetAtTime(clamp(sp / 90, 0, 1) ** 2 * (onboard ? 0.18 : 0.32), t, 0.1);
      this.wind.f.frequency.setTargetAtTime(500 + sp * 12, t, 0.1);
      this.road.g.gain.setTargetAtTime(clamp(sp / 80, 0, 1) * 0.35, t, 0.1);
      const slip = clamp((Math.max(player.slipF || 0, player.slipRL || 0) - 0.7) * 1.5, 0, 1) + (player.scrape || 0) * 0.6;
      this.scrub.g.gain.setTargetAtTime(clamp(slip, 0, 1) * 0.35 * clamp(sp / 20, 0, 1), t, 0.05);
      // lift-off pops
      if (player.throttle < 0.2 && (this.prevThr ?? 0) > 0.7 && player.rpm > 6500) this.pops(3 + Math.floor(Math.random() * 4));
      this.prevThr = player.throttle;
    } else {
      this.player.set(0, 0, 0);
      this.wind.g.gain.setTargetAtTime(0, t, 0.2); this.road.g.gain.setTargetAtTime(0, t, 0.2); this.scrub.g.gain.setTargetAtTime(0, t, 0.2);
    }
    this.crowd.g.gain.setTargetAtTime(crowd * 0.25, t, 0.4);
    // opponents: allocate voices to the nearest cars
    while (this.voices.length < Math.min(others.length, 6)) this.voices.push(this.makeOpp());
    this.voices.forEach((vo, i) => {
      const o = others[i];
      if (!o) { vo.eng.set(3000, 0, 0); return; }
      const p = o.pos;
      if (vo.pan.positionX) { vo.pan.positionX.setTargetAtTime(p.x, t, 0.02); vo.pan.positionY.setTargetAtTime(p.y, t, 0.02); vo.pan.positionZ.setTargetAtTime(p.z, t, 0.02); }
      else vo.pan.setPosition(p.x, p.y, p.z);
      let dop = 1;
      if (listener) {
        const dx = p.x - listener.pos.x, dy = p.y - listener.pos.y, dz = p.z - listener.pos.z, dl = Math.hypot(dx, dy, dz) || 1;
        const vs = (o.vel.x * dx + o.vel.y * dy + o.vel.z * dz) / dl, vlst = (listener.vel.x * dx + listener.vel.y * dy + listener.vel.z * dz) / dl;
        dop = clamp((C_SOUND + vlst) / (C_SOUND + vs), 0.6, 1.6);
      }
      vo.eng.set(o.v.rpm, o.v.throttle, 1, dop);
    });
  }

  makeOpp() {
    const ctx = this.ctx;
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 6; pan.maxDistance = 2000; pan.rolloffFactor = 1.3;
    pan.connect(this.master);
    const eng = new EngineVoice(this, pan, this.oppBufs, { gain: 1.1 });
    return { pan, eng };
  }

  burst({ gain = 0.5, freq = 1200, q = 0.8, dur = 0.25, type = 'bandpass' } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random() * 2, dur + 0.05);
  }

  impact(strength) { this.burst({ gain: clamp(strength, 0.15, 1), freq: 380, q: 0.6, dur: 0.35 }); this.burst({ gain: clamp(strength, 0.1, 0.8) * 0.6, freq: 2600, q: 1.2, dur: 0.18 }); }
  pops(n) { for (let i = 0; i < n; i++) setTimeout(() => this.burst({ gain: 0.25 + Math.random() * 0.3, freq: 180 + Math.random() * 120, q: 1.5, dur: 0.06 }), i * (40 + Math.random() * 90)); }
  crowdCheer() { this.burst({ gain: 0.35, freq: 900, q: 0.3, dur: 3.5 }); }

  // Spotter over the radio (speech synthesis when available).
  say(text, { force = false, rate = 1.18 } = {}) {
    if (!this.voiceOn || this.muted) return;
    const now = performance.now();
    if (!force && now - this.lastSpot < 1400) return;
    this.lastSpot = now;
    try {
      const ss = window.speechSynthesis;
      if (!ss) return;
      if (force) ss.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate; u.pitch = 0.9; u.volume = 0.9;
      const vs = ss.getVoices();
      const v = vs.find(x => /en-US/i.test(x.lang) && /male|david|alex|fred|daniel/i.test(x.name)) || vs.find(x => /^en/i.test(x.lang));
      if (v) u.voice = v;
      ss.speak(u);
    } catch (e) { /* speech not available */ }
  }
}
