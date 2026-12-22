// ZORE – stránka denníka
'use strict';
(() => {
  const $ = s => document.querySelector(s), D = Diary, esc = D.esc;
  let more = false, msg = '';
  const fail = () => alert('Zápis sa nepodarilo uložiť, v zariadení asi nie je miesto.');
  const head = x => `<div class="dhead"><b>${esc(x.n)}</b><small class="tnum">${D.KIND[x.k]} · ${D.when(x)}</small><small>${D.said(x)}</small></div>`;
  const ask = x => `<li>${head(x)}${D.buttons(x.id, null)}<button type="button" class="dlink" data-hide="${esc(x.id)}">Nebol som tam</button></li>`;
  function entry(x) {
    const ms = x.m ? D.MODELS.filter(([k]) => x.m[k] != null).map(([k, n]) => `${n} ${x.m[k]} %`).join(' · ') : '';
    return `<li>${head(x)}${ms ? `<small class="dmods tnum">${ms}</small>` : ''}${D.buttons(x.id, x.r)}
      <input class="dnote" data-note="${esc(x.id)}" value="${esc(x.note || '')}" maxlength="300" placeholder="Poznámka" aria-label="Poznámka">
      <button type="button" class="dlink" data-del="${esc(x.id)}">Zmazať zápis</button></li>`;
  }
  function results(s) {
    if (!s.n) return `<p class="msg">Zatiaľ tu nič nie je. V predpovedi rozkliknite udalosť a ťuknite na <b>Idem fotiť</b>. Keď udalosť prebehne, appka sa opýta, ako to dopadlo.</p>`;
    const bands = s.bands.filter(b => b.n).map(b => `<div class="band"><span><b>${b.name}</b> <small>${b.sub}</small></span>
      <span class="stack" role="img" aria-label="vyšlo ${b.c[0]}, napoly ${b.c[1]}, nevyšlo ${b.c[2]}">${b.c.map((n, i) => n ? `<i class="r${2 - i}" style="flex:${n}">${n}</i>` : '').join('')}</span></div>`).join('');
    const max = s.rank && Math.max(...s.rank.map(r => r.v), 1);
    return `<div class="card dbox"><p class="dsum"><b class="r2">${s.c[0]}</b> vyšlo <b class="r1">${s.c[1]}</b> napoly <b class="r0">${s.c[2]}</b> nevyšlo</p>
      ${bands ? `<h3>Sedí naše skóre?</h3>${bands}<p class="note">Pri výbornom skóre by malo prevažovať „vyšlo“, pri slabom „nevyšlo“.</p>` : ''}
      <h3>Ktorý model sa mýli najmenej?</h3>
      ${s.rank ? s.rank.map(r => `<div class="mod${r.own ? ' own' : ''}"><span>${r.name} <small>${r.from}</small></span><span class="mb"><i style="width:${r.v / max * 100}%;background:var(--mid)"></i></span><b class="tnum">${Math.round(r.v)}</b></div>`).join('') + `<p class="note">Typická chyba v bodoch, menej je lepšie. Počítané z ${s.full} zápisov, pri ktorých poznáme všetkých päť modelov. ${s.full < 30 ? 'Je to zatiaľ málo, poradie sa môže ešte zmeniť.' : ''}</p>`
        : `<p class="note">Porovnanie sa ukáže po ${D.NEED} zápisoch so všetkými piatimi modelmi. Zatiaľ ich je ${s.full}.</p>`}</div>`;
  }
  function render() {
    const w = D.waiting(), p = D.planned(), rec = D.recent(), done = D.done();
    $('#den').innerHTML = `${msg ? `<p class="note" role="status">${esc(msg)}</p>` : ''}
      ${w.length ? `<h2>Ako to dopadlo?</h2><ul class="card dlist">${w.map(ask).join('')}</ul>` : ''}
      <h2>Vyhodnotenie</h2>${results(D.stats(done))}
      ${p.length ? `<h2>Chystám sa</h2><ul class="card dlist">${p.map(x => `<li>${head(x)}<button type="button" class="dlink" data-drop="${esc(x.id)}">Nejdem</button></li>`).join('')}</ul>` : ''}
      ${rec.length ? `<h2>Pridať spätne</h2><p class="note">Udalosti za posledný týždeň z miest, ktoré ste si v appke pozreli. Zapisujte len to, čo ste naozaj videli.</p><ul class="card dlist">${(more ? rec : rec.slice(0, 5)).map(x => `<li>${head(x)}${D.buttons(x.id, null)}</li>`).join('')}</ul>${!more && rec.length > 5 ? `<button type="button" class="dlink" data-more>Zobraziť všetkých ${rec.length}</button>` : ''}` : ''}
      ${done.length ? `<h2>Zápisy</h2><ul class="card dlist">${done.map(entry).join('')}</ul>` : ''}`;
  }
  $('#den').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return; const d = b.dataset; msg = '';
    if (d.rate != null) { const x = D.get(d.did) || D.recent().find(q => q.id === d.did); if (x && !D.rate(x, +d.rate)) fail(); }
    else if (d.hide) D.hide(d.hide);
    else if (d.drop) D.drop(d.drop);
    else if (d.del) { if (!confirm('Naozaj zmazať tento zápis?')) return; D.drop(d.del); }
    else if ('more' in d) more = true;
    render();
  });
  $('#den').addEventListener('change', ev => {
    const id = ev.target.dataset.note, x = id && D.get(id);
    if (x && !D.put(x, { note: ev.target.value.trim() })) fail();
  });
  $('#dsave').addEventListener('click', async () => {
    const name = `zore-dennik-${new Date().toLocaleDateString('sv')}.json`, file = new File([D.dump()], name, { type: 'application/json' });
    if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  });
  $('#dload').addEventListener('change', async ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    try { const n = D.restore(await f.text()); msg = n ? `Zo zálohy pribudlo zápisov: ${n}.` : 'V zálohe nie je nič nové.'; }
    catch (e) { msg = `Zálohu sa nepodarilo načítať (${e instanceof SyntaxError ? 'súbor nie je čitateľný' : e.message}).`; }
    render(); window.scrollTo({ top: 0 });
  });
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
