// ZORE – astronomické výpočty (Slnko, Mesiac, geomagnetická šírka, geodetika)
// Overené voči NASA/JPL Horizons (2026-12-22).
'use strict';
const Astro = (() => {
  const RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545;
  const OBL = RAD * 23.4397; // sklon ekliptiky

  const days = ms => ms / DAY - 0.5 + J1970 - J2000;
  const decl = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l));
  const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l));
  const sidereal = (d, lon) => RAD * (280.46061837 + 360.98564736629 * d) + lon * RAD;

  function sunCoords(d) {
    const M = RAD * (357.5291 + 0.98560028 * d);
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + RAD * (282.93735 + 1.71946 * d / 36525); // dĺžka k aktuálnemu jarnému bodu
    return { dec: decl(L, 0), ra: ra(L, 0) };
  }
  // Mesiac: hlavné členy radu ELP2000 (Meeus, Astronomical Algorithms, kap. 47)
  // [D, M, M', F, dĺžka 1e-6°, vzdialenosť 1e-3 km]
  const MOON_LR = [[0,0,1,0,6288774,-20905355],[2,0,-1,0,1274027,-3699111],[2,0,0,0,658314,-2955968],[0,0,2,0,213618,-569925],
    [0,1,0,0,-185116,48888],[0,0,0,2,-114332,-3149],[2,0,-2,0,58793,246158],[2,-1,-1,0,57066,-152138],[2,0,1,0,53322,-170733],
    [2,-1,0,0,45758,-204586],[0,1,-1,0,-40923,-129620],[1,0,0,0,-34720,108743],[0,1,1,0,-30383,104755],[2,0,0,-2,15327,10321],
    [0,0,1,2,-12528,0],[0,0,1,-2,10980,79661],[4,0,-1,0,10675,-34782],[0,0,3,0,10034,-23210],[4,0,-2,0,8548,-21636],
    [2,1,-1,0,-7888,24208],[2,1,0,0,-6766,30824],[1,0,-1,0,-5163,-8379],[1,1,0,0,4987,-16675],[2,-1,1,0,4036,-12831]];
  // [D, M, M', F, šírka 1e-6°]
  const MOON_B = [[0,0,0,1,5128122],[0,0,1,1,280602],[0,0,1,-1,277693],[2,0,0,-1,173237],[2,0,-1,1,55413],[2,0,-1,-1,46271],
    [2,0,0,1,32573],[0,0,2,1,17198],[2,0,1,-1,9266],[0,0,2,-1,8822],[2,-1,0,-1,8216],[2,0,-2,-1,4324],[2,0,1,1,4200]];
  function moonCoords(d) {
    const T = d / 36525;
    const L = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T;
    const Mm = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T, E = 1 - 0.002516 * T;
    const arg = t => RAD * (t[0] * D + t[1] * M + t[2] * Mm + t[3] * F), ecc = t => t[1] ? E : 1;
    let l = 0, r = 0, b = 0;
    for (const t of MOON_LR) { const a = arg(t); l += t[4] * ecc(t) * Math.sin(a); r += t[5] * ecc(t) * Math.cos(a); }
    for (const t of MOON_B) b += t[4] * ecc(t) * Math.sin(arg(t));
    l = RAD * (L + l / 1e6); b = RAD * b / 1e6;
    return { dec: decl(l, b), ra: ra(l, b), dist: 385000.56 + r / 1e3 };
  }
  // výška nad obzorom a azimut (od severu v smere hodín) v stupňoch
  function horizontal(c, d, lat, lon) {
    const H = sidereal(d, lon) - c.ra, p = lat * RAD;
    const alt = Math.asin(Math.sin(p) * Math.sin(c.dec) + Math.cos(p) * Math.cos(c.dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(c.dec) * Math.cos(p));
    return { alt: alt / RAD, az: (az / RAD + 180 + 360) % 360 };
  }
  const sun = (ms, lat, lon) => horizontal(sunCoords(days(ms)), days(ms), lat, lon);
  // Mesiac je blízko: z povrchu Zeme ho vidno až o 1° nižšie než zo stredu Zeme (paralaxa)
  const moon = (ms, lat, lon) => {
    const d = days(ms), c = moonCoords(d), h = horizontal(c, d, lat, lon), a = h.alt * RAD, k = 6371 / c.dist;
    return { alt: Math.atan2(Math.sin(a) - k, Math.cos(a)) / RAD, az: h.az };
  };

  // osvetlenie Mesiaca 0–1 a fáza 0–1 (0 nov, 0,5 spln)
  function moonPhase(ms) {
    const d = days(ms), s = sunCoords(d), m = moonCoords(d), SD = 149598000;
    const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    const inc = Math.atan2(SD * Math.sin(phi), m.dist - SD * Math.cos(phi));
    const ang = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra),
      Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return { ill: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
  }

  // prvý okamih v [a,b], kedy výška Slnka prekročí hranicu h (smer: +1 stúpa, -1 klesá)
  function sunCross(a, b, lat, lon, h, dir) {
    let prev = sun(a, lat, lon).alt;
    for (let t = a + 6e4; t <= b; t += 6e4) {
      const v = sun(t, lat, lon).alt;
      if ((dir > 0 && prev < h && v >= h) || (dir < 0 && prev > h && v <= h)) return t;
      prev = v;
    }
    return null;
  }

  // všetky prechody výšky h v [a,b] pre Slnko alebo Mesiac (krok 2 min, potom spresnenie na minútu)
  function crossings(body, a, b, lat, lon, h) {
    const f = body === 'moon' ? moon : sun, out = [];
    let pt = a, pv = f(a, lat, lon).alt - h;
    for (let t = a + 12e4; t <= b; t += 12e4) {
      const v = f(t, lat, lon).alt - h;
      if ((pv < 0) !== (v < 0)) {
        let lo = pt, hi = t; // bisekcia
        for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, mv = f(m, lat, lon).alt - h; if ((mv < 0) === (pv < 0)) lo = m; else hi = m; }
        out.push({ t: Math.round(hi / 1e3) * 1e3, rise: v > 0 });
      }
      pt = t; pv = v;
    }
    return out;
  }
  // magnetická deklinácia na Slovensku (WMM, ~2026): ~5,3° na západe, ~6,3° na východe
  const declination = (lat, lon) => 5.3 + 0.22 * (lon - 17);

  // geomagnetická šírka (dipólový model, severný geomagnetický pól ~80,8° s. š., 72,6° z. d.)
  const magLat = (lat, lon) => Math.asin(Math.sin(lat * RAD) * Math.sin(80.8 * RAD) +
    Math.cos(lat * RAD) * Math.cos(80.8 * RAD) * Math.cos((lon + 72.6) * RAD)) / RAD;

  // bod vo vzdialenosti km v smere az od [lat,lon]
  function destination(lat, lon, az, km) {
    const d = km / 6371, b = az * RAD, p = lat * RAD, l = lon * RAD;
    const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b));
    const l2 = l + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2));
    return [+(p2 / RAD).toFixed(4), +(l2 / RAD).toFixed(4)];
  }
  function distanceKm(a, b, c, d) {
    const x = Math.sin((c - a) * RAD / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin((d - b) * RAD / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
  }

  // ručné doladenie smeru (spoločné pre kameru aj nočnú oblohu). Chyba kompasu závisí od miesta, preto platí len 2 hodiny.
  const headOff = {
    get() { try { const s = JSON.parse(localStorage.getItem('zore-head')); return s && Date.now() - s.t < 72e5 ? +s.off || 0 : 0; } catch (e) { return 0; } },
    set(off) { try { localStorage.setItem('zore-head', JSON.stringify({ off, t: Date.now() })); } catch (e) { } },
  };

  return { headOff, sun, moon, moonPhase, sunCross, crossings, declination, magLat, destination, distanceKm };
})();
