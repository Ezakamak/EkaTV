'use strict';
/* İkonları üretir (Playwright gerekir; çıktı depoda durur, derlemede çalışmaz).
     node tools/build/icons.js               çizgili yer tutucu ikonlar
     node tools/build/icons.js ios design/ios-icon.png   iPhone kumandasının ikonları bu kare görselden
     node tools/build/icons.js tv design/tv-icon.png     televizyon uygulamasının ikonları bu görselden */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const SIZES = [[106, 87], [115, 95], [85, 70], [95, 78]];
const APPS = { diagnostics: '#f2b84b', 'ticker-test': '#6fb7d6', ekatv: '#101216' };

const IOS = path.join(__dirname, '../../apps/ios-remote/App/Assets.xcassets/AppIcon.appiconset');

/* iPhone görseli bütün alanı kaplar. Televizyon ikonu kare değildir ve küçüktür: görselin düz renkli
   çevresi kırpılır, kalan kısım ikona kenar payıyla sığdırılır. */
async function fromLogo(page, target, file) {
  const src = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  const shot = async (w, h, out, extra = {}) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent('<body style="margin:0"><canvas style="display:block"></canvas></body>');
    const size = await page.evaluate(async (o) => {
      const img = document.createElement('img');
      img.src = o.src;
      await img.decode();
      const n = img.naturalWidth, m = img.naturalHeight;
      const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
      let box = [0, 0, n, m], back = [0, 0, 0];
      if (o.trim) {
        canvas.width = n;
        canvas.height = m;
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, n, m).data;
        back = [px[0], px[1], px[2]];
        let l = n, t = m, r = -1, b = -1;
        for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
          const i = (y * n + x) * 4;
          if (Math.max(...back.map((c, k) => Math.abs(px[i + k] - c))) > 40) {
            l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
          }
        }
        box = [l, t, r - l + 1, b - t + 1];
      }
      canvas.width = o.w;
      canvas.height = o.h;
      ctx.fillStyle = 'rgb(' + back + ')';
      ctx.fillRect(0, 0, o.w, o.h);
      ctx.imageSmoothingQuality = 'high';
      ctx.filter = o.filter || 'none';
      const free = o.trim ? 0.88 : 1, scale = Math.min(o.w * free / box[2], o.h * free / box[3]);
      const bw = box[2] * scale, bh = box[3] * scale;
      ctx.drawImage(img, ...box, (o.w - bw) / 2, (o.h - bh) / 2, bw, bh);
      return [n, m];
    }, { src, w, h, ...extra });
    if (size[0] !== size[1] || size[0] < 1024) throw new Error('Görsel kare ve en az 1024x1024 olmalı: ' + size.join('x'));
    await page.screenshot({ path: out });
  };
  if (target === 'tv') {
    for (const [w, h] of SIZES) await shot(w, h, path.join(__dirname, '../../apps/ekatv/assets', `icon_${w}x${h}.png`), { trim: true });
    return;
  }
  await shot(1024, 1024, path.join(IOS, 'acik.png'));
  await shot(1024, 1024, path.join(IOS, 'koyu.png'));
  await shot(1024, 1024, path.join(IOS, 'renkli.png'), { filter: 'grayscale(1)' });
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
