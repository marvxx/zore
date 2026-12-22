// ZORE – rozhranie
'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const scoreCol = s => s >= 65 ? 'var(--hi)' : s >= 40 ? 'var(--mid)' : 'var(--lo)';
  const scoreWord = s => s >= 65 ? 'výborné' : s >= 40 ? 'slušné' : 'slabé';
  const fmtT = (ms, tz) => ms == null ? '–' : new Intl.DateTimeFormat('sk-SK', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(ms);
  const fmtD = (ms, tz) => new Intl.DateTimeFormat('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: tz }).format(ms);
  const HELP = { color: 't-farby', fog: 't-hmla', sea: 't-more', night: 't-noc', aurora: 't-zara' };
  const CAPTION = {
    color: 'Vľavo stojíte vy, vpravo je slnko na obzore. Farby vzniknú, keď lúč (prerušovaná čiara) prejde popod mraky a zospodu nasvieti stredné a vysoké mraky nad vami. Nasvietené mraky sú lososové, ostatné sivé.',
    fog: 'Pruhy sú mraky v jednotlivých výškach – dlhší pruh, viac mrakov. Zelená čiara je výška miesta. Krivka vpravo je teplota: keď sa smerom hore stáča doprava, inverzia drží hmlu dole.',
    sea: 'Pruhy sú mraky v jednotlivých výškach – dlhší pruh, viac mrakov. Zelená čiara je výška vyhliadky. Krivka vpravo je teplota: keď sa smerom hore stáča doprava, inverzia drží hmlu dole.',
    night: 'Stĺpce sú oblačnosť v tmavých hodinách noci, svetlejšie orámované je najlepšie okno. Bodkovaná krivka je výška Mesiaca nad obzorom.',
    aurora: 'Zelené stĺpce zhora ukazujú silu aktivity pre toto miesto, sivé zdola oblačnosť. Orámovaná je najlepšia hodina.',
  };

  const st = { loc: null, F: null, A: null, day: 0, sel: null, want: null, map: null, mapDay: 0, mapEv: 's', rankAll: false, mapMode: 'sk', mapStarted: false };
  try { if (localStorage.getItem('zore-mapmode') === 'near') st.mapMode = 'near'; } catch (e) { }
  const NEAR_KM = 50;

  // ---------------- obľúbené miesta (len v tomto zariadení) ----------------
  let favs = [];
  try { favs = JSON.parse(localStorage.getItem('zore-fav')) || []; } catch (e) { favs = []; }
  const same = (a, b) => Math.abs(a.lat - b.lat) < 2e-3 && Math.abs(a.lon - b.lon) < 2e-3;
  const isPreset = l => PLACES.some(p => p.name === l.name || same(p, l));
  const isFav = l => favs.some(f => same(f, l));
  const allPlaces = () => [...PLACES, ...favs.filter(f => !isPreset(f))];
  function toggleFav() {
    const l = st.loc;
    if (isFav(l)) favs = favs.filter(f => !same(f, l));
    else {
      let name = l.name;
      if (name === 'Moja poloha') { name = (prompt('Ako nazveme toto miesto?', '') || '').trim(); if (!name) return; st.loc = { ...l, name }; }
      favs.push({ name, lat: l.lat, lon: l.lon, elev: Math.round(l.elev), area: l.area || 'moje miesto' });
      try { localStorage.setItem('zore-loc', JSON.stringify(st.loc)); } catch (e) { }
    }
    try { localStorage.setItem('zore-fav', JSON.stringify(favs)); } catch (e) { }
    render(false);
    if (st.mapStarted) loadMap();
  }

  // ---------------- načítanie miesta ----------------
  async function load(loc) {
    st.loc = loc;
    $('#app').innerHTML = `<p class="msg">Načítavam predpoveď pre ${esc(loc.name)}…</p>`;
    try { localStorage.setItem('zore-loc', JSON.stringify(loc)); } catch (e) { }
    loadCams(loc);
    // bez signálu (alebo keď sieť mešká) ukážeme poslednú uloženú predpoveď
    let done = false;
    const old = readSaved(loc), showOld = note => {
      try { apply({ ...old.F }, { ts: old.ts, note }); return true; } catch (e) { return false; }
    };
    const slow = old && setTimeout(() => { if (!done && st.req === req) showOld('načítavam novšiu…'); }, 3500);
    const req = st.req = {};
    try {
      const F = await Model.loadOne(loc); done = true;
      if (st.req !== req) return;
      saveF(F); apply(F, null); Diary.snap(F, st.A, false);
      try { localStorage.setItem('zore-loc', JSON.stringify(F.loc)); } catch (e) { }
      if (st.mapStarted) loadMap();
      Model.loadModels(F).then(ens => { // istota sa dopočíta na pozadí
        F.ens = ens; saveF(F); if (st.F === F) render(false);
      }).catch(() => { }).then(() => Diary.snap(F, Model.analyse(F), true)).catch(() => { });
    } catch (e) {
      done = true; if (st.req !== req) return;
      if (old && showOld(e.message)) return;
      $('#app').innerHTML = `<p class="msg">Predpoveď sa nepodarilo načítať (${esc(e.message)}). Skúste to znova o chvíľu.</p>`;
    } finally { clearTimeout(slow); }
  }
  // posledných 8 miest ostáva uložených v zariadení
  const fkey = l => l.lat.toFixed(3) + ',' + l.lon.toFixed(3);
  const readAll = () => { try { return JSON.parse(localStorage.getItem('zore-fc')) || {}; } catch (e) { return {}; } };
  const readSaved = l => readAll()[fkey(l)] || null;
  function saveF(F) {
    const all = readAll(); all[fkey(F.loc)] = { ts: Date.now(), F };
    let keys = Object.keys(all).sort((a, b) => all[b].ts - all[a].ts);
    for (let n = Math.min(8, keys.length); n > 0; n--) { // keď je málo miesta, uložíme menej
      try { localStorage.setItem('zore-fc', JSON.stringify(Object.fromEntries(keys.slice(0, n).map(k => [k, all[k]])))); return; } catch (e) { }
    }
  }
  function apply(F, stale) {
      const A = Model.analyse(F);
      st.F = F; st.loc = F.loc; st.A = A; st.stale = stale;
      const live = d => d.ev.filter(e => e.score != null && !e.past);
      let pick = st.want && st.A.days.flatMap(live).find(e => e.id === st.want);
      if (!pick) pick = st.A.best || st.A.days.flatMap(live)[0];
      st.want = null;
      st.day = pick ? +pick.id[0] : 0; st.sel = pick ? pick.id : null;
      render(true);
  }

  // ---------------- hlavný pohľad ----------------
  function render(anim) {
    const { F, A, loc } = st, tz = F.tz, day = A.days[st.day];
    const list = day.ev.filter(e => e.score != null).sort((a, b) => a.past - b.past);
    const area = loc.area ? ` · ${esc(loc.area)}` : '';
    const best = A.best && A.best.score >= 40
      ? `Najlepšia šanca: <b>${esc(A.best.day.toLowerCase())} ${esc(A.best.name.toLowerCase())} ${A.best.score} %</b>`
      : 'Najbližšie tri dni tu na výnimočné podmienky nevyzerá.';
    const bc = A.best && A.best.score >= 40 && Model.confidence(F, A.days[+A.best.id[0]], A.best);
    $('#app').innerHTML = `
      <div class="place"><h1>${esc(loc.name)}</h1><div class="meta tnum">${Math.round(loc.elev)} m n. m.${area}
        ${isPreset(loc) ? '' : `<button type="button" class="fav" data-fav aria-pressed="${isFav(loc)}">${isFav(loc) ? '★ V mape · odobrať' : '☆ Pridať do mapy'}</button>`}</div>${st.stale ? `<p class="stale">Uložená predpoveď z ${fmtD(st.stale.ts, tz)} ${fmtT(st.stale.ts, tz)} · ${esc(st.stale.note)}</p>` : ''}<p class="best">${best}${bc ? ` · istota ${SURE[bc.level]}` : ''}</p></div>
      ${asks()}
      <div class="days">${A.days.map((d, i) => {
        const top = d.ev.filter(e => e.score != null && !e.past).reduce((a, e) => !a || e.score > a.score ? e : a, null);
        return `<button type="button" data-day="${i}" aria-pressed="${i === st.day}"><b>${d.label}</b><small>${fmtD(d.date, tz)}</small><i style="color:${top ? scoreCol(top.score) : 'var(--mute)'}">${top ? 'až ' + top.score + ' %' : '–'}</i></button>`;
      }).join('')}</div>
      <div class="evs">${list.map((e, k) => eventCard(e, k, tz, anim)).join('') || '<p class="msg">Pre tento deň nemáme čo ukázať.</p>'}</div>`;
    const svg = $('#fig');
    if (svg) {
      const e = list.find(x => x.id === st.sel);
      if (st.ro) st.ro.disconnect();
      st.ro = new ResizeObserver(() => drawFig(svg, e)); st.ro.observe(svg);
    }
  }

  const SURE = ['nízka', 'stredná', 'vysoká'];
  const conf = e => e.past ? null : Model.confidence(st.F, st.A.days[+e.id[0]], e);
  function models(e, c) {
    const d = c.mid - e.score;
    const say = c.level === 2 ? 'Modely sa zhodujú, na toto číslo sa dá spoľahnúť viac.'
      : d <= -15 ? `Väčšina modelov je opatrnejšia, v strede okolo ${c.mid} %.`
      : d >= 15 ? `Väčšina modelov je optimistickejšia, v strede okolo ${c.mid} %.`
      : 'Modely sa rozchádzajú, pozrite to znova bližšie k termínu.';
    return `<div class="mods"><h4>Istota ${SURE[c.level]}: ${c.agree} z ${c.n} modelov vychádza podobne</h4><p>${say}</p>
      ${c.list.map(m => `<div class="mod"><span>${m.name} <small>${m.from}</small></span><span class="mb"><i style="width:${m.score}%;background:${scoreCol(m.score)}"></i><u style="left:${e.score}%"></u></span><b class="tnum">${m.score} %</b></div>`).join('')}
      <small class="modn">Zvislá čiarka je naše skóre ${e.score} %.</small></div>`;
  }
  // ---------------- denník ----------------
  const dayOf = e => st.A.days[+e.id[0]];
  const didOf = e => Diary.idOf(st.F, dayOf(e), e);
  const baseOf = e => Diary.make(st.F, dayOf(e), e, st.stale ? st.stale.ts : Date.now());
  function asks() { // po udalosti, na ktorú sa človek chystal
    const w = Diary.waiting();
    if (!w.length) return st.rated ? '<div class="card asks" role="status">Zapísané. <a href="dennik.html">Otvoriť denník</a></div>' : '';
    return `<div class="card asks"><h3>Ako to dopadlo?</h3>${w.slice(0, 2).map(x => `<div><div class="dhead"><b>${esc(x.n)}</b><small class="tnum">${Diary.KIND[x.k]} · ${Diary.when(x)}</small></div>${Diary.buttons(x.id, null)}<button type="button" class="dlink" data-hide="${esc(x.id)}">Nebol som tam</button></div>`).join('')}${w.length > 2 ? `<p><a href="dennik.html">Ďalšie čakajú v denníku: ${w.length - 2}</a></p>` : ''}</div>`;
  }
  function diaryBox(e) {
    const id = didOf(e), x = Diary.get(id);
    if (!Diary.started(e)) return `<div class="dact"><button type="button" class="going" data-plan="${e.id}" aria-pressed="${!!x}">${x ? '✓ Idem fotiť' : 'Idem fotiť'}</button><p>${x ? 'Po udalosti sa opýtame, ako to dopadlo.' : 'Pridá sa do denníka a po udalosti sa opýtame, ako to dopadlo.'}</p></div>`;
    return `<div class="dact"><h4>Ako to dopadlo?</h4>${Diary.buttons(id, x ? x.r : null)}<p>${x && x.r != null ? `${Diary.said(x)}. <a href="dennik.html">Otvoriť denník</a>` : 'Zapíše sa do denníka.'}</p></div>`;
  }
  function eventCard(e, k, tz, anim) {
    const cf = conf(e);
    const open = e.id === st.sel, c = scoreCol(e.score);
    let time = e.at ? fmtT(e.at, tz) : '';
    if (e.sub) time = e.sub.replace('ráno', e.at ? fmtT(e.at, tz) : 'ráno');
    if (e.inCloud) time = time.replace('stojíte v nej', 'v mraku');
    if (e.kind === 'night' && e.window) time = `najlepšie ${fmtT(e.window[0], tz)}–${fmtT(e.window[1], tz)}`;
    if (e.kind === 'aurora' && e.best) time = `najlepšie okolo ${fmtT(e.best, tz)}`;
    if (e.past) time += ' · už prebehlo';
    if (!Diary.started(e) && Diary.get(didOf(e))) time += ' · idem fotiť';
    const det = open ? `<div class="det">${e.fig ? `<div class="fig"><svg id="fig" role="img" aria-label="Graf: ${esc(e.name)}"></svg></div>` : ''}
      <ul class="why">${e.why.map(([cls, t]) => `<li class="${cls}">${esc(t)}</li>`).join('')}</ul>${cf ? models(e, cf) : ''}${diaryBox(e)}
      <details class="how"><summary>Ako čítať graf</summary><p>${CAPTION[e.kind]} <a href="#${HELP[e.kind]}" data-term="${HELP[e.kind]}">Viac o pojme</a></p></details></div>` : '';
    return `<div class="card ev${open ? ' open' : ''}${e.past ? ' past' : ''}" style="--c:${c};--w:${e.score}%;--k:${anim ? k : 0}">
      <button type="button" data-id="${e.id}" aria-expanded="${open}"><span class="n"><b>${esc(e.name)}</b><small class="tnum">${esc(time)}</small>${cf ? `<small class="sure l${cf.level}"><i></i><i></i><i></i> istota ${SURE[cf.level]}</small>` : ''}</span>
      <span class="s"><b class="tnum">${e.score} %</b><small>${scoreWord(e.score)}</small></span>
      <span class="bar">${anim ? '<i></i>' : '<i style="animation:none"></i>'}</span></button>${det}</div>`;
  }

  // ---------------- grafy ----------------
  function drawFig(svg, e) {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !e) return;
    const narrow = W < 520, F = st.F;
    const T = (x, y, t, a = 'start', c = '#f3efe8', s = 12) => `<text x="${x}" y="${y}" fill="${c}" font-size="${s}" font-family="-apple-system,Segoe UI,Roboto,sans-serif" text-anchor="${a}">${esc(t)}</text>`;
    const night = e.kind === 'night' || e.kind === 'aurora';
    let o = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0e16"/><stop offset=".7" stop-color="#18203a"/><stop offset="1" stop-color="${night ? '#151b2e' : '#6a4c6e'}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sky)"/>`;
    const stars = n => { for (let k = 0; k < n; k++) o += `<circle cx="${(k * 137.5) % W}" cy="${(k * 71.3) % (H * .6)}" r="${k % 5 ? .9 : 1.5}" fill="#fff" opacity=".6"/>`; };

    if (e.kind === 'color') {
      const f = e.fig, g = H - 34, x0 = narrow ? 36 : Math.max(110, W * .13), x1 = W - 44;
      const xs = [0, ...Model.PATH_KM].map(k => x0 + (x1 - x0) * k / 250);
      const by = [g - 0.22 * (g - 20), g - 0.5 * (g - 20), g - 0.76 * (g - 20)];
      const cols = [[f.L, f.M, f.H], ...f.prof];
      o += `<circle cx="${x1 + 8}" cy="${g}" r="70" fill="#ffc58f" opacity=".14"/><circle cx="${x1 + 8}" cy="${g}" r="28" fill="#ffc58f"/>`;
      o += `<path d="M${x1} ${g - 6} L${x0} ${by[1] + 14}" stroke="#ffc58f" stroke-width="2.5" stroke-dasharray="7 6" opacity="${(f.score / 100 * .8 + .15).toFixed(2)}"/>`;
      cols.forEach((c, j) => c.forEach((v, b) => {
        if (v < 5) return;
        const w = (x1 - x0) / 4.5, lit = b > 0 && f.score >= 50;
        for (let k = 0; k < 3; k++) o += `<ellipse cx="${xs[j] + (k - 1) * w * .3}" cy="${by[b] - (k % 2) * 6}" rx="${w * .34}" ry="${b === 2 ? 5 : 11}" fill="${lit ? (b === 2 ? '#ffc9b5' : '#ff9e86') : '#8e96a8'}" opacity="${(v / 100 * .85).toFixed(2)}"/>`;
      }));
      o += `<path d="M0 ${g} L${W * .3} ${g - 6} L${W * .55} ${g - 2} L${W} ${g} L${W} ${H} L0 ${H}z" fill="#07090f"/>`;
      o += `<path d="M${x0 - 9} ${g} l9 -13 l9 13z" fill="#f3efe8"/>` + T(x0, g + 18, 'Vy', narrow ? 'start' : 'middle');
      if (!narrow) {
        ['nízka', 'stredná', 'vysoká'].forEach((l, b) => o += T(10, by[b] + 4, l, 'start', '#8e96a8'));
        Model.PATH_KM.forEach((k, j) => o += T(xs[j + 1], g + 18, k + ' km', 'middle', '#8e96a8'));
      }
      o += T(W - 10, g + 18, `Slnko ${Model.dirName(f.az)}`, 'end', '#ffc58f');
    } else if ((e.kind === 'sea' || e.kind === 'fog') && e.fig) {
      const E = st.loc.elev, top = Math.max(E + 1000, 3200);
      const lv = Model.levelsAt(F, e.fig.j).filter(q => q.z <= top);
      const yz = v => H - 22 - (H - 46) * v / top, x0 = narrow ? 12 : 68, xm = x0 + (W - x0) * .55;
      o += `<path d="M0 ${H} L0 ${yz(E * .3)} L${x0 + 26} ${yz(E)} L${x0 + 66} ${yz(E * .4)} L${xm * .85} ${yz(E * .15)} L${W} ${yz(E * .25)} L${W} ${H}z" fill="#07090f"/>`;
      lv.forEach(q => {
        const y = yz(q.z);
        o += `<rect x="${x0}" y="${y - 8}" width="${Math.max(2, (xm - x0) * q.c / 100)}" height="16" rx="8" fill="#f3efe8" opacity="${(.2 + .6 * q.c / 100).toFixed(2)}"/>`;
        if (!narrow) o += T(8, y + 4, Math.round(q.z) + ' m', 'start', '#8e96a8');
      });
      const ts = lv.map(q => q.t), tmin = Math.min(...ts) - 1, tmax = Math.max(...ts) + 1, xt = t => xm + 22 + (W - xm - 44) * (t - tmin) / (tmax - tmin);
      o += `<polyline points="${lv.map(q => xt(q.t) + ',' + yz(q.z)).join(' ')}" fill="none" stroke="#ffb47a" stroke-width="2.5"/>`;
      lv.forEach(q => o += `<circle cx="${xt(q.t)}" cy="${yz(q.z)}" r="3.5" fill="#ffb47a"/>` + (narrow ? '' : T(xt(q.t) + 7, yz(q.z) - 6, Math.round(q.t) + '°', 'start', '#ffb47a', 11)));
      o += T(W - 10, 20, 'teplota', 'end', '#ffb47a') + T(x0, 20, 'oblačnosť v hladinách', 'start', '#8e96a8');
      o += `<line x1="${x0}" x2="${W}" y1="${yz(E)}" y2="${yz(E)}" stroke="#8fdcaa" stroke-width="2" stroke-dasharray="5 5"/>` + T(xm - 8, yz(E) - 7, `${e.kind === 'sea' ? 'vyhliadka' : 'miesto'} ${E} m`, 'end', '#8fdcaa');
    } else if (e.kind === 'night') {
      stars(70);
      const P = e.fig.pts, bw = (W - 40) / P.length;
      const my = a => H - 30 - (H - 60) * Math.max(0, a) / 60;
      P.forEach((p, k) => {
        const x = 20 + k * bw, bh = (H - 80) * p.c / 100;
        if (k === e.fig.a) o += `<rect x="${x + 1}" y="8" width="${bw * e.fig.n - 2}" height="${H - 34}" rx="8" fill="rgba(255,255,255,.04)" stroke="#f3efe8" stroke-opacity=".5"/>`;
        o += `<rect x="${x + 3}" y="${H - 30 - bh}" width="${bw - 6}" height="${bh}" rx="4" fill="#8e96a8" opacity=".6"/>`;
        if (!(narrow && k % 2) && !(P.length > 14 && k % 2)) o += T(x + bw / 2, H - 12, fmtT(p.t, F.tz).replace(':00', ''), 'middle', '#8e96a8');
      });
      // výška Mesiaca – len úseky nad obzorom
      let seg = [];
      const flush = () => { if (seg.length > 1) o += `<polyline points="${seg.join(' ')}" fill="none" stroke="#f6efd2" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>`; seg = []; };
      P.forEach((p, k) => { if (p.moonAlt > 0) seg.push((20 + k * bw + bw / 2) + ',' + my(p.moonAlt)); else flush(); }); flush();
      const ill = Astro.moonPhase(P[0].t).ill, up = P.some(p => p.moonAlt > 0);
      o += `<rect x="14" y="12" width="${narrow ? 150 : 210}" height="30" rx="15" fill="#0b0e16" opacity=".75"/><circle cx="29" cy="27" r="9" fill="#232a3b"/><circle cx="29" cy="27" r="9" fill="#f6efd2" opacity="${(.12 + .88 * ill).toFixed(2)}"/>` +
        T(44, 31, `Mesiac ${Math.round(ill * 100)} %${up ? '' : ', pod obzorom'}`, 'start', '#f6efd2');
    } else if (e.kind === 'aurora') {
      stars(70);
      const P = e.fig.pts, bw = (W - 40) / P.length;
      o += `<defs><linearGradient id="au" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fdcaa" stop-opacity=".95"/><stop offset="1" stop-color="#8fdcaa" stop-opacity="0"/></linearGradient></defs>`;
      P.forEach((p, k) => {
        const x = 20 + k * bw, ah = (H - 40) * (.2 + .8 * p.geo), ch = (H - 40) * p.c / 100;
        if (p.j === e.fig.best) o += `<rect x="${x + 1}" y="6" width="${bw - 2}" height="${H - 34}" rx="6" fill="none" stroke="#f3efe8" stroke-opacity=".6"/>`;
        o += `<rect x="${x + 2}" y="8" width="${bw - 4}" height="${ah}" rx="4" fill="url(#au)" opacity="${(.15 + .85 * p.geo).toFixed(2)}"/>`;
        o += `<rect x="${x + 3}" y="${H - 30 - ch}" width="${bw - 6}" height="${ch}" rx="4" fill="#8e96a8" opacity=".7"/>`;
        if (!(narrow && k % 2) && !(P.length > 14 && k % 2)) o += T(x + bw / 2, H - 12, fmtT(p.t, F.tz).replace(':00', ''), 'middle', '#8e96a8');
      });
    }
    svg.innerHTML = o;
  }

  // ---------------- webkamery (Windy) ----------------
  let camTimer = null, camFor = null, camList = [];
  // prehrávač kamery priamo v appke
  const web = u => /^https?:\/\//i.test(u || '') ? u : '';
  function openPlayer(w) {
    const p = w.player || {}, modes = [['live', 'Naživo'], ['day', 'Posledný deň'], ['month', 'Mesiac']].filter(([k]) => web(p[k]));
    if (!modes.length) return false;
    const d = document.createElement('dialog'); d.className = 'player';
    const own = web(w.urls && w.urls.provider), direct = /\.m3u8(\?|$)/i.test(own) ? '' : own; // holý video tok nie je stránka
    d.innerHTML = `<div class="ptop"><b>${esc(w.title)}</b><button type="button" data-x aria-label="Zavrieť">✕</button></div>
      <div class="pbox"><iframe allow="autoplay; fullscreen" allowfullscreen title="${esc(w.title)}"></iframe></div>
      <div class="seg" role="group" aria-label="Záznam">${modes.map(([k, t]) => `<button type="button" data-m="${k}">${t}</button>`).join('')}</div>
      ${p.live ? '<p class="note">Ak živý obraz nejde, prevádzkovateľ ho vypol – skúste Posledný deň.</p>' : '<p class="note">Živý prenos tejto kamery Windy neponúka, ukazujeme zábery za posledný deň.</p>'}
      <p class="note">${direct ? `<a href="${esc(direct)}" target="_blank" rel="noopener">Stránka prevádzkovateľa</a> · ` : ''}<a href="${esc(web(w.urls && w.urls.detail) || 'https://www.windy.com/webcams/' + w.webcamId)}" target="_blank" rel="noopener">Otvoriť na Windy.com</a></p>`;
    const set = k => { d.classList.toggle('live', k === 'live'); d.querySelector('iframe').src = k === 'live' && /^\d+$/.test(w.webcamId) ? `https://webcams.windy.com/webcams/stream/${w.webcamId}` : p[k]; /* prehrávač „live“ by obraz otvoril až v novom okne */ d.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === k)); };
    d.addEventListener('click', ev => { const m = ev.target.closest('[data-m]'); if (m) set(m.dataset.m); else if (ev.target === d || ev.target.closest('[data-x]')) d.close(); });
    d.addEventListener('close', () => d.remove()); // odstránením sa zastaví aj video
    document.body.append(d); set(modes[0][0]); d.showModal(); return true;
  }
  $('#cams').addEventListener('click', ev => {
    const a = ev.target.closest('[data-cam]'); if (!a || ev.metaKey || ev.ctrlKey) return;
    if (camList[+a.dataset.cam] && openPlayer(camList[+a.dataset.cam])) ev.preventDefault();
  });
  const ago = iso => { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 1 ? 'práve teraz' : m < 60 ? `pred ${m} min` : m < 1440 ? `pred ${Math.round(m / 60)} h` : `pred ${Math.round(m / 1440)} d`; };
  async function loadCams(loc) {
    const box = $('#cams'); clearTimeout(camTimer); camFor = loc;
    if (typeof WINDY_KEY === 'undefined' || !WINDY_KEY) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    const head = '<h2>Ako to tam vyzerá teraz</h2>', credit = '<p class="note">Webkamery: <a href="https://www.windy.com/webcams" target="_blank" rel="noopener">Windy.com</a>. Ťuknutím otvoríte živý obraz, ak ho kamera má, inak zábery za posledný deň.</p>';
    if (!box.innerHTML) box.innerHTML = head + '<p class="msg">Hľadám webkamery…</p>';
    try {
      const r = await fetch(`https://api.windy.com/webcams/api/v3/webcams?nearby=${loc.lat},${loc.lon},30&include=images,location,urls,player&limit=12&lang=sk`, { headers: { 'x-windy-api-key': WINDY_KEY } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json(); if (camFor !== loc) return;
      const cams = (d.webcams || []).filter(w => w.status === 'active' && w.images && w.images.current && w.location)
        .map(w => ({ ...w, km: Astro.distanceKm(loc.lat, loc.lon, w.location.latitude, w.location.longitude) }))
        .sort((a, b) => a.km - b.km).slice(0, 8);
      camList = cams;
      box.innerHTML = head + (cams.length ? `<div class="cams">${cams.map((w, i) => `<a class="card cam" data-cam="${i}" href="${esc((w.urls && w.urls.detail) || 'https://www.windy.com/webcams/' + w.webcamId)}" target="_blank" rel="noopener">
        <img src="${esc(w.images.current.preview)}" alt="${esc(w.title)}" loading="lazy" width="400" height="225">${w.player && w.player.live ? '<em>NAŽIVO</em>' : ''}
        <span>${esc(w.title)}</span><small>${w.km < 1 ? 'priamo na mieste' : Math.round(w.km) + ' km'}${w.lastUpdatedOn ? ' · ' + ago(w.lastUpdatedOn) : ''}</small></a>`).join('')}</div>` : '<p class="msg">Do 30 km tu nie je žiadna webkamera.</p>') + credit;
      camTimer = setTimeout(() => loadCams(loc), 9 * 6e4); // odkazy na obrázky Windy po čase expirujú
    } catch (e) { if (camFor === loc) box.innerHTML = head + '<p class="msg">Webkamery sa teraz nepodarilo načítať.</p>'; }
  }

  // ---------------- mapa vyhliadok ----------------
  // načítajú sa len miesta, ktoré mapa práve ukazuje; výsledky platia hodinu
  const mapCache = new Map();
  const mapPlaces = () => st.mapMode === 'near' && st.loc
    ? allPlaces().filter(p => Astro.distanceKm(st.loc.lat, st.loc.lon, p.lat, p.lon) <= NEAR_KM)
    : allPlaces().filter(p => p.tier !== 2 || isFav(p));
  async function loadMap() {
    st.mapStarted = true;
    const need = mapPlaces(), key = need.map(p => p.name).join('|'), now = Date.now();
    for (const [k, v] of mapCache) if (now - v.ts > 36e5) mapCache.delete(k);
    st.mapKey = key;
    const missing = need.filter(p => !mapCache.has(p.name));
    if (missing.length) {
      if (!st.map) renderMap();
      else $('#map').querySelector('.mapfig')?.classList.add('busy');
      try {
        const Fs = await Model.loadMany(missing, 'Europe/Bratislava');
        Fs.forEach(F => mapCache.set(F.loc.name, { loc: { ...F.loc }, A: Model.analyse(F), ts: now }));
      } catch (e) {
        if (st.mapKey === key) $('#map').innerHTML = `<h2>Kde to vyjde najlepšie</h2><p class="msg">Mapu sa nepodarilo načítať (${esc(e.message)}).</p>`;
        return;
      }
    }
    if (st.mapKey !== key) return;
    st.map = need.map(p => mapCache.get(p.name)).filter(Boolean);
    renderMap();
  }
  const nearKm = it => st.loc ? Astro.distanceKm(st.loc.lat, st.loc.lon, it.lat, it.lon) : 0;
  function renderMap() {
    const box = $('#map'), head = '<h2>Kde to vyjde najlepšie</h2>';
    if (!st.map) { box.innerHTML = head + '<p class="msg">Počítam skóre pre všetky vyhliadky…</p>'; return; }
    const evs = Model.EVENTS.filter(([k]) => st.map.some(m => m.A.days.some(d => d.ev.some(e => e.key === k && e.score != null))));
    if (!evs.some(([k]) => k === st.mapEv)) st.mapEv = 's';
    const near = st.mapMode === 'near' && st.loc;
    let items = st.map.map(m => {
      const e = m.A.days[st.mapDay] && m.A.days[st.mapDay].ev.find(x => x.key === st.mapEv);
      return { ...m.loc, s: e ? e.score : null, past: !!(e && e.past), fav: isFav(m.loc) && !isPreset(m.loc) };
    });
    items = near ? items.filter(it => nearKm(it) <= NEAR_KM) : items.filter(it => it.tier !== 2 || it.fav);
    st.mapItems = items;
    const rank = [...items].sort((a, b) => (b.s ?? -1) - (a.s ?? -1));
    const opt = (a, cur) => a.map(([v, t]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${t}</option>`).join('');
    const where = near ? `do ${NEAR_KM} km od miesta ${esc(st.loc.name)}` : '';
    const nearNote = near ? (items.length < 3 ? `<p class="note">V okolí ${NEAR_KM} km sú len ${items.length} vyhliadky. Vyhľadaj kopec a ťukni na „☆ Pridať do mapy“.</p>` : `<p class="note">Vyhliadky ${where}.</p>`) : '';
    box.innerHTML = head + `<div class="seg" role="group" aria-label="Rozsah mapy"><button type="button" data-mode="sk" aria-pressed="${!near}">Slovensko</button><button type="button" data-mode="near" aria-pressed="${!!near}">Moje okolie</button></div>
      <div class="maptools"><select id="md" aria-label="Deň">${opt([[0, 'Dnes'], [1, 'Zajtra'], [2, 'Pozajtra']], st.mapDay)}</select>
      <select id="me" aria-label="Podmienky">${opt(evs, st.mapEv)}</select></div>
      <div class="mapgrid"><div class="card mapfig${near ? ' near' : ''}"><svg id="msvg" role="img" aria-label="Mapa so skóre vyhliadok"></svg></div>
      ${rank.length ? `<div class="card"><ol class="rank${st.rankAll || rank.length <= 6 ? ' all' : ''}">${rank.map(x => `<li><button type="button" data-n="${esc(x.name)}"><span>${x.fav ? '★ ' : ''}${esc(x.name)} <small>${x.elev} m</small></span><b style="color:${x.s == null ? 'var(--mute)' : scoreCol(x.s)}">${x.s == null ? '–' : x.s + ' %'}</b></button></li>`).join('')}</ol>
      ${st.rankAll || rank.length <= 6 ? '' : `<button type="button" class="more" id="rall">Zobraziť všetkých ${rank.length} vyhliadok</button>`}</div>` : ''}</div>
      ${nearNote}${items.some(x => x.past) ? '<p class="note">Toto dnes už prebehlo, skóre je len na porovnanie.</p>' : st.mapEv === 'm' ? '<p class="note">Pomlčka: vyhliadka je na more hmly príliš nízko.</p>' : ''}`;
    const svg = $('#msvg'); if (st.mro) st.mro.disconnect();
    st.mro = new ResizeObserver(() => drawMap(svg)); st.mro.observe(svg);
  }
  function drawMap(svg) {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
    const narrow = W < 560, near = st.mapMode === 'near' && st.loc, pad = narrow ? 12 : 24;
    let x0, x1, y0, y1;
    if (near) { const dy = NEAR_KM / 111.2 * 1.03, dx = dy / Math.cos(st.loc.lat * Math.PI / 180); x0 = st.loc.lon - dx; x1 = st.loc.lon + dx; y0 = st.loc.lat + dy; y1 = st.loc.lat - dy; }
    else { x0 = 16.75; x1 = 22.65; y0 = 49.68; y1 = 47.68; }
    const k = Math.cos((y0 + y1) / 2 * Math.PI / 180);
    const sc = Math.min((W - 2 * pad) / ((x1 - x0) * k), (H - 2 * pad) / (y0 - y1));
    const ox = W / 2 - (x0 + x1) / 2 * k * sc, oy = H / 2 + (y0 + y1) / 2 * sc;
    const P = (lon, lat) => [ox + lon * k * sc, oy - lat * sc];
    let o = `<path d="M${SK_OUTLINE.map(q => P(q[0], q[1]).map(v => v.toFixed(1)).join(' ')).join('L')}Z" style="fill:var(--bg2);stroke:var(--line)" stroke-width="1.5" stroke-linejoin="round"/>`;
    if (near) {
      const [cx, cy] = P(st.loc.lon, st.loc.lat), rr = NEAR_KM / 111.2 * sc;
      o += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" style="stroke:var(--mute)" stroke-dasharray="4 6" opacity=".6"/>`;
      if (!st.mapItems.some(it => same(it, st.loc))) o += `<path d="M${cx - 7} ${cy}h14M${cx} ${cy - 7}v14" style="stroke:var(--ink)" stroke-width="2"/>`;
    }
    const r = near ? (narrow ? 10 : 12) : (narrow ? 11 : 15), fs = narrow ? 10.5 : 12.5;
    const pos = st.mapItems.map(it => P(it.lon, it.lat));
    // obsadené plochy: krúžky + už umiestnené popisky
    const boxes = pos.map(([x, y]) => [x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
    const hit = b => b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2 || boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const labels = [];
    // popisky: aktuálne miesto a potom podľa skóre
    const prio = i => (st.loc && st.mapItems[i].name === st.loc.name ? 1000 : 0) + (st.mapItems[i].s ?? -1);
    st.mapItems.map((it, i) => i).sort((a, b) => prio(b) - prio(a)).forEach(i => {
      const [x, y] = pos[i], name = st.mapItems[i].name, w = name.length * fs * .56, h = fs + 2;
      const opts = [
        [x + r + 5, y + 4, 'start', [x + r + 4, y - h / 2, x + r + 6 + w, y + h / 2]],
        [x - r - 5, y + 4, 'end', [x - r - 6 - w, y - h / 2, x - r - 4, y + h / 2]],
        [x, y - r - 6, 'middle', [x - w / 2, y - r - 6 - h, x + w / 2, y - r - 4]],
        [x, y + r + fs + 3, 'middle', [x - w / 2, y + r + 3, x + w / 2, y + r + fs + 5]],
      ];
      const ok = opts.find(q => !hit(q[3]));
      if (ok) { boxes.push(ok[3]); labels.push(`<text x="${ok[0]}" y="${ok[1]}" text-anchor="${ok[2]}" font-size="${fs}" style="fill:var(--ink);stroke:var(--bg2);stroke-width:3px;paint-order:stroke;pointer-events:none">${esc(name)}</text>`); }
    });
    st.mapItems.forEach((it, i) => {
      const [x, y] = pos[i], cur = st.loc && st.loc.name === it.name;
      o += `<g data-i="${i}" style="cursor:pointer">` + (cur ? `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="none" style="stroke:var(--ink)" stroke-width="2"/>` : '') +
        `<circle cx="${x}" cy="${y}" r="${r}" style="fill:${it.s == null ? 'var(--panel)' : scoreCol(it.s)};stroke:${it.fav ? 'var(--dawn1)' : 'var(--bg)'}" stroke-width="2" opacity="${it.past ? .55 : 1}"/>` +
        `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="${narrow ? 9.5 : 12}" font-weight="700" style="fill:${it.s == null ? 'var(--mute)' : '#0b0e16'}">${it.s == null ? '–' : it.s}</text></g>`;
    });
    svg.innerHTML = o + labels.join('');
  }

  // ---------------- vyhľadávanie ----------------
  const q = $('#q'), hits = $('#hits'); let found = [], timer = null;
  const plain = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const go = async l => {
    hits.hidden = true; q.value = ''; q.blur(); window.scrollTo({ top: 0 });
    if (!(l.elev > -500)) { // OpenStreetMap často výšku nemá – doplníme z výškového modelu
      try { l = { ...l, elev: Math.round((await Model.getJSON(`https://api.open-meteo.com/v1/elevation?latitude=${l.lat}&longitude=${l.lon}`)).elevation[0]) }; } catch (e) { }
    }
    load(l);
  };
  // OpenStreetMap (Nominatim): aj menšie kopce, rozhľadne a vyhliadky
  const OSM_KIND = { peak: 'vrch', viewpoint: 'vyhliadka', tower: 'rozhľadňa', village: 'obec', town: 'mesto', city: 'mesto', hamlet: 'osada', castle: 'hrad', ruins: 'zrúcanina', saddle: 'sedlo', rock: 'skala', cliff: 'skala' };
  async function osmSearch(v) {
    const r = await Model.getJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&extratags=1&accept-language=sk&q=' + encodeURIComponent(v));
    return r.map(x => {
      const ele = parseFloat((x.extratags || {}).ele), parts = String(x.display_name).split(', ');
      return { name: x.name || parts[0], latitude: +x.lat, longitude: +x.lon, elevation: isFinite(ele) ? ele : null,
        admin1: [OSM_KIND[x.type] || '', parts.slice(1, 3).join(', ')].filter(Boolean).join(' · ') };
    }).filter(x => x.name);
  }
  // Nominatim nedovoľuje hľadať pri každom písmene – vrchy z OSM až po potvrdení
  let osmFor = '', osmRes = [], geoFor = '', geoRes = [];
  async function runOsm() {
    const v = q.value.trim(); if (v.length < 2) return;
    clearTimeout(timer);
    osmFor = v; osmRes = []; showHits(geoFor === v ? geoRes : null, false, 'busy');
    let fail = false;
    const [a, b] = await Promise.allSettled([geoFor === v ? geoRes : geoSearch(v), osmSearch(v)]);
    if (q.value.trim() !== v) return;
    if (a.status === 'fulfilled') { geoFor = v; geoRes = a.value; }
    if (b.status === 'fulfilled') osmRes = b.value; else { fail = true; osmFor = ''; }
    showHits([...geoRes, ...osmRes], false, fail ? 'fail' : 'done');
  }
  const geoSearch = async v => (await Model.getJSON('https://geocoding-api.open-meteo.com/v1/search?count=6&language=sk&name=' + encodeURIComponent(v))).results || [];
  function showHits(extra, all, osm) {
    const v = plain(q.value.trim());
    const pre = allPlaces().filter(p => all || plain(p.name).includes(v));
    found = pre.map(p => ({ ...p, sub: (isFav(p) && !isPreset(p) ? '★ ' : '') + p.elev + ' m · ' + p.area }));
    const names = new Set(found.map(f => f.name));
    (extra || []).forEach(x => {
      if (names.has(x.name) || found.some(f => same(f, { lat: x.latitude, lon: x.longitude }))) return;
      const el = x.elevation != null && x.elevation > -500 ? Math.round(x.elevation) : null;
      found.push({ name: x.name, lat: x.latitude, lon: x.longitude, elev: el ?? -9999, area: x.admin1 || x.country || '', sub: [el != null ? el + ' m' : '', x.admin1 || x.country || ''].filter(Boolean).join(' · ') });
    });
    hits.innerHTML = (all ? '<h4>Vyhliadky a moje miesta</h4>' : '') + (found.map((x, i) => `<button type="button" data-i="${i}"><span>${esc(x.name)}</span><small>${esc(x.sub)}</small></button>`).join('') || `<p>${extra ? 'Nič sme nenašli.' : 'Hľadám…'}</p>`)
      + (all || v.length < 2 || osm === 'done' ? '' : osm === 'busy' ? '<p>Hľadám vrchy a vyhliadky…</p>' : `<button type="button" class="osm" data-osm><span>${osm === 'fail' ? 'Nepodarilo sa, skúsiť znova' : 'Hľadať aj vrchy a vyhliadky'}</span><small>OpenStreetMap</small></button>`);
    hits.hidden = false;
  }
  q.addEventListener('input', () => {
    clearTimeout(timer); const v = q.value.trim();
    if (!v) { hits.hidden = true; return; }
    osmFor = ''; showHits(); if (v.length < 2) return;
    timer = setTimeout(async () => {
      try {
        const res = await geoSearch(v);
        if (q.value.trim() === v && osmFor !== v) { geoFor = v; geoRes = res; showHits(res); }
      } catch (e) { if (q.value.trim() === v && osmFor !== v) showHits([]); }
    }, 550);
  });
  q.addEventListener('keydown', ev => { if (ev.key === 'Escape') hits.hidden = true; if (ev.key === 'Enter') { const v = q.value.trim(); if (v && osmFor !== v) runOsm(); else if (!hits.hidden && found[0]) go(found[0]); } });
  hits.addEventListener('click', ev => { if (ev.target.closest('[data-osm]')) { ev.stopPropagation(); runOsm(); return; } const b = ev.target.closest('[data-i]'); if (b) go(found[+b.dataset.i]); });
  $('#list').addEventListener('click', ev => { ev.stopPropagation(); if (!hits.hidden && !q.value) { hits.hidden = true; return; } q.value = ''; showHits(null, true); });
  $('#geo').addEventListener('click', () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async p => {
      const lat = +p.coords.latitude.toFixed(3), lon = +p.coords.longitude.toFixed(3);
      let elev = -9999;
      try { elev = Math.round((await Model.getJSON(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`)).elevation[0]); } catch (e) { }
      go({ name: 'Moja poloha', lat, lon, elev, area: '' });
    }, () => { hits.innerHTML = '<p>Polohu sa nepodarilo zistiť. Skúste miesto vyhľadať.</p>'; hits.hidden = false; }, { timeout: 15000 });
  });

  // ---------------- udalosti ----------------
  $('#app').addEventListener('click', ev => {
    const d = ev.target.closest('[data-day]'), b = ev.target.closest('[data-id]');
    if (ev.target.closest('[data-fav]')) { toggleFav(); return; }
    const p = ev.target.closest('[data-plan]'), r = ev.target.closest('[data-rate]'), h = ev.target.closest('[data-hide]');
    if (p || r || h) {
      const evs = st.A.days.flatMap(x => x.ev).filter(e => e.score != null); let ok = true;
      if (h) Diary.hide(h.dataset.hide);
      else if (p) { const e = evs.find(x => x.id === p.dataset.plan), id = didOf(e); ok = Diary.get(id) ? Diary.drop(id) : Diary.put(baseOf(e), {}); }
      else {
        const id = r.dataset.did, e = evs.find(x => didOf(x) === id), x = Diary.get(id) || (e && baseOf(e));
        ok = !!x && Diary.rate(x, +r.dataset.rate); st.rated = ok && !!r.closest('.asks');
      }
      if (!ok) alert('Zápis sa nepodarilo uložiť, v zariadení asi nie je miesto.');
      render(false); return;
    }
    if (d) {
      st.day = +d.dataset.day;
      const live = st.A.days[st.day].ev.filter(e => e.score != null);
      const top = live.filter(e => !e.past).reduce((a, e) => !a || e.score > a.score ? e : a, null) || live[0];
      st.sel = top ? top.id : null; render(true);
    } else if (b) {
      const y = b.getBoundingClientRect().top;
      st.sel = st.sel === b.dataset.id ? null : b.dataset.id; render(false);
      const nb = $(`#app [data-id="${b.dataset.id}"]`);
      if (nb) window.scrollBy({ top: nb.getBoundingClientRect().top - y, behavior: 'instant' });
    }
  });
  document.addEventListener('click', ev => {
    const a = ev.target.closest('[data-term]');
    if (a) { ev.preventDefault(); const t = document.getElementById(a.dataset.term); if (t) { t.open = true; t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
    if (!ev.target.closest('.find')) hits.hidden = true;
  });
  $('#map').addEventListener('change', () => { st.mapDay = +$('#md').value; st.mapEv = $('#me').value; renderMap(); });
  $('#map').addEventListener('click', ev => {
    if (ev.target.closest('#rall')) { st.rankAll = true; renderMap(); return; }
    const m = ev.target.closest('[data-mode]');
    if (m) { st.mapMode = m.dataset.mode; st.rankAll = false; try { localStorage.setItem('zore-mapmode', st.mapMode); } catch (e) { } loadMap(); return; }
    const g = ev.target.closest('[data-i],[data-n]'); if (!g) return;
    const n = g.dataset.n != null ? g.dataset.n : st.mapItems[+g.dataset.i].name, p = allPlaces().find(x => x.name === n);
    if (!p) return;
    st.want = st.mapDay + st.mapEv; go(p);
  });
  $('#theme').addEventListener('click', () => {
    const root = document.documentElement, cur = root.dataset.theme || 'dark', nxt = cur === 'dark' ? 'light' : 'dark';
    root.dataset.theme = nxt; try { localStorage.setItem('zore-theme', nxt); } catch (e) { }
  });

  // ---------------- štart ----------------
  let start = PLACES.find(p => p.name === 'Veľký Choč');
  try { const s = JSON.parse(localStorage.getItem('zore-loc')); if (s && s.name && isFinite(s.lat)) start = s; } catch (e) { }
  if (start.name === 'Moja poloha') start = { ...start, lat: +start.lat.toFixed(3), lon: +start.lon.toFixed(3) }; // von len ~100 m presnosť
  load(start);
  renderMap();
  // mapa stojí desiatky dotazov – načíta sa, až keď k nej človek doroluje
  new IntersectionObserver((en, ob) => { if (en.some(x => x.isIntersecting)) { ob.disconnect(); loadMap(); } }, { rootMargin: '300px' }).observe($('#map'));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
