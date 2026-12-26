'use strict';
/* Simülatörü Chromium'da kumanda tuşlarıyla sürer. Gerçek televizyon testi DEĞİLDİR. */
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'test-results');
const PAGE = 'file://' + path.join(ROOT, 'dist/sim/EkaTVDiagnostics/index.html');
const TICKER = 'file://' + path.join(ROOT, 'dist/sim/EkaTVTickerTest/index.html');
fs.mkdirSync(SHOTS, { recursive: true });

let browser;
const reports = [];

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  /* Dış ağa çıkılmaz; HTTPS bilerek başarısız edilerek eski TLS durumu taklit edilir. */
  await page.route(/^https?:/, (r) => {
    const u = r.request().url();
    const h = { 'Access-Control-Allow-Origin': '*' };
    if (u.startsWith('https:')) return r.abort('failed');
    if (u.includes('10.255.255.1')) return undefined;
    if (u.endsWith('/ekatv/report')) { reports.push(r.request().postData()); return r.fulfill({ status: 200, headers: h, body: '{"ok":true}' }); }
    if (u.includes('/smp_2_')) return r.fulfill({ headers: h, body: '<root><SCPDURL>/smp_3_</SCPDURL></root>' });
    if (u.includes('/smp_3_')) return r.fulfill({ headers: h, body: '<action><name>SetMainTVChannel</name></action><action><name>GetChannelListURL</name></action>' });
    return r.fulfill({ headers: h, body: '{"ok":true}' });
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.row.focus') || document.getElementById('strip'));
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
    assert.strictEqual(reports.length, 1);
    assert.ok(reports[0].includes('B.degistir GECTI') && reports[0].includes('--- Günlük ---'));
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
if (fs.existsSync(path.join(ROOT, 'dist/sim/EkaTVTickerTest'))) {
  tests['ticker test uygulaması'] = async () => {
    const page = await open(TICKER);
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.source), 0);
    await page.waitForFunction(() => document.getElementById('strip').textContent.includes('açılış'));
    await shot(page, '09-ticker');
    await page.keyboard.press('Backspace');
    assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), 'return');
    assert.deepStrictEqual(page.errors, []);
  };
}

(async () => {
  browser = await chromium.launch();
  let failed = 0;
  const only = process.argv[2];
  await Promise.all(Object.entries(tests).filter(([n]) => !only || n.includes(only)).map(async ([name, fn]) => {
    const t = Date.now();
    try { await fn(); console.log('GEÇTİ  ' + name + '  (' + (Date.now() - t) + ' ms)'); } catch (e) { failed++; console.log('KALDI  ' + name + '\n       ' + String(e.message).split('\n').slice(0, 6).join('\n       ')); }
  }));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
