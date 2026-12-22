// ZORE – Nočná obloha: súhvezdia, planéty, Mliečna cesta; mapa celej oblohy a mierenie mobilom
'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const DIRS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
  const dirName = az => DIRS[Math.round(((az % 360) + 360) % 360 / 22.5) % 16];
  const fmt = ms => ms == null ? '–' : new Date(Math.round(ms / 6e4) * 6e4).toLocaleTimeString('sk-SK', { hour: 'numeric', minute: '2-digit' });
  const fmtD = ms => new Date(ms).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' });
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // ---------------- nastavenia a miesto ----------------
  const show = { con: true, names: true, planets: true, mw: true };
  try { Object.assign(show, JSON.parse(localStorage.getItem('zore-sky')) || {}); } catch (e) { }
  const saveShow = () => { try { localStorage.setItem('zore-sky', JSON.stringify(show)); } catch (e) { } };
  let start = PLACES.find(p => p.name === 'Veľký Choč');
  try { const s = JSON.parse(localStorage.getItem('zore-loc')); if (s && s.name && isFinite(s.lat)) start = s; } catch (e) { }
  const saved = start;
  const st = { loc: start, gps: null, t0: 0, min: 0, rot: 0, pos: null, posT: null, hits: [] };

  function showPlace(note) {
    $('#pname').textContent = st.loc.name;
    const coords = `${st.loc.lat.toFixed(4)}, ${st.loc.lon.toFixed(4)}${st.loc.elev > -500 ? ' · ' + Math.round(st.loc.elev) + ' m' : ''}`;
    const other = st.loc.gps ? saved : st.gps;
    $('#pmeta').innerHTML = (st.loc.gps ? '📍 ' : '') + esc(note || coords) +
      (other && !note ? ` · <button type="button" class="swap" id="swap">⇄ ${esc(other.gps ? 'moja poloha' : other.name)}</button>` : '');
    const sw = $('#swap'); if (sw) sw.onclick = () => { st.loc = other; showPlace(); refresh(); };
  }
  function locate(auto) {
    if (!navigator.geolocation) return;
    if (!auto) showPlace('Zisťujem polohu…');
    navigator.geolocation.getCurrentPosition(async p => {
      const lat = +p.coords.latitude.toFixed(5), lon = +p.coords.longitude.toFixed(5);
      const g = { name: 'Moja poloha', lat, lon, elev: -9999, gps: true };
      st.gps = g; st.loc = g; showPlace(); refresh();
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

  // ---------------- astronómia ----------------
  const JD = ms => ms / 864e5 + 2440587.5;
  const lst = (ms, lon) => (((280.46061837 + 360.98564736629 * (JD(ms) - 2451545) + lon) % 360) + 360) % 360;
  // rovníkové súradnice → vektor (východ, sever, hore)
  function enu(ra, dec, sφ, cφ, L) {
    const H = (L - ra) * RAD, sd = Math.sin(dec * RAD), cd = Math.cos(dec * RAD), cH = Math.cos(H);
    return [-cd * Math.sin(H), cφ * sd - sφ * cd * cH, sφ * sd + cφ * cd * cH];
  }
  const fromAltAz = (alt, az) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];
  const altOf = v => Math.asin(Math.max(-1, Math.min(1, v[2]))) * DEG, azOf = v => ((Math.atan2(v[0], v[1]) * DEG) + 360) % 360;

  // planéty: Keplerove prvky J2000 + zmena za storočie (NASA/JPL, E. M. Standish, platné 1800–2050)
  const EL = {
    merkur: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.25032350, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
    venusa: [0.72333566, 0.00000390, 0.00677672, -0.00004107, 3.39467605, -0.00078890, 181.97909950, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
    zem: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
    mars: [1.52371034, 0.00001847, 0.09339410, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
    jupiter: [5.20288700, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
    saturn: [9.53667594, -0.00125060, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
  };
  const PLANETS = [
    { id: 'merkur', name: 'Merkúr', H: -0.42, col: '#c9c2b8' }, { id: 'venusa', name: 'Venuša', H: -4.4, col: '#fff4d6' },
    { id: 'mars', name: 'Mars', H: -1.52, col: '#ff9a6b' }, { id: 'jupiter', name: 'Jupiter', H: -9.4, col: '#ffe7c2' },
    { id: 'saturn', name: 'Saturn', H: -8.88, col: '#f2dca0' },
  ];
  function helio(id, T) {
    const q = EL[id], a = q[0] + q[1] * T, e = q[2] + q[3] * T, I = (q[4] + q[5] * T) * RAD, L = q[6] + q[7] * T, w = q[8] + q[9] * T, O = q[10] + q[11] * T;
    let M = ((L - w) % 360 + 540) % 360 - 180; M *= RAD;
    let E = M + e * Math.sin(M); for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E), om = (w - O) * RAD, Om = O * RAD;
    const co = Math.cos(om), so = Math.sin(om), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
    return [(co * cO - so * sO * cI) * xp + (-so * cO - co * sO * cI) * yp, (co * sO + so * cO * cI) * xp + (-so * sO + co * cO * cI) * yp, so * sI * xp + co * sI * yp];
  }
  function planetRaDec(id, ms) {
    const T = (JD(ms) - 2451545) / 36525, p = helio(id, T), z = helio('zem', T), eps = 23.43928 * RAD;
    const x = p[0] - z[0], y = p[1] - z[1], w = p[2] - z[2];
    const xq = x, yq = y * Math.cos(eps) - w * Math.sin(eps), zq = y * Math.sin(eps) + w * Math.cos(eps);
    const r = Math.hypot(...p), d = Math.hypot(x, y, w);
    const R = Math.hypot(...z), i = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - R * R) / (2 * r * d)))) * DEG; // fázový uhol
    return { ra: ((Math.atan2(yq, xq) * DEG) + 360) % 360, dec: Math.atan2(zq, Math.hypot(xq, yq)) * DEG, r, d, i };
  }
  // jasnosť planét (Mallama a Hilton 2018, zjednodušené)
  function planetMag(id, q) {
    const L = 5 * Math.log10(q.r * q.d), i = q.i;
    if (id === 'merkur') return -0.613 + L + 6.328e-2 * i - 1.6336e-3 * i ** 2 + 3.3644e-5 * i ** 3 - 3.4265e-7 * i ** 4 + 1.6893e-9 * i ** 5 - 3.0334e-12 * i ** 6;
    if (id === 'venusa') return -4.384 + L + 1.044e-3 * i + 3.687e-4 * i ** 2 - 2.814e-6 * i ** 3 + 8.938e-9 * i ** 4;
    if (id === 'mars') return -1.601 + L + 2.267e-2 * i - 1.302e-4 * i ** 2;
    if (id === 'jupiter') return -9.395 + L + 3.7e-4 * i + 6.16e-4 * i ** 2;
    return -8.914 + L + 2.6e-2 * i; // Saturn bez prstencov
  }
  const CORE = [266.42, -29.01]; // jadro Mliečnej cesty (Sgr A*)

  // polohy všetkého na oblohe v čase t (vektory východ/sever/hore)
  function positions(t) {
    const { lat, lon } = st.loc, sφ = Math.sin(lat * RAD), cφ = Math.cos(lat * RAD), L = lst(t, lon);
    const E = (ra, dec) => enu(ra, dec, sφ, cφ, L);
    const stars = SKY.STARS.map(s => ({ v: E(s[0], s[1]), m: s[2], bv: s[3] }));
    const lines = Object.entries(SKY.LINES).map(([id, ls]) => ls.map(l => l.map(p => E(p[0], p[1]))));
    const con = SKY.CON.map(c => ({ v: E(c[3], c[4]), name: c[1], la: c[2], rank: c[5] }));
    const names = SKY.NAMES.map(n => ({ v: E(n[0], n[1]), name: n[3], m: n[2] }));
    const mw = SKY.MW.map(([lev, ring]) => ({ lev, ring: ring.map(p => E(p[0], p[1])) }));
    const planets = PLANETS.map(P => { const q = planetRaDec(P.id, t); return { ...P, v: E(q.ra, q.dec), mag: planetMag(P.id, q) }; });
    const mo = Astro.moon(t, lat, lon), so = Astro.sun(t, lat, lon);
    return { t, stars, lines, con, names, mw, planets, core: E(CORE[0], CORE[1]), moon: { v: fromAltAz(mo.alt, mo.az), ph: Astro.moonPhase(t) }, sun: { v: fromAltAz(so.alt, so.az), alt: so.alt } };
  }
  // skutočný obzor (kopce)
  const horOf = Horizon.loader(() => { drawDial(); drawInfo(); if (ar.on) drawAR(); });
  const hor = () => horOf(st.loc).H, hillAt = az => { const H = hor(); return H ? Horizon.at(H, az) : 0; };
  const hidden = v => { const H = hor(), a = altOf(v); return a > 0 && !!H && a < Horizon.at(H, azOf(v)); };
  const tNow = () => st.t0 + st.min * 6e4;
  function pos() { const t = tNow(); if (!st.pos || st.pos.t !== t || st.pos.loc !== st.loc) { st.pos = positions(t); st.pos.loc = st.loc; } return st.pos; }

  // ---------------- kreslenie (spoločné pre mapu oblohy aj mierenie) ----------------
  const starCol = bv => bv < 0 ? '#b7c6ff' : bv < 0.3 ? '#dde5ff' : bv < 0.6 ? '#fff7ea' : bv < 1.0 ? '#ffe6b8' : bv < 1.4 ? '#ffcf96' : '#ffb07a';
  // view: { cam(v) → c, depth(c), xy(c) → [x,y], k (mierka), W, H, horizonLine }
  function render(ctx, V, P, opt = {}) {
    const { W, H } = V, hits = [];
    const lerp3 = (p, q, s) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s];
    const vis = v => { if (V.ground && v[2] < 0) return null; const c = V.cam(v); return V.depth(c) > 0 ? V.xy(c) : null; };
    const clipSeg = (a, b) => { // úsečka orezaná obzorom (pri mierení) a rovinou viditeľnosti kamery
      if (V.ground) { if (a[2] < 0 && b[2] < 0) return null; if (a[2] < 0) a = lerp3(a, b, a[2] / (a[2] - b[2])); else if (b[2] < 0) b = lerp3(a, b, a[2] / (a[2] - b[2])); }
      const ca = V.cam(a), cb = V.cam(b), da = V.depth(ca), db = V.depth(cb);
      if (da <= 0 && db <= 0) return null;
      const lerp = (p, q, s) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s];
      let A = ca, B = cb;
      if (da <= 0) A = lerp(ca, cb, (0.001 - da) / (db - da)); else if (db <= 0) B = lerp(ca, cb, (0.001 - da) / (db - da));
      return [V.xy(A), V.xy(B)];
    };
    const queue = []; // popisy kreslíme nakoniec podľa dôležitosti, prekrývajúce sa vynecháme
    const label = (x, y, text, col, size, weight = 600, pri = 5) => queue.push({ x, y, text, col, size, weight, pri });
    const flush = () => {
      const placed = []; ctx.lineJoin = 'round'; ctx.textAlign = 'center';
      queue.sort((p, q) => p.pri - q.pri).forEach(l => {
        ctx.font = `${l.weight} ${l.size}px system-ui,-apple-system,sans-serif`;
        const w = ctx.measureText(l.text).width, r = [l.x - w / 2 - 2, l.y - l.size, l.x + w / 2 + 2, l.y + 3];
        if (placed.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) return;
        placed.push(r); ctx.fillStyle = l.col; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,8,16,.85)'; ctx.strokeText(l.text, l.x, l.y); ctx.fillText(l.text, l.x, l.y);
      });
    };
    // Mliečna cesta
    if (show.mw) {
      P.mw.forEach(({ lev, ring: r0 }) => {
        let ring = r0;
        if (V.ground) { // orezať pod obzorom
          const g = [], m = r0.length;
          for (let i = 0; i < m; i++) { const a = r0[i], b = r0[(i + 1) % m]; if (a[2] >= 0) g.push(a); if ((a[2] >= 0) !== (b[2] >= 0)) g.push(lerp3(a, b, a[2] / (a[2] - b[2]))); }
          if (g.length < 3) return; ring = g;
        }
        const out = [], n = ring.length;
        for (let i = 0; i < n; i++) {
          const a = V.cam(ring[i]), b = V.cam(ring[(i + 1) % n]), da = V.depth(a), db = V.depth(b);
          if (da > 0) out.push(a);
          if ((da > 0) !== (db > 0)) { const s = (0.001 - da) / (db - da); out.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]); }
        }
        if (out.length < 3) return;
        ctx.beginPath(); out.forEach((c, i) => { const [x, y] = V.xy(c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
        ctx.fillStyle = lev === 1 ? 'rgba(170,185,230,.07)' : 'rgba(190,200,240,.09)'; ctx.fill();
      });
      const q = vis(P.core); if (q) {
        ctx.beginPath(); ctx.arc(q[0], q[1], 9 * V.k + 4, 0, 7); ctx.strokeStyle = 'rgba(255,214,150,.75)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
        label(q[0], q[1] + 9 * V.k + 18, 'jadro Mliečnej cesty', '#ffd9a0', 11.5, 600, 2); hits.push({ x: q[0], y: q[1], name: 'Jadro Mliečnej cesty', v: P.core });
      }
    }
    // súhvezdia
    if (show.con) {
      ctx.strokeStyle = 'rgba(130,170,255,.45)'; ctx.lineWidth = 1.2; ctx.beginPath();
      P.lines.forEach(ls => ls.forEach(l => { for (let i = 1; i < l.length; i++) { const s = clipSeg(l[i - 1], l[i]); if (s) { ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[1][0], s[1][1]); } } }));
      ctx.stroke();
    }
    // hviezdy
    P.stars.forEach(s => {
      const q = vis(s.v); if (!q || q[0] < -10 || q[1] < -10 || q[0] > W + 10 || q[1] > H + 10) return;
      const r = Math.max(0.55, (5.6 - s.m) * 0.62) * V.k;
      if (s.m < 1.5) { ctx.beginPath(); ctx.arc(q[0], q[1], r * 2.6, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fillStyle = starCol(s.bv); ctx.fill();
    });
    if (show.con) P.con.forEach(c => {
      const q = vis(c.v); if (!q || (V.dial && c.rank > 2 && V.R < 260)) return;
      label(q[0], q[1], c.name.toUpperCase(), 'rgba(150,185,255,.8)', 10.5 * Math.min(1.2, V.k + 0.15), 600, 4 + c.rank);
      hits.push({ x: q[0], y: q[1], name: c.name, sub: 'súhvezdie · ' + c.la, v: c.v });
    });
    if (show.names) P.names.forEach(n => {
      const q = vis(n.v); if (!q || (V.dial && n.m > 1.7 && V.R < 260)) return;
      label(q[0], q[1] - 7, n.name, '#e9ecf5', 11, 500, n.m < 1 ? 3 : 4); hits.push({ x: q[0], y: q[1], name: n.name, sub: 'hviezda · ' + n.m.toFixed(1) + ' mag', v: n.v });
    });
    // planéty, Mesiac, Slnko
    if (show.planets) P.planets.forEach(p => {
      const q = vis(p.v); if (!q) return;
      const r = Math.max(2.2, (2.2 - p.mag * 0.6)) * V.k + 1;
      ctx.beginPath(); ctx.arc(q[0], q[1], r + 5, 0, 7); ctx.strokeStyle = p.col; ctx.lineWidth = 1; ctx.globalAlpha = .55; ctx.stroke(); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fillStyle = p.col; ctx.fill();
      label(q[0], q[1] + r + 18, p.name, p.col, 12.5, 700, 1); hits.push({ x: q[0], y: q[1], name: p.name, sub: 'planéta · ' + p.mag.toFixed(1) + ' mag', v: p.v, bright: true });
    });
    { const q = vis(P.moon.v); if (q) {
      const r = 7 * V.k + 4; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fillStyle = '#2b3146'; ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.clip();
      const ph = P.moon.ph.phase, ill = P.moon.ph.ill; // jednoduché znázornenie fázy
      const wax = ph < 0.5, pp = wax ? ph : 1 - ph, rx = Math.abs(Math.cos(pp * 2 * Math.PI)) * r;
      ctx.translate(q[0], q[1]); if (!wax) ctx.scale(-1, 1);
      if (pp > 0.015) { ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, -Math.PI / 2, pp < 0.25); ctx.fillStyle = '#f1ecdc'; ctx.fill(); }
      ctx.restore();
      label(q[0], q[1] + r + 16, 'Mesiac', '#f1ecdc', 12.5, 700, 0); hits.push({ x: q[0], y: q[1], name: 'Mesiac', sub: Math.round(ill * 100) + ' % osvetlený', v: P.moon.v, bright: true });
    } }
    { const q = vis(P.sun.v); if (q && P.sun.alt > -1) { ctx.beginPath(); ctx.arc(q[0], q[1], 10 * V.k + 5, 0, 7); ctx.fillStyle = '#ffd27a'; ctx.fill(); label(q[0], q[1] + 10 * V.k + 22, 'Slnko', '#ffd27a', 12.5, 700, 0); } }
    flush(); st.hits = hits; return hits;
  }

  // ---------------- mapa celej oblohy (pohľad hore, sever hore, východ vľavo) ----------------
  const cv = $('#sky'), ctx = cv.getContext('2d');
  function drawDial() {
    const box = cv.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1), W = box.width, H = box.height;
    if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const R = Math.min(W, H) / 2 - 24, cx = W / 2, cy = H / 2, rot = st.rot * RAD;
    const P = pos(), dark = Math.max(0, Math.min(1, (-P.sun.alt - 2) / 14)); // farba oblohy podľa Slnka
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    const c1 = `rgb(${Math.round(12 + 50 * (1 - dark))},${Math.round(16 + 70 * (1 - dark))},${Math.round(34 + 110 * (1 - dark))})`;
    g.addColorStop(0, c1); g.addColorStop(1, `rgb(${Math.round(20 + 60 * (1 - dark))},${Math.round(26 + 70 * (1 - dark))},${Math.round(48 + 100 * (1 - dark))})`);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    const V = {
      W, H, R, dial: true, k: Math.max(0.7, R / 200),
      cam: v => v, depth: c => c[2] + 0.015,
      xy: c => { const alt = Math.asin(Math.max(-1, Math.min(1, c[2] / Math.hypot(c[0], c[1], c[2])))), az = Math.atan2(c[0], c[1]) - rot, r = R * Math.tan((Math.PI / 2 - alt) / 2); return [cx - r * Math.sin(az), cy - r * Math.cos(az)]; },
    };
    // kružnice výšky 30° a 60°
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.setLineDash([3, 5]);
    [30, 60].forEach(h => { ctx.beginPath(); ctx.arc(cx, cy, R * Math.tan((90 - h) * RAD / 2), 0, 7); ctx.stroke(); }); ctx.setLineDash([]);
    render(ctx, V, P);
    if (hor()) { // kopce po okraji
      ctx.beginPath();
      for (let az = 0; az <= 360; az += 1) { const [x, y] = V.xy(fromAltAz(Math.max(0, hillAt(az)), az)); az ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.arc(cx, cy, R + 2, 0, 7); ctx.fillStyle = '#1c2a24'; ctx.fill('evenodd');
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.strokeStyle = '#3a4560'; ctx.lineWidth = 1.5; ctx.stroke();
    [['S', 0], ['V', 90], ['J', 180], ['Z', 270]].forEach(([l, az]) => {
      const a = az * RAD - rot, x = cx - (R + 13) * Math.sin(a), y = cy - (R + 13) * Math.cos(a);
      ctx.font = '700 14px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = az === 0 ? '#ff8f80' : '#c9cfdc'; ctx.fillText(l, x, y); ctx.textBaseline = 'alphabetic';
    });
  }
  // otáčanie mapy prstom, ťuknutie = názov objektu
  (() => {
    let drag = null;
    cv.addEventListener('pointerdown', e => { const b = cv.getBoundingClientRect(); drag = { a: Math.atan2(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2), rot: st.rot, x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (!drag) return; const b = cv.getBoundingClientRect();
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
      if (!drag.moved) return;
      const a = Math.atan2(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
      st.rot = drag.rot - (a - drag.a) * DEG; requestAnimationFrame(drawDial);
    });
    cv.addEventListener('pointerup', e => { if (drag && !drag.moved) { const b = cv.getBoundingClientRect(); tip(e.clientX - b.left, e.clientY - b.top, $('#tip'), cv); } drag = null; });
  })();
  function tip(x, y, el, host) {
    let best = null, bd = 30;
    st.hits.forEach(h => { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } });
    if (!best) { el.hidden = true; return; }
    const alt = altOf(best.v), az = azOf(best.v);
    el.innerHTML = `<b>${esc(best.name)}</b>${best.sub ? `<small>${esc(best.sub)}</small>` : ''}<small>${alt > 0 ? `${dirName(az)} ${Math.round(az)}°, výška ${Math.round(alt)}°${hidden(best.v) ? ' · za kopcom' : ''}` : 'pod obzorom'}</small>`;
    el.hidden = false;
    const hb = host.getBoundingClientRect(), w = el.offsetWidth;
    el.style.left = Math.max(6, Math.min(hb.width - w - 6, best.x - w / 2)) + 'px'; el.style.top = Math.max(6, best.y - el.offsetHeight - 14) + 'px';
    clearTimeout(el._t); el._t = setTimeout(() => el.hidden = true, 4000);
  }

  // ---------------- dnešná noc: tma, Mesiac, planéty, jadro Mliečnej cesty ----------------
  function nightInfo() {
    const { lat, lon } = st.loc, a = st.t0, b = st.t0 + 864e5;
    const sx = Astro.crossings('sun', a, b, lat, lon, -18), darkA = (sx.find(x => !x.rise) || {}).t, darkB = (sx.find(x => x.rise) || {}).t;
    const sx6 = Astro.crossings('sun', a, b, lat, lon, -0.833), set = (sx6.find(x => !x.rise) || {}).t, rise = (sx6.find(x => x.rise) || {}).t;
    const mx = Astro.crossings('moon', a, b, lat, lon, -0.833), ph = Astro.moonPhase(a + 432e5);
    const sφ = Math.sin(lat * RAD), cφ = Math.cos(lat * RAD);
    // okno viditeľnosti: objekt > 8° nad obzorom a Slnko < sunLim
    const windowOf = (vecAt, sunLim = -12, minAlt = 8, from = a, to = b) => {
      let s = null, e = null, best = null;
      for (let t = from; t <= to; t += 6e5) {
        const sun = Astro.sun(t, lat, lon).alt, v = vecAt(t), alt = altOf(v);
        if (sun < sunLim && alt > minAlt && alt > hillAt(azOf(v))) { if (s == null) s = t; e = t; if (!best || alt > best.alt) best = { t, alt, az: azOf(v) }; }
      }
      return s == null ? null : { s, e, best };
    };
    const planets = PLANETS.map(P => {
      const at = t => { const q = planetRaDec(P.id, t); return enu(q.ra, q.dec, sφ, cφ, lst(t, lon)); };
      const q = planetRaDec(P.id, a + 432e5);
      return { ...P, w: windowOf(at), mag: planetMag(P.id, q) };
    });
    const coreAt = t => enu(CORE[0], CORE[1], sφ, cφ, lst(t, lon));
    const core = windowOf(coreAt, -15, 8);
    let next = null;
    if (!core) for (let k = 1; k <= 240 && !next; k++) { // najbližšia noc, keď je jadro vidieť
      const w = windowOf(coreAt, -15, 8, a + k * 864e5, a + (k + 1) * 864e5);
      if (w && w.e - w.s >= 18e5) next = w;
    }
    return { darkA, darkB, set, rise, mrise: (mx.find(x => x.rise) || {}).t, mset: (mx.find(x => !x.rise) || {}).t, hm: hor() && Horizon.riseSet(hor(), 'moon', a, b, lat, lon, (mx.find(x => x.rise) || {}).t, (mx.find(x => !x.rise) || {}).t), ph, planets, core, next };
  }
  function drawInfo() {
    const N = nightInfo();
    const phaseName = (p, ill) => p < 0.03 || p > 0.97 ? 'nov' : Math.abs(p - 0.5) < 0.03 ? 'spln' : p < 0.5 ? (ill < 0.45 ? 'dorastajúci kosák' : ill < 0.55 ? 'prvá štvrť' : 'dorastá') : (ill < 0.45 ? 'ubúdajúci kosák' : ill < 0.55 ? 'posledná štvrť' : 'ubúda');
    const row = (icon, name, sub, val) => `<div class="row"><span class="dot">${icon}</span><span class="lab">${name}${sub ? `<small>${sub}</small>` : ''}</span><b class="tnum">${val}</b></div>`;
    const mh = (ev, flat, rise) => !N.hm || !flat ? '' : !ev ? '⛰ za kopcom, nevidno' : Math.abs(ev.t - flat) < 12e4 ? '' : `⛰ ${rise ? (ev.t > flat ? 'spoza kopca' : 'z výšky už') : (ev.t < flat ? 'za kopec' : 'z výšky ešte do')} ${fmt(ev.t)}`;
    const moonGood = N.ph.ill < 0.25;
    const vis = N.planets.filter(p => p.w).sort((x, y) => x.mag - y.mag), hid = N.planets.filter(p => !p.w);
    $('#info').innerHTML = `
      <div class="card sunsum">
        <h3>Noc ${fmtD(st.t0)} → ${fmtD(st.t0 + 864e5)}</h3>
        <div class="rows">
          ${row('🌙', 'Úplná tma', 'Slnko 18° pod obzorom', N.darkA && N.darkB ? `${fmt(N.darkA)} – ${fmt(N.darkB)}` : 'nenastane')}
          ${row(moonGood ? '🌑' : '🌕', 'Mesiac', `${phaseName(N.ph.phase, N.ph.ill)} · ${moonGood ? 'tmavá obloha' : 'presvetľuje oblohu'}`, `${Math.round(N.ph.ill * 100)} %`)}
          ${row('↑', 'Východ Mesiaca', mh(N.hm && N.hm.rise, N.mrise, true), fmt(N.mrise))}
          ${row('↓', 'Západ Mesiaca', mh(N.hm && N.hm.set, N.mset, false), fmt(N.mset))}
        </div>
      </div>
      <div class="card sunsum">
        <h3>Jadro Mliečnej cesty</h3>
        <div class="rows">${N.core
          ? row('✦', 'Viditeľné', `najvyššie ${fmt(N.core.best.t)} · ${dirName(N.core.best.az)}, ${Math.round(N.core.best.alt)}° nad obzorom`, `${fmt(N.core.s)} – ${fmt(N.core.e)}`)
          : row('✦', 'Túto noc ho nevidno', N.next ? `najbližšie od ${fmtD(N.next.s)}, ${fmt(N.next.s)} – ${fmt(N.next.e)} nízko na ${dirName(N.next.best.az)}` : 'z tohto miesta nevychádza dosť vysoko', '–')}</div>
        <p class="hint">Najlepšia sezóna na Slovensku: apríl – september, bez Mesiaca a ďaleko od miest.</p>
      </div>
      <div class="card sunsum">
        <h3>Planéty túto noc</h3>
        <div class="rows">${vis.map(p => row(`<i style="background:${p.col}"></i>`, p.name, `najvyššie ${fmt(p.w.best.t)} na ${dirName(p.w.best.az)}, ${Math.round(p.w.best.alt)}° · jas ${p.mag.toFixed(1)} mag`, `${fmt(p.w.s)} – ${fmt(p.w.e)}`)).join('') || '<p class="hint">Žiadna planéta nebude v tme dosť vysoko.</p>'}
        ${hid.length ? `<p class="hint">Nevidno: ${hid.map(p => p.name).join(', ')} (blízko Slnka, pod obzorom alebo za kopcom).</p>` : ''}</div>
      </div>`;
  }

  // ---------------- čas a dátum ----------------
  function setNight(date, keepTime) {
    st.t0 = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime(); // noc od poludnia do poludnia
    $('#date').value = isoDay(new Date(st.t0));
    if (!keepTime) { const now = Date.now(); st.min = now >= st.t0 && now < st.t0 + 864e5 ? Math.floor((now - st.t0) / 6e4) : 600; }
    $('#time').value = st.min; $('#artime').value = st.min;
    refresh();
  }
  function drawTime() {
    const t = tNow(), so = Astro.sun(t, st.loc.lat, st.loc.lon).alt;
    $('#tlabel').textContent = fmt(t) + (new Date(t).getDate() !== new Date(st.t0).getDate() ? ' (' + fmtD(t) + ')' : '');
    $('#tsun').textContent = so > -0.8 ? 'deň' : so > -6 ? 'súmrak' : so > -12 ? 'nautický súmrak' : so > -18 ? 'astronomický súmrak' : 'úplná tma';
  }
  function refresh() { st.pos = null; drawDial(); drawTime(); drawInfo(); if (ar.on) drawAR(); }
  function setMin(m) { st.min = m; $('#time').value = m; $('#artime').value = m; st.pos = null; drawDial(); drawTime(); if (ar.on) drawAR(); }

  // ---------------- mierenie mobilom (kamera alebo tmavé pozadie) ----------------
  const ar = { on: false, stream: null, a: null, b: 90, g: 0, k: 0, kx: 0, ky: 1, kn: 0, raf: 0, cam: false, off: 0, fov: 67 };
  try { const c = JSON.parse(localStorage.getItem('zore-cam')); if (c && c.fov) ar.fov = +c.fov; } catch (e) { }
  const EVT = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  function matrix(a, b, g) {
    const cA = Math.cos(a * RAD), sA = Math.sin(a * RAD), cB = Math.cos(b * RAD), sB = Math.sin(b * RAD), cG = Math.cos(g * RAD), sG = Math.sin(g * RAD);
    return [cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG, cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB, -cB * sG, sB, cB * cG];
  }
  function onOrient(e) { // gyroskop + pomalé dolaďovanie severu z kompasu (rovnako ako kamera pri Slnku)
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const wch = e.webkitCompassHeading;
    if (wch != null && !isNaN(wch)) {
      const m = matrix(e.alpha, e.beta, e.gamma), flat = Math.abs(m[8]) > 0.8;
      const az = (flat ? Math.atan2(m[1], m[4]) : Math.atan2(-m[2], -m[5])) * DEG, k = wch - az, g = ar.kn < 20 ? 0.3 : 0.03; ar.kn++;
      ar.kx = ar.kx * (1 - g) + Math.sin(k * RAD) * g; ar.ky = ar.ky * (1 - g) + Math.cos(k * RAD) * g; ar.k = Math.atan2(ar.kx, ar.ky) * DEG;
    } else if (e.absolute || e.type === 'deviceorientationabsolute') ar.k = 0; else return;
    ar.a = e.alpha - ar.k - Astro.declination(st.loc.lat, st.loc.lon) - ar.off; ar.b = e.beta; ar.g = e.gamma;
    if (!ar.raf) ar.raf = requestAnimationFrame(() => { ar.raf = 0; drawAR(); });
  }
  const arc = $('#arc'), actx = arc.getContext('2d');
  function arView() {
    const W = window.innerWidth, H = window.innerHeight, m = matrix(ar.a, ar.b, ar.g), v = $('#arv');
    const vw = (ar.cam && v.videoWidth) || 1080, vh = (ar.cam && v.videoHeight) || 1920, s = Math.max(W / vw, H / vh);
    const f = Math.max(vw, vh) * s / 2 / Math.tan(ar.fov / 2 * RAD), so = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * RAD;
    return {
      W, H, k: Math.max(0.8, f / 650), m, ground: true,
      cam: w => { let dx = m[0] * w[0] + m[3] * w[1] + m[6] * w[2], dy = m[1] * w[0] + m[4] * w[1] + m[7] * w[2]; const dz = m[2] * w[0] + m[5] * w[1] + m[8] * w[2]; return [dx * Math.cos(so) + dy * Math.sin(so), -dx * Math.sin(so) + dy * Math.cos(so), dz]; },
      depth: c => -c[2] - 0.05,
      xy: c => [W / 2 + c[0] / -c[2] * f, H / 2 - c[1] / -c[2] * f],
    };
  }
  function drawAR() {
    const W = window.innerWidth, H = window.innerHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (arc.width !== Math.round(W * dpr) || arc.height !== Math.round(H * dpr)) { arc.width = Math.round(W * dpr); arc.height = Math.round(H * dpr); }
    actx.setTransform(dpr, 0, 0, dpr, 0, 0); actx.clearRect(0, 0, W, H);
    if (!ar.cam) { actx.fillStyle = '#05070d'; actx.fillRect(0, 0, W, H); }
    if (ar.a == null) { $('#arinfo').textContent = 'Čakám na kompas… pohnite mobilom.'; return; }
    const V = arView(), P = pos();
    // obzor a svetové strany
    const hz = []; for (let az = 0; az <= 360; az += 3) hz.push(fromAltAz(0, az));
    actx.strokeStyle = 'rgba(255,255,255,.55)'; actx.setLineDash([6, 6]); actx.lineWidth = 1.2; actx.beginPath();
    for (let i = 1; i < hz.length; i++) { const a = V.cam(hz[i - 1]), b = V.cam(hz[i]); if (V.depth(a) > 0 && V.depth(b) > 0) { const p = V.xy(a), q = V.xy(b); actx.moveTo(p[0], p[1]); actx.lineTo(q[0], q[1]); } }
    actx.stroke(); actx.setLineDash([]);
    render(actx, V, P);
    if (hor()) { // hrebeň kopcov; bez kamery aj plocha pod ním
      const top = [], low = []; for (let az = 0; az <= 360; az += 0.5) { const h = hillAt(az); top.push(V.cam(fromAltAz(h, az))); low.push(V.cam(fromAltAz(Math.min(h, 0) - 6, az))); }
      if (!ar.cam) { actx.fillStyle = 'rgba(20,32,26,.92)'; actx.beginPath();
        for (let i = 1; i < top.length; i++) { const q = [top[i - 1], top[i], low[i], low[i - 1]]; if (q.every(c => V.depth(c) > 0)) { q.forEach((c, k) => { const [x, y] = V.xy(c); k ? actx.lineTo(x, y) : actx.moveTo(x, y); }); actx.closePath(); } }
        actx.fill(); }
      actx.strokeStyle = '#9be0ae'; actx.lineWidth = 2; actx.lineJoin = 'round'; actx.beginPath();
      for (let i = 1; i < top.length; i++) if (V.depth(top[i - 1]) > 0 && V.depth(top[i]) > 0) { const p = V.xy(top[i - 1]), q = V.xy(top[i]); actx.moveTo(p[0], p[1]); actx.lineTo(q[0], q[1]); }
      actx.stroke();
    }
    for (let az = 0; az < 360; az += 45) {
      const c = V.cam(fromAltAz(0, az)); if (V.depth(c) <= 0) continue; const [x, y] = V.xy(c);
      actx.font = `${az % 90 ? 600 : 800} ${az % 90 ? 13 : 17}px system-ui,sans-serif`; actx.textAlign = 'center'; actx.fillStyle = az === 0 ? '#ff9b8e' : '#fff';
      actx.lineJoin = 'round'; actx.lineWidth = 3; actx.strokeStyle = 'rgba(0,0,0,.7)'; actx.strokeText(dirName(az), x, y + 24); actx.fillText(dirName(az), x, y + 24);
    }
    // zameriavač v strede
    actx.strokeStyle = 'rgba(143,220,170,.9)'; actx.lineWidth = 1.5; actx.beginPath();
    actx.moveTo(W / 2 - 16, H / 2); actx.lineTo(W / 2 - 5, H / 2); actx.moveTo(W / 2 + 5, H / 2); actx.lineTo(W / 2 + 16, H / 2);
    actx.moveTo(W / 2, H / 2 - 16); actx.lineTo(W / 2, H / 2 - 5); actx.moveTo(W / 2, H / 2 + 5); actx.lineTo(W / 2, H / 2 + 16); actx.stroke();
    const m = V.m, fwd = [-m[2], -m[5], -m[8]];
    $('#arinfo').textContent = `${dirName(azOf(fwd))} ${Math.round(azOf(fwd))}° · ${altOf(fwd) >= 0 ? '+' : ''}${Math.round(altOf(fwd))}° · ${fmt(tNow())}`;
  }
  // zarovnanie: namierte na Mesiac, planétu alebo jasnú hviezdu a ťuknite
  function align() {
    if (ar.a == null) return;
    const V = arView(), m = V.m, fwd = [-m[2], -m[5], -m[8]], P = pos();
    const cands = [{ name: 'Mesiac', v: P.moon.v }, ...P.planets.filter(p => p.mag < 1.5).map(p => ({ name: p.name, v: p.v })), ...P.names.filter(n => n.m < 1.6).map(n => ({ name: n.name, v: n.v }))];
    if (P.sun.alt > 0) cands.push({ name: 'Slnko', v: P.sun.v });
    let best = null, bd = 25;
    cands.forEach(c => { if (altOf(c.v) < 0 || hidden(c.v)) return; const d = Math.acos(Math.max(-1, Math.min(1, c.v[0] * fwd[0] + c.v[1] * fwd[1] + c.v[2] * fwd[2]))) * DEG; if (d < bd) { bd = d; best = c; } });
    const msg = $('#armsg');
    if (!best) { msg.textContent = 'V strede nevidím nič jasné. Namierte zameriavač na Mesiac, planétu alebo jasnú hviezdu.'; }
    else {
      let d = ((azOf(best.v) - azOf(fwd) + 540) % 360) - 180; // o koľko je objekt vedľa stredu
      const old = ar.off; ar.off = Math.round((ar.off + d) * 10) / 10; ar.a -= ar.off - old; // namierený objekt sa presunie do stredu
      Astro.headOff.set(ar.off);
      msg.textContent = `Zarovnané podľa: ${best.name} (${d > 0 ? '+' : ''}${Math.round(d)}°)`; drawAR();
    }
    msg.hidden = false; clearTimeout(msg._t); msg._t = setTimeout(() => msg.hidden = true, 3500);
  }
  async function openAR() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { alert('Bez prístupu ku kompasu a náklonu mobil nevie, kam mierite.'); return; }
      }
    } catch (e) { }
    $('#ar').hidden = false; document.body.classList.add('camopen');
    ar.on = true; ar.off = Astro.headOff.get(); ar.a = null; ar.kn = 0; ar.kx = 0; ar.ky = 1; ar.k = 0;
    window.addEventListener(EVT, onOrient); drawAR();
    setTimeout(() => { if (ar.on && ar.a == null) $('#arinfo').textContent = 'Toto zariadenie neposiela kompas – mierenie funguje len na mobile.'; }, 2500);
  }
  async function toggleCam() {
    if (ar.cam) { if (ar.stream) ar.stream.getTracks().forEach(t => t.stop()); ar.stream = null; ar.cam = false; $('#arv').hidden = true; $('#arcam').textContent = '📷 Kamera'; drawAR(); return; }
    try {
      ar.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const v = $('#arv'); v.srcObject = ar.stream; v.hidden = false; await v.play().catch(() => { });
      ar.cam = true; $('#arcam').textContent = '🌑 Bez kamery'; drawAR();
    } catch (e) { alert('Kameru sa nepodarilo zapnúť (' + e.name + ').'); }
  }
  function closeAR() {
    ar.on = false; window.removeEventListener(EVT, onOrient);
    if (ar.stream) ar.stream.getTracks().forEach(t => t.stop()); ar.stream = null; ar.cam = false; $('#arv').hidden = true; $('#arcam').textContent = '📷 Kamera';
    $('#ar').hidden = true; document.body.classList.remove('camopen'); drawDial();
  }
  arc.addEventListener('click', e => tip(e.clientX, e.clientY, $('#artip'), arc));

  // ---------------- ovládanie ----------------
  $('#aropen').addEventListener('click', openAR);
  $('#arclose').addEventListener('click', closeAR);
  $('#arcam').addEventListener('click', toggleCam);
  $('#aralign').addEventListener('click', align);
  $('#arreset').addEventListener('click', () => { if (ar.a != null) ar.a += ar.off; ar.off = 0; Astro.headOff.set(0); const msg = $('#armsg'); msg.textContent = 'Zarovnanie zrušené.'; msg.hidden = false; setTimeout(() => msg.hidden = true, 2000); drawAR(); });
  $('#time').addEventListener('input', e => setMin(+e.target.value));
  $('#artime').addEventListener('input', e => setMin(+e.target.value));
  $('#date').addEventListener('change', e => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) setNight(new Date(y, m - 1, d), true); });
  const shift = k => { const d = new Date(st.t0); setNight(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k), true); };
  $('#dprev').addEventListener('click', () => shift(-1));
  $('#dnext').addEventListener('click', () => shift(1));
  $('#dtoday').addEventListener('click', () => { const n = new Date(); setNight(n.getHours() < 12 ? new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1) : n, false); });
  document.querySelectorAll('[data-show]').forEach(b => {
    const k = b.dataset.show; b.setAttribute('aria-pressed', show[k]);
    b.addEventListener('click', () => { show[k] = !show[k]; b.setAttribute('aria-pressed', show[k]); saveShow(); drawDial(); if (ar.on) drawAR(); });
  });
  const red = $('#redov'), setRed = on => { red.hidden = !on; $('#redbtn').setAttribute('aria-pressed', on); try { localStorage.setItem('zore-red', on ? 1 : 0); } catch (e) { } };
  $('#redbtn').addEventListener('click', () => setRed(red.hidden));
  $('#arred').addEventListener('click', () => setRed(red.hidden));
  setRed(localStorage.getItem('zore-red') === '1');
  $('#sgeo').addEventListener('click', () => locate(false));
  new ResizeObserver(() => drawDial()).observe(cv);
  window.addEventListener('resize', () => { if (ar.on) drawAR(); });
  // živý čas: každú minútu posunúť, ak sa ukazuje „teraz“
  setInterval(() => { const now = Date.now(); if (Math.abs(now - tNow()) < 9e4 && now < st.t0 + 864e5) setMin(Math.floor((now - st.t0) / 6e4)); }, 30000);

  showPlace();
  { const n = new Date(); setNight(n.getHours() < 12 ? new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1) : n, false); }
  locate(true);
})();
