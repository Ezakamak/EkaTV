'use strict';
/*
 * Kanal logolarını kanalların kendi sitelerinden indirir, ozel/logolar/<kimlik>.png olarak hazırlar.
 * Logolar kanalların markasıdır: ozel/ klasörü git'e girmez, yayınlanan pakete konmaz.
 * Kullanım: node tools/logos/hazirla.js && node tools/build/build.js --logolar
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { chromium } = require('playwright');

const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'kaynaklar.json'), 'utf8'));
const OUT = path.join(__dirname, '..', '..', 'ozel', 'logolar');
const W = 132;
const H = 56;

function download(url) {
  return new Promise((resolve) => execFile('curl', ['-sSL', '--fail', '--proto', '=https', '-m', '20', '-A', 'Mozilla/5.0', url],
    { encoding: 'buffer', maxBuffer: 8e6 }, (err, out) => resolve(err ? null : out)));
}
function mime(b) {
  if (b[0] === 0x89) return 'image/png';
  if (b[0] === 0xff) return 'image/jpeg';
  const t = b.subarray(0, 400).toString();
  if (t.startsWith('RIFF')) return 'image/webp';
  return /<svg/i.test(t) && !/<html/i.test(t) ? 'image/svg+xml' : null;
}
/* Tarayıcıda: boş kenarları kırpar, W x H içine sığdırır. */
async function fit([url, w, h, plate, badge]) {
  const img = document.createElement('img');
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  const k = 1200 / Math.max(img.naturalWidth || 300, img.naturalHeight || 150);
  const a = document.createElement('canvas');
  a.width = Math.round((img.naturalWidth || 300) * k);
  a.height = Math.round((img.naturalHeight || 150) * k);
  const c = a.getContext('2d');
  c.drawImage(img, 0, 0, a.width, a.height);
  const d = c.getImageData(0, 0, a.width, a.height).data;
  let x0 = a.width, y0 = a.height, x1 = -1, y1 = -1;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    if (d[(y * a.width + x) * 4 + 3] > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 < 0) throw new Error('boş görüntü');
  const o = document.createElement('canvas');
  o.width = w; o.height = h;
  const g = o.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const pad = plate ? 8 : 0;
  if (plate) { g.fillStyle = '#f5f5f7'; g.beginPath(); g.roundRect(0, 0, w, h, 8); g.fill(); }
  const side = badge ? 46 : 0; // aynı markanın ayrı kanalı: logo + bizim yazdığımız etiket
  const s = Math.min((w - side - 2 * pad) / (x1 - x0 + 1), (h - 2 * pad) / (y1 - y0 + 1));
  const sw = (x1 - x0 + 1) * s, sh = (y1 - y0 + 1) * s;
  g.drawImage(a, x0, y0, x1 - x0 + 1, y1 - y0 + 1, (w - side - sw) / 2, (h - sh) / 2, sw, sh);
  if (badge) {
    g.fillStyle = '#f5f5f7';
    g.beginPath(); g.roundRect(w - 48, h / 2 - 12, 44, 24, 5); g.fill();
    g.fillStyle = '#101216'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(badge, w - 26, h / 2 + 1);
  }
  return o.toDataURL('image/png').split(',')[1];
}

(async () => {
  const names = Object.keys(SOURCES);
  const raw = await Promise.all(names.map((n) => download(SOURCES[n].url)));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  let done = 0;
  for (let i = 0; i < names.length; i++) {
    let type = raw[i] && mime(raw[i]);
    let data = raw[i];
    if (!type) { console.log('ATLANDI ' + names[i] + ': indirilemedi ya da resim değil'); continue; }
    if (type === 'image/svg+xml') {
      // Ölçüsü yazılmamış SVG görüntü olarak boş çıkabiliyor; viewBox'tan ölçü verilir.
      const s = data.toString();
      const tag = /<svg[^>]*>/i.exec(s)[0];
      const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
      if (box) {
        const clean = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/<svg/i, `<svg width="${box[1]}" height="${box[2]}"`);
        data = Buffer.from(s.replace(tag, clean));
      }
    }
    try {
      const png = await page.evaluate(fit, [`data:${type};base64,${data.toString('base64')}`, W, H, Boolean(SOURCES[names[i]].plate), SOURCES[names[i]].badge]);
      fs.writeFileSync(path.join(OUT, names[i] + '.png'), Buffer.from(png, 'base64'));
      done++;
    } catch (e) { console.log('ATLANDI ' + names[i] + ': ' + String(e.message).split('\n')[0]); }
  }
  await browser.close();
  console.log(done + '/' + names.length + ' logo hazır: ' + OUT);
})();
