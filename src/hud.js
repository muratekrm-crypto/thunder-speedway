import { clamp, fmtTime, MPH } from './util.js';

const $ = id => document.getElementById(id);

export class HUD {
  constructor(roster) {
    this.roster = roster;
    this.layers = ['title', 'select', 'hud', 'count', 'results', 'pause'];
    this.bannerT = 0; this.lastBoard = 0; this.miniBase = null;
  }

  show(...ids) { for (const l of this.layers) $(l).classList.toggle('on', ids.includes(l)); }

  showCar(i, opts) {
    const d = this.roster[i];
    $('selN').textContent = i + 1;
    $('cNum').textContent = '#' + d.num;
    $('cName').textContent = d.sponsor;
    $('cTeam').textContent = d.team + ' · ' + d.driver + ' · ' + d.make;
    const set = (bar, valEl, v) => { $(bar).style.width = Math.round(v * 100) + '%'; $(valEl).textContent = (v * 100).toFixed(0); };
    set('sTop', 'sTopV', d.stats.top); set('sAcc', 'sAccV', d.stats.acc); set('sHan', 'sHanV', d.stats.han); set('sDra', 'sDraV', d.stats.dra);
    document.querySelectorAll('.lapChip').forEach(c => c.classList.toggle('on', +c.dataset.l === opts.laps));
    document.querySelectorAll('.resChip').forEach(c => c.classList.toggle('on', c.dataset.r === opts.res));
    document.querySelectorAll('.astChip').forEach(c => c.classList.toggle('on', c.dataset.a === opts.assist));
  }

  buildMinimap(track) {
    const cv = $('minimap');
    const pts = [];
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let s = 0; s < track.len; s += 20) {
      const p = track.worldFromTrack(s, 9.5);
      pts.push([p.x, p.z]);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const pad = 26;
    const sc = Math.min((cv.width - pad * 2) / (maxX - minX), (cv.height - pad * 2) / (maxZ - minZ));
    this.miniMap = (x, z) => [pad + (x - minX) * sc + (cv.width - pad * 2 - (maxX - minX) * sc) / 2, pad + (z - minZ) * sc + (cv.height - pad * 2 - (maxZ - minZ) * sc) / 2];
    const off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
    const octx = off.getContext('2d');
    octx.lineJoin = 'round'; octx.strokeStyle = 'rgba(255,255,255,0.9)'; octx.lineWidth = 13;
    octx.beginPath();
    pts.forEach(([x, z], i) => { const [mx, my] = this.miniMap(x, z); i ? octx.lineTo(mx, my) : octx.moveTo(mx, my); });
    octx.closePath(); octx.stroke();
    octx.strokeStyle = 'rgba(20,24,34,0.95)'; octx.lineWidth = 9; octx.stroke();
    const p = track.worldFromTrack(0, 9.5);
    const p0 = this.miniMap(p.x, p.z);
    octx.strokeStyle = '#ffd214'; octx.lineWidth = 4;
    octx.beginPath(); octx.moveTo(p0[0] - 8, p0[1] - 8); octx.lineTo(p0[0] + 8, p0[1] + 8); octx.stroke();
    this.miniBase = off; this.miniCtx = cv.getContext('2d');
  }

  drawMinimap(cars, player) {
    const ctx = this.miniCtx;
    ctx.clearRect(0, 0, 380, 264); ctx.drawImage(this.miniBase, 0, 0);
    for (const c of cars) {
      if (c === player) continue;
      const [x, y] = this.miniMap(c.x, c.z);
      ctx.fillStyle = c.def.primary; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const [px, py] = this.miniMap(player.x, player.z);
    ctx.fillStyle = '#ffd214'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  updateRace(dt, race, player, cars, order) {
    $('speed').childNodes[0].nodeValue = Math.round(Math.abs(player.v) * MPH);
    $('gear').textContent = player.gear === 0 ? 'N' : (player.v < -0.5 ? 'R' : player.gear);
    $('rpmFill').style.width = Math.round(player.rpm * 100) + '%';
    $('draftTag').style.opacity = player.towNow > 0.25 ? clamp(player.towNow * 1.4, 0, 1) : 0;
    const lapDisp = clamp(player.laps + 1, 1, race.lapsTotal);
    $('lapCur').textContent = lapDisp; $('lapTot').textContent = race.lapsTotal;
    $('posCur').textContent = order.indexOf(player) + 1;
    const leader = order[0];
    $('gapLead').textContent = leader === player ? 'LEADER' : '+' + ((leader.raceDist - player.raceDist) / Math.max(leader.v, 25)).toFixed(1) + 's';
    $('lapTime').textContent = fmtTime(race.curLapTime);
    $('bestTime').textContent = 'BEST ' + fmtTime(race.bestLap);
    this.lastBoard -= dt;
    if (this.lastBoard <= 0) {
      this.lastBoard = 0.5;
      $('bRows').innerHTML = order.map((c, i) => {
        const gap = i === 0 ? '—' : '+' + ((order[0].raceDist - c.raceDist) / Math.max(order[0].v, 25)).toFixed(1);
        return `<div class="bRow${c === player ? ' me' : ''}"><span class="bPos">${i + 1}</span><span class="bDot" style="background:${c.def.primary}"></span><span class="bNum">${c.def.num}</span><span class="bName">${c.def.driver}</span><span class="bGap">${gap}</span></div>`;
      }).join('');
      $('bLap').textContent = 'LAP ' + lapDisp + '/' + race.lapsTotal;
    }
    this.drawMinimap(cars, player);
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('msgBanner').style.opacity = 0; }
  }

  banner(text, secs = 2.2) { const b = $('msgBanner'); b.textContent = text; b.style.opacity = 1; this.bannerT = secs; }

  setFlagCell(state) {
    const f = $('flagCell');
    f.style.color = '#fff';
    if (state === 'green') { f.style.background = '#0d7a2b'; f.innerHTML = 'GREEN<br>FLAG'; }
    else if (state === 'white') { f.style.background = '#e8ecf2'; f.style.color = '#111'; f.innerHTML = 'FINAL<br>LAP'; }
    else if (state === 'checker') { f.style.background = 'repeating-conic-gradient(#111 0% 25%, #eee 0% 50%) 0 0/14px 14px'; f.innerHTML = ''; }
    else { f.style.background = '#3c414c'; f.innerHTML = 'FORM<br>UP'; }
  }

  countdown(n) { $('countNum').textContent = n; }

  results(order, player, race) {
    $('resRows').innerHTML = order.map((c, i) => `<tr${c === player ? ' class="me"' : ''}><td class="p">P${i + 1}</td><td><b style="color:${c.def.primary};text-shadow:0 0 6px rgba(255,255,255,.2)">#${c.def.num}</b></td><td>${c.def.driver}${c === player ? ' — YOU' : ''}</td><td style="color:#9aa3b2">${c.def.sponsor}</td><td style="text-align:right;color:#9aa3b2">${i === 0 ? 'WINNER' : '+' + ((order[0].raceDist - c.raceDist) / Math.max(order[0].v, 25)).toFixed(2) + 's'}</td></tr>`).join('');
    const pos = order.indexOf(player) + 1;
    $('resTitle').textContent = pos === 1 ? 'CHECKERED FLAG — YOU WIN!' : 'P' + pos + ' FINISH';
    $('resSub').textContent = `Thunder 400 · ${race.lapsTotal} laps · Best lap ${fmtTime(race.bestLap)}`;
  }
}
