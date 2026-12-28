'use strict';
/* Simülatörü Chromium'da kumanda tuşlarıyla sürer. Gerçek televizyon testi DEĞİLDİR. */
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'test-results');
const PAGE = 'file://' + path.join(ROOT, 'dist/sim/EkaTVDiagnostics/index.html');
const MAIN = 'file://' + path.join(ROOT, 'dist/sim/EkaTV/index.html');
const TICKER = 'file://' + path.join(ROOT, 'dist/sim/EkaTVTickerTest/index.html');
fs.mkdirSync(SHOTS, { recursive: true });

let browser;
const reports = [];
// Testler yan yana koşar; her biri yalnız kendi uygulamasının raporunu sayar.
const reportsOf = (app) => reports.filter((t) => t.startsWith(app));

/* Bugünden başlayan yedi günlük tahmin; günler Türkiye saatiyledir. */
const forecast = () => JSON.stringify({
  current: { temperature_2m: 11.6, weather_code: 61 },
  daily: {
    time: Array.from({ length: 7 }, (_, i) => new Date(Date.now() + 3 * 3600000 + i * 86400000).toISOString().slice(0, 10)),
    weather_code: [61, 71, 3, 3, 3, 3, 3], temperature_2m_max: [13.2, 4.4, 5, 5, 5, 5, 5], temperature_2m_min: [6.7, -1.6, 1, 1, 1, 1, 1], precipitation_probability_max: [80, 40, 0, 0, 0, 0, 0]
  }
});
/* time verilirse sayfanın saati o andan başlar. */
async function open(url, time) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, timezoneId: 'Europe/Istanbul' });
  if (time) await page.clock.install({ time: new Date(time) });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  /* Dış ağa çıkılmaz; HTTPS bilerek başarısız edilerek eski TLS durumu taklit edilir. */
  await page.route(/^https?:/, (r) => {
    const u = r.request().url();
    const h = { 'Access-Control-Allow-Origin': '*' };
    if (u.startsWith('https:')) return r.abort('failed');
    if (u.includes('api.open-meteo.com')) { page.weather = u; return r.fulfill({ status: page.weatherDown ? 500 : 200, headers: h, body: forecast() }); }
    if (u.includes('10.255.255.1')) return undefined;
    if (u.endsWith('/ekatv/report')) { reports.push(r.request().postData()); return r.fulfill({ status: 200, headers: h, body: '{"ok":true}' }); }
    if (u.includes('/smp_2_')) return r.fulfill({ headers: h, body: '<root><SCPDURL>/smp_3_</SCPDURL></root>' });
    if (u.includes('/smp_3_')) return r.fulfill({ headers: h, body: '<action><name>SetMainTVChannel</name></action><action><name>GetChannelListURL</name></action>' });
    return r.fulfill({ headers: h, body: '{"ok":true}' });
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.row.focus') || document.getElementById('strip') || document.getElementById('banner'));
  return page;
}
const text = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); return n ? n.textContent : ''; }, sel);
const result = (page, id) => page.evaluate((i) => { const r = window.EKA.results.get(i); return r && r.status; }, id);
/* Soru açıldıktan sonraki 0,8 sn'de basışlar bilerek yok sayılır; ondan sonrasını bekle. */
const waitAsk = async (page, part) => {
  await page.waitForFunction((p) => {
    const n = document.getElementById('ask');
    return n.style.display === 'block' && n.textContent.includes(p);
  }, part, { timeout: 40000 });
  await page.waitForTimeout(850);
};
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const tests = {
  async 'rehberli test baştan sona'() {
    const page = await open(PAGE);
    await shot(page, '01-acilis');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'canlı TV');
    await shot(page, '02-yayin-sorusu');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'sesi');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'yarı saydam');
    await shot(page, '03-yayin-ustu-liste');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'çerçevenin');
    await shot(page, '04-kucuk-pencere');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'yeniden tam ekran');
    await page.keyboard.press('Enter');
    await waitAsk(page, 'Kanal değişti mi');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.at), 5, 'komşu kanal açılmalı');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('lastkey') && document.getElementById('shade').style.display !== 'none', null, { timeout: 20000 });
    for (const k of ['1', '2', 'i', 'g', 'ArrowUp', 'ArrowLeft', 'h']) await page.keyboard.press(k);
    await page.keyboard.down('ArrowDown'); await page.keyboard.down('ArrowDown'); await page.keyboard.up('ArrowDown');
    await page.keyboard.press('Equal');
    await page.waitForFunction(() => window.EKA.results.get('D.ses'));
    await shot(page, '05-kumanda');
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await page.waitForFunction(() => document.getElementById('reporttext'));
    await page.waitForFunction(() => document.querySelector('#content .warn').textContent.includes('gönderildi'));
    await shot(page, '06-rapor');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.at), 4, 'eski kanala dönülmeli');
    for (const id of ['B.liste', 'B.aktif', 'B.degistir', 'B.don', 'C.tam', 'C.ses', 'C.menu', 'C.kucuk', 'C.geri', 'D.gelen', 'D.ses', 'F.http', 'F.upnp', 'F.telefon']) {
      assert.strictEqual(await result(page, id), 'GECTI', id);
    }
    assert.strictEqual(await result(page, 'F.https'), 'KALDI');
    assert.strictEqual(reportsOf('EkaTV Diagnostics').length, 1);
    const sent = reportsOf('EkaTV Diagnostics')[0];
    assert.ok(sent.includes('B.degistir GECTI') && sent.includes('--- Günlük ---'));
    await page.keyboard.press('Backspace');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
    await shot(page, '07-uydu-sonuclari');
    assert.deepStrictEqual(page.errors, []);
  },
  async 'görüntü hiç gelmese de kanal komutu denenir'() {
    const page = await open(PAGE + '?video=none');
    await page.evaluate(() => new Promise((done) => window.EKA.tests.satellite(done)));
    await page.evaluate(() => { window.EKA.live.run(() => { window.liveDone = true; }); });
    for (let i = 1; i <= 4; i++) { await waitAsk(page, 'Yöntem ' + i); await page.keyboard.press('r'); }
    await waitAsk(page, 'Kanal değişti mi');
    await page.keyboard.press('g');
    await page.waitForFunction(() => window.liveDone);
    assert.strictEqual(await result(page, 'C.tam'), 'KALDI');
    assert.strictEqual(await result(page, 'B.degistir'), 'GECTI');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.at), 4);
  },
  async 'erken basış soruyu cevaplamaz, RETURN testi yarıda kesmez, Exit eski kanala döner'() {
    const page = await open(PAGE);
    await page.evaluate(() => new Promise((done) => window.EKA.tests.satellite(done)));
    await page.evaluate(() => { window.EKA.live.run(() => {}); });
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), null);
    await page.waitForFunction(() => document.getElementById('ask').style.display === 'block');
    await page.keyboard.press('Enter');
    assert.strictEqual(await result(page, 'C.tam'), null);
    for (const q of ['canlı TV', 'sesi', 'yarı saydam', 'çerçevenin', 'yeniden tam ekran']) { await waitAsk(page, q); await page.keyboard.press('Enter'); }
    await waitAsk(page, 'Kanal değişti mi');
    await page.keyboard.press('End');
    await page.waitForFunction(() => window.EKA_SIM.state.at === 4);
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), 'exit');
  },
  async 'kanal komutu kabul edilip kanal değişmezse başarı sayılmaz'() {
    const page = await open(PAGE + '?tune=none');
    const r = await page.evaluate(() => new Promise((done) => {
      window.EKA.orsay.channel.tune(window.EKA.channels.normalize({ major: 20, minor: 65534, channelName: 'Deneme Kanalı 20' }), window.EKA.journal, done);
    }));
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.tries.length, 3);
    assert.ok(r.tries.every((t) => t.includes('kanal değişmedi')));
  },
  async 'webapis kanal açamazsa SEF yolu denenir'() {
    const page = await open(PAGE + '?tune=sef');
    const r = await page.evaluate(() => new Promise((done) => {
      window.EKA.orsay.channel.tune(window.EKA.channels.normalize({ major: 20, minor: 65534 }), window.EKA.journal, done);
    }));
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.method, 'SEF SetChannel');
  },
  async 'SEF yoksa uygulama çökmez, webapis listesi kullanılır'() {
    const page = await open(PAGE + '?nosef=1');
    await page.evaluate(() => new Promise((done) => window.EKA.tests.satellite(done)));
    assert.strictEqual(await result(page, 'B.liste'), 'GECTI');
    await page.evaluate(() => new Promise((done) => window.EKA.tests.platform(done)));
    assert.strictEqual(await result(page, 'A.sefwin'), 'KALDI');
    assert.deepStrictEqual(page.errors, []);
  },
  async 'büyük listede DOM sınırlı kalır, uzun basış çalışır'() {
    const page = await open(PAGE + '?channels=2000');
    await page.evaluate(() => new Promise((done) => window.EKA.tests.satellite(done)));
    await page.evaluate(() => window.EKA.live.browse(() => { window.browseDone = true; }));
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#panel .row').length), 11);
    for (let i = 0; i < 40; i++) await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('açıldı'));
    await shot(page, '08-kanal-listesi');
    await page.keyboard.press('Backspace');
    assert.strictEqual(await page.evaluate(() => window.browseDone), true);
    assert.strictEqual(await page.evaluate(() => document.getElementById('shade').style.display), 'block');
  },
  async 'yarım kalan riskli çağrı sonraki açılışta atlanır'() {
    const page = await open(PAGE);
    await page.evaluate(() => window.EKA.journal.begin('kanal.webapis.tune'));
    await page.evaluate(() => { window.EKA.main.unload = function () {}; });
    await page.reload();
    await page.waitForFunction(() => window.EKA.results && window.EKA.results.get('G.kara'));
    assert.ok(await page.evaluate(() => window.EKA.journal.hasCrashed('kanal.webapis.tune')));
    assert.ok((await text(page, '#content')).includes('Atlanan adımları yeniden dene'));
  },
  async 'Exit engellenmez, kaynak ve pencere geri yüklenir'() {
    const page = await open(PAGE + '?source=4');
    await page.evaluate(() => {
      const V = window.EKA.orsay.video;
      V.setRect(V.rects[1], 100, 100, 400, 225);
      V.strategies[2].run();
      window.EKA_SIM.state.source = 43;
    });
    await page.keyboard.press('End');
    const s = await page.evaluate(() => window.EKA_SIM.state);
    assert.strictEqual(s.source, 4);
    assert.deepStrictEqual(s.rect, [-1, 0, 0, 0]);
    assert.strictEqual(s.exited, 'exit');
  },
  async 'ses tuşları uygulamaya kaydedilmez'() {
    const page = await open(PAGE);
    const keys = await page.evaluate(() => window.EKA_SIM.state.keys);
    for (const code of [7, 11, 27]) assert.ok(!keys[code]);
    for (const code of [29460, 88, 68, 65]) assert.ok(keys[code]);
  }
};
/* ---- Ana uygulama. Varsayılan seçenekler gerçek UE46F8000 raporuna benzetildi. ---- */
const REAL = '?satmode=0&channels=529&nameless=1&epg=none';
const press = async (page, ...keys) => { for (const k of keys) await page.keyboard.press(k); };
const shown = (page, id) => page.evaluate((i) => window.getComputedStyle(document.getElementById(i)).display === 'block', id);
/* Ayarlarda ya da listede adı geçen satıra iner. */
const toRow = async (page, title) => {
  for (let i = 0; i < 100; i++) {
    if ((await text(page, '#settings .row.focus')).endsWith(title)) return;
    await page.keyboard.press('ArrowDown');
  }
  throw new Error('satır yok: ' + title);
};
const tunedTo = (page, number) => page.waitForFunction((n) => window.EKA_SIM.state.at === n - 1 && window.EKA.live.current().major === n, number);
async function openMain(query, time) {
  const page = await open(MAIN + (query === undefined ? REAL : query), time);
  await page.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
  assert.ok(await shown(page, 'home'), 'ana ekranla açılmalı');
  await page.keyboard.press('Backspace');
  return page;
}
Object.assign(tests, {
  async 'ana: açılışta yayın ve bilgi paneli, hızlı liste yolu'() {
    const page = await openMain();
    assert.ok(await shown(page, 'banner'));
    assert.ok(/^\s*5Deneme Kanalı 5\s*\d\d:\d\d\s*$/.test(await text(page, '#banner')), 'panelde yalnız numara, ad ve saat var');
    assert.strictEqual(await page.evaluate(() => window.EKA.app.listVia()), 'SEF mod 0');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.all().length), 529);
    assert.strictEqual(await page.evaluate(() => window.EKA.data.named().length), 496);
    assert.ok(!(await text(page, '#binfo')).includes('-1'));
    await shot(page, '20-yayin');
    await page.waitForFunction(() => document.getElementById('banner').style.display === 'none', null, { timeout: 9000 });
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: hızlı yol kanalı bulamazsa bütün modlar denenir'() {
    const page = await openMain('?satmode=4');
    assert.strictEqual(await page.evaluate(() => window.EKA.app.listVia()), 'SEF mod 4');
  },
  async 'ana: listeden kanal, favori, sekmeler'() {
    const page = await openMain();
    await press(page, 'Enter');
    assert.ok(await shown(page, 'panel'));
    assert.ok(!(await shown(page, 'banner')));
    await press(page, 'ArrowDown', 'ArrowDown', 'y');
    assert.ok((await text(page, '#toast')).includes('favorilere eklendi'));
    await shot(page, '21-liste');
    assert.strictEqual((await text(page, '#panel .row.focus')).trim(), '7DK7Deneme Kanalı 7');
    await press(page, 'Enter');
    await tunedTo(page, 7);
    assert.ok(await shown(page, 'panel'), 'ilk basışta liste kalır');
    assert.ok((await text(page, '#lfoot')).includes('listeyi kapat'));
    for (let i = 0; i < 12; i++) await press(page, 'ArrowDown');
    const rows = () => text(page, '#panel .row:first-child');
    const first = await rows();
    await press(page, 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowDown');
    const kept = await text(page, '#panel .row.focus');
    await page.waitForTimeout(1500);
    assert.strictEqual(await text(page, '#panel .row.focus'), kept, 'kanal açılırken odak geri çekilmez');
    assert.strictEqual(await rows(), first, 'liste kaymaz');
    await press(page, 'ArrowUp', 'Enter');
    assert.ok(!(await shown(page, 'panel')), 'ikinci basışta kapanır');
    await press(page, 'Enter');
    assert.ok(await shown(page, 'panel'));
    await press(page, 'Enter');
    assert.ok(!(await shown(page, 'panel')), 'değiştirmeden basınca hemen kapanır');
    await press(page, '7', 'Enter');
    await tunedTo(page, 7);
    await press(page, 'Enter', 'ArrowRight');
    assert.ok((await text(page, '#panel .row.focus')).includes('Deneme Kanalı 7'));
    await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight');
    assert.ok((await text(page, '#count')).includes('/ 529'));
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#panel .row').length), 10);
    await press(page, 'Backspace');
    assert.ok(!(await shown(page, 'panel')));
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: kanal tuşu adsızları atlar, art arda basınca yalnız sonuncu açılır'() {
    const page = await openMain();
    await page.evaluate(() => { window.EKA_SIM.calls.length = 0; });
    await press(page, 'PageUp', 'PageUp', 'PageUp');
    await tunedTo(page, 41);
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.calls.filter((c) => c === 'webapis.tune').length), 1);
    await press(page, 'PageDown');
    await tunedTo(page, 7);
  },
  async 'ana: yavaş kanal değişirken yeni istek eskisini geri getirmez'() {
    const page = await openMain(REAL + '&tune=sef');
    await press(page, '4', '1', 'Enter');
    await page.waitForTimeout(600);
    await press(page, '5', '0', 'Enter');
    await tunedTo(page, 50);
    await page.waitForTimeout(1500);
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.at), 49);
    assert.ok(!(await page.evaluate(() => window.EKA_SIM.calls.join())).includes('Eski'));
  },
  async 'ana: rakamla kanal, adsız kanalın adı öğrenilir, 0 önceki kanal'() {
    const page = await openMain();
    await page.waitForTimeout(3100);
    await press(page, '1', '2');
    assert.ok((await text(page, '#digits')).includes('12'));
    await tunedTo(page, 12);
    await page.waitForFunction(() => document.getElementById('bname').textContent === 'Öğrenilen 12');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.named().length), 497);
    await press(page, '0');
    await tunedTo(page, 5);
    await press(page, '9', '9', '9', 'Enter');
    assert.ok((await text(page, '#toast')).includes('999 numaralı kanal yok'));
  },
  async 'ana: ana ekran, kartlar, yayın kesilmez'() {
    const page = await openMain();
    await page.evaluate(() => { const D = window.EKA.data; [0, 1, 2, 3, 4, 5, 6, 44].forEach((i) => D.toggleFav(D.all()[i])); [50, 60, 1].forEach((i) => D.watched(D.all()[i])); });
    await page.evaluate(() => { window.EKA_SIM.calls.length = 0; });
    await press(page, 'Backspace');
    assert.ok(await shown(page, 'home'));
    await press(page, 'ArrowRight');
    await page.waitForTimeout(250);
    await shot(page, '22-ana-ekran');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.calls.filter((c) => /SetChannel|SetSource|SetScreenRect/.test(c)).length), 0);
    for (let i = 0; i < 8; i++) await press(page, 'ArrowRight');
    assert.ok((await text(page, '#home .tile.focus')).includes('45'));
    await press(page, 'ArrowDown', 'ArrowDown');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#home .focus').length), 1);
    await press(page, 'ArrowRight', 'Enter');
    await tunedTo(page, 61);
    assert.ok(!(await shown(page, 'home')));
    await press(page, 'Backspace', 'ArrowUp', 'ArrowUp', 'ArrowUp');
    assert.strictEqual(await text(page, '#home .action.focus'), 'Canlı TV');
    await press(page, 'Backspace');
    assert.ok(!(await shown(page, 'home')));
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), null);
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: ana ekrandan türe, listede konum çubuğu'() {
    const page = await openMain();
    await press(page, 'Backspace', 'ArrowDown', 'ArrowDown');
    assert.ok((await text(page, '#home .tile.focus')).includes('496 kanal'));
    await page.waitForFunction(() => { const b = document.querySelector('#home .tile.focus').getBoundingClientRect(); return b.top > 500 && b.bottom < 680; });
    await shot(page, '26-tur-karti');
    await press(page, 'Enter');
    assert.ok((await text(page, '#count')).includes('5 / 496'));
    const top = () => page.evaluate(() => parseInt(document.getElementById('lthumb').style.top, 10));
    const before = await top();
    for (let i = 0; i < 20; i++) await press(page, 'PageDown');
    assert.ok(await top() > before);
    await press(page, 'Backspace');
    assert.ok(await shown(page, 'panel'), 'önce tür listesine döner');
    assert.ok(!(await shown(page, 'lbar')));
    await press(page, 'Backspace', 'Backspace');
    assert.strictEqual(await text(page, '#home .tile.focus'), 'Deneme Kanalı 55', 'odak izlenen kanaldadır');
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: logo eksikse yazılı kart kalır, uzun addan numara düşer'() {
    const page = await openMain();
    await page.evaluate(() => { const D = window.EKA.data; D.toggleFav(D.all()[4]); });
    assert.strictEqual(await page.evaluate(() => document.getElementById('banner').className), '');
    await press(page, 'Backspace');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#home .tlogo').length), 0);
    assert.strictEqual(await text(page, '#home .tile.focus'), 'Deneme Kanalı 55');
    await page.evaluate(() => {
      const D = window.EKA.data;
      window.EKA.logos.file = (n) => (n === 'Deneme Kanalı 42' ? 'yok.png' : 'assets/icon_106x87.png');
      [40, 41, 42, 43, 44, 45].forEach((i) => D.toggleFav(D.all()[i]));
      window.EKA.app.go('live'); window.EKA.app.go('home');
    });
    for (let i = 0; i < 12; i++) await press(page, 'ArrowLeft');
    await press(page, 'ArrowRight');
    assert.strictEqual(await text(page, '#home .tile.focus .tcap'), 'Deneme Kanalı 41');
    await page.waitForFunction(() => [...document.querySelectorAll('.hrow.shown')[0].querySelectorAll('.tname')].some((n) => n.textContent === 'Deneme Kanalı 42'), null, { timeout: 5000 });
    await press(page, 'Enter');
    assert.ok((await page.evaluate(() => document.getElementById('banner').className)).includes('haslogo'));
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: favori yokken odak kaybolmaz'() {
    const page = await openMain();
    await press(page, 'Backspace');
    await shot(page, '23-ana-ekran-bos');
    assert.strictEqual(await text(page, '#home .hrow.shown .hhead'), 'Kanallar');
    assert.strictEqual(await text(page, '#home .focus'), 'Deneme Kanalı 55', 'odak izlenen kanaldadır');
    for (let i = 0; i < 4; i++) await press(page, 'ArrowLeft');
    assert.strictEqual(await text(page, '#home .focus'), 'Deneme Kanalı 11', 'favori yokken listenin başı önerilir');
    for (let i = 0; i < 6; i++) await press(page, 'ArrowDown');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#home .focus').length), 1);
    for (let i = 0; i < 9; i++) await press(page, 'ArrowUp', 'ArrowRight');
    assert.strictEqual(await text(page, '#home .focus'), 'Çıkış');
  },
  async 'ana: arama'() {
    const page = await openMain();
    await press(page, 'r', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter');
    assert.strictEqual(await text(page, '#squery'), 'D');
    await press(page, '5', 'ArrowLeft');
    assert.ok((await text(page, '#snote')).includes('Sonuç yok'));
    for (let i = 0; i < 6; i++) await press(page, 'ArrowDown');
    await press(page, 'ArrowRight', 'Enter', 'Enter');
    assert.ok((await text(page, '#squery')).includes('Kanal adı'));
    await press(page, '1', '1', '1');
    await press(page, 'ArrowRight', 'ArrowRight');
    await shot(page, '24-arama');
    await press(page, 'Enter');
    await tunedTo(page, 111);
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: ayarlar kalıcı, silme iki kez sorar'() {
    const page = await openMain();
    await page.evaluate(() => { const D = window.EKA.data; D.toggleFav(D.all()[0]); });
    await press(page, 't', 'Enter');
    assert.ok((await text(page, '#settings .row.focus')).includes('Canlı yayın'));
    await shot(page, '25-ayarlar');
    await toRow(page, 'Favorileri temizle');
    await press(page, 'Enter');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.favs().length), 1);
    await press(page, 'Enter');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.favs().length), 0);
    await page.reload();
    await page.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
    assert.ok(!(await shown(page, 'home')) && await shown(page, 'banner'));
  },
  async 'ana: yeşil menü ile gizleme, köşede saat'() {
    const page = await openMain();
    await press(page, 'Enter', 'ArrowDown', 'g');
    assert.strictEqual(await text(page, '#mtitle'), 'Deneme Kanalı 6');
    await shot(page, '32-menu');
    await press(page, 'ArrowDown', 'Enter');
    assert.ok(!(await shown(page, 'menu')));
    assert.strictEqual(await page.evaluate(() => window.EKA.data.named().length), 495);
    assert.ok((await text(page, '#panel .row.focus')).includes('Deneme Kanalı 7'));
    await press(page, 'Backspace', 'PageUp');
    await tunedTo(page, 7);
    await press(page, '6', 'Enter');
    await tunedTo(page, 6);
    await page.reload();
    await page.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
    assert.strictEqual(await page.evaluate(() => window.EKA.data.hiddenCount()), 1);
    await press(page, 't');
    await toRow(page, 'Gizli kanallar');
    await press(page, 'Enter', 'Enter');
    await toRow(page, 'Köşede saat');
    await press(page, 'Enter');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.named().length), 496);
    assert.ok(!(await shown(page, 'cclock')));
    await press(page, 'Backspace', 'Backspace');
    assert.ok(/^\d\d:\d\d$/.test(await text(page, '#cclock')) && await shown(page, 'cclock'));
    await press(page, 'Backspace');
    assert.ok(!(await shown(page, 'cclock')));
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: televizyonun saati geriyse hatırlatma saatleri ekrandaki saate uyar'() {
    const page = await openMain();
    const r = await page.evaluate(() => { const E = window.EKA; E.net.sync(Date.now() + 3600000); const now = Date.now(); return [E.util.clock(E.net.wall()), E.reminders.label(E.reminders.slots(now)[0], now)]; });
    const min = (s) => { const m = /(\d\d):(\d\d)/.exec(s); return m[1] * 60 + Number(m[2]); };
    const gap = (min(r[1]) - min(r[0]) + 1440) % 1440;
    assert.ok(gap > 0 && gap <= 30, r.join());
  },
  async 'ana: gol kutusu ayrıntı gelmeden önceki golün dakikasını yazmaz'() {
    const page = await openMain();
    const box = (goals) => page.evaluate((g) => { window.EKA.live.score({ type: 'goal', side: 'home', view: { home: { name: 'A' }, away: { name: 'B' }, hs: 2, as: 0, status: '38. dakika', channels: [], goals: g } }); return document.getElementById('score').textContent; }, goals);
    const first = { side: 'home', minute: '12', name: 'Birinci', type: '' };
    assert.ok((await box([first])).endsWith('38. dakika'));
    assert.ok((await box([first, { side: 'home', minute: '37', name: 'İkinci', type: '' }])).endsWith('37. dakika, İkinci'));
  },
  async 'ana: hatırlatma sorar, kendiliğinden kanal değiştirmez'() {
    const page = await openMain();
    const fire = () => page.evaluate(() => { const n = window.EKA.reminders.next(); window.EKA.reminders.check(n.t + 1000); });
    await press(page, 'Enter', 'ArrowDown', 'ArrowDown', 'g', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown', 'Enter');
    assert.ok((await text(page, '#toast')).includes('Deneme Kanalı 7 hatırlatılacak'));
    assert.ok(/^(Yarın )?\d\d:(00|30)/.test(await text(page, '#toast')));
    await page.evaluate(() => window.EKA.reminders.init());
    await fire();
    assert.ok((await text(page, '#remind')).includes('Deneme Kanalı 7'));
    await shot(page, '33-hatirlatma');
    await press(page, 'ArrowDown');
    assert.ok(await shown(page, 'remind'), 'soru çıktığı anda basılan tuş sayılmaz');
    await page.waitForTimeout(850);
    await press(page, 'ArrowDown');
    assert.ok(!(await shown(page, 'remind')));
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.at), 4);
    await page.evaluate(() => { const D = window.EKA.data; window.EKA.reminders.add(D.all()[6], Date.now() + 1000); });
    await press(page, 'g');
    await fire();
    assert.ok(!(await shown(page, 'menu')), 'soru gelince menü kapanır');
    await page.waitForTimeout(850);
    await press(page, 'Enter');
    await tunedTo(page, 7);
    await page.evaluate(() => { const D = window.EKA.data; window.EKA.reminders.add(D.all()[2], 1000); window.EKA.reminders.check(Date.now()); });
    assert.ok(!(await shown(page, 'remind')), 'saati çoktan geçen sorulmaz');
    assert.strictEqual(await page.evaluate(() => window.EKA.reminders.next()), null);
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: kanal adları yalnız istenince telefona gider'() {
    const page = await openMain();
    const names = () => reportsOf('EkaTV kanal adları');
    await press(page, 't');
    await toRow(page, 'Kanal adlarını gönder');
    assert.ok((await text(page, '#settings .row.focus')).includes('Kanal adlarını gönder'));
    assert.strictEqual(names().length, 0);
    await press(page, 'Enter');
    await page.waitForFunction(() => /Gönderildi/.test(document.querySelector('#settings .row.focus').textContent));
    assert.strictEqual(names().length, 1);
    const lines = names()[0].split('\n');
    assert.strictEqual(lines.length, 531);
    assert.ok(lines[2].startsWith('1\tDeneme Kanalı 1\t'));
    assert.ok(names()[0].includes('(ad yok)'));
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: türler, tür içinden kanal açma'() {
    const page = await openMain();
    /* Adlar simülatörde uydurmadır; gerçek listeden birkaç ad konur. */
    await page.evaluate(() => { const D = window.EKA.data; const l = D.all(); ['TRT 1', 'TRT HABER HD', 'TRT 3-SPOR', 'A HABER'].forEach((n, i) => { l[i].name = n; }); D.setChannels(l); });
    await press(page, 'Enter', 'ArrowRight', 'ArrowRight');
    await shot(page, '27-turler');
    assert.strictEqual(await text(page, '#panel .row.focus'), '1Ulusal');
    await press(page, 'y', 'ArrowDown', 'Enter');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.favs().length), 0, 'tür favori yapılamaz');
    assert.ok((await text(page, '#count')).includes('Haber: 1 / 2'));
    await shot(page, '28-tur-ici');
    await press(page, 'Backspace');
    assert.strictEqual(await text(page, '#panel .row.focus'), '2Haber');
    await press(page, 'Enter', 'ArrowDown', 'Enter');
    await tunedTo(page, 4);
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: favori sırası değişir ve kalır, kanal tuşları favorilerde gezer'() {
    const page = await openMain();
    await page.evaluate(() => { const D = window.EKA.data; [1, 2, 3].forEach((i) => D.toggleFav(D.all()[i])); });
    const favs = () => page.evaluate(() => window.EKA.data.favs().map((c) => c.major).join());
    await press(page, 'g', 'b', 'ArrowDown', 'ArrowDown', 'ArrowDown');
    await shot(page, '29-tasima');
    assert.strictEqual(await favs(), '3,4,2');
    await press(page, 'Enter');
    assert.ok(await shown(page, 'panel'), 'OK taşımayı bitirir, kanalı açmaz');
    await press(page, 'ArrowUp', 'b', 'ArrowUp', 'Backspace', 'Backspace');
    assert.strictEqual(await favs(), '4,3,2');
    await press(page, 't');
    await toRow(page, 'Kanal tuşları');
    await press(page, 'Enter', 'Backspace', 'PageUp');
    await tunedTo(page, 4);
    await press(page, 'PageDown');
    await tunedTo(page, 2);
    await page.reload();
    await page.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
    assert.strictEqual(await favs(), '4,3,2');
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: hava durumu kapalıyken istek yok, il seçilince HTTP yedeği'() {
    const page = await openMain();
    await press(page, 'Backspace');
    await page.waitForTimeout(300);
    assert.strictEqual(page.weather, undefined);
    assert.ok(!/°/.test(await text(page, '#hdate')));
    await press(page, 't');
    await toRow(page, 'Hava durumu');
    await press(page, 'Enter');
    assert.ok((await text(page, '#settings .row.focus')).startsWith('İstanbul'), 'ilk seçim en kalabalık ilden başlar');
    for (let i = 0; i < 60 && !(await text(page, '#settings .row.focus')).startsWith('Ankara'); i += 1) await press(page, 'ArrowUp');
    await shot(page, '30-il');
    await press(page, 'Enter');
    assert.strictEqual(await text(page, '#settings .row.focus'), 'AnkaraHava durumu');
    await press(page, 'Backspace');
    assert.ok(await shown(page, 'home'), 'ayarlar geldiği ekrana döner');
    await page.waitForFunction(() => document.getElementById('hdate').textContent.includes('12° Yağmurlu'));
    /* Giden adreste ilin koordinatından başka kullanıcıya ait bir şey yoktur. */
    assert.strictEqual(page.weather, 'http://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Europe%2FIstanbul&forecast_days=3&latitude=39.92&longitude=32.85');
    await shot(page, '31-hava');
    page.weatherDown = true;
    await press(page, 't');
    await toRow(page, 'Hava durumu');
    await press(page, 'Enter', 'ArrowDown', 'Enter', 'Backspace');
    await page.waitForFunction(() => window.EKA.weather.note().includes('500'));
    assert.ok(!/°/.test(await text(page, '#hdate')), 'başka ilin değeri gösterilmez');
    assert.deepStrictEqual(page.errors, []);
  },
  async 'ana: kanal değişmezse söyler, Exit her ekranda çıkar ve kanalda kalır'() {
    const page = await openMain(REAL + '&tune=none');
    await press(page, 'PageUp');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('açılamadı'), null, { timeout: 25000 });
    assert.strictEqual(await page.evaluate(() => window.EKA.live.current().major), 5);
    for (const keys of [[], ['Enter'], ['Backspace'], ['r'], ['t']]) {
      const p = await openMain();
      await press(p, ...keys, 'End');
      assert.strictEqual(await p.evaluate(() => window.EKA_SIM.state.exited), 'exit', keys.join());
      assert.strictEqual(await p.evaluate(() => window.EKA_SIM.state.at), 4);
    }
  },
  async 'ana: SEF olmadan da açılır; Menu, Source ve ses televizyonda kalır'() {
    const page = await openMain('?nosef=1');
    assert.strictEqual(await page.evaluate(() => window.EKA.data.all().length), 320);
    assert.deepStrictEqual(page.errors, []);
    const other = await openMain();
    const keys = await other.evaluate(() => window.EKA_SIM.state.keys);
    for (const code of [7, 11, 27, 262, 222, 147]) assert.ok(!keys[code], String(code));
  }
});
if (fs.existsSync(path.join(ROOT, 'dist/sim/EkaTVTickerTest'))) {
  tests['ticker test uygulaması'] = async () => {
    const page = await open(TICKER);
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.source), 0);
    await page.waitForFunction(() => document.getElementById('strip').textContent.includes('açılış'));
    await shot(page, '09-ticker');
    await page.keyboard.press('b');
    assert.ok((await page.evaluate(() => window.EKA_SIM.calls)).includes('run EkaTV'));
    await shot(page, '10-ticker-ac');
    await page.keyboard.press('Backspace');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), 'return');
    assert.deepStrictEqual(page.errors, []);
  };
}

/* Ayrı dosyalardaki denemeler: her biri (araçlar) => { ad: async işlev } döndürür. */
for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith('.e2e.js')).sort()) {
  Object.assign(tests, require('./' + f)({ openMain, open, press, shown, text, shot, tunedTo, toRow, MAIN, REAL }));
}

(async () => {
  browser = await chromium.launch();
  let failed = 0;
  const only = process.argv[2];
  const queue = Object.entries(tests).filter(([n]) => !only || n.includes(only));
  /* Hepsi birden açılırsa makine yavaşlar, süreye bağlı denemeler yanılır. */
  const worker = async () => {
    while (queue.length) {
      const [name, fn] = queue.shift();
      const t = Date.now();
      try { await fn(); console.log('GEÇTİ  ' + name + '  (' + (Date.now() - t) + ' ms)'); } catch (e) { failed++; console.log('KALDI  ' + name + '\n       ' + String(e.message).split('\n').slice(0, 6).join('\n       ')); }
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
