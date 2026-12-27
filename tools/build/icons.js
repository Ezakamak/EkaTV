'use strict';
/* İkonları üretir (Playwright gerekir; çıktı depoda durur, derlemede çalışmaz).
     node tools/build/icons.js               çizgili yer tutucu ikonlar
     node tools/build/icons.js logo.png      EkaTV'nin televizyon ve iPhone ikonları bu kare görselden */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const SIZES = [[106, 87], [115, 95], [85, 70], [95, 78]];
const APPS = { diagnostics: '#f2b84b', 'ticker-test': '#6fb7d6', ekatv: '#101216' };

const IOS = path.join(__dirname, '../../apps/ios-remote/App/Assets.xcassets/AppIcon.appiconset');

/* Televizyon ikonu kare değildir: görsel ortadan kırpılır. Saydam yer kalmaması için arkası koyudur. */
async function fromLogo(page, file) {
  const src = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  const shot = async (w, h, out, filter) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0;background:#0b0c0f"><img src="${src}" style="display:block;width:${w}px;height:${h}px;object-fit:cover;filter:${filter || 'none'}"></body>`);
    const size = await page.evaluate(async () => {
      const img = document.images[0];
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    });
    if (size[0] !== size[1] || size[0] < 1024) throw new Error('Görsel kare ve en az 1024x1024 olmalı: ' + size.join('x'));
    await page.screenshot({ path: out });
  };
  for (const [w, h] of SIZES) await shot(w, h, path.join(__dirname, '../../apps/ekatv/assets', `icon_${w}x${h}.png`));
  await shot(1024, 1024, path.join(IOS, 'acik.png'));
  await shot(1024, 1024, path.join(IOS, 'koyu.png'));
  await shot(1024, 1024, path.join(IOS, 'renkli.png'), 'grayscale(1)');
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const logo = process.argv[2];
  if (logo) {
    try { await fromLogo(page, logo); } finally { await browser.close(); }
    return;
  }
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
