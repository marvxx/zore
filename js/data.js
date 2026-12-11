// ZORE – vyhliadky a obrys Slovenska
'use strict';
const PLACES = [
  // [názov, šírka, dĺžka, výška m n. m., pohorie, úroveň] – úroveň 2 = len v mape „Moje okolie“
  ['Lomnický štít', 49.1953, 20.2133, 2634, 'Vysoké Tatry'],
  ['Kriváň', 49.1625, 19.9999, 2494, 'Vysoké Tatry'],
  ['Chopok', 48.9447, 19.5902, 2024, 'Nízke Tatry'],
  ['Kráľova hoľa', 48.8833, 20.1395, 1946, 'Nízke Tatry'],
  ['Veľký Choč', 49.1521, 19.3418, 1611, 'Chočské vrchy'],
  ['Veľký Rozsutec', 49.2318, 19.0997, 1610, 'Malá Fatra'],
  ['Krížna', 48.8783, 19.0780, 1574, 'Veľká Fatra'],
  ['Poľana', 48.6367, 19.4833, 1458, 'Poľana'],
  ['Vtáčnik', 48.6250, 18.6347, 1346, 'Vtáčnik'],
  ['Kojšovská hoľa', 48.7821, 20.9879, 1246, 'Volovské vrchy'],
  ['Strážov', 48.9551, 18.4628, 1213, 'Strážovské vrchy'],
  ['Vihorlat', 48.8911, 22.1152, 1076, 'Vihorlatské vrchy'],
  ['Sitno', 48.4027, 18.8776, 1009, 'Štiavnické vrchy'],
  ['Veľká Javorina', 48.8573, 17.6743, 970, 'Biele Karpaty'],
  ['Spišský hrad', 49.0003, 20.7681, 634, 'Spiš'],
  ['Zobor', 48.3459, 18.1084, 587, 'Tribeč'],
  ['Záruby', 48.5237, 17.3926, 768, 'Malé Karpaty'],
  ['Vysoká', 48.4178, 17.2171, 754, 'Malé Karpaty', 2],
  ['Veľká Homoľa', 48.3632, 17.2611, 709, 'Malé Karpaty'],
  ['Čierna skala', 48.4992, 17.3425, 662, 'Malé Karpaty', 2],
  ['Klokoč', 48.4744, 17.3121, 661, 'Malé Karpaty', 2],
  ['Somár', 48.3101, 17.1539, 645, 'Malé Karpaty', 2],
  ['Kukla', 48.3837, 17.3172, 541, 'Malé Karpaty', 2],
  ['Devínska Kobyla', 48.1906, 16.9955, 514, 'Malé Karpaty'],
  ['Bratislava – Kamzík', 48.1819, 17.0929, 434, 'Malé Karpaty', 2],
  ['Bohdanovce nad Trnavou', 48.4300, 17.5447, 169, 'Trnavská pahorkatina', 2],
].map(([name, lat, lon, elev, area, tier = 1]) => ({ name, lat, lon, elev, area, tier }));


// zjednodušený obrys SR [dĺžka, šírka] (Natural Earth, verejná doména)
const SK_OUTLINE = [[18.85,49.5],[18.91,49.44],[19.32,49.57],[19.83,49.22],[20.42,49.43],[20.89,49.33],[21.61,49.47],[22.56,49.09],[22.28,48.83],[22.09,48.42],[21.87,48.32],[20.8,48.62],[20.47,48.56],[20.24,48.33],[19.77,48.2],[19.66,48.27],[19.17,48.11],[18.78,48.08],[18.7,47.88],[17.86,47.76],[17.49,47.87],[16.98,48.12],[16.88,48.47],[16.96,48.6],[17.1,48.82],[17.55,48.8],[17.89,48.9],[17.91,49.0],[18.1,49.04],[18.17,49.27],[18.4,49.32],[18.55,49.5]];
