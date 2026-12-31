// App Store görsellerini MagazaUITests'in ham ekranlarından üretir: ekran/tr ve ekran/en.
//   node magaza/gorsel.js <xcresulttool'un çıkardığı "ekran" klasörü>
// Playwright ve Inter yazı tipi gerekir.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const source = process.argv[2];
const raw = {};
for (const test of JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'))))
  for (const shot of test.attachments) raw[shot.suggestedHumanReadableName.replace(/_\d+_[0-9A-F-]+\.png$/, '')] = path.join(source, shot.exportedFileName);

// Ham ekran, çerçevenin görseldeki üstü ve genişliği, ham ekranın kullanılan dilimi (alt sınır yoksa görselin altından taşar).
const FRAMES = [
  ['m1-yuzey', 655, 1076, 136],
  ['m8-yansit', 655, 1076, 136],
  ['m7-oynat', 655, 1076, 136],
  ['m3-kanallar', 655, 1076, 136],
  ['m2-oklar', 700, 1214, 580, 2592],
  ['m4-rakamlar', 655, 1182, 390],
  ['m5-izin', 860, 1214, 136],
  ['m6-deneme', 655, 1076, 136],
];
const WORDS = {
  tr: ['', [
    ['iPhone’un<br>artık kumanda', 'Kaydırınca yön, dokununca Tamam.'],
    ['Ekranın<br>televizyonda', 'Telefonda ne açarsan orada görünür.'],
    ['Fotoğraf, video,<br>müzik', 'Telefondan seç, televizyonda oynat.'],
    ['Kanalların<br>tek dokunuşta', 'İlk üç kanal kumandada kısayol olur.'],
    ['İstersen<br>klasik oklar', 'Yüzey mi, oklar mı? Tek dokunuşla değişir.'],
    ['Rakamlar ve<br>renkli tuşlar', 'Kanal numarasını yaz, Git’e dokun.'],
    ['Bir kez izin ver,<br>yeter', 'İlk bağlantıda televizyon sorar.'],
    ['Televizyonsuz<br>da dene', 'Deneme modunda bütün ekranları gez.'],
  ]],
  en: ['en-', [
    ['Your iPhone is<br>the remote', 'Swipe to move, tap for OK.'],
    ['Your screen,<br>on the TV', 'Whatever you open shows up there.'],
    ['Photos, videos,<br>music', 'Pick on your phone, play on the TV.'],
    ['Your channels,<br>one tap away', 'The first three become shortcuts.'],
    ['Prefer arrows?<br>Just switch', 'Touchpad or arrows, one tap to change.'],
    ['Number pad<br>and more', 'Type a channel number, then tap Go.'],
    ['Allow it once,<br>that’s it', 'The TV asks the first time you connect.'],
    ['Try it<br>without a TV', 'Explore every screen in demo mode.'],
  ]],
};

const page = ([title, note], [, top, width, from, to], image) => {
  const scale = width / 1320, bleeds = !to, height = bleeds ? 2868 - top + 200 : (to - from) * scale;
  return `<meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box }
  body { width: 1320px; height: 2868px; overflow: hidden; position: relative; font-family: Inter; color: #f4f5f7;
    background: linear-gradient(161deg, #28303c, #181d26 27%, #11141b 42%, #0b0d10 60%, #090a0d) }
  h1 { position: absolute; left: 112px; top: 134px; font: 700 156px/166px "Inter Display"; letter-spacing: -.003em; white-space: nowrap }
  h1 i { font-style: normal; color: #f2b84b }
  p { position: absolute; left: 118px; top: 512px; font-size: 50px; line-height: 64px; letter-spacing: -.012em; color: #a9b0bb; white-space: nowrap }
  .edge { position: absolute; left: ${(1320 - width) / 2}px; top: ${top}px; width: ${width}px; height: ${height}px; padding: 3px; border-radius: 150px;
    background: linear-gradient(#6d7580, #2b3038 30%, #20242b); box-shadow: 0 30px 120px rgba(0, 0, 0, .55) }
  .screen { width: 100%; height: 100%; border-radius: 147px; overflow: hidden; background: #0b0c0f }
  img { display: block; width: 100%; margin-top: ${-from * scale}px }
  </style><h1>${title}<i>.</i></h1><p>${note}</p><div class="edge"><div class="screen"><img src="data:image/png;base64,${fs.readFileSync(image, 'base64')}"></div></div>`;
};

(async () => {
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 1320, height: 2868 } });
  for (const [folder, [prefix, words]] of Object.entries(WORDS)) {
    const out = path.join(__dirname, 'ekran', folder);
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    for (const [index, frame] of FRAMES.entries()) {
      const image = raw[prefix + frame[0]];
      if (!image) throw new Error(prefix + frame[0] + ' ham ekranı yok');
      await tab.setContent(page(words[index], frame, image));
      await tab.evaluate(() => document.fonts.ready);
      const wide = await tab.evaluate(() => Math.max(...[...document.querySelectorAll('h1, p')].map((e) => e.getBoundingClientRect().right)));
      if (wide > 1230) throw new Error(`${folder}/${index + 1}: yazı taşıyor (${Math.round(wide)})`);
      await tab.screenshot({ path: path.join(out, `${index + 1}.png`) });
    }
  }
  await browser.close();
})();
