# ZORE – Sleduj svetlo. Zachyť okamih.

Webová aplikácia (PWA), ktorá z modelovej predpovede počasia odhadne fotografické podmienky na Slovensku:
farebný východ a západ, rannú hmlu, more hmly, nočnú oblohu a polárnu žiaru. K tomu zlatá a modrá hodina,
webkamery v okolí a mapa vyhliadok.

- Čisté HTML/CSS/JS, bez servera a bez zostavovania.
- Dáta: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), Kp index [NOAA SWPC](https://www.swpc.noaa.gov/), webkamery [Windy](https://api.windy.com/).
- Kľúč k Windy Webcams API sa vkladá do `js/config.js`.

Pri zmene súborov zvýš `CACHE` v `sw.js` a `?v=` v `index.html`.
