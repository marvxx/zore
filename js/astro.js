// ZORE – astronomické výpočty (Slnko, Mesiac, geomagnetická šírka, geodetika)
// Nízkopresné vzorce (presnosť okolo 0,5–1°), pre fotografické účely postačujú.
'use strict';
const Astro = (() => {
  const RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545;
  const OBL = RAD * 23.4397; // sklon ekliptiky

  const days = ms => ms / DAY - 0.5 + J1970 - J2000;
  const decl = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l));
  const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l));
  const sidereal = (d, lon) => RAD * (280.16 + 360.9856235 * d) + lon * RAD;

  function sunCoords(d) {
    const M = RAD * (357.5291 + 0.98560028 * d);
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + RAD * 102.9372 + Math.PI;
    return { dec: decl(L, 0), ra: ra(L, 0) };
  }
  function moonCoords(d) {
    const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.22935 * d);
    const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F);
    return { dec: decl(l, b), ra: ra(l, b), dist: 385001 - 20905 * Math.cos(M) };
  }
  // výška nad obzorom a azimut (od severu v smere hodín) v stupňoch
  function horizontal(c, d, lat, lon) {
    const H = sidereal(d, lon) - c.ra, p = lat * RAD;
    const alt = Math.asin(Math.sin(p) * Math.sin(c.dec) + Math.cos(p) * Math.cos(c.dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(c.dec) * Math.cos(p));
    return { alt: alt / RAD, az: (az / RAD + 180 + 360) % 360 };
  }
  const sun = (ms, lat, lon) => horizontal(sunCoords(days(ms)), days(ms), lat, lon);
  const moon = (ms, lat, lon) => horizontal(moonCoords(days(ms)), days(ms), lat, lon);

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

  return { sun, moon, moonPhase, sunCross, crossings, declination, magLat, destination, distanceKm };
})();
