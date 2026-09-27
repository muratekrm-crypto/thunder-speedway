import { MPH, clamp, luminance } from '../core/math.js';

// Broadcast-style DOM UI: title (attract mode), garage, HUD, pause, results.
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const fmtTime = t => { if (!isFinite(t) || t <= 0) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(3).padStart(6, '0')}`; };

export class UI {
  constructor(root) {
    this.root = root;
    this.layers = {};
    for (const id of ['title', 'garage', 'hud', 'touch', 'pause', 'results']) {
      const el = h('div', 'layer'); el.id = id; root.appendChild(el); this.layers[id] = el;
    }
    this.buildTitle(); this.buildHUD(); this.buildPause(); this.buildTouch();
    this.handlers = {};
  }

  // On-screen pedals and steering for touch devices; they drive the same keys.
  buildTouch() {
    const el = this.layers.touch;
    el.innerHTML = `<div class="tc l"><button data-k="KeyA" aria-label="Steer left">◀</button><button data-k="KeyD" aria-label="Steer right">▶</button></div>
      <div class="tc r"><button data-k="KeyS" aria-label="Brake">BRK</button><button class="gas" data-k="KeyW" aria-label="Throttle">GAS</button></div>
      <div class="tc-top"><button data-p="KeyC">CAM</button><button data-p="Escape">II</button></div>`;
    this.touchKeys = null;
    el.querySelectorAll('button[data-k]').forEach(b => {
      const k = b.dataset.k;
      const on = e => { e.preventDefault(); b.classList.add('act'); this.touchKeys && this.touchKeys.hold(k, true); };
      const off = e => { e.preventDefault(); b.classList.remove('act'); this.touchKeys && this.touchKeys.hold(k, false); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    });
    el.querySelectorAll('button[data-p]').forEach(b => b.addEventListener('click', () => this.touchKeys && this.touchKeys.press(b.dataset.p)));
    this.isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }

  on(name, fn) { this.handlers[name] = fn; }
  emit(name, ...a) { if (this.handlers[name]) this.handlers[name](...a); }

  show(...ids) {
    if (this.isTouch && ids.includes('hud') && !ids.includes('pause') && !ids.includes('results')) ids.push('touch');
    for (const [k, el] of Object.entries(this.layers)) el.classList.toggle('on', ids.includes(k));
  }

  // ------------------------------------------------------------ title
  buildTitle() {
    const el = this.layers.title;
    el.innerHTML = `
      <div class="t-mark"><span class="a">THUNDER</span><span class="b">SPEEDWAY</span></div>
      <div class="t-rule"></div>
      <div class="t-tag">Next Gen stock cars · 2.46-mile superspeedway · 31° banking</div>
      <div class="t-live"><i></i>LIVE · THUNDER CUP SERIES</div>
      <div class="t-start"><button class="t-go interactive" id="tGo"><span>START YOUR ENGINES</span></button><span class="t-hint">or press <span class="kbd">Enter</span></span></div>
      <div class="t-controls"><span><span class="kbd">W</span> throttle</span><span><span class="kbd">S</span> brake</span><span><span class="kbd">A</span><span class="kbd">D</span> steer</span><span><span class="kbd">C</span> camera</span><span><span class="kbd">Esc</span> pause</span><span>Gamepad supported</span></div>`;
    el.querySelector('#tGo').addEventListener('click', () => this.emit('start'));
  }

  // ------------------------------------------------------------ garage
  showGarage(cars, index, opts, makeName) {
    const el = this.layers.garage;
    const c = cars[index];
    const bar = (label, v) => `<div class="g-stat"><label>${label}<b>${Math.round(v * 100)}</b></label><div class="g-bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`;
    const seg = (key, items) => `<div class="seg" role="radiogroup" data-k="${key}">${items.map(([v, l]) => `<button class="interactive${opts[key] === v ? ' on' : ''}" data-v="${v}" role="radio" aria-checked="${opts[key] === v}">${l}</button>`).join('')}</div>`;
    el.innerHTML = `
      <div class="g-top"><div class="g-title">CHOOSE YOUR RIDE<small>THUNDER CUP · GARAGE</small></div><div class="g-count"><b>${index + 1}</b> / ${cars.length}</div></div>
      <button class="g-arrow l interactive" aria-label="Previous car">‹</button>
      <button class="g-arrow r interactive" aria-label="Next car">›</button>
      <div class="g-card">
        <div class="g-head"><div class="g-num">${esc(c.number)}</div><div><div class="g-name">${esc(c.driver)}</div><div class="g-meta">${esc(c.team)} · ${esc(makeName)}</div></div></div>
        <div class="g-swatch">${c.swatch.map(s => `<i style="background:${s}"></i>`).join('')}</div>
        <div class="g-stats">${bar('Power', c.stats.power)}${bar('Handling', c.stats.handling)}${bar('Drafting', c.stats.draft)}${bar('Sponsor', 0.6 + (c.number.charCodeAt(0) % 5) * 0.08)}</div>
      </div>
      <div class="g-opts">
        <div class="g-row"><span>Laps</span>${seg('laps', [[3, '3'], [5, '5'], [10, '10']])}</div>
        <div class="g-row"><span>Field</span>${seg('difficulty', [['rookie', 'Rookie'], ['pro', 'Pro'], ['legend', 'Legend']])}</div>
        <div class="g-row"><span>Assists</span>${seg('assist', [['full', 'Full'], ['light', 'Light'], ['off', 'Off']])}</div>
        <div class="g-row"><span>Graphics</span>${seg('quality', [['ultra', '2K Ultra'], ['high', 'High'], ['performance', 'Fast']])}</div>
        <button class="g-go interactive" id="gGo">RACE ›</button>
        <div class="g-foot"><span class="kbd">A</span><span class="kbd">D</span> browse · <span class="kbd">Enter</span> race · <span class="kbd">Esc</span> back</div>
      </div>`;
    el.querySelector('.g-arrow.l').onclick = () => this.emit('prev');
    el.querySelector('.g-arrow.r').onclick = () => this.emit('next');
    el.querySelector('#gGo').onclick = () => this.emit('race');
    el.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => { b.onclick = () => { const k = sg.dataset.k; const raw = b.dataset.v; this.emit('opt', k, /^\d+$/.test(raw) ? +raw : raw); }; }));
  }

  // ------------------------------------------------------------ HUD
  buildHUD() {
    const el = this.layers.hud;
    el.innerHTML = `
      <div class="pylon"><div class="py-head"><div class="py-flag"></div><div class="py-lap"><small>LAP</small><span class="num" id="hLap">1 / 5</span></div></div><div class="py-rows" id="hRows"></div></div>
      <div class="mini"><canvas id="hMini" width="420" height="300"></canvas></div>
      <div class="draft" id="hDraft">DRAFT<div class="db"><i></i></div></div>
      <div class="speedo"><div class="sp-side"><div class="sp-unit">MPH</div><div class="sp-gear" id="hGear">1</div></div><div><div class="sp-val num" id="hSpd">0</div><div class="rpm" id="hRpm">${'<i></i>'.repeat(16)}</div></div></div>
      <div class="times"><div class="k">LAP TIME</div><div class="v num" id="hCur">0:00.000</div><div class="b" id="hBest">BEST --:--.---</div><div class="l" id="hLast">LAST --:--.---</div></div>
      <div class="spot l" id="hSpotL"></div><div class="spot r" id="hSpotR"></div>
      <div class="banner" id="hBanner"><span></span></div>
      <div class="pace" id="hPace"><div class="t">PACE LAP</div><div class="s">Hold your spot — green flag at the line</div></div>
      <div class="toast" id="hToast"></div>
      <div class="hint" id="hHint"><span class="kbd">W</span><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> drive · <span class="kbd">C</span> camera · <span class="kbd">R</span> reset car · <span class="kbd">Esc</span> pause</div>`;
    const q = id => el.querySelector('#' + id);
    this.hud = { lap: q('hLap'), rows: q('hRows'), mini: q('hMini'), draft: q('hDraft'), draftBar: q('hDraft').querySelector('i'), spd: q('hSpd'), gear: q('hGear'), rpm: q('hRpm'), rpmI: [...q('hRpm').children], cur: q('hCur'), best: q('hBest'), last: q('hLast'), spotL: q('hSpotL'), spotR: q('hSpotR'), banner: q('hBanner'), pace: q('hPace'), toast: q('hToast'), hint: q('hHint'), flag: el.querySelector('.py-flag') };
    this.rowEls = [];
  }

  setupHUD(defs, track) {
    const rows = this.hud.rows;
    rows.innerHTML = '';
    this.rowEls = defs.map(d => {
      const r = h('div', 'py-row');
      const bg = d.swatch[0], fg = luminance(bg) > 0.35 ? '#0b0d12' : '#ffffff';
      r.innerHTML = `<div class="py-pos"></div><div class="py-badge" style="background:${bg};color:${fg};border-bottom:2px solid ${d.swatch[1]}"><span>${esc(d.number)}</span></div><div class="py-name">${esc(d.driver.split(' ').slice(-1)[0])}</div><div class="py-gap num"></div>`;
      rows.appendChild(r);
      return { el: r, pos: r.children[0], gap: r.children[3] };
    });
    // minimap geometry
    const cv = this.hud.mini, ctx = cv.getContext('2d');
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < track.n; i += 4) { minX = Math.min(minX, track.px[i]); maxX = Math.max(maxX, track.px[i]); minZ = Math.min(minZ, track.pz[i]); maxZ = Math.max(maxZ, track.pz[i]); }
    const pad = 22, sc = Math.min((cv.width - pad * 2) / (maxX - minX), (cv.height - pad * 2) / (maxZ - minZ));
    this.mapT = (x, z) => [pad + (x - minX) * sc + (cv.width - pad * 2 - (maxX - minX) * sc) / 2, pad + (z - minZ) * sc + (cv.height - pad * 2 - (maxZ - minZ) * sc) / 2];
    const path = new Path2D();
    for (let i = 0; i <= track.n; i += 4) { const [x, y] = this.mapT(track.px[i % track.n], track.pz[i % track.n]); if (i) path.lineTo(x, y); else path.moveTo(x, y); }
    path.closePath();
    this.mapPath = path; this.mapCtx = ctx;
    const [sx, sy] = this.mapT(track.px[0], track.pz[0]);
    this.mapStart = [sx, sy];
  }

  drawMap(dots) {
    const ctx = this.mapCtx, cv = this.hud.mini;
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.stroke(this.mapPath);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke(this.mapPath);
    ctx.fillStyle = '#fff'; ctx.fillRect(this.mapStart[0] - 2, this.mapStart[1] - 12, 4, 24);
    for (const d of dots) {
      const [x, y] = this.mapT(d.x, d.z);
      ctx.beginPath(); ctx.arc(x, y, d.me ? 9 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = d.color; ctx.fill();
      ctx.lineWidth = d.me ? 3 : 1.5; ctx.strokeStyle = d.me ? '#ffd21f' : 'rgba(0,0,0,0.7)'; ctx.stroke();
    }
  }

  updateHUD(r, player, playerIndex, dt) {
    const H = this.hud;
    const lap = clamp(r.lapsDone[playerIndex] + 1, 1, r.laps);
    H.lap.textContent = r.state === 'pace' ? `0 / ${r.laps}` : `${lap} / ${r.laps}`;
    H.flag.style.background = { green: '#19b45a', yellow: '#ffd21f', white: '#ffffff', checker: 'repeating-linear-gradient(0deg,#fff 0 6px,#111 6px 12px)' }[r.flag] || '#19b45a';
    // running order
    const lead = r.order[0];
    r.order.forEach((v, k) => {
      const row = this.rowEls[v.index];
      row.el.style.order = k;
      row.pos.textContent = k + 1;
      row.el.classList.toggle('me', v.index === playerIndex);
      let gap = '';
      if (r.state !== 'pace') {
        if (k === 0) gap = 'LEADER';
        else if (r.finished[v.index] && r.finished[lead.index]) gap = '+' + (r.finished[v.index].time - r.finished[lead.index].time).toFixed(3);
        else gap = '+' + Math.max(0, r.gapToLeader(v.index)).toFixed(3);
      }
      row.gap.textContent = gap;
    });
    H.rows.style.display = 'flex'; H.rows.style.flexDirection = 'column';
    // speedo
    const mph = Math.max(0, player.vx) * MPH;
    H.spd.textContent = Math.round(mph);
    H.gear.textContent = player.shiftT > 0 ? '–' : player.gear;
    const f = clamp((player.rpm - 3000) / 6200, 0, 1), on = Math.round(f * 16);
    H.rpmI.forEach((el, i) => { el.className = i < on ? (i >= 14 ? 'on r' : i >= 11 ? 'on w' : 'on') : ''; });
    H.rpm.classList.toggle('shift', player.rpm > 8900);
    // lap times
    const cur = r.state === 'pace' ? 0 : r.time - r.lapStart[playerIndex];
    H.cur.textContent = fmtTime(cur).replace('--:--.---', '0:00.000');
    H.best.textContent = 'BEST ' + fmtTime(r.bestLap[playerIndex]);
    H.last.textContent = 'LAST ' + fmtTime(r.lastLap[playerIndex]);
    // draft
    H.draft.style.opacity = player.draft > 0.12 ? 1 : 0;
    H.draftBar.style.width = Math.round(player.draft * 100) + '%';
    H.pace.style.display = r.state === 'pace' ? 'block' : 'none';
  }

  spotter(left, right) { this.hud.spotL.classList.toggle('on', left); this.hud.spotR.classList.toggle('on', right); }

  banner(text, cls = '', ms = 2200) {
    const b = this.hud.banner;
    b.className = 'banner on ' + cls;
    b.firstElementChild.textContent = text;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { b.className = 'banner'; }, ms);
  }

  toast(text, ms = 2600) {
    const t = this.hud.toast;
    t.textContent = text; t.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  hideHint(after = 9000) { clearTimeout(this.hintT); this.hud.hint.style.opacity = 1; this.hintT = setTimeout(() => { this.hud.hint.style.opacity = 0; }, after); }

  // ------------------------------------------------------------ pause
  buildPause() {
    const el = this.layers.pause;
    el.innerHTML = `<div class="p-box" role="dialog" aria-label="Paused"><h2>PAUSED</h2>
      <button class="p-btn interactive" data-a="resume">Resume</button>
      <button class="p-btn interactive" data-a="restart">Restart race</button>
      <button class="p-btn interactive" data-a="camera">Change camera</button>
      <button class="p-btn interactive" data-a="mute">Sound: on</button>
      <button class="p-btn interactive" data-a="garage">Back to garage</button>
      <div class="p-keys"><span class="kbd">W</span>/<span class="kbd">↑</span> throttle &nbsp; <span class="kbd">S</span>/<span class="kbd">↓</span> brake &nbsp; <span class="kbd">A</span><span class="kbd">D</span> steer<br><span class="kbd">C</span> camera &nbsp; <span class="kbd">R</span> reset car &nbsp; <span class="kbd">M</span> mute &nbsp; <span class="kbd">Esc</span> resume</div></div>`;
    el.querySelectorAll('.p-btn').forEach(b => { b.onclick = () => this.emit('pause:' + b.dataset.a); });
    this.muteBtn = el.querySelector('[data-a="mute"]');
  }

  // ------------------------------------------------------------ results
  showResults(rows, playerIndex, info) {
    const el = this.layers.results;
    const me = rows.find(r => r.index === playerIndex);
    const title = me ? (me.pos === 1 ? 'VICTORY LANE!' : `FINISHED P${me.pos}`) : 'RACE RESULTS';
    el.innerHTML = `<div class="r-box" role="dialog" aria-label="Results">
      <div class="r-title">${title}</div>
      <div class="r-sub">${esc(info)}</div>
      <table class="r-table"><tbody>${rows.map(r => `<tr class="${r.index === playerIndex ? 'me' : ''}"><td class="p">${r.pos}</td><td>#${esc(r.number)} ${esc(r.driver)}</td><td class="t">${r.pos === 1 ? fmtTime(r.time ?? 0) : (r.gap != null && isFinite(r.gap) ? '+' + r.gap.toFixed(3) : '—')}</td><td class="t">best ${fmtTime(r.best)}</td></tr>`).join('')}</tbody></table>
      <div class="r-actions"><button class="a interactive" data-a="again">RACE AGAIN</button><button class="b interactive" data-a="garage">GARAGE</button></div></div>`;
    el.querySelectorAll('button').forEach(b => { b.onclick = () => this.emit('results:' + b.dataset.a); });
  }
}
