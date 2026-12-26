'use strict';
/* İkonları üretir (Playwright gerekir; çıktı depoda durur, derlemede çalışmaz). */
const path = require('path');
const { chromium } = require('playwright');
const SIZES = [[106, 87], [115, 95], [85, 70], [95, 78]];
const APPS = { diagnostics: '#f2b84b', 'ticker-test': '#6fb7d6', ekatv: '#101216' };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [app, color] of Object.entries(APPS)) {
    const main = app === 'ekatv';
    const edge = main ? color : '#f1f2f4';
    for (const [w, h] of SIZES) {
      const u = h / 10;
      const bar = (y, width, c) => `<rect x="${(w - 5 * u) / 2}" y="${y * u}" width="${width * u}" height="${1.1 * u}" fill="${c}"/>`;
      await page.setViewportSize({ width: w, height: h });
      await page.setContent(`<body style="margin:0;background:${main ? '#f5f5f7' : '#14161a'}"><svg width="${w}" height="${h}" style="display:block">
        ${bar(2.3, 5, edge)}${bar(4.45, 3.6, color)}${bar(6.6, 5, edge)}</svg></body>`);
      await page.screenshot({ path: path.join(__dirname, '../../apps', app, 'assets', `icon_${w}x${h}.png`) });
    }
  }
  await browser.close();
})();
