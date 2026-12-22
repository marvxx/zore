// ZORE – denník „vyšlo / nevyšlo“ (všetko ostáva len v tomto zariadení)
'use strict';
const Diary = (() => {
  // LOG: posledná predpoveď spred každej udalosti; DEN: čo človek plánuje alebo už ohodnotil
  const LOG = 'zore-log', DEN = 'zore-den', DAY = 864e5;
  const KIND = { r: 'Farebný východ', f: 'Ranná hmla', m: 'More hmly', s: 'Farebný západ', n: 'Nočná obloha', p: 'Polárna žiara' };
  const RES = [[2, 'Vyšlo'], [1, 'Tak napoly'], [0, 'Nevyšlo']];
  const MODELS = [['icon', 'ICON', 'Nemecko'], ['ecmwf', 'ECMWF', 'Európa'], ['gfs', 'GFS', 'USA'], ['mf', 'ARPEGE', 'Francúzsko'], ['uk', 'UKMO', 'Británia']];
  const NEED = 10; // od koľkých zápisov má zmysel porovnávať modely
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = k => { try { const o = JSON.parse(localStorage.getItem(k)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  const write = (k, o) => { try { localStorage.setItem(k, JSON.stringify(o)); return true; } catch (e) { return false; } };
  const all = () => read(DEN);
  const get = id => all()[id] || null;

  // ---------- udalosť z predpovede → záznam ----------
  // noc, ktorá práve beží po polnoci (o, q), patrí k včerajšiemu dátumu
  function where(F, day, e) {
    const late = e.key === 'o' || e.key === 'q', i = F.days.findIndex(d => d.date === day.date);
    const date = late && i > 0 ? F.days[i - 1].date : day.date, k = e.key === 'o' ? 'n' : e.key === 'q' ? 'p' : e.key;
    return { late, date, k, id: `${F.loc.lat.toFixed(3)},${F.loc.lon.toFixed(3)}|${date}|${k}` };
  }
  const idOf = (F, day, e) => where(F, day, e).id;
  const startOf = e => e.at || (e.fig && e.fig.pts ? e.fig.pts[0].t : 0);
  const started = e => e.key === 'o' || e.key === 'q' || startOf(e) <= Date.now();
  function make(F, day, e, ts) {
    const w = where(F, day, e), h = 36e5, a = startOf(e);
    const show = e.window ? e.window[0] : e.best || a;
    const end = e.window ? e.window[1] : e.best ? e.best + h : a + (e.kind === 'color' ? h / 2 : h);
    const o = { id: w.id, k: w.k, d: w.date, a, w: show, z: end, tz: F.tz, n: F.loc.name, la: F.loc.lat, lo: F.loc.lon, s: null, ts };
    if (w.late || a <= ts) return o; // predpoveď až po začiatku udalosti sa do porovnania neráta
    o.s = e.score; const m = F.ens && F.ens[day.date + e.key]; if (m) o.m = { ...m };
    return o;
  }
  // po každom načítaní zapíše predpoveď udalostí, ktoré ešte nezačali; final = modely už prišli alebo zlyhali
  function snap(F, A, final) {
    const log = read(LOG), den = all(), now = Date.now(); let touched = false;
    for (const day of A.days) for (const e of day.ev) {
      if (e.score == null || started(e)) continue;
      const o = make(F, day, e, now);
      if (final || !log[o.id]) log[o.id] = o;
      const x = den[o.id];
      if (x && x.r == null && (final || x.s == null)) { den[o.id] = { ...o, note: x.note || '' }; touched = true; }
    }
    for (const id in log) if (!(log[id].z > now - 7 * DAY)) delete log[id];
    write(LOG, log); if (touched) write(DEN, den);
  }

  // ---------- zmeny ----------
  function put(base, change) {
    const den = all(), log = read(LOG);
    den[base.id] = { ...(den[base.id] || log[base.id] || base), ...change };
    return write(DEN, den);
  }
  const rate = (base, r) => put(base, { r, rt: Date.now() });
  function drop(id) { const den = all(); delete den[id]; return write(DEN, den); }
  function hide(id) { const log = read(LOG); delete log[id]; drop(id); write(LOG, log); } // „nebol som tam“
  const sorted = o => Object.values(o).sort((a, b) => b.w - a.w);
  const done = () => sorted(all()).filter(x => x.r != null);
  const waiting = () => sorted(all()).filter(x => x.r == null && x.z <= Date.now());
  const planned = () => sorted(all()).filter(x => x.r == null && x.z > Date.now()).reverse();
  const recent = () => { const den = all(); return sorted(read(LOG)).filter(x => !den[x.id] && x.z <= Date.now()); };

  // ---------- vyhodnotenie ----------
  const MARK = [0, 50, 100];
  function stats(list = done()) {
    const bands = [[65, 101, 'Výborné', '65 % a viac'], [40, 65, 'Slušné', '40–64 %'], [0, 40, 'Slabé', 'do 39 %']].map(([lo, hi, name, sub]) => {
      const x = list.filter(e => e.s != null && e.s >= lo && e.s < hi);
      return { name, sub, n: x.length, c: RES.map(([r]) => x.filter(e => e.r === r).length) };
    });
    // férovo: len zápisy, pri ktorých poznáme všetkých päť modelov
    const full = list.filter(e => e.s != null && e.m && MODELS.every(([k]) => e.m[k] != null));
    const miss = f => Math.sqrt(full.reduce((a, e) => a + (f(e) - MARK[e.r]) ** 2, 0) / full.length);
    const mid = e => MODELS.map(([k]) => e.m[k]).sort((a, b) => a - b)[2];
    const rank = full.length < NEED ? null : [
      { name: 'ZORE', from: 'naše skóre', own: 1, v: miss(e => e.s) },
      { name: 'Stred', from: 'z piatich', own: 1, v: miss(mid) },
      ...MODELS.map(([k, name, from]) => ({ name, from, v: miss(e => e.m[k]) }))].sort((a, b) => a.v - b.v);
    return { n: list.length, c: RES.map(([r]) => list.filter(e => e.r === r).length), bands, full: full.length, rank };
  }

  // ---------- záloha ----------
  const dump = () => JSON.stringify({ app: 'zore', v: 1, den: all() });
  const pct = x => typeof x === 'number' && x >= 0 && x <= 100 ? x : null;
  function restore(text) {
    const j = JSON.parse(text); if (!j || j.app !== 'zore' || !j.den || typeof j.den !== 'object') throw new Error('toto nie je záloha denníka ZORE');
    const den = all(); let n = 0;
    for (const x of Object.values(j.den)) {
      if (!x || typeof x.id !== 'string' || !KIND[x.k] || ![x.d, x.a, x.w, x.z, x.la, x.lo].every(Number.isFinite)) continue;
      try { new Intl.DateTimeFormat('sk', { timeZone: x.tz }); } catch (e) { continue; }
      const o = { id: x.id, k: x.k, d: x.d, a: x.a, w: x.w, z: x.z, tz: x.tz, n: String(x.n || ''), la: x.la, lo: x.lo, s: pct(x.s), ts: +x.ts || 0, note: String(x.note || '') };
      if ([0, 1, 2].includes(x.r)) { o.r = x.r; o.rt = +x.rt || 0; }
      if (x.m && typeof x.m === 'object') { o.m = {}; for (const [k] of MODELS) if (pct(x.m[k]) != null) o.m[k] = x.m[k]; }
      const old = den[o.id];
      if (old && !(o.r != null && (old.r == null || o.rt > (old.rt || 0)))) continue; // novšie hodnotenie vyhráva
      den[o.id] = o; n++;
    }
    if (!write(DEN, den)) throw new Error('v zariadení nie je miesto');
    return n;
  }

  // ---------- spoločné kúsky rozhrania ----------
  const fmt = (ms, tz, o) => new Intl.DateTimeFormat('sk-SK', { timeZone: tz, ...o }).format(ms);
  const when = x => `${fmt(x.d, x.tz, { weekday: 'short', day: 'numeric', month: 'numeric' })}${new Date(x.d).getFullYear() !== new Date().getFullYear() ? ' ' + fmt(x.d + DAY / 2, x.tz, { year: 'numeric' }) : ''} · ${fmt(x.w, x.tz, { hour: 'numeric', minute: '2-digit' })}`;
  const buttons = (id, r) => `<div class="rate" role="group" aria-label="Ako to dopadlo">${RES.map(([v, t]) => `<button type="button" class="r${v}" data-rate="${v}" data-did="${esc(id)}" aria-pressed="${r === v}">${t}</button>`).join('')}</div>`;
  const said = x => x.s == null ? 'Predpoveď spred udalosti nemáme' : x.a > Date.now() ? `ZORE zatiaľ hlási ${x.s} %` : `ZORE pred udalosťou hlásila ${x.s} %`;

  return { KIND, RES, MODELS, NEED, esc, all, get, idOf, started, make, snap, put, rate, drop, hide, done, waiting, planned, recent, stats, dump, restore, when, buttons, said };
})();
if (typeof module !== 'undefined') module.exports = Diary;
