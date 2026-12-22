// ZORE – skutočný obzor: výška kopcov okolo miesta v každom smere
// Výšky terénu: Terrain Tiles na AWS (Mapzen; zdroje SRTM, EU-DEM/Copernicus a ďalšie), výška v metroch zakódovaná vo farbe PNG
'use strict';
const Horizon = (() => {
  const RAD = Math.PI / 180, N = 720, RE = 6371000, BEND = 0.87; // pol stupňa na dielik; BEND = zakrivenie Zeme zmenšené o ohyb svetla
  const URL_T = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  // [priblíženie, od m, do m, krok m] – blízko podrobne, ďaleko hrubšie
  const RINGS = [[12, 120, 3200, 25], [10, 3200, 26000, 90], [8, 26000, 90000, 300]];

  // PNG 8-bit RGB(A) → pole výšok 256×256 (bez plátna, aby hodnoty neskreslil prehliadač)
  async function decode(buf) {
    const b = new Uint8Array(buf), dv = new DataView(buf), idat = [];
    let p = 8, w = 0, h = 0, ch = 3;
    while (p < b.length) {
      const len = dv.getUint32(p), type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
      if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); ch = { 2: 3, 6: 4 }[b[p + 17]]; if (b[p + 16] !== 8 || !ch || b[p + 20]) throw new Error('neznámy formát výšok'); }
      if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
      p += len + 12;
    }
    const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    const st = w * ch, out = new Float32Array(w * h); let prev = new Uint8Array(st);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (st + 1)], row = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1));
      for (let i = 0; i < st; i++) {
        const a = i >= ch ? row[i - ch] : 0, u = prev[i], c = i >= ch ? prev[i - ch] : 0;
        let v = 0;
        if (f === 1) v = a; else if (f === 2) v = u; else if (f === 3) v = (a + u) >> 1;
        else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); v = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
        row[i] = row[i] + v;
      }
      for (let x = 0; x < w; x++) out[y * w + x] = row[x * ch] * 256 + row[x * ch + 1] + row[x * ch + 2] / 256 - 32768;
      prev = row;
    }
    return out;
  }
  const world = (lat, lon, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * RAD); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
  const dest = (lat, lon, az, m) => { const d = m / RE, b = az * RAD, p = lat * RAD, p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b)); return [p2 / RAD, lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2)) / RAD]; };

  async function build(loc) {
    const tiles = new Map(), { lat, lon } = loc;
    const jobs = [];
    for (const [z, , far] of RINGS) {
      const [cx, cy] = world(lat, lon, z), r = far / (156543.03 * Math.cos(lat * RAD) / 2 ** z) * 1.03, n = 2 ** z;
      for (let x = Math.floor((cx - r) / 256); x <= Math.floor((cx + r) / 256); x++) for (let y = Math.floor((cy - r) / 256); y <= Math.floor((cy + r) / 256); y++) {
        if (y < 0 || y >= n) continue;
        // roh štvorca mimo kruhu netreba sťahovať
        const nx = Math.max(x * 256, Math.min(cx, x * 256 + 256)), ny = Math.max(y * 256, Math.min(cy, y * 256 + 256));
        if (Math.hypot(nx - cx, ny - cy) > r) continue;
        jobs.push({ z, x, y, n });
      }
    }
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 40000);
    try {
      await Promise.all(jobs.map(async j => {
        const r = await fetch(URL_T(j.z, ((j.x % j.n) + j.n) % j.n, j.y), { signal: ctl.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        tiles.set(`${j.z}/${j.x}/${j.y}`, await decode(await r.arrayBuffer()));
      }));
    } finally { clearTimeout(to); }
    const px = (z, x, y) => { const t = tiles.get(`${z}/${x >> 8}/${y >> 8}`); return t ? t[(y & 255) * 256 + (x & 255)] : null; };
    const elev = (z, la, lo) => { // plynulý prechod medzi štyrmi susednými bodmi
      let [x, y] = world(la, lo, z); x -= 0.5; y -= 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, a = px(z, x0, y0), b = px(z, x0 + 1, y0), c = px(z, x0, y0 + 1), d = px(z, x0 + 1, y0 + 1);
      if (a == null || b == null || c == null || d == null) return a ?? b ?? c ?? d;
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
    const ground = elev(12, lat, lon);
    // vrchol býva v modeli o kúsok nižší – ak známu výšku miesta máme, berieme vyššiu z nich
    const eye = Math.max(ground, loc.elev > -500 && Math.abs(loc.elev - ground) < 120 ? loc.elev : ground) + 1.7;
    const h = [], km = [];
    for (let i = 0; i < N; i++) {
      let best = -9, bd = 0;
      for (const [z, near, far, step] of RINGS) for (let d = near; d < far; d += step) {
        const [la, lo] = dest(lat, lon, i * 360 / N, d), e = elev(z, la, lo); if (e == null) continue;
        const a = (Math.max(0, e) - eye - d * d * BEND / (2 * RE)) / d;
        if (a > best) { best = a; bd = d; }
      }
      h.push(Math.round(Math.atan(best) / RAD * 100) / 100); km.push(Math.round(bd / 100) / 10);
    }
    return { h, km, eye: Math.round(eye) };
  }

  // ---------- uložené obzory (posledných 12 miest, funguje aj bez signálu) ----------
  const key = l => l.lat.toFixed(3) + ',' + l.lon.toFixed(3), busy = new Map();
  const readAll = () => { try { return JSON.parse(localStorage.getItem('zore-hor')) || {}; } catch (e) { return {}; } };
  const saved = l => readAll()[key(l)] || null;
  function get(loc) {
    const k = key(loc), old = saved(loc);
    if (old) return Promise.resolve(old);
    if (!busy.has(k)) busy.set(k, build(loc).then(H => {
      const all = readAll(); all[k] = { ...H, ts: Date.now() };
      const keep = Object.keys(all).sort((a, b) => all[b].ts - all[a].ts).slice(0, 12);
      try { localStorage.setItem('zore-hor', JSON.stringify(Object.fromEntries(keep.map(x => [x, all[x]])))); } catch (e) { }
      return H;
    }).finally(() => busy.delete(k)));
    return busy.get(k);
  }

  // ---------- použitie ----------
  const at = (H, az) => { const x = ((az % 360) + 360) % 360 * N / 360, i = Math.floor(x), u = x - i; return H.h[i % N] * (1 - u) + H.h[(i + 1) % N] * u; };
  const kmAt = (H, az) => H.km[Math.round(((az % 360) + 360) % 360 * N / 360) % N];
  // ohyb svetla v ovzduší zdvíha telesá pri obzore asi o pol stupňa (Sæmundsson)
  const refr = alt => alt < -2 ? 0 : 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * RAD) / 60;
  // o koľko stupňov vyčnieva horný okraj Slnka či Mesiaca nad terén
  const over = (H, p) => p.alt + refr(p.alt) + 0.267 - at(H, p.az);
  // úseky v [a,b], keď je teleso vidno nad kopcami: [{s, e, open, close}], open/close = trvá cez okraj dňa
  function visible(H, body, a, b, lat, lon) {
    const f = t => over(H, Astro[body](t, lat, lon)), cross = (lo, hi) => { const s = f(lo) > 0; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (f(m) > 0 === s) lo = m; else hi = m; } return hi; };
    const out = []; let cur = f(a) > 0 ? { s: a, open: true } : null, pt = a;
    for (let t = a + 6e4; t <= b; t += 6e4) {
      const up = f(t) > 0;
      if (up && !cur) cur = { s: cross(pt, t) };
      else if (!up && cur) { cur.e = cross(pt, t); out.push(cur); cur = null; }
      pt = t;
    }
    if (cur) out.push({ ...cur, e: b, close: true });
    return out;
  }
  // skutočný východ a západ; rise/set = časy pre rovný obzor, od ktorých hľadáme
  function riseSet(H, body, a, b, lat, lon, rise, set) {
    const list = visible(H, body, a, b, lat, lon), PAD = 45 * 6e4;
    const info = t => { const p = Astro[body](t, lat, lon); return { t, az: p.az, alt: at(H, p.az), km: kmAt(H, p.az) }; };
    const r = rise && list.find(v => !v.open && v.s >= rise - PAD && (!set || set < rise || v.s < set + PAD));
    const s = set && [...list].reverse().find(v => !v.close && v.e <= set + PAD && (!rise || rise > set || v.e > rise - PAD));
    return { rise: r ? info(r.s) : null, set: s ? info(s.e) : null, list };
  }
  // ---------- výhľad na jeden cieľ (plánovač) ----------
  const mem = new Map(); // dlaždice držané v pamäti stránky
  function tile(z, x, y) {
    const k = `${z}/${x}/${y}`;
    if (!mem.has(k)) mem.set(k, fetch(URL_T(z, x, y)).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(decode).catch(e => { mem.delete(k); throw e; }));
    return mem.get(k);
  }
  async function elevAt(lat, lon, z = 12) {
    let [x, y] = world(lat, lon, z); x -= 0.5; y -= 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, g = async (i, j) => (await tile(z, i >> 8, j >> 8))[(j & 255) * 256 + (i & 255)];
    const [a, b, c, d] = await Promise.all([g(x0, y0), g(x0 + 1, y0), g(x0, y0 + 1), g(x0 + 1, y0 + 1)]);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  const best = (ground, elev) => elev > -500 && Math.abs(elev - ground) < 120 ? Math.max(ground, elev) : ground;
  // smer, vzdialenosť a zdanlivá výška cieľa z miesta fotenia; front = najvyšší kopec pred cieľom
  async function sight(from, to, build = 0) {
    const p1 = from.lat * RAD, p2 = to.lat * RAD, dl = (to.lon - from.lon) * RAD;
    const az = (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD + 360) % 360;
    const dist = 2 * RE * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2));
    const eye = best(await elevAt(from.lat, from.lon), from.elev) + 1.7, foot = best(await elevAt(to.lat, to.lon), to.elev);
    const ang = (e, d) => Math.atan((e - eye - d * d * BEND / (2 * RE)) / d) / RAD, alt = ang(foot + build, dist);
    const z = dist < 15000 ? 12 : 10, end = dist - Math.max(150, dist * 0.03), n = Math.min(400, Math.max(10, Math.round(end / 40)));
    const pts = []; for (let i = 0; i <= n; i++) { const d = 120 + (end - 120) * i / n; if (d > 0 && d < end + 1) pts.push(d); }
    const es = await Promise.all(pts.map(d => { const [la, lo] = dest(from.lat, from.lon, az, d); return elevAt(la, lo, z); }));
    let front = -9, frontKm = 0; es.forEach((e, i) => { const a = ang(e, pts[i]); if (a > front) { front = a; frontKm = pts[i] / 1000; } });
    return { az, dist, eye, foot, alt, base: ang(foot, dist), front, frontKm };
  }
  // načítanie pre stránku: hneď uložený obzor, inak stiahnuť; prvé miesto chvíľu počká, či ho nenahradí GPS
  function loader(onReady) {
    let timer = null, first = true, cur = null;
    return loc => {
      const k = key(loc); if (cur && cur.k === k) return cur;
      clearTimeout(timer); const me = cur = { k, H: saved(loc), state: 'busy' };
      if (me.H) me.state = 'ok';
      else timer = setTimeout(() => get(loc).then(H => { me.H = H; me.state = 'ok'; }, () => { me.state = 'fail'; }).then(() => {
        if (cur === me) { if (me.state === 'fail') setTimeout(() => { if (cur === me) cur = null; }, 60000); onReady(); }
      }), first ? 4000 : 0);
      first = false; return me;
    };
  }
  return { sight, refr, get, saved, loader, riseSet, at, kmAt, over, visible, N };
})();
