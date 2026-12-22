// ZORE – Plánovač záberu: kedy stojí Mesiac alebo Slnko presne za cieľom
'use strict';
const Plan = (() => {
  const RAD = Math.PI / 180, turn = d => ((d + 540) % 360) - 180;
  const pos = (body, t, lat, lon) => { const p = Astro[body](t, lat, lon); return { az: p.az, alt: p.alt + Horizon.refr(p.alt) }; };
  // všetky chvíle v [a,b], keď stred telesa prejde smerom az a je najviac 2° nad vrcholom cieľa (alt)
  function search(body, from, az, alt, a, b, behind = -9) {
    const { lat, lon } = from, out = [], step = 6e5; let pt = a, pd = turn(pos(body, a, lat, lon).az - az);
    for (let t = a + step; t <= b; t += step) {
      const p = pos(body, t, lat, lon), d = turn(p.az - az);
      if (pd < 0 && d >= 0 && d - pd < 90 && p.alt > alt - 4 && p.alt < alt + 7) {
        let lo = pt, hi = t; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (turn(pos(body, m, lat, lon).az - az) < 0) lo = m; else hi = m; }
        const q = pos(body, hi, lat, lon), over = q.alt - alt;
        if (over >= -0.3 && over <= 2 && q.alt + 0.2 > behind) {
          const ill = body === 'moon' ? Astro.moonPhase(hi).ill : 1, sun = Astro.sun(hi, lat, lon).alt;
          if (body === 'sun' || (ill > 0.04 && !(sun > 3 && ill < 0.4))) { // tenký Mesiac cez deň nevidno
            const h = { t: hi, body, over, alt: q.alt, az, ill, sun, rise: pos(body, hi + 3e5, lat, lon).alt > q.alt };
            h.score = (over <= 0.4 ? 2 : over <= 1 ? 1 : 0) + (body === 'sun' ? 2 : (sun > -10 && sun < 2 ? 2 : sun > -14 && sun < 5 ? 1 : 0) + (ill > 0.85 ? 1 : 0));
            h.top = h.score >= 4; out.push(h);
          }
        }
      }
      pt = t; pd = d;
    }
    return out;
  }
  return { search, pos, turn };
})();

