// ZORE – Slnko a Mesiac: dráha na oblohe, kompas, mapa so smermi východu a západu
'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RAD = Math.PI / 180;
  const DIRS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
  const dirName = az => DIRS[Math.round(az / 22.5) % 16];
  const fmt = ms => ms == null ? '–' : new Date(ms).toLocaleTimeString('sk-SK', { hour: 'numeric', minute: '2-digit' });
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const st = { loc: null, d0: 0, d1: 0, min: 0, view: 'dial', heading: null, compassOn: false, z: 12, panX: 0, panY: 0, data: null };

  // ---------------- miesto ----------------
  let start = PLACES.find(p => p.name === 'Veľký Choč');
  try { const s = JSON.parse(localStorage.getItem('zore-loc')); if (s && s.name && isFinite(s.lat)) start = s; } catch (e) { }
  st.loc = start;
  function showPlace() {
    $('#pname').textContent = st.loc.name;
    $('#pmeta').textContent = `${st.loc.lat.toFixed(4)}, ${st.loc.lon.toFixed(4)}${st.loc.elev > -500 ? ' · ' + Math.round(st.loc.elev) + ' m' : ''}`;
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
    draw();
  }
  function compute() {
    const { lat, lon } = st.loc, a = st.d0, b = st.d1;
    const sx = Astro.crossings('sun', a, b, lat, lon, -0.833), mx = Astro.crossings('moon', a, b, lat, lon, 0.13);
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

  // ---------------- texty ----------------
  function drawFacts() {
    const D = st.data, { lat, lon } = st.loc, t = st.d0 + st.min * 6e4, so = Astro.sun(t, lat, lon);
    $('#tlabel').textContent = fmt(t);
    $('#tsun').textContent = so.alt > -0.833 ? `Slnko ${dirName(so.az)} ${Math.round(so.az)}°, výška ${Math.round(so.alt)}°` : `Slnko pod obzorom (${Math.round(so.alt)}°)`;
    const az = ms => Math.round(Astro.sun(ms, lat, lon).az), maz = ms => Math.round(Astro.moon(ms, lat, lon).az);
    const len = D.rise && D.set ? D.set - D.rise : null;
    const row = (cls, name, val, sub) => `<div class="fact ${cls}"><span>${name}</span><b class="tnum">${val}</b><small class="tnum">${sub || ''}</small></div>`;
    $('#facts').innerHTML = [
      row('rise', 'Východ Slnka', fmt(D.rise), D.rise ? `${dirName(az(D.rise))} · ${az(D.rise)}°` : 'nevychádza'),
      row('set', 'Západ Slnka', fmt(D.set), D.set ? `${dirName(az(D.set))} · ${az(D.set)}°` : 'nezapadá'),
      row('gold', 'Zlatá hodina ráno', `${fmt(D.goldAm[0])}–${fmt(D.goldAm[1])}`, ''),
      row('gold', 'Zlatá hodina večer', `${fmt(D.goldPm[0])}–${fmt(D.goldPm[1])}`, ''),
      row('blue', 'Modrá hodina', `${fmt(D.blueAm[0])}–${fmt(D.blueAm[1])}`, `večer ${fmt(D.bluePm[0])}–${fmt(D.bluePm[1])}`),
      row('', 'Najvyššie Slnko', fmt(D.noon.t), `${Math.round(D.noon.alt)}° nad obzorom${len ? ` · deň ${Math.floor(len / 36e5)} h ${Math.round(len % 36e5 / 6e4)} min` : ''}`),
      row('moon', 'Východ Mesiaca', fmt(D.mrise), D.mrise ? `${dirName(maz(D.mrise))} · ${maz(D.mrise)}°` : 'v tento deň nevychádza'),
      row('moon', 'Západ Mesiaca', fmt(D.mset), D.mset ? `${dirName(maz(D.mset))} · ${maz(D.mset)}°` : 'v tento deň nezapadá'),
      row('moon', 'Mesiac', `${Math.round(D.ill.ill * 100)} %`, D.ill.phase < 0.03 || D.ill.phase > 0.97 ? 'nov' : D.ill.phase < 0.47 ? 'pribúda' : D.ill.phase < 0.53 ? 'spln' : 'ubúda'),
    ].join('');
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

  // ---------------- ovládanie ----------------
  $('#compass').addEventListener('click', toggleCompass);
  $('#time').addEventListener('input', e => { st.min = +e.target.value; draw(); });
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
  $('#sgeo').addEventListener('click', () => {
    if (!navigator.geolocation) return;
    $('#pmeta').textContent = 'Zisťujem polohu…';
    navigator.geolocation.getCurrentPosition(p => {
      st.loc = { name: 'Moja poloha', lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), elev: p.coords.altitude ?? -9999 };
      st.panX = st.panY = 0; showPlace(); setDay(new Date(st.d0), true);
    }, () => { showPlace(); $('#pmeta').textContent += ' · polohu sa nepodarilo zistiť'; }, { enableHighAccuracy: true, timeout: 15000 });
  });

  showPlace();
  setDay(new Date(), false);
})();
