// ZORE – načítanie predpovede a výpočet skóre fotografických podmienok
'use strict';
const Model = (() => {
  const API = 'https://api.open-meteo.com/v1/forecast';
  const LEVELS = [1000, 950, 925, 900, 850, 800, 700, 600];
  const PATH_KM = [35, 110, 220];   // body smerom k slnku
  const PATH_W = [0.3, 0.4, 0.3];   // váha bodov pre priezor
  const NP = PATH_KM.length;
  const HOURLY = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m',
    'dew_point_2m', 'wind_speed_10m', 'visibility', 'precipitation',
    ...LEVELS.flatMap(l => [`cloud_cover_${l}hPa`, `temperature_${l}hPa`, `geopotential_height_${l}hPa`])];
  const PATH_VARS = 'cloud_cover_low,cloud_cover_mid,cloud_cover_high';
  const EVENTS = [['r', 'Farebný východ'], ['f', 'Ranná hmla'], ['m', 'More hmly'], ['s', 'Farebný západ'], ['n', 'Nočná obloha'], ['p', 'Polárna žiara']];

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const z = v => v ?? 0;
  const mean = a => a.length ? a.reduce((s, x) => s + z(x), 0) / a.length : 0;
  const curve = (x, pts) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
      const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a);
    }
    return pts[pts.length - 1][1];
  };
  const DIRS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
  const dirName = az => DIRS[Math.round(az / 45) % 8];
  const pct = v => Math.round(v) + ' %';
  const num = (v, d = 1) => v.toFixed(d).replace('.', ',');

  async function getJSON(url) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 25000); // slabý signál: nečakať donekonečna
    try { return await getRaw(url, ctl.signal); }
    catch (e) { throw e.name === 'AbortError' ? new Error('slabý signál') : e instanceof TypeError ? new Error('bez pripojenia') : e; }
    finally { clearTimeout(to); }
  }
  async function getRaw(url, signal) {
    const r = await fetch(url, { signal });
    if (r.status === 429) throw new Error('priveľa dotazov naraz, skúste to o minútu');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j && j.error) throw new Error(j.reason || 'chyba API');
    return j;
  }

  // ---------- Kp index (NOAA SWPC), načíta sa raz ----------
  let kpData = null;
  const kpReady = getJSON('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then(d => {
    kpData = d.map(x => Array.isArray(x) ? { time_tag: x[0], kp: x[1] } : x)
      .map(x => ({ t: Date.parse(String(x.time_tag).replace(' ', 'T').replace(/Z?$/, 'Z')), kp: parseFloat(x.kp) }))
      .filter(x => !isNaN(x.t) && !isNaN(x.kp));
  }).catch(() => { kpData = null; });

  // ---------- Načítanie dát ----------
  const baseQuery = (tz) => `&timezone=${encodeURIComponent(tz)}&timeformat=unixtime&past_days=1&forecast_days=4`;

  function wrap(raw, loc) {
    const h = raw.hourly, t = h.time.map(s => s * 1000);
    const d = raw.daily;
    return {
      loc, tz: raw.timezone, h, t,
      days: d.time.map((s, i) => ({
        date: s * 1000,
        rise: d.sunrise[i] ? d.sunrise[i] * 1000 : null,
        set: d.sunset[i] ? d.sunset[i] * 1000 : null,
      })),
    };
  }
  function sunAzimuths(F) {
    const day = F.days[1], { lat, lon } = F.loc;
    const ok = day.rise && day.set && day.rise !== day.set;
    return {
      azR: ok ? Astro.sun(day.rise, lat, lon).az : 135,
      azS: ok ? Astro.sun(day.set, lat, lon).az : 225,
    };
  }
  const pathPoints = (loc, az) => PATH_KM.map(k => Astro.destination(loc.lat, loc.lon, az, k));

  // jedno miesto: hlavná predpoveď + body smerom k východu/západu slnka
  async function loadOne(loc) {
    const elev = loc.elev > -500 ? `&elevation=${loc.elev}` : '';
    const raw = await getJSON(`${API}?latitude=${loc.lat}&longitude=${loc.lon}${elev}&hourly=${HOURLY}&daily=sunrise,sunset&wind_speed_unit=ms${baseQuery('auto')}`);
    if (!(loc.elev > -500) && raw.elevation != null) loc = { ...loc, elev: Math.round(raw.elevation) };
    const F = wrap(raw, loc);
    Object.assign(F, sunAzimuths(F));
    const pts = [...pathPoints(loc, F.azR), ...pathPoints(loc, F.azS)];
    const p = await getJSON(`${API}?latitude=${pts.map(x => x[0])}&longitude=${pts.map(x => x[1])}&hourly=${PATH_VARS}${baseQuery(F.tz)}`);
    F.pathR = p.slice(0, NP).map(x => x.hourly); F.pathS = p.slice(NP).map(x => x.hourly);
    await kpReady;
    return F;
  }

  // viac miest naraz (mapa): dva hromadné dotazy
  async function loadMany(locs, tz) {
    const el = locs.map(l => l.elev).join(',');
    const raws = await getJSON(`${API}?latitude=${locs.map(l => l.lat)}&longitude=${locs.map(l => l.lon)}&elevation=${el}&hourly=${HOURLY}&daily=sunrise,sunset&wind_speed_unit=ms${baseQuery(tz)}`);
    const Fs = locs.map((loc, i) => { const F = wrap(raws[i], loc); Object.assign(F, sunAzimuths(F)); return F; });
    // body trasy k slnku zaokrúhlime na ~5 km a zlúčime – susedné miesta zdieľajú tie isté body (šetrí limit dotazov)
    const key = q => (Math.round(q[0] * 20) / 20).toFixed(2) + ',' + (Math.round(q[1] * 14) / 14).toFixed(3);
    const pts = Fs.map(F => [...pathPoints(F.loc, F.azR), ...pathPoints(F.loc, F.azS)].map(key));
    const uniq = [...new Set(pts.flat())], coords = uniq.map(k => k.split(',').map(Number));
    const chunks = []; // po dávkach, aby adresa dotazu nebola príliš dlhá
    for (let i = 0; i < coords.length; i += 150) chunks.push(coords.slice(i, i + 150));
    const res = (await Promise.all(chunks.map(c => getJSON(`${API}?latitude=${c.map(x => x[0])}&longitude=${c.map(x => x[1])}&hourly=${PATH_VARS}${baseQuery(tz)}`)
      .then(r => Array.isArray(r) ? r : [r])))).flat();
    const byKey = new Map(uniq.map((k, i) => [k, res[i].hourly]));
    Fs.forEach((F, i) => {
      F.pathR = pts[i].slice(0, NP).map(k => byKey.get(k));
      F.pathS = pts[i].slice(NP).map(k => byKey.get(k));
    });
    await kpReady;
    return Fs;
  }

  // ---------- Pomocné funkcie nad hodinovými dátami ----------
  const fIdx = (F, ms) => (ms - F.t[0]) / 36e5;
  function at(arr, fi) { // lineárna interpolácia medzi hodinami
    const a = Math.floor(fi), w = fi - a;
    if (a < 0) return arr[0]; if (a >= arr.length - 1) return arr[arr.length - 1];
    if (arr[a] == null || arr[a + 1] == null) return arr[a] ?? arr[a + 1];
    return arr[a] * (1 - w) + arr[a + 1] * w;
  }
  const span = (F, a, b) => { const r = []; for (let j = Math.max(0, a); j <= Math.min(b, F.t.length - 1); j++) r.push(j); return r; };
  const levelsAt = (F, j) => LEVELS.map(l => ({
    l, z: F.h[`geopotential_height_${l}hPa`][j], c: z(F.h[`cloud_cover_${l}hPa`][j]), t: F.h[`temperature_${l}hPa`][j],
  })).filter(o => o.z != null && o.t != null && o.z > 0);

  // ---------- Farebný východ / západ ----------
  function colorEvent(F, ms, path, az) {
    const fi = fIdx(F, ms), h = F.h;
    const Hc = z(at(h.cloud_cover_high, fi)), Mc = z(at(h.cloud_cover_mid, fi)), Lc = z(at(h.cloud_cover_low, fi));
    const P = Math.max(z(at(h.precipitation, fi)), z(h.precipitation[Math.round(fi)]));
    const canvas = Math.min(100, Hc + 0.7 * Mc);
    const fCanvas = curve(canvas, [[0, 0.08], [10, 0.3], [30, 0.85], [45, 1], [70, 1], [85, 0.62], [100, 0.28]]);
    const fLow = 1 - 0.9 * clamp((Lc - 25) / 65);
    const prof = path.map(q => [z(at(q.cloud_cover_low, fi)), z(at(q.cloud_cover_mid, fi)), z(at(q.cloud_cover_high, fi))]);
    const block = prof.reduce((s, c, j) => s + PATH_W[j] * Math.min(100, c[0] + 0.4 * c[1]), 0);
    const fGap = 1 - 0.95 * Math.pow(block / 100, 1.2);
    const fRain = P > 0.5 ? 0.4 : P > 0.1 ? 0.75 : 1;
    const score = Math.round(100 * (0.1 + 0.9 * fCanvas * fLow * fGap * fRain));

    const why = [], dir = `${dirName(az)}, ${Math.round(az)}°`;
    if (Lc > 75) why.push(['bad', `Nízka oblačnosť ${pct(Lc)} zakryje oblohu – čo je nad ňou, neuvidíte.`]);
    else if (canvas < 10) why.push(['', 'Takmer žiadne stredné ani vysoké mraky – čisté zlaté svetlo, ale obloha nezahorí.']);
    else if (fCanvas >= 0.85) why.push(['good', `Stredná a vysoká oblačnosť ${pct(canvas)} – ideálne „plátno“ pre farby.`]);
    else if (canvas > 85) why.push(['bad', `Súvislá oblačnosť hore ${pct(canvas)} – svetlo sa pod ňu ťažko dostane.`]);
    else why.push(['', `Oblačnosť hore ${pct(canvas)} – plátno len sčasti.`]);
    if (Lc <= 75) why.push(Lc > 40 ? ['bad', `Nízka oblačnosť priamo nad vami ${pct(Lc)} zakryje výhľad.`] : ['good', `Nízka oblačnosť nad vami len ${pct(Lc)}.`]);
    if (block < 25) why.push(['good', `Smerom k slnku (${dir}) je až po 220 km priezor – svetlo podsvieti mraky zospodu.`]);
    else if (block > 55) why.push(['bad', `Smerom k slnku (${dir}) svetlo blokujú mraky (${pct(block)}).`]);
    else why.push(['', `Smerom k slnku (${dir}) je obzor sčasti zakrytý (${pct(block)}).`]);
    if (P > 0.1) why.push(['bad', `Zrážky ${num(P)} mm/h.`]);
    return { score, why, kind: 'color', fig: { H: Hc, M: Mc, L: Lc, prof, az, score } };
  }

  // ---------- Ranná hmla (radiačná, stojíte v nej) ----------
  function fogEvent(F, ms) {
    const h = F.h, i = Math.round(fIdx(F, ms));
    const spread = Math.min(...span(F, i - 3, i).map(j => z(h.temperature_2m[j]) - z(h.dew_point_2m[j])));
    const wind = mean(span(F, i - 5, i).map(j => h.wind_speed_10m[j]));
    const night = mean(span(F, i - 8, i - 1).map(j => h.cloud_cover[j]));
    const vis = Math.min(...span(F, i - 2, i + 1).map(j => h.visibility[j] ?? 99999));
    const phys = clamp((3 - spread) / 2.5) * clamp((4.5 - wind) / 3.5) * (0.35 + 0.65 * clamp((85 - night) / 60));
    const model = vis < 1000 ? 1 : vis < 2500 ? 0.65 : vis < 5000 ? 0.3 : 0;
    const local = model * clamp((5 - spread) / 2.5);   // model hlási hmlu, ale vzduch tu musí byť vlhký
    const mix = (m) => Math.round(100 * Math.max(phys, 0.95 * m, 0.55 * phys + 0.45 * m));
    // hrebeň v súvislom mraku nie je ranná hmla: nad miestom musí byť čistejšie, inak vidno len sivo
    const E = F.loc.elev, up = levelsAt(F, clamp(i, 0, F.t.length - 1)).filter(o => o.z > E + 50 && o.z < E + 900);
    const thick = up.length ? clamp((mean(up.map(o => o.c)) - 40) / 40) * clamp((E - 400) / 200) : 0;
    const local100 = mix(local), inCloud = thick > 0.5 && local100 >= 40;
    const why = [
      [spread < 1.5 ? 'good' : spread > 3 ? 'bad' : '', `Rozdiel teploty a rosného bodu ${num(spread)} °C${spread < 1.5 ? ' – vzduch je takmer nasýtený' : ''}`],
      [wind < 2 ? 'good' : wind > 4 ? 'bad' : '', `Vietor ${num(wind)} m/s${wind < 2 ? ' – hmlu nerozfúka' : ''}`],
      [night < 40 ? 'good' : night > 80 ? 'bad' : '', `Nočná oblačnosť ${pct(night)}${night < 40 ? ' – zem sa vyžarovaním ochladí' : ''}`],
      spread > 5 && vis < 5000 ? ['', 'Model čaká hmlu v okolí, priamo tu je však vzduch na ňu príliš suchý.']
        : [vis < 1000 ? 'good' : '', `Modelová dohľadnosť ${vis >= 20000 ? 'nad 20 km' : num(vis / 1000) + ' km'}`],
    ];
    if (inCloud) why.unshift(['bad', `Miesto (${E} m) bude v súvislom mraku – nie je to prízemná hmla, uvidíte len sivo.`]);
    return { score: Math.round(local100 * (1 - 0.85 * thick)), inCloud, regional: mix(model), why, kind: 'fog', fig: { j: i } };
  }

  // ---------- More hmly (ste nad oblakmi) ----------
  function seaAt(F, j, E) {
    const lv = levelsAt(F, j);
    const below = lv.filter(o => o.z < E - 80 && o.z > 100), above = lv.filter(o => o.z > E + 150);
    if (!below.length) return null;
    const cb = Math.max(...below.map(o => o.c)), ca = above.length ? Math.max(...above.map(o => o.c)) : 0;
    let inv = -9;
    for (let k = 0; k + 1 < lv.length; k++) if (lv[k].z < E + 500) inv = Math.max(inv, lv[k + 1].t - lv[k].t);
    const fAbove = clamp((75 - ca) / 50), fInv = inv > 0.5 ? 1 : inv > -1 ? 0.65 : 0.35;
    return { v: clamp((cb - 25) / 50) * fAbove * fInv, fAbove, cb, ca, inv, j };
  }
  function seaEvent(F, ms, regionalFog) {
    const E = F.loc.elev, i = Math.round(fIdx(F, ms));
    const r = E >= 350 ? span(F, i - 1, i + 3).map(j => seaAt(F, j, E)).filter(Boolean) : [];
    if (!r.length) return { score: null, why: [['', 'Vyhliadka je príliš nízko, more hmly sa tu hodnotiť nedá. Skúste miesto nad 400 m.']], kind: 'sea', fig: null };
    const b = r.reduce((a, x) => x.v > a.v ? x : a);
    const v = Math.max(b.v, E > 400 ? regionalFog / 100 * 0.5 * b.fAbove : 0);
    const why = [
      [b.cb > 60 ? 'good' : b.cb < 30 ? 'bad' : '', `Oblačnosť pod vyhliadkou (${E} m) až ${pct(b.cb)}`],
      [b.ca < 30 ? 'good' : b.ca > 60 ? 'bad' : '', `Oblačnosť nad vyhliadkou ${pct(b.ca)}${b.ca < 30 ? ' – budete nad mrakmi' : ''}`],
      [b.inv > 0.5 ? 'good' : '', b.inv > 0.5 ? `Teplotná inverzia: vo výške o ${num(b.inv)} °C teplejšie – hmla zostane dole` : 'Bez výraznej inverzie'],
    ];
    return { score: Math.round(100 * v), why, kind: 'sea', fig: { j: b.j } };
  }

  // ---------- Nočná obloha ----------
  function nightEvent(F, k) {
    const { lat, lon } = F.loc, d0 = F.days[k].date, now = Date.now(); // noc od poludnia do poludnia, len hodiny, ktoré ešte neprešli
    const hrs = F.t.map((t, j) => ({ t, j })).filter(x => x.t >= d0 + 12 * 36e5 && x.t < d0 + 36 * 36e5 && x.t + 36e5 > now && Astro.sun(x.t, lat, lon).alt < -15);
    if (!hrs.length) return { score: null, kind: 'night' };
    const pts = hrs.map(x => {
      const c = z(F.h.cloud_cover[x.j]), mo = Astro.moon(x.t, lat, lon), ph = Astro.moonPhase(x.t);
      const moonLight = mo.alt > 0 ? ph.ill * clamp(mo.alt / 15 + 0.3) : 0;
      return { ...x, c, moonAlt: mo.alt, moonLight, v: clamp((80 - c) / 65) * (1 - 0.75 * moonLight) };
    });
    let best = null; // najlepšie trojhodinové okno
    for (let a = 0; a + Math.min(3, pts.length) <= pts.length; a++) {
      const w = pts.slice(a, a + 3), v = mean(w.map(x => x.v));
      if (!best || v > best.v) best = { v, a, n: w.length };
    }
    const win = pts.slice(best.a, best.a + best.n);
    const c = mean(win.map(x => x.c)), ill = Astro.moonPhase(win[0].t).ill, ml = Math.max(...win.map(x => x.moonLight));
    const why = [
      [c < 25 ? 'good' : c > 60 ? 'bad' : '', `Oblačnosť v najlepšom okne ${pct(c)}`],
      ml < 0.05 ? ['good', `Mesiac je v tom čase pod obzorom – tma pre Mliečnu dráhu.`]
        : [ill > 0.6 ? 'bad' : ill < 0.25 ? 'good' : '', `Mesiac svieti (osvetlený z ${pct(ill * 100)})${ill > 0.6 ? ' – presvieti Mliečnu dráhu' : ''}`],
      ['', 'Svetelné znečistenie miest zatiaľ nezohľadňujeme.'],
    ];
    return { score: Math.round(100 * best.v), why, kind: 'night', window: [win[0].t, win[win.length - 1].t + 36e5], fig: { pts, a: best.a, n: best.n } };
  }

  // ---------- Polárna žiara ----------
  function auroraEvent(F, k) {
    if (!kpData || !kpData.length) return { score: null, kind: 'aurora' };
    const { lat, lon } = F.loc, ml = Astro.magLat(lat, lon), need = (64.5 - ml) / 2.1;
    const d0 = F.days[k].date + 12 * 36e5;
    const kpAt = ms => { const b = kpData.find(x => ms >= x.t && ms < x.t + 108e5); return b ? b.kp : null; };
    const pts = F.t.map((t, j) => ({ t, j })).filter(x => x.t >= d0 && x.t < d0 + 864e5 && x.t + 36e5 > Date.now() && Astro.sun(x.t + 18e5, lat, lon).alt < -10)
      .map(x => {
        const kp = kpAt(x.t + 18e5); if (kp == null) return null;
        const c = z(F.h.cloud_cover[x.j]);
        const geo = clamp(0.5 + 0.3 * (kp - need)) * clamp(0.3 + 0.2 * kp), clear = clamp((90 - c) / 70);
        return { ...x, kp, c, geo, clear, v: geo * clear };
      }).filter(Boolean);
    if (!pts.length) return { score: null, kind: 'aurora' };
    const kpMax = Math.max(...pts.map(x => x.kp));
    if (need > 4.5 && kpMax < need - 1.5) return { score: null, kind: 'aurora' }; // na Slovensku len pri búrke
    const b = pts.reduce((a, x) => x.v > a.v ? x : a), ill = Astro.moonPhase(b.t).ill;
    const score = Math.round(100 * b.v * (1 - 0.15 * ill));
    const why = [
      [kpMax >= need ? 'good' : kpMax >= need - 1 ? '' : 'bad', `Tu treba aktivitu približne Kp ${num(Math.max(0, need))}, predpoveď je až Kp ${num(kpMax)}.`],
      [b.c < 30 ? 'good' : b.c > 70 ? 'bad' : '', `Oblačnosť v najlepšej hodine ${pct(b.c)}`],
      ['', ml >= 60 ? 'Ukazuje sa na severe aj nad hlavou.' : 'Bude len nízko nad severným obzorom – fotoaparát ju zachytí lepšie ako oko.'],
    ];
    return { score, why, kind: 'aurora', best: b.t, fig: { pts, best: b.j } };
  }

  // ---------- Zlatá a modrá hodina ----------
  function lightTimes(F, k) {
    const { lat, lon } = F.loc, d = F.days[k].date, noon = d + 12 * 36e5;
    const c = (a, b, h, dir) => Astro.sunCross(a, b, lat, lon, h, dir);
    return {
      blueAm: [c(d, noon, -6, 1), c(d, noon, -4, 1)],
      goldAm: [c(d, noon, -4, 1), c(d, noon, 6, 1)],
      goldPm: [c(noon, d + 864e5, 6, -1), c(noon, d + 864e5, -4, -1)],
      bluePm: [c(noon, d + 864e5, -4, -1), c(noon, d + 864e5, -6, -1)],
    };
  }

  // ---------- Všetky udalosti pre dni 1–3 (dnes, zajtra, pozajtra) ----------
  function analyse(F) {
    const now = Date.now(), labels = ['Dnes', 'Zajtra', 'Pozajtra'];
    // uložená predpoveď môže byť aj včerajšia: „Dnes“ hľadáme podľa dátumu, nie podľa poradia
    const today = F.days.reduce((a, d, i) => d.date <= now ? i : a, -1);
    if (today < 1 || now >= F.days[today].date + 25 * 36e5) throw new Error('uložená predpoveď je už príliš stará');
    const days = [today, today + 1, today + 2].filter(k => F.days[k]).map((k, di) => {
      const D = F.days[k], hasSun = D.rise && D.set && D.rise !== D.set;
      const rise = hasSun ? D.rise : D.date + 9 * 36e5, set = hasSun ? D.set : D.date + 15 * 36e5;
      const { lat, lon } = F.loc;
      const fog = fogEvent(F, rise);
      const ev = [
        hasSun && { key: 'r', at: rise, ...colorEvent(F, rise, F.pathR, Astro.sun(rise, lat, lon).az) },
        { key: 'f', at: rise, sub: 'ráno · stojíte v nej', ...fog },
        { key: 'm', at: rise, sub: 'ráno · mraky pod vami', ...seaEvent(F, rise, fog.regional) },
        hasSun && { key: 's', at: set, ...colorEvent(F, set, F.pathS, Astro.sun(set, lat, lon).az) },
        // po polnoci ešte beží noc, ktorá sa začala včera
        di === 0 && { key: 'o', ...nightEvent(F, k - 1) },
        di === 0 && { key: 'q', ...auroraEvent(F, k - 1) },
        { key: 'n', ...nightEvent(F, k) },
        { key: 'p', ...auroraEvent(F, k) },
      ].filter(Boolean).map(e => {
        e.id = di + e.key; e.name = e.key === 'o' ? 'Nočná obloha – práve teraz' : e.key === 'q' ? 'Polárna žiara – práve teraz' : EVENTS.find(x => x[0] === e.key)[1];
        if (e.at) e.past = e.at + 36e5 < now;
        else if (e.window) e.past = e.window[1] < now;
        return e;
      });
      return { label: labels[di], date: D.date, rise: hasSun ? D.rise : null, set: hasSun ? D.set : null, light: lightTimes(F, k), ev };
    });
    const live = days.flatMap(d => d.ev.filter(e => e.score != null && !e.past).map(e => ({ ...e, day: d.label })));
    const best = live.reduce((a, e) => !a || e.score > a.score ? e : a, null);
    return { days, best };
  }

  // ---------- Istota: to isté skóre z piatich nezávislých modelov ----------
  const MODELS = [['icon', 'ICON', 'Nemecko'], ['ecmwf', 'ECMWF', 'Európa'], ['gfs', 'GFS', 'USA'], ['mf', 'ARPEGE', 'Francúzsko'], ['uk', 'UKMO', 'Británia']];
  // ECMWF má prízemné údaje v jemnom variante, výškové hladiny len v 0,25°
  const SRC = { icon: ['icon_seamless'], ecmwf: ['ecmwf_ifs', 'ecmwf_ifs025'], gfs: ['gfs_seamless'], mf: ['meteofrance_seamless'], uk: ['ukmo_seamless'] };
  const ALL = Object.values(SRC).flat();
  const has = a => Array.isArray(a) && a.some(x => x != null);
  function pickModel(h, k, vars) {
    const o = {}; for (const v of vars) o[v] = SRC[k].map(m => h[`${v}_${m}`]).find(has) || h.time.map(() => null);
    return o;
  }
  async function loadModels(F) {
    const { loc } = F, q = `${baseQuery(F.tz)}&models=${ALL}`, pts = [...pathPoints(loc, F.azR), ...pathPoints(loc, F.azS)];
    const [raw, p] = await Promise.all([
      getJSON(`${API}?latitude=${loc.lat}&longitude=${loc.lon}&elevation=${loc.elev}&hourly=${HOURLY}&wind_speed_unit=ms${q}`),
      getJSON(`${API}?latitude=${pts.map(x => x[0])}&longitude=${pts.map(x => x[1])}&hourly=${PATH_VARS}${q}`)]);
    const out = {}; // dátum + udalosť → { model: skóre }
    for (const [k] of MODELS) {
      const h = pickModel(raw.hourly, k, HOURLY), path = p.map(x => pickModel(x.hourly, k, PATH_VARS.split(',')));
      if (!has(h.cloud_cover)) continue;
      LEVELS.forEach(l => { const c = h[`cloud_cover_${l}hPa`], g = h[`geopotential_height_${l}hPa`] = h[`geopotential_height_${l}hPa`].slice(); c.forEach((x, j) => { if (x == null) g[j] = null; }); });
      const M = { ...F, h, t: raw.hourly.time.map(s => s * 1000), pathR: path.slice(0, NP), pathS: path.slice(NP) };
      const full = (a, from, to) => { for (let j = Math.floor(fIdx(M, from)); j <= Math.ceil(fIdx(M, to)); j++) if (a[j] == null) return false; return true; };
      for (const d of analyse(M).days) for (const e of d.ev) {
        if (e.score == null || e.kind === 'aurora') continue;
        const w = e.window || [e.at, e.at];
        if (!full(h.cloud_cover, w[0], w[1] - (e.window ? 36e5 : 0))) continue; // model tak ďaleko nedovidí
        if (e.kind === 'color' && !(e.key === 'r' ? M.pathR : M.pathS).every(x => full(x.cloud_cover_low, e.at, e.at))) continue;
        if (e.kind === 'fog' && !full(h.visibility, e.at, e.at)) continue; // bez dohľadnosti by skóre nebolo porovnateľné
        // na vrchu treba vidieť aj vrstvu nad ním, inak model nespozná, že vrch je v mraku
        if (e.kind === 'fog' && loc.elev > 400 && !levelsAt(M, Math.round(fIdx(M, e.at))).some(o => o.z > loc.elev + 50 && o.z < loc.elev + 900)) continue;
        (out[d.date + e.key] ||= {})[k] = e.score;
      }
    }
    return out;
  }
  // koľko modelov vyjde do 20 bodov od nášho skóre
  function confidence(F, day, e) {
    const m = F.ens && F.ens[day.date + e.key]; if (!m || e.score == null) return null;
    const list = MODELS.filter(([k]) => m[k] != null).map(([k, name, from]) => ({ name, from, score: m[k], ok: Math.abs(m[k] - e.score) <= 20 }));
    if (list.length < 3) return null;
    const agree = list.filter(x => x.ok).length, share = agree / list.length, s = list.map(x => x.score).sort((a, b) => a - b);
    return { list, agree, n: list.length, level: share >= 0.8 ? 2 : share >= 0.6 ? 1 : 0, mid: s.length % 2 ? s[s.length >> 1] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2) };
  }

  return { loadModels, confidence, loadOne, loadMany, analyse, levelsAt, LEVELS, PATH_KM, EVENTS, dirName, kpReady, getJSON };
})();