if (typeof document !== 'undefined') (() => {
  const $ = s => document.querySelector(s), RAD = Math.PI / 180;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DIRS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'], dirName = az => DIRS[Math.round(az / 22.5) % 16];
  const fmt = ms => new Date(Math.round(ms / 6e4) * 6e4).toLocaleTimeString('sk-SK', { hour: 'numeric', minute: '2-digit' });
  const fmtD = ms => new Date(ms).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
  const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
  const okLoc = l => l && l.name && isFinite(l.lat) && isFinite(l.lon);

  const st = { from: null, to: null, build: 0, field: 'to', body: { moon: true, sun: true }, only: false, sight: null, H: null, hits: [], open: null, z: 12, cx: 0, cy: 0, req: 0 };
  let favs = []; try { favs = JSON.parse(localStorage.getItem('zore-fav')) || []; } catch (e) { }
  try { const s = JSON.parse(localStorage.getItem('zore-plan')); if (s) { if (okLoc(s.from)) st.from = s.from; if (okLoc(s.to)) st.to = s.to; st.build = Math.max(0, Math.min(300, +s.build || 0)); } } catch (e) { }
  if (!st.from) { try { const s = JSON.parse(localStorage.getItem('zore-loc')); if (okLoc(s)) st.from = s; } catch (e) { } }
  if (!st.from) st.from = PLACES.find(p => p.name === 'Bohdanovce nad Trnavou');
  const save = () => { try { localStorage.setItem('zore-plan', JSON.stringify({ from: st.from, to: st.to, build: st.build })); } catch (e) { } };

  // ---------------- výber miest ----------------
  function drawFields() {
    [['from', 'Vyberte miesto'], ['to', 'Vyberte hrad, vrch, kostol…']].forEach(([k, empty]) => {
      const b = $(`[data-field=${k}]`), l = st[k]; b.setAttribute('aria-pressed', st.field === k); b.querySelector('b').textContent = l ? l.name : empty;
    });
    $('#pq').placeholder = st.field === 'to' ? 'Hľadať cieľ (hrad, vrch…)' : 'Hľadať, odkiaľ fotíte';
    $('#maphint').textContent = st.field === 'to' ? 'Ťuknite na cieľ 🎯' : 'Ťuknite, odkiaľ fotíte 📍';
  }
  function setLoc(k, l) {
    st[k] = { name: l.name, lat: l.lat, lon: l.lon, elev: l.elev > -500 ? l.elev : -9999 };
    if (k === 'to') { st.build = 0; $('#build').value = ''; } // výška patrí k predošlému cieľu
    if (k === 'from' && !st.to) st.field = 'to';
    save(); drawFields(); run();
  }
  const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let found = [], timer = 0, seq = 0;
  const local = v => [...PLACES, ...favs].filter(p => !v || plain(p.name).includes(plain(v))).map(p => ({ ...p, sub: p.elev + ' m · ' + (p.area || '') }));
  function hits(list, note, osm) {
    found = list; const h = $('#phits');
    h.innerHTML = list.map((x, i) => `<button type="button" data-i="${i}"><span>${esc(x.name)}</span><small>${esc(x.sub || '')}</small></button>`).join('') + (note ? `<p>${note}</p>` : '') +
      (osm ? '<button type="button" class="osm" data-osm><span>Hľadať hrady, vrchy a kostoly</span><small>OpenStreetMap</small></button>' : '');
    h.hidden = false;
  }
  const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const geo = async v => ((await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=5&language=sk&name=' + encodeURIComponent(v))).results || []).map(x => ({ name: x.name, lat: x.latitude, lon: x.longitude, elev: x.elevation ?? -9999, sub: x.admin1 || x.country || '' }));
  const osm = async v => (await getJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&extratags=1&accept-language=sk&q=' + encodeURIComponent(v))).map(x => {
    const parts = String(x.display_name).split(', '), e = parseFloat((x.extratags || {}).ele); return { name: x.name || parts[0], lat: +x.lat, lon: +x.lon, elev: isFinite(e) ? e : -9999, sub: parts.slice(1, 3).join(', ') };
  });
  const uniq = l => l.filter((x, i) => l.findIndex(y => Math.abs(y.lat - x.lat) < 5e-4 && Math.abs(y.lon - x.lon) < 5e-4) === i);
  async function osmNow() { // Nominatim len po potvrdení
    const v = $('#pq').value.trim(); if (v.length < 2) return; clearTimeout(timer); const my = ++seq; hits(local(v), 'Hľadám…');
    try { const r = await osm(v); if (my === seq) { const l = uniq([...local(v), ...r]); hits(l, l.length ? '' : 'Nič sme nenašli.'); } } catch (e) { if (my === seq) hits(local(v), 'Hľadanie sa nepodarilo, skúste znova.', true); }
  }
  $('#pq').addEventListener('input', () => {
    clearTimeout(timer); const v = $('#pq').value.trim(), my = ++seq; if (!v) { $('#phits').hidden = true; return; }
    hits(local(v), '', v.length > 1); if (v.length < 2) return;
    timer = setTimeout(async () => { try { const r = await geo(v); if (my === seq) hits(uniq([...local(v), ...r]), '', true); } catch (e) { } }, 500);
  });
  $('#pq').addEventListener('focus', () => { if (!$('#pq').value) hits(local('')); });
  $('#pq').addEventListener('keydown', e => { if (e.key === 'Enter') osmNow(); if (e.key === 'Escape') $('#phits').hidden = true; });
  $('#phits').addEventListener('click', e => {
    if (e.target.closest('[data-osm]')) { osmNow(); return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const l = found[+b.dataset.i]; ++seq; clearTimeout(timer); $('#phits').hidden = true; $('#pq').value = ''; $('#pq').blur(); setLoc(st.field, l); fit();
  });
  document.addEventListener('click', e => { if (e.isTrusted && !e.target.closest('.pfind')) $('#phits').hidden = true; });
  document.querySelectorAll('[data-field]').forEach(b => b.addEventListener('click', () => { st.field = b.dataset.field; drawFields(); }));
  $('#sgeo').addEventListener('click', () => {
    if (!navigator.geolocation) return; $('#pmeta').textContent = 'Zisťujem polohu…';
    navigator.geolocation.getCurrentPosition(p => { setLoc('from', { name: 'Moja poloha', lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }); fit(); $('#pmeta').textContent = `presnosť polohy asi ${Math.round(p.coords.accuracy || 0)} m`; },
      () => { $('#pmeta').textContent = 'Polohu sa nepodarilo zistiť.'; }, { enableHighAccuracy: true, timeout: 15000 });
  });
  $('#build').value = st.build || '';
  $('#build').addEventListener('change', () => { st.build = Math.max(0, Math.min(300, parseFloat($('#build').value.replace(',', '.')) || 0)); save(); run(); });

  // ---------------- mapa ----------------
  const T = 256, lx = (lon, z) => (lon + 180) / 360 * T * 2 ** z, ly = (lat, z) => { const s = Math.sin(lat * RAD); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T * 2 ** z; };
  const box = $('#pmap');
  function fit() {
    const W = box.clientWidth || 340, H = box.clientHeight || 340, a = st.from, b = st.to || st.from;
    st.z = 13; if (st.to) for (st.z = 15; st.z > 6; st.z--) if (Math.abs(lx(a.lon, st.z) - lx(b.lon, st.z)) < W * 0.7 && Math.abs(ly(a.lat, st.z) - ly(b.lat, st.z)) < H * 0.65) break;
    st.cx = (lx(a.lon, st.z) + lx(b.lon, st.z)) / 2; st.cy = (ly(a.lat, st.z) + ly(b.lat, st.z)) / 2; drawMap();
  }
  function drawMap() {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    const z = st.z, x0 = st.cx - W / 2, y0 = st.cy - H / 2, n = 2 ** z; let h = '';
    for (let x = Math.floor(x0 / T); x <= Math.floor((x0 + W) / T); x++) for (let y = Math.floor(y0 / T); y <= Math.floor((y0 + H) / T); y++)
      if (y >= 0 && y < n) h += `<img src="https://${'abc'[Math.abs(x + y) % 3]}.tile.opentopomap.org/${z}/${((x % n) + n) % n}/${y}.png" alt="" draggable="false" style="left:${x * T - x0}px;top:${y * T - y0}px">`;
    $('#ptiles').innerHTML = h;
    const P = l => [lx(l.lon, z) - x0, ly(l.lat, z) - y0], a = P(st.from); let o = '';
    if (st.to) { const b = P(st.to), dx = b[0] - a[0], dy = b[1] - a[1], k = 1 + 2000 / (Math.hypot(dx, dy) || 1);
      o += `<path d="M${b[0]} ${b[1]}L${a[0] + dx * k} ${a[1] + dy * k}" stroke="#ffb347" stroke-width="2.5" stroke-dasharray="6 6" fill="none"/><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="#0b0e16" stroke-width="6" opacity=".45"/><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="#ffb347" stroke-width="3"/>`;
      o += `<circle cx="${b[0]}" cy="${b[1]}" r="11" fill="#fff" stroke="#d6303f" stroke-width="4"/><circle cx="${b[0]}" cy="${b[1]}" r="4" fill="#d6303f"/>`; }
    o += `<circle cx="${a[0]}" cy="${a[1]}" r="9" fill="#2f7cf6" stroke="#fff" stroke-width="3"/>`;
    $('#psvg').setAttribute('viewBox', `0 0 ${W} ${H}`); $('#psvg').innerHTML = o;
  }
  let drag = null, raf = 0;
  box.addEventListener('pointerdown', e => { if (e.target.closest('button,a')) return; drag = { x: e.clientX, y: e.clientY, cx: st.cx, cy: st.cy, moved: false }; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 7) drag.moved = true; if (!drag.moved) return; st.cx = drag.cx - dx; st.cy = drag.cy - dy; if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawMap(); }); });
  box.addEventListener('pointercancel', () => { drag = null; });
  box.addEventListener('pointerup', e => {
    const d = drag; drag = null; if (!d || d.moved) return;
    const r = box.getBoundingClientRect(), n = T * 2 ** st.z, x = st.cx - box.clientWidth / 2 + e.clientX - r.left - box.clientLeft, y = st.cy - box.clientHeight / 2 + e.clientY - r.top - box.clientTop;
    setLoc(st.field, { name: st.field === 'to' ? 'Cieľ z mapy' : 'Bod z mapy', lat: +(Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) / RAD).toFixed(5), lon: +(x / n * 360 - 180).toFixed(5) }); drawMap();
  });
  const zoom = d => { const nz = Math.max(7, Math.min(16, st.z + d)), f = 2 ** (nz - st.z); st.cx *= f; st.cy *= f; st.z = nz; drawMap(); };
  $('#pin').addEventListener('click', () => zoom(1)); $('#pout').addEventListener('click', () => zoom(-1));
  new ResizeObserver(() => drawMap()).observe(box);

  // ---------------- výpočet ----------------
  async function run() {
    const my = ++st.req; st.sight = st.H = null; st.hits = []; st.open = null; drawMap();
    const out = $('#plan');
    if (!st.to) { out.innerHTML = '<p class="msg">Vyberte cieľ. Potom vypíšeme dni, keď za ním uvidíte Mesiac alebo Slnko.</p>'; return; }
    if (Astro.distanceKm(st.from.lat, st.from.lon, st.to.lat, st.to.lon) < 0.3) { out.innerHTML = '<p class="msg">Cieľ je príliš blízko. Vyberte miesto fotenia aspoň 300 m od neho.</p>'; return; }
    if (Astro.distanceKm(st.from.lat, st.from.lon, st.to.lat, st.to.lon) > 80) { out.innerHTML = '<p class="msg">Cieľ je ďalej ako 80 km, tak ďaleko ho na zábere neuvidíte. Vyberte bližšie miesto.</p>'; return; }
    out.innerHTML = '<p class="msg">Zisťujem výšky a výhľad…</p>';
    let S, H = null;
    try { S = await Horizon.sight(st.from, st.to, st.build); } catch (e) { if (my === st.req) { out.innerHTML = '<p class="msg">Výšky terénu sa nepodarilo načítať. Skontrolujte pripojenie.</p><button type="button" class="pill" id="retry">Skúsiť znova</button>'; $('#retry').onclick = run; } return; }
    if (my !== st.req) return; out.innerHTML = '<p class="msg">Počítam nasledujúcich 12 mesiacov…</p>';
    try { H = await Horizon.get({ ...st.from, elev: st.from.elev ?? -9999 }); } catch (e) { }
    if (my !== st.req) return;
    st.sight = S; st.H = H;
    S.behind = H && Horizon.kmAt(H, S.az) * 1000 > S.dist * 1.05 && Horizon.at(H, S.az) > S.alt + 0.05 ? Horizon.at(H, S.az) : null;
    const a = Date.now(), b = a + 365 * 864e5;
    st.hits = ['moon', 'sun'].flatMap(k => Plan.search(k, st.from, S.az, S.alt, a, b, S.behind ?? -9)).sort((x, y) => x.t - y.t);
    draw();
  }
  const rel = h => st.sight.behind != null ? (h.alt - st.sight.behind < 0.15 ? 'na hrane kopca za cieľom' : `${num(h.alt - st.sight.behind)}° nad kopcom za cieľom`) : h.over <= 0.3 ? 'presne za vrcholom' : h.over <= 0.8 ? 'tesne nad vrcholom' : `${num(h.over)}° nad vrcholom`;
  const light = h => h.sun > 6 ? 'cez deň' : h.sun > -0.8 ? 'nízke slnko' : h.sun > -6 ? 'súmrak, krajina ešte svetlá' : h.sun > -12 ? 'neskorý súmrak' : 'tma';
  function draw() {
    const S = st.sight; if (!S) return;
    const km = S.dist / 1000, size = S.dist * 0.0091, blocked = S.front > S.alt + 0.03;
    const list = st.hits.map((h, i) => ({ ...h, i })).filter(h => st.body[h.body] && (!st.only || h.top));
    const best = st.hits.filter(h => h.top && st.body[h.body]).length;
    $('#plan').innerHTML = `
      <div class="card sunsum">
        <h3>${esc(st.to.name)}</h3>
        <div class="rows">
          <div class="row"><span class="lab">Smer a vzdialenosť</span><b class="tnum">${dirName(S.az)} ${Math.round(S.az)}° · ${num(km)} km</b></div>
          <div class="row"><span class="lab">Vrchol cieľa nad obzorom<small>${Math.round(S.foot + st.build)} m n. m., vy ste v ${Math.round(S.eye)} m</small></span><b class="tnum">${num(S.alt)}°</b></div>
          <div class="row"><span class="lab">Mesiac bude na cieli veľký ako<small>keď sa posuniete o ${Math.max(1, Math.round(size / 2))} m do strany, posunie sa o polovicu svojej šírky</small></span><b class="tnum">${Math.round(size)} m</b></div>
        </div>
        ${blocked ? `<p class="warn">⚠︎ Cieľ odtiaľto pravdepodobne nevidno, zakrýva ho kopec vo vzdialenosti ${num(S.frontKm)} km. Skúste iné miesto.</p>` : ''}
        ${S.behind != null ? `<p class="warn">Za cieľom je vyšší kopec, preto ukazujeme len dni, keď je Mesiac či Slnko nad ním.</p>` : ''}
      </div>
      <h2 class="planh">Kedy fotiť <small>najbližších 12 mesiacov</small></h2>
      <div class="chips2" role="group" aria-label="Filter"><button type="button" data-b="moon" aria-pressed="${st.body.moon}">🌕 Mesiac</button><button type="button" data-b="sun" aria-pressed="${st.body.sun}">☀️ Slnko</button><button type="button" data-only aria-pressed="${st.only}">★ Len najlepšie (${best})</button></div>
      ${list.length ? `<div class="card planlist">${list.map(item).join('')}</div>` : `<p class="msg">${st.hits.length ? 'Pri tomto filtri nič nezostalo.' : noHits(S)}</p>`}`;
    const v = $('#shot'); if (v) v.innerHTML = shot(st.hits[st.open]);
  }
  const noHits = S => `Mesiac ani Slnko za cieľom odtiaľto do roka nízko neprejde (smer ${dirName(S.az)} ${Math.round(S.az)}°). ${S.az > 305 || S.az < 55 ? 'Tak ďaleko na severe nevychádzajú ani nezapadajú.' : S.az > 135 && S.az < 225 ? 'Na juhu sú už vysoko na oblohe.' : ''} Postavte sa tak, aby bol cieľ od vás na východ alebo na západ.`;
  function item(h) {
    const open = st.open === h.i, moon = h.body === 'moon';
    return `<div class="phit${open ? ' open' : ''}"><button type="button" data-hit="${h.i}" aria-expanded="${open}"><span class="pic">${moon ? '🌕' : '☀️'}</span><span class="lab"><b>${fmtD(h.t)}${h.top ? ' <i class="star" title="Najlepšie podmienky">★</i>' : ''}</b><small>${moon ? `Mesiac ${Math.round(h.ill * 100)} %, ` : 'Slnko '}${h.rise ? 'stúpa' : 'klesá'}, ${rel(h)}${moon ? ' · ' + light(h) : ''}</small></span><b class="tnum ptime">${fmt(h.t)}</b></button>
      ${open ? `<div id="shot"></div><p class="hint">Pohľad od vás smerom na cieľ, veľkosti sú v skutočnom pomere. Bodky ukazujú polohu každých 5 minút.${moon ? '' : ' <b>Pozor:</b> do slnka sa nepozerajte cez hľadáčik ani teleobjektív.'}</p>` : ''}</div>`;
  }
  // ---------------- náhľad záberu ----------------
  function shot(h) {
    const S = st.sight, W = 340, HH = 220, rid = a => st.H ? Horizon.at(st.H, a) : S.base;
    let hi = Math.max(h.alt + 0.45, S.alt + 0.6); if (S.behind != null) for (let d = -2; d <= 2; d += 0.25) hi = Math.max(hi, rid(S.az + d) + 0.3);
    const lo = Math.min(S.base, S.alt) - 0.55, k = Math.min(W / 5, HH / (hi - lo)), y0 = lo + HH / k, X = az => W / 2 + Plan.turn(az - S.az) * Math.cos(S.alt * RAD) * k, Y = alt => (y0 - alt) * k;
    const night = h.sun < -6, day = h.sun > 3, sky = night ? ['#0b1024', '#27305a'] : day && h.body === 'moon' ? ['#4d7fb8', '#a9c6df'] : ['#2b3a6b', '#e08a5f'];
    let o = `<defs><linearGradient id="ps" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs><rect width="${W}" height="${HH}" fill="url(#ps)"/>`;
    const col = h.body === 'moon' ? '#f6f0dc' : '#ffd76a';
    for (let m = -30; m <= 30; m += 5) { const p = Plan.pos(h.body, h.t + m * 6e4, st.from.lat, st.from.lon); if (m) o += `<circle cx="${X(p.az).toFixed(1)}" cy="${Y(p.alt).toFixed(1)}" r="2" fill="${col}" opacity=".7"/>`; if (m % 10 === 0 && m) o += `<text x="${(X(p.az) + 6).toFixed(1)}" y="${(Y(p.alt) + 12).toFixed(1)}" font-size="9" fill="#fff" opacity=".85">${fmt(h.t + m * 6e4)}</text>`; }
    const p = Plan.pos(h.body, h.t, st.from.lat, st.from.lon); o += `<circle cx="${X(p.az).toFixed(1)}" cy="${Y(p.alt).toFixed(1)}" r="${(0.26 * k).toFixed(1)}" fill="${col}"/>`;
    // hrebeň z výškového modelu + cieľ
    const half = W / 2 / k / Math.cos(S.alt * RAD) + 0.5; let ridge = ''; for (let d = -half; d <= half; d += 0.2) { const a = S.az + d; ridge += `L${X(a).toFixed(1)} ${Y(rid(a)).toFixed(1)}`; }
    o += `<path d="M-20 ${HH + 20}${ridge}L${W + 20} ${HH + 20}z" fill="${S.behind != null ? '#2b3a40' : '#10161a'}"/>`;
    const bt = Y(S.base), tp = Y(S.alt); if (S.behind != null) o += `<rect x="0" y="${(bt + 3).toFixed(1)}" width="${W}" height="${HH}" fill="#10161a"/>`;
    if (st.build) { const w = Math.max(3, Math.min(14, (bt - tp) * 0.5)); o += `<path d="M${W / 2 - w / 2} ${bt + 4}V${tp + w * 0.6}L${W / 2} ${tp}L${W / 2 + w / 2} ${tp + w * 0.6}V${bt + 4}z" fill="#10161a" stroke="#e8505f" stroke-width=".8"/>`; }
    else o += `<path d="M${W / 2 - 26} ${bt + 9}L${W / 2} ${tp}L${W / 2 + 26} ${bt + 9}z" fill="#10161a"/>`;
    o += `<path d="M${W / 2} ${Math.min(HH - 8, bt + 26)}v-14m-4 5l4-5 4 5" stroke="#e8505f" stroke-width="2" fill="none"/>`;
    return `<svg class="pshot" viewBox="0 0 ${W} ${HH}" role="img" aria-label="Náhľad záberu">${o}</svg>`;
  }
  $('#plan').addEventListener('click', e => {
    const b = e.target.closest('[data-b]'), h = e.target.closest('[data-hit]');
    if (b) { st.body[b.dataset.b] = !st.body[b.dataset.b]; draw(); } else if (e.target.closest('[data-only]')) { st.only = !st.only; draw(); }
    else if (h) { const y = h.getBoundingClientRect().top, i = +h.dataset.hit; st.open = st.open === i ? null : i; draw(); const n = $(`[data-hit="${i}"]`); if (n) window.scrollBy({ top: n.getBoundingClientRect().top - y, behavior: 'instant' }); }
  });

  drawFields(); fit(); run();
})();
