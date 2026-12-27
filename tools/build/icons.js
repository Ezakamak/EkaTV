'use strict';
/* İkonları üretir (Playwright gerekir; çıktı depoda durur, derlemede çalışmaz).
     node tools/build/icons.js               çizgili yer tutucu ikonlar
     node tools/build/icons.js ios design/ios-icon.png   iPhone kumandasının ikonları bu kare görselden
     node tools/build/icons.js tv gorsel.png             televizyon uygulamasının ikonları bu kare görselden */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const SIZES = [[106, 87], [115, 95], [85, 70], [95, 78]];
const APPS = { diagnostics: '#f2b84b', 'ticker-test': '#6fb7d6', ekatv: '#101216' };

const IOS = path.join(__dirname, '../../apps/ios-remote/App/Assets.xcassets/AppIcon.appiconset');

/* Televizyon ikonu kare değildir: görsel bütün sığar, yanları görselin kenar pikselleri doldurur. */
async function fromLogo(page, target, file) {
  const src = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  const shot = async (w, h, out, filter) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent('<body style="margin:0;background:#000"><canvas style="display:block"></canvas></body>');
    const size = await page.evaluate(async (o) => {
      const img = document.createElement('img');
      img.src = o.src;
      await img.decode();
      const canvas = document.querySelector('canvas');
      canvas.width = o.w;
      canvas.height = o.h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.filter = o.filter || 'none';
      const n = img.naturalWidth, side = Math.min(o.w, o.h), x = Math.floor((o.w - side) / 2);
      ctx.drawImage(img, 0, 0, 1, n, 0, 0, x + 1, o.h);
      ctx.drawImage(img, n - 1, 0, 1, n, x + side - 1, 0, o.w - x - side + 1, o.h);
      ctx.drawImage(img, x, 0, side, side);
      return [n, img.naturalHeight];
    }, { src, w, h, filter });
    if (size[0] !== size[1] || size[0] < 1024) throw new Error('Görsel kare ve en az 1024x1024 olmalı: ' + size.join('x'));
    await page.screenshot({ path: out });
  };
  if (target === 'tv') {
    for (const [w, h] of SIZES) await shot(w, h, path.join(__dirname, '../../apps/ekatv/assets', `icon_${w}x${h}.png`));
    return;
  }
  await shot(1024, 1024, path.join(IOS, 'acik.png'));
  await shot(1024, 1024, path.join(IOS, 'koyu.png'));
  await shot(1024, 1024, path.join(IOS, 'renkli.png'), 'grayscale(1)');
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const [target, file] = process.argv.slice(2);
  if (target) {
    try {
      if (!['ios', 'tv'].includes(target) || !file) throw new Error('Kullanım: icons.js ios|tv gorsel.png');
      await fromLogo(page, target, file);
    } finally { await browser.close(); }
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
