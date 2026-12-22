// ZORE – Slnko a Mesiac: dráha na oblohe, kompas, mapa so smermi východu a západu
'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RAD = Math.PI / 180;
  const DIRS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
  const dirName = az => DIRS[Math.round(az / 22.5) % 16];
  const fmt = ms => ms == null ? '–' : new Date(Math.round(ms / 6e4) * 6e4).toLocaleTimeString('sk-SK', { hour: 'numeric', minute: '2-digit' });
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const st = { loc: null, d0: 0, d1: 0, min: 0, view: 'dial', heading: null, compassOn: false, z: 12, panX: 0, panY: 0, data: null };

  // ---------------- miesto ----------------
  let start = PLACES.find(p => p.name === 'Veľký Choč');
  try { const s = JSON.parse(localStorage.getItem('zore-loc')); if (s && s.name && isFinite(s.lat)) start = s; } catch (e) { }
  st.loc = start;
  const saved = start; // miesto zvolené v hlavnej predpovedi
  function showPlace(note) {
    $('#pname').textContent = st.loc.name;
    const coords = `${st.loc.lat.toFixed(4)}, ${st.loc.lon.toFixed(4)}${st.loc.elev > -500 ? ' · ' + Math.round(st.loc.elev) + ' m' : ''}`;
    const other = st.loc.gps ? saved : st.gps;
    $('#pmeta').innerHTML = (st.loc.gps ? '📍 ' : '') + esc(note || coords) +
      (other && !note ? ` · <button type="button" class="swap" id="swap">⇄ ${esc(other.gps ? 'moja poloha' : other.name)}</button>` : '');
    const sw = $('#swap'); if (sw) sw.onclick = () => { st.loc = other; st.panX = st.panY = 0; showPlace(); setDay(new Date(st.d0), true); };
  }

  // ---------------- výpočet dňa ----------------
  function setDay(date, keepTime) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    st.d0 = d.getTime(); st.d1 = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    $('#date').value = isoDay(d);
    compute();
    if (!keepTime) {
      const now = Date.now();
      st.min = now >= st.d0 && now < st.d1 ? Math.floor((now - st.d0) / 6e4) : Math.floor(((st.data.rise || st.d0 + 432e5) - st.d0) / 6e4);
    }
    $('#time').max = Math.round((st.d1 - st.d0) / 6e4) - 1;
    $('#time').value = st.min;
    const ct = document.getElementById('camtime'); if (ct) { ct.max = $('#time').max; ct.value = st.min; }
    draw();
  }
  // skutočný obzor (kopce) – dopočíta sa, keď sa stiahnu výšky terénu
  const horOf = Horizon.loader(() => { computeHills(); draw(); if (cam.on) drawCam(); });
  function computeHills() {
    const h = horOf(st.loc), D = st.data, { lat, lon } = st.loc; st.hor = h.H; st.horState = h.state;
    D.hs = h.H && Horizon.riseSet(h.H, 'sun', st.d0, st.d1, lat, lon, D.rise, D.set);
    D.hm = h.H && Horizon.riseSet(h.H, 'moon', st.d0, st.d1, lat, lon, D.mrise, D.mset);
  }
  // text k času: kedy teleso naozaj vyjde spoza kopca / zapadne zaň
  function hill(ev, flat, rise) {
    if (!flat) return '';
    if (st.horState !== 'ok') return st.horState === 'fail' ? 'kopce sa nepodarilo načítať' : 'počítam kopce…';
    if (!ev) return 'za kopcom, nevidno';
    const d = Math.round((ev.t - flat) / 6e4);
    if (Math.abs(d) < 2) return 'obzor je voľný';
    if (rise) return d > 0 ? `spoza kopca <b>${fmt(ev.t)}</b>` : `z výšky už <b>${fmt(ev.t)}</b>`;
    return d < 0 ? `za kopec <b>${fmt(ev.t)}</b>` : `z výšky ešte do <b>${fmt(ev.t)}</b>`;
  }
  function compute() {
    const { lat, lon } = st.loc, a = st.d0, b = st.d1;
    const sx = Astro.crossings('sun', a, b, lat, lon, -0.833), mx = Astro.crossings('moon', a, b, lat, lon, -0.833);
    const first = (arr, rise) => (arr.find(x => x.rise === rise) || {}).t ?? null;
    const sunPath = [], moonPath = [];
    for (let t = a; t <= b; t += 3e5) { sunPath.push({ t, ...Astro.sun(t, lat, lon) }); }
    for (let t = a; t <= b; t += 6e5) { moonPath.push({ t, ...Astro.moon(t, lat, lon) }); }
    const noon = sunPath.reduce((m, p) => p.alt > m.alt ? p : m);
    const c = (h) => Astro.crossings('sun', a, b, lat, lon, h);
    const pairAm = (h) => (c(h).find(x => x.rise) || {}).t ?? null, pairPm = (h) => (c(h).find(x => !x.rise) || {}).t ?? null;
    st.data = {
      rise: first(sx, true), set: first(sx, false), mrise: first(mx, true), mset: first(mx, false), noon, sunPath, moonPath,
      blueAm: [pairAm(-6), pairAm(-4)], goldAm: [pairAm(-4), pairAm(6)], goldPm: [pairPm(6), pairPm(-4)], bluePm: [pairPm(-4), pairPm(-6)],
      ill: Astro.moonPhase(a + 432e5),
    };
    computeHills();
  }

  // ---------------- kompasový kruh (obloha zhora) ----------------
  const R = 165;
  function xy(az, alt, rot) {
    const a = (az - rot) * RAD, r = R * (90 - Math.max(-4, Math.min(90, alt))) / 90;
    return [r * Math.sin(a), -r * Math.cos(a)];
  }
  function drawDial() {
    const D = st.data, rot = st.compassOn && st.heading != null ? st.heading : 0, t = st.d0 + st.min * 6e4;
    const { lat, lon } = st.loc;
    const txt = (x, y, s, c = '#f3efe8', size = 12, anchor = 'middle', w = 400) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${c}" font-size="${size}" font-weight="${w}" text-anchor="${anchor}" dominant-baseline="middle" style="paint-order:stroke;stroke:#0b0e16;stroke-width:3px">${esc(s)}</text>`;
    let o = `<defs><radialGradient id="sky" r=".6"><stop offset="0" stop-color="#1e2846"/><stop offset="1" stop-color="#0d1120"/></radialGradient></defs>`;
    o += `<circle r="${R}" fill="url(#sky)" stroke="#3a4560" stroke-width="1.5"/>`;
    if (st.hor) { // kopce po okraji kruhu
      const top = [], rim = [];
      for (let az = 0; az <= 360; az += 1) { top.push(xy(az, Math.max(0, Horizon.at(st.hor, az)), rot).map(v => v.toFixed(1)).join(' ')); rim.unshift(xy(az, 0, rot).map(v => v.toFixed(1)).join(' ')); }
      o += `<path d="M${top.join('L')}L${rim.join('L')}z" fill="#4d6b57" stroke="#8fb79a" stroke-width=".8"/>`;
    }
    [30, 60].forEach(h => o += `<circle r="${R * (90 - h) / 90}" fill="none" stroke="#2a3350" stroke-dasharray="3 5"/>`);
    for (let az = 0; az < 360; az += 15) {
      const [x1, y1] = xy(az, 0, rot), k = az % 90 === 0 ? 14 : az % 45 === 0 ? 9 : 5, f = (R + k) / R;
      o += `<line x1="${x1}" y1="${y1}" x2="${x1 * f}" y2="${y1 * f}" stroke="#5a6582" stroke-width="${az % 90 ? 1 : 2}"/>`;
    }
    [['S', 0], ['V', 90], ['J', 180], ['Z', 270]].forEach(([l, az]) => { const [x, y] = xy(az, -16, rot); o += txt(x, y, l, az === 0 ? '#ff8f80' : '#c9cfdc', 15, 'middle', 700); });
    // smer východu / západu
    const ray = (az, col, label, dash = '', inner = false) => {
      const [x, y] = xy(az, 0, rot), [lx, ly] = xy(az, inner ? 14 : -9, rot);
      return `<line x1="0" y1="0" x2="${x}" y2="${y}" stroke="${col}" stroke-width="2.5" ${dash ? `stroke-dasharray="${dash}"` : ''} opacity=".9"/>` + txt(lx, ly, label, col, 11.5, 'middle', 600);
    };
    if (D.mrise) o += ray(Astro.moon(D.mrise, lat, lon).az, '#c9cfdc', '☾ ' + fmt(D.mrise), '4 5', true);
    if (D.mset) o += ray(Astro.moon(D.mset, lat, lon).az, '#aab2c4', '☾ ' + fmt(D.mset), '4 5', true);
    if (D.rise) o += ray(Astro.sun(D.rise, lat, lon).az, '#ffb47a', '↑ ' + fmt(D.rise));
    if (D.set) o += ray(Astro.sun(D.set, lat, lon).az, '#ff7f8e', '↓ ' + fmt(D.set));
    // dráha Mesiaca
    const seg = (pts, f) => { let out = '', cur = []; pts.forEach(p => { if (p.alt > 0) cur.push(xy(p.az, p.alt, rot).map(v => v.toFixed(1)).join(',')); else { if (cur.length > 1) out += f(cur); cur = []; } }); if (cur.length > 1) out += f(cur); return out; };
    o += seg(D.moonPath, c => `<polyline points="${c.join(' ')}" fill="none" stroke="#c9cfdc" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round"/>`);
    // dráha Slnka: zlatá hodina oranžovo, deň žlto
    const low = D.sunPath.map(p => ({ ...p, alt: p.alt > 0 && p.alt <= 6 ? p.alt : -1 })), high = D.sunPath.map(p => ({ ...p, alt: p.alt > 6 ? p.alt : -1 }));
    o += seg(D.sunPath, c => `<polyline points="${c.join(' ')}" fill="none" stroke="#ffb47a" stroke-width="5" stroke-linecap="round" opacity=".35"/>`);
    o += seg(low, c => `<polyline points="${c.join(' ')}" fill="none" stroke="#ff9a6b" stroke-width="4" stroke-linecap="round"/>`);
    o += seg(high, c => `<polyline points="${c.join(' ')}" fill="none" stroke="#ffd27a" stroke-width="3.5" stroke-linecap="round"/>`);
    // hodiny na dráhe
    D.sunPath.filter(p => p.alt > 1 && new Date(p.t).getMinutes() === 0).forEach(p => {
      const [x, y] = xy(p.az, p.alt, rot), [lx, ly] = xy(p.az, p.alt + 7, rot);
      o += `<circle cx="${x}" cy="${y}" r="3" fill="#0b0e16" stroke="#ffd27a" stroke-width="1.5"/>` + txt(lx, ly, String(new Date(p.t).getHours()), '#ffe2b0', 10.5);
    });
    // zvolený čas
    const mo = Astro.moon(t, lat, lon), so = Astro.sun(t, lat, lon);
    if (mo.alt > 0) { const [x, y] = xy(mo.az, mo.alt, rot); o += `<circle cx="${x}" cy="${y}" r="8" fill="#e9e4d0" stroke="#0b0e16" stroke-width="2"/>`; }
    const [sx, sy] = xy(so.az, so.alt, rot);
    if (so.alt > 0) o += `<line x1="0" y1="0" x2="${sx}" y2="${sy}" stroke="#ffd27a" stroke-width="1" opacity=".6"/><circle cx="${sx}" cy="${sy}" r="16" fill="#ffd27a" opacity=".25"/><circle cx="${sx}" cy="${sy}" r="9" fill="#ffd27a" stroke="#0b0e16" stroke-width="2"/>`;
    else o += `<circle cx="${sx}" cy="${sy}" r="7" fill="none" stroke="#ffd27a" stroke-width="2" stroke-dasharray="2 3"/>`;
    // vy v strede + smer mobilu
    o += `<circle r="5" fill="#f3efe8"/>`;
    if (st.compassOn && st.heading != null) o += `<path d="M0 ${-R - 24} l-9 -14 h18z" fill="#8fdcaa"/><line x1="0" y1="0" x2="0" y2="${-R}" stroke="#8fdcaa" stroke-width="1.5" stroke-dasharray="2 4"/>`;
    $('#dial').innerHTML = o;
  }

  // ---------------- mapa (OpenTopoMap) ----------------
  const TILE = 256;
  const lon2x = (lon, z) => (lon + 180) / 360 * TILE * 2 ** z;
  const lat2y = (lat, z) => { const s = Math.sin(lat * RAD); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z; };
  function drawMap() {
    const box = $('#mapwrap'), W = box.clientWidth, H = box.clientHeight; if (!W) return;
    const z = st.z, px = lon2x(st.loc.lon, z), py = lat2y(st.loc.lat, z);
    const cx = px - st.panX, cy = py - st.panY; // stred obrazovky vo svetových pixeloch
    const x0 = cx - W / 2, y0 = cy - H / 2, n = 2 ** z;
    let html = '';
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++)
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const sub = 'abc'[(tx + ty) % 3 < 0 ? 0 : (tx + ty) % 3], wx = ((tx % n) + n) % n;
        html += `<img src="https://${sub}.tile.opentopomap.org/${z}/${wx}/${ty}.png" alt="" draggable="false" style="left:${tx * TILE - x0}px;top:${ty * TILE - y0}px">`;
      }
    $('#tiles').innerHTML = html;
    const D = st.data, { lat, lon } = st.loc, t = st.d0 + st.min * 6e4, mx = px - x0, my = py - y0, L = 3000;
    const line = (az, col, w, dash, label, f = 0.38) => {
      const dx = Math.sin(az * RAD), dy = -Math.cos(az * RAD);
      const lx = mx + dx * Math.min(W, H) * f, ly = my + dy * Math.min(W, H) * f;
      return `<line x1="${mx}" y1="${my}" x2="${mx + dx * L}" y2="${my + dy * L}" stroke="#0b0e16" stroke-width="${w + 3}" opacity=".45"/>` +
        `<line x1="${mx}" y1="${my}" x2="${mx + dx * L}" y2="${my + dy * L}" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>` +
        (label ? `<text x="${lx}" y="${ly}" fill="${col}" font-size="13" font-weight="700" text-anchor="middle" style="paint-order:stroke;stroke:#0b0e16;stroke-width:4px">${esc(label)}</text>` : '');
    };
    let o = '';
    if (st.compassOn && st.heading != null) {
      const a1 = (st.heading - 12) * RAD, a2 = (st.heading + 12) * RAD, r = Math.max(W, H);
      o += `<path d="M${mx} ${my} L${mx + Math.sin(a1) * r} ${my - Math.cos(a1) * r} L${mx + Math.sin(a2) * r} ${my - Math.cos(a2) * r}z" fill="#8fdcaa" opacity=".18"/>`;
    }
    if (D.mrise) o += line(Astro.moon(D.mrise, lat, lon).az, '#dfe3ec', 2, '6 6', '☾ ' + fmt(D.mrise), 0.2);
    if (D.mset) o += line(Astro.moon(D.mset, lat, lon).az, '#aab2c4', 2, '6 6', '☾ ' + fmt(D.mset), 0.2);
    if (D.rise) o += line(Astro.sun(D.rise, lat, lon).az, '#ff9a5c', 3.5, '', '↑ ' + fmt(D.rise));
    if (D.set) o += line(Astro.sun(D.set, lat, lon).az, '#ff5f7a', 3.5, '', '↓ ' + fmt(D.set));
    const so = Astro.sun(t, lat, lon);
    if (so.alt > 0) o += line(so.az, '#ffd27a', 2, '2 5', '');
    o += `<circle cx="${mx}" cy="${my}" r="7" fill="#f3efe8" stroke="#0b0e16" stroke-width="3"/>`;
    const svg = $('#mapsvg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = o;
  }
  // posun mapy prstom
  (() => {
    const box = $('#mapwrap'); let drag = null, raf = 0;
    box.addEventListener('pointerdown', e => { if (e.target.closest('button,a')) return; drag = { x: e.clientX, y: e.clientY, px: st.panX, py: st.panY }; box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', e => {
      if (!drag) return; st.panX = drag.px + (e.clientX - drag.x); st.panY = drag.py + (e.clientY - drag.y);
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawMap(); });
    });
    const end = () => { drag = null; };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    const zoom = d => { const nz = Math.max(8, Math.min(16, st.z + d)); const f = 2 ** (nz - st.z); st.panX *= f; st.panY *= f; st.z = nz; drawMap(); };
    $('#zin').addEventListener('click', () => zoom(1)); $('#zout').addEventListener('click', () => zoom(-1));
  })();

  // ---------------- prehľad dňa ----------------
  const I = {
    rise: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 3v5M9 5.5l3-2.5 3 2.5M4.2 11.2l1.4 1M19.8 11.2l-1.4 1"/><path d="M5 21.5h14" opacity=".45"/>',
    set: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 3v5M9 5.5l3 2.5 3-2.5M4.2 11.2l1.4 1M19.8 11.2l-1.4 1"/><path d="M5 21.5h14" opacity=".45"/>',
    gold: '<circle cx="12" cy="13" r="4"/><path d="M12 4v2M12 20v2M3 13h2M19 13h2M5.6 6.6 7 8M18.4 6.6 17 8M5.6 19.4 7 18M18.4 19.4 17 18"/>',
    blue: '<path d="M3 17h18"/><path d="M14.5 4.5a6 6 0 1 0 5 8.5 4.8 4.8 0 0 1-5-8.5z"/><path d="M5 20.5h14" opacity=".45"/>',
    noon: '<circle cx="12" cy="7" r="3.2"/><path d="M3 20h18"/><path d="M12 12v6" stroke-dasharray="1.5 2.2"/>',
    len: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.8 2M9.5 3h5"/>',
    mrise: '<path d="M3 18h18"/><path d="M14 6.5a5 5 0 1 0 4 8 4 4 0 0 1-4-8z"/><path d="M8 3.5l1.5-1.5L11 3.5M9.5 2v4" />',
    mset: '<path d="M3 18h18"/><path d="M14 6.5a5 5 0 1 0 4 8 4 4 0 0 1-4-8z"/><path d="M8 4.5 9.5 6 11 4.5M9.5 6V2"/>',
  };
  const ico = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const arrow = az => `<svg class="azarrow" viewBox="-10 -10 20 20" aria-hidden="true"><circle r="9" fill="none" stroke="currentColor" stroke-opacity=".3"/><path d="M0-6.5 3.2 4 0 2 -3.2 4z" fill="currentColor" transform="rotate(${Math.round(az)})"/></svg>`;
  function moonIcon(phase, size = 64) {
    const R = 28, waxing = phase < 0.5, p = waxing ? phase : 1 - phase; // 0 nov … 0.5 spln
    const rx = Math.abs(Math.cos(p * 2 * Math.PI)) * R, sweep = p < 0.25 ? 0 : 1;
    const lit = p < 0.015 ? '' : `<path d="M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${rx.toFixed(2)} ${R} 0 0 ${sweep} 0 ${-R}z" fill="url(#mlit)" ${waxing ? '' : 'transform="scale(-1 1)"'}/>`;
    return `<svg class="moonimg" width="${size}" height="${size}" viewBox="-32 -32 64 64" aria-hidden="true"><defs><radialGradient id="mlit" cx="-.2" cy="-.25" r="1.1"><stop offset="0" stop-color="#fbf7ea"/><stop offset="1" stop-color="#cfc8b4"/></radialGradient></defs><circle r="${R}" fill="#20263a"/>${lit}<circle r="${R}" fill="none" stroke="rgba(255,255,255,.12)"/></svg>`;
  }
  const phaseName = (ph, ill) => ph < 0.03 || ph > 0.97 ? 'Nov' : Math.abs(ph - 0.5) < 0.03 ? 'Spln' : ph < 0.5 ? (ill < 0.45 ? 'Dorastajúci kosák' : ill < 0.55 ? 'Prvá štvrť' : 'Dorastajúci Mesiac') : (ill < 0.45 ? 'Ubúdajúci kosák' : ill < 0.55 ? 'Posledná štvrť' : 'Ubúdajúci Mesiac');
  function dayBar(D, t) {
    // farebná os dňa: noc / modrá / zlatá / deň podľa výšky Slnka
    const span = st.d1 - st.d0, col = alt => alt < -6 ? '#2a3354' : alt < -4 ? '#3552a8' : alt < 6 ? '#f0a35e' : '#f6d98c';
    let stops = [], prev = null;
    D.sunPath.forEach(p => { const c = col(p.alt), x = ((p.t - st.d0) / span * 100).toFixed(2); if (c !== prev) { if (prev) stops.push(`${prev} ${x}%`); stops.push(`${c} ${x}%`); prev = c; } });
    stops.push(`${prev} 100%`);
    const pos = ms => ((ms - st.d0) / span * 100).toFixed(2) + '%';
    const mk = (ms, lab) => ms ? `<span class="bmk tnum" style="left:${pos(ms)}">${lab}</span>` : '';
    return `<div class="daybar"><div class="bar" style="background:linear-gradient(90deg,${stops.join(',')})"><i class="now" style="left:${pos(t)}"></i>${[6, 12, 18].map(h => `<i class="hr" style="left:${h / 24 * 100}%"></i>`).join('')}</div>
      <div class="bmarks">${mk(D.rise, fmt(D.rise))}${mk(D.noon.t, fmt(D.noon.t))}${mk(D.set, fmt(D.set))}</div>
      <div class="legend"><span><i style="background:#2a3354"></i>noc</span><span><i style="background:#3552a8"></i>modrá hodina</span><span><i style="background:#f0a35e"></i>zlatá hodina</span><span><i style="background:#f6d98c"></i>deň</span></div></div>`;
  }
  function drawFacts() {
    const D = st.data, { lat, lon } = st.loc, t = st.d0 + st.min * 6e4, so = Astro.sun(t, lat, lon);
    $('#tlabel').textContent = fmt(t);
    $('#tsun').textContent = so.alt > -0.833 ? `Slnko ${dirName(so.az)} ${Math.round(so.az)}°, výška ${Math.round(so.alt)}°` : `Slnko pod obzorom (${Math.round(so.alt)}°)`;
    const az = ms => Astro.sun(ms, lat, lon).az, maz = ms => Astro.moon(ms, lat, lon).az;
    const len = D.rise && D.set ? D.set - D.rise : null;
    const dir = a => `<span class="dir">${arrow(a)}${dirName(a)} ${Math.round(a)}°</span>`;
    const hero = (k, name, ms, a, none, hl) => `<div class="hero ${k}">${ico(k)}<span class="lab">${name}</span><b class="tnum">${ms ? fmt(ms) : '–'}</b>${ms ? dir(a) : `<span class="dir">${none}</span>`}${hl ? `<span class="hill tnum">⛰ ${hl}</span>` : ''}</div>`;
    const row = (k, name, val, sub) => `<div class="row">${ico(k, k)}<span class="lab">${name}${sub ? `<small>${sub}</small>` : ''}</span><b class="tnum">${val}</b></div>`;
    // dĺžka dňa a zmena oproti včerajšku
    const dayLen = (d0, d1) => { const x = Astro.crossings('sun', d0, d1, lat, lon, -0.833), r = x.find(c => c.rise), z = x.find(c => !c.rise); return r && z ? z.t - r.t : null; };
    const lenRow = len => {
      const y0 = new Date(st.d0); y0.setDate(y0.getDate() - 1);
      const prev = dayLen(y0.getTime(), st.d0), diff = len != null && prev != null ? Math.round((len - prev) / 1000) : null;
      let trend = '', sub = '';
      if (diff != null) {
        const up = diff > 0, a = Math.abs(diff), txt = a >= 60 ? `${Math.floor(a / 60)} min ${a % 60} s` : `${a} s`;
        trend = a < 10 ? '' : `<span class="trend ${up ? 'up' : 'down'}" title="${up ? 'Deň sa predlžuje' : 'Deň sa skracuje'}"><svg viewBox="0 0 16 20" aria-hidden="true"><path d="${up ? 'M8 18V3M3 8l5-5 5 5' : 'M8 2v15M3 12l5 5 5-5'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
        sub = a < 10 ? 'takmer rovnako ako včera (slnovrat)' : `${up ? 'pribúda' : 'ubúda'} ${txt} denne`;
      }
      return `<div class="row">${ico('len', 'len')}<span class="lab">Dĺžka dňa${sub ? `<small>${sub}</small>` : ''}</span><b class="tnum">${trend}${len ? `${Math.floor(len / 36e5)} h ${Math.round(len % 36e5 / 6e4)} min` : '–'}</b></div>`;
    };
    const rng = (a, b) => a && b ? `${fmt(a)} – ${fmt(b)}` : '–';
    const ph = D.ill.phase, ill = D.ill.ill;
    $('#facts').innerHTML = `
      <div class="card sunsum">
        <div class="heros">${hero('rise', 'Východ', D.rise, D.rise && az(D.rise), 'nevychádza', hill(D.hs && D.hs.rise, D.rise, true))}${hero('set', 'Západ', D.set, D.set && az(D.set), 'nezapadá', hill(D.hs && D.hs.set, D.set, false))}</div>
        ${dayBar(D, t)}
        <div class="rows">
          ${row('gold', 'Zlatá hodina', rng(D.goldAm[0], D.goldAm[1]), 'ráno')}
          ${row('gold', 'Zlatá hodina', rng(D.goldPm[0], D.goldPm[1]), 'večer')}
          ${row('blue', 'Modrá hodina', rng(D.blueAm[0], D.blueAm[1]), 'ráno')}
          ${row('blue', 'Modrá hodina', rng(D.bluePm[0], D.bluePm[1]), 'večer')}
          ${row('noon', 'Slnko najvyššie', fmt(D.noon.t), `${Math.round(D.noon.alt)}° nad obzorom`)}
          ${lenRow(len)}
        </div>
      </div>
      <div class="card moonsum">
        <div class="mtop">${moonIcon(ph)}<div><span class="lab">Mesiac</span><b>${phaseName(ph, ill)}</b><small class="tnum">osvetlený na ${Math.round(ill * 100)} %</small></div></div>
        <div class="rows">
          ${row('mrise', 'Východ Mesiaca', D.mrise ? fmt(D.mrise) : '–', D.mrise ? `${dirName(maz(D.mrise))} ${Math.round(maz(D.mrise))}° · ⛰ ${hill(D.hm && D.hm.rise, D.mrise, true)}` : 'v tento deň nevychádza')}
          ${row('mset', 'Západ Mesiaca', D.mset ? fmt(D.mset) : '–', D.mset ? `${dirName(maz(D.mset))} ${Math.round(maz(D.mset))}° · ⛰ ${hill(D.hm && D.hm.set, D.mset, false)}` : 'v tento deň nezapadá')}
        </div>
      </div>`;
  }
  function drawAim() {
    const el = $('#aim');
    if (!st.compassOn) { el.hidden = true; return; }
    el.hidden = false;
    if (st.heading == null) { el.textContent = 'Čakám na kompas…'; return; }
    const D = st.data, { lat, lon } = st.loc;
    const rel = az => { const d = ((az - st.heading + 540) % 360) - 180; return Math.abs(d) < 4 ? 'priamo pred vami' : `${Math.round(Math.abs(d))}° ${d > 0 ? 'vpravo' : 'vľavo'}`; };
    const parts = [`Mierite na ${dirName(st.heading)} ${Math.round(st.heading)}°`];
    if (D.rise) parts.push(`východ: ${rel(Astro.sun(D.rise, lat, lon).az)}`);
    if (D.set) parts.push(`západ: ${rel(Astro.sun(D.set, lat, lon).az)}`);
    el.innerHTML = parts.map(esc).join('<br>');
  }
  function draw() {
    if (st.view === 'dial') drawDial(); else drawMap();
    drawFacts(); drawAim();
  }

  // ---------------- kompas v telefóne ----------------
  let lastEvt = 0, vx = 0, vy = 0, raf = 0;
  function onOrient(e) {
    let h = null;
    if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading; // iOS, magnetický sever
    else if (e.absolute && e.alpha != null) h = 360 - e.alpha; // Android
    if (h == null) return;
    const scr = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    h = (h + scr + Astro.declination(st.loc.lat, st.loc.lon) + 720) % 360; // na zemepisný sever
    // vyhladenie (kruhový priemer)
    vx = vx * 0.8 + Math.sin(h * RAD) * 0.2; vy = vy * 0.8 + Math.cos(h * RAD) * 0.2;
    st.heading = (Math.atan2(vx, vy) / RAD + 360) % 360; lastEvt = Date.now();
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; $('#heading').textContent = `${dirName(st.heading)} ${Math.round(st.heading)}°`; if (st.view === 'dial') drawDial(); else drawMap(); drawAim(); });
  }
  const EVT = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  async function toggleCompass() {
    const btn = $('#compass');
    if (st.compassOn) {
      window.removeEventListener(EVT, onOrient); st.compassOn = false; st.heading = null;
      btn.textContent = '🧭 Zapnúť kompas'; $('#heading').textContent = ''; draw(); return;
    }
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { $('#heading').textContent = 'Prístup ku kompasu nebol povolený.'; return; }
      }
    } catch (e) { $('#heading').textContent = 'Kompas sa nepodarilo zapnúť.'; return; }
    window.addEventListener(EVT, onOrient);
    st.compassOn = true; vx = vy = 0; lastEvt = 0; btn.textContent = '✕ Vypnúť kompas'; draw();
    setTimeout(() => { if (st.compassOn && !lastEvt) $('#heading').textContent = 'Toto zariadenie kompas neposiela (funguje na mobile).'; }, 2500);
  }

  // ---------------- kamera s dráhou Slnka (rozšírená realita) ----------------
  const cam = { on: false, stream: null, o: null, a: null, b: 90, g: 0, vx: 0, vy: 1, raf: 0, off: 0, fov: 67 };
  try { const s = JSON.parse(localStorage.getItem('zore-cam')); if (s) cam.fov = +s.fov || 67; } catch (e) { }
  const saveCam = () => { try { localStorage.setItem('zore-cam', JSON.stringify({ fov: cam.fov })); } catch (e) { } Astro.headOff.set(cam.off); };
  // Pohyb sleduje gyroskop (plynulé alpha/beta/gamma), kompas len pomaly dolaďuje smer severu.
  function onCamOrient(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const wch = e.webkitCompassHeading;
    if (wch != null && !isNaN(wch)) { // iOS: alpha je relatívne, sever berieme z kompasu
      const m = matrix(e.alpha, e.beta, e.gamma);
      const flat = Math.abs(m[8]) > 0.8; // displej hore/dole → kompas ukazuje smer vrchu mobilu, inak smer kamery
      const az = (flat ? Math.atan2(m[1], m[4]) : Math.atan2(-m[2], -m[5])) / RAD;
      const k = wch - az, g = cam.kn < 20 ? 0.3 : 0.03; cam.kn++;
      cam.kx = cam.kx * (1 - g) + Math.sin(k * RAD) * g; cam.ky = cam.ky * (1 - g) + Math.cos(k * RAD) * g;
      cam.k = Math.atan2(cam.kx, cam.ky) / RAD;
    } else if (e.absolute || e.type === 'deviceorientationabsolute') cam.k = 0; // Android: alpha je voči severu
    else return;
    cam.a = e.alpha - cam.k - Astro.declination(st.loc.lat, st.loc.lon) - cam.off;
    cam.b = e.beta; cam.g = e.gamma;
    if (!cam.raf) cam.raf = requestAnimationFrame(() => { cam.raf = 0; drawCam(); });
  }
  // rotačná matica zariadenie → svet (x východ, y sever, z hore), W3C DeviceOrientation (Z-X'-Y'')
  function matrix(a, b, g) {
    const cA = Math.cos(a * RAD), sA = Math.sin(a * RAD), cB = Math.cos(b * RAD), sB = Math.sin(b * RAD), cG = Math.cos(g * RAD), sG = Math.sin(g * RAD);
    return [cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG,
      cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB,
      -cB * sG, sB, cB * cG];
  }
  function drawCam() {
    const svg = $('#camsvg'), W = window.innerWidth, H = window.innerHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (cam.a == null) { svg.innerHTML = ''; $('#caminfo').textContent = 'Čakám na kompas… pohnite mobilom.'; return; }
    const m = matrix(cam.a, cam.b, cam.g), v = $('#camv');
    const vw = v.videoWidth || 1080, vh = v.videoHeight || 1920, s = Math.max(W / vw, H / vh);
    const f = Math.max(vw, vh) * s / 2 / Math.tan(cam.fov / 2 * RAD);
    const so = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * RAD;
    // smer na oblohe → bod na obrazovke (null = za chrbtom)
    const P = (az, alt) => {
      const wx = Math.sin(az * RAD) * Math.cos(alt * RAD), wy = Math.cos(az * RAD) * Math.cos(alt * RAD), wz = Math.sin(alt * RAD);
      let dx = m[0] * wx + m[3] * wy + m[6] * wz, dy = m[1] * wx + m[4] * wy + m[7] * wz;
      const dz = m[2] * wx + m[5] * wy + m[8] * wz;
      if (dz > -0.08) return null;
      [dx, dy] = [dx * Math.cos(so) + dy * Math.sin(so), -dx * Math.sin(so) + dy * Math.cos(so)];
      const x = W / 2 + dx / -dz * f, y = H / 2 - dy / -dz * f;
      return Math.abs(x - W / 2) > W * 1.5 || Math.abs(y - H / 2) > H * 1.5 ? null : [x, y];
    };
    const T = (x, y, t, c, size = 14, w = 600, anchor = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${c}" font-size="${size}" font-weight="${w}" text-anchor="${anchor}" style="paint-order:stroke;stroke:rgba(0,0,0,.75);stroke-width:4px">${esc(t)}</text>`;
    const path = (pts, attrs) => { let out = '', cur = []; pts.forEach(p => { if (p) cur.push(p.map(v => v.toFixed(1)).join(',')); else { if (cur.length > 1) out += `<polyline points="${cur.join(' ')}" fill="none" ${attrs}/>`; cur = []; } }); if (cur.length > 1) out += `<polyline points="${cur.join(' ')}" fill="none" ${attrs}/>`; return out; };
    const D = st.data, { lat, lon } = st.loc;
    let o = '';
    // obzor + svetové strany
    const hz = []; for (let az = 0; az <= 360; az += 2) hz.push(P(az, 0));
    o += path(hz, 'stroke="rgba(255,255,255,.75)" stroke-width="1.5" stroke-dasharray="6 6"');
    for (let az = 0; az < 360; az += 15) {
      const p = P(az, 0); if (!p) continue;
      const big = az % 90 === 0, lab = { 0: 'S', 90: 'V', 180: 'J', 270: 'Z' }[az] || (az % 45 === 0 ? dirName(az) : az + '°');
      o += `<line x1="${p[0]}" y1="${p[1] - (big ? 12 : 6)}" x2="${p[0]}" y2="${p[1] + (big ? 12 : 6)}" stroke="#fff" stroke-width="${big ? 2.5 : 1.2}"/>` + T(p[0], p[1] + (big ? 32 : 24), lab, az === 0 ? '#ff9b8e' : '#fff', big ? 18 : 12, big ? 800 : 500);
    }
    // skutočný hrebeň kopcov
    if (st.hor) {
      const rg = []; for (let az = 0; az <= 360; az += 0.5) rg.push(P(az, Horizon.at(st.hor, az)));
      o += path(rg, 'stroke="rgba(0,0,0,.5)" stroke-width="5" stroke-linejoin="round"') + path(rg, 'stroke="#9be0ae" stroke-width="2.5" stroke-linejoin="round"');
    }
    // výška 10° a 20° nad obzorom (pomôcka na odhad kopcov)
    [10, 20].forEach(h => { const l = []; for (let az = 0; az <= 360; az += 3) l.push(P(az, h)); o += path(l, 'stroke="rgba(255,255,255,.25)" stroke-width="1" stroke-dasharray="2 8"'); });
    // dráha Mesiaca
    o += path(D.moonPath.map(p => p.alt > -1 ? P(p.az, p.alt) : null), 'stroke="#e6e9f2" stroke-width="2.5" stroke-dasharray="2 8" stroke-linecap="round"');
    // dráha Slnka
    o += path(D.sunPath.map(p => p.alt > -1 ? P(p.az, p.alt) : null), 'stroke="rgba(0,0,0,.45)" stroke-width="8" stroke-linecap="round"');
    o += path(D.sunPath.map(p => p.alt > -1 ? P(p.az, p.alt) : null), 'stroke="#ffcc66" stroke-width="4" stroke-linecap="round"');
    D.sunPath.filter(p => p.alt > 0.5 && new Date(p.t).getMinutes() === 0).forEach(p => {
      const q = P(p.az, p.alt); if (!q) return;
      o += `<circle cx="${q[0]}" cy="${q[1]}" r="5" fill="#1a1208" stroke="#ffcc66" stroke-width="2"/>` + T(q[0], q[1] - 12, new Date(p.t).getHours() + ' h', '#ffe2a8', 13);
    });
    const mark = (ms, body, col, label) => { if (!ms) return; const c = (body === 'moon' ? Astro.moon : Astro.sun)(ms, lat, lon), q = P(c.az, 0); if (!q) return;
      o += `<circle cx="${q[0]}" cy="${q[1]}" r="9" fill="none" stroke="${col}" stroke-width="3"/><line x1="${q[0]}" y1="${q[1] + 9}" x2="${q[0]}" y2="${q[1] + (body === 'moon' ? 70 : 46)}" stroke="${col}" stroke-width="1.5"/>` + T(q[0], q[1] + (body === 'moon' ? 86 : 62), label, col, 16, 800); };
    mark(D.rise, 'sun', '#ffab6b', '↑ ' + fmt(D.rise)); mark(D.set, 'sun', '#ff6f86', '↓ ' + fmt(D.set));
    mark(D.mrise, 'moon', '#e6e9f2', '☾ ↑ ' + fmt(D.mrise)); mark(D.mset, 'moon', '#c4cad8', '☾ ↓ ' + fmt(D.mset));
    // kde sa naozaj ukáže spoza kopca / zapadne zaň
    const real = (ev, flat, col, a) => { if (!ev || !flat || Math.abs(ev.t - flat) < 12e4) return; const q = P(ev.az, ev.alt); if (q) o += `<circle cx="${q[0]}" cy="${q[1]}" r="7" fill="${col}" stroke="#000" stroke-width="2"/>` + T(q[0], q[1] - 30, `⛰ ${a} ${fmt(ev.t)}`, col, 15, 800); };
    if (D.hs) { real(D.hs.rise, D.rise, '#ffab6b', '↑'); real(D.hs.set, D.set, '#ff6f86', '↓'); }
    // poloha v zvolenom čase
    const t = st.d0 + st.min * 6e4, sn = Astro.sun(t, lat, lon), mn = Astro.moon(t, lat, lon);
    if (mn.alt > -1) { const q = P(mn.az, mn.alt); if (q) o += `<circle cx="${q[0]}" cy="${q[1]}" r="13" fill="#eeeadb" stroke="#000" stroke-opacity=".5" stroke-width="2"/>`; }
    if (sn.alt > -1) { const q = P(sn.az, sn.alt); if (q) o += `<circle cx="${q[0]}" cy="${q[1]}" r="26" fill="#ffd27a" opacity=".25"/><circle cx="${q[0]}" cy="${q[1]}" r="15" fill="#ffd27a" stroke="#000" stroke-opacity=".5" stroke-width="2"/>` + T(q[0], q[1] + 36, fmt(t), '#ffe2a8', 14); }
    // zameriavač
    o += `<path d="M${W / 2 - 18} ${H / 2}h12M${W / 2 + 6} ${H / 2}h12M${W / 2} ${H / 2 - 18}v12M${W / 2} ${H / 2 + 6}v12" stroke="#8fdcaa" stroke-width="2"/>`;
    svg.innerHTML = o;
    // kam mierim a kde je východ / západ
    const fx = -m[2], fy = -m[5], fz = -m[8], head = (Math.atan2(fx, fy) / RAD + 360) % 360, elev = Math.asin(Math.max(-1, Math.min(1, fz))) / RAD;
    const rel = az => { const d = ((az - head + 540) % 360) - 180; return Math.abs(d) < 3 ? 'pred vami' : `${Math.round(Math.abs(d))}° ${d > 0 ? 'vpravo' : 'vľavo'}`; };
    $('#caminfo').textContent = `${dirName(head)} ${Math.round(head)}° · ${elev >= 0 ? '+' : ''}${Math.round(elev)}° · ${fmt(t)}`;
    const hint = [];
    if (D.rise) hint.push(`východ ${fmt(D.rise)}: ${rel(Astro.sun(D.rise, lat, lon).az)}`);
    if (D.set) hint.push(`západ ${fmt(D.set)}: ${rel(Astro.sun(D.set, lat, lon).az)}`);
    $('#camhint').textContent = hint.join(' · ');
    $('#camadjv').textContent = `smer ${cam.off > 0 ? '+' : ''}${cam.off}° · záber ${cam.fov}°`;
  }
  async function openCam() {
    // povolenia musia byť priamo po ťuknutí
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { alert('Bez prístupu ku kompasu a náklonu kamera nevie, kam mierite.'); return; }
      }
    } catch (e) { }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { alert('Tento prehliadač kameru nepodporuje.'); return; }
    try {
      cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) { alert('Kameru sa nepodarilo zapnúť (' + e.name + '). Povoľte prístup ku kamere v nastaveniach.'); return; }
    const v = $('#camv'); v.srcObject = cam.stream; v.play().catch(() => { });
    $('#cam').hidden = false; document.body.classList.add('camopen');
    cam.on = true; cam.off = Astro.headOff.get(); cam.a = null; cam.kn = 0; cam.kx = 0; cam.ky = 1; cam.k = 0;
    window.addEventListener(EVT, onCamOrient);
    drawCam();
    setTimeout(() => { if (cam.on && cam.a == null) $('#caminfo').textContent = 'Toto zariadenie neposiela kompas – kamera funguje len na mobile.'; }, 2500);
  }
  function closeCam() {
    cam.on = false; window.removeEventListener(EVT, onCamOrient);
    if (cam.stream) cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null;
    $('#cam').hidden = true; document.body.classList.remove('camopen');
  }
  $('#camopen').addEventListener('click', openCam);
  $('#camclose').addEventListener('click', closeCam);
  document.querySelectorAll('[data-adj]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.adj;
    if (k === 'h-') cam.off -= 1; if (k === 'h+') cam.off += 1;
    if (k === 'f-') cam.fov = Math.max(30, cam.fov - 2); if (k === 'f+') cam.fov = Math.min(110, cam.fov + 2);
    if (k === 'reset') { cam.off = 0; cam.fov = 67; }
    saveCam(); drawCam();
  }));
  $('#camtime').addEventListener('input', e => { st.min = +e.target.value; $('#time').value = st.min; draw(); drawCam(); });
  window.addEventListener('resize', () => { if (cam.on) drawCam(); });

  // ---------------- ovládanie ----------------
  $('#compass').addEventListener('click', toggleCompass);
  $('#time').addEventListener('input', e => { st.min = +e.target.value; $('#camtime').value = st.min; draw(); });
  $('#date').addEventListener('change', e => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) setDay(new Date(y, m - 1, d), true); });
  const shift = k => { const d = new Date(st.d0); setDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k), true); };
  $('#dprev').addEventListener('click', () => shift(-1));
  $('#dnext').addEventListener('click', () => shift(1));
  $('#dtoday').addEventListener('click', () => setDay(new Date(), false));
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    st.view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#dialwrap').hidden = st.view !== 'dial'; $('#mapwrap').hidden = st.view !== 'map';
    draw();
  }));
  new ResizeObserver(() => { if (st.view === 'map') drawMap(); }).observe($('#mapwrap'));
  // aktuálna poloha z GPS (+ názov obce a nadmorská výška)
  function locate(auto) {
    if (!navigator.geolocation) return;
    if (!auto) showPlace('Zisťujem polohu…');
    navigator.geolocation.getCurrentPosition(async p => {
      const lat = +p.coords.latitude.toFixed(5), lon = +p.coords.longitude.toFixed(5);
      const g = { name: 'Moja poloha', lat, lon, elev: -9999, gps: true };
      st.gps = g; st.loc = g; st.panX = st.panY = 0; showPlace(); setDay(new Date(st.d0), true);
      // von posielame len polohu zaokrúhlenú na ~100 m
      const [el, rev] = await Promise.allSettled([
        fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`).then(r => r.json()),
        fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=sk&lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`).then(r => r.json()),
      ]);
      if (el.status === 'fulfilled' && el.value.elevation) g.elev = el.value.elevation[0];
      if (rev.status === 'fulfilled' && rev.value.address) { const a = rev.value.address; g.name = a.village || a.town || a.city || a.municipality || a.hamlet || a.suburb || g.name; }
      if (st.loc === g) showPlace();
    }, () => { if (!auto) { showPlace(); $('#pmeta').append(' · polohu sa nepodarilo zistiť'); } },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 });
  }
  $('#sgeo').addEventListener('click', () => locate(false));

  showPlace();
  setDay(new Date(), false);
  locate(true);
})();
