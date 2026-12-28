'use strict';
/* Otobüs kutusu: EGO taklit edilir, plakalar uydurmadır. */
const assert = require('assert');

module.exports = ({ openMain, press, shown, text, shot, toRow, REAL }) => {
  const DAY = '2026-12-28T23:02:30+03:00';
  /* eta: hat -> yaklaşan araçların saniyeleri. */
  const start = async (eta) => {
    const page = await openMain(REAL, DAY);
    const ego = page.ego = { eta, down: false, hits: [] };
    await page.route(/egocptsrvand\.ego\.gov\.tr/, (r) => {
      const u = new URL(r.request().url()).searchParams;
      ego.hits.push(u.get('FNC') + (u.get('HAT') ? ' ' + u.get('HAT') : ''));
      if (ego.down) return r.abort('failed');
      const line = u.get('HAT');
      const table = {
        Durak: () => (u.get('KOD') === '20458' ? [{ kod: '20458', ad: 'MUTLU GÜNLER SİTESİ' }] : []),
        DuraktanGecenHatlar: () => ['240', '241'].map((kod) => ({ tur: 'EGO, OTOBÜS', kod, ad: 'BATIKENT METRO-ÇEŞME' })),
        Otobus: () => [{ arac_no: '-', sure: 'Sonraki Hareket Saati İlk Duraktan\n23:20 / 17 dk Sonra', hat_kod: line, hat_ad: 'BATIKENT METRO-ÇEŞME' }].concat((ego.eta[line] || []).map((s, i) => (
          { arac_no: '1-' + i, plaka_no: '06 AA ' + i, saniye: String(s), durak_sira_no: String(33 - i * 20), secili_durak_sira_no: '35', durum: '', hat_kod: line, hat_ad: 'BATIKENT METRO-ÇEŞME' })))
      }[u.get('FNC')]();
      return r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ table, message: '', status: 'TRUE' }) });
    });
    return page;
  };
  const wait = async (page, sel, part) => {
    for (let i = 0; i < 40; i += 1) { if ((await text(page, sel)).includes(part)) return; await page.waitForTimeout(100); }
    throw new Error(sel + ' içinde yok: ' + part + ' / ' + await text(page, sel));
  };
  const settle = async (page, ms) => { await page.clock.runFor(ms); await page.waitForTimeout(250); };
  const pick = async (page) => {
    await press(page, 't');
    await toRow(page, 'Ankara otobüsü');
    await press(page, 'Enter', '2', '0', '4', '5', '8');
    await wait(page, '#setbox', '241');
    await press(page, 'ArrowDown', 'Enter');
  };

  return {
    async 'otobüs: kapalı gelir, ayardan durak ve hat seçilince yayının üstünde durur'() {
      const page = await start({ 240: [250, 1030] });
      await settle(page, 25000);
      assert.deepStrictEqual(page.ego.hits, [], 'açılmadan istek gönderilmez');
      assert.ok(!(await shown(page, 'bus')));
      await press(page, 't');
      await toRow(page, 'Ankara otobüsü');
      assert.ok((await text(page, '#settings .row.focus')).startsWith('Kapalı'));
      await press(page, 'Enter', '9', '9', '9', '9', '9');
      await wait(page, '#sethelp', 'Bu numarada durak yok');
      await press(page, '2', '0', '4');
      assert.ok((await text(page, '#settings .row.focus')).includes('204_'));
      await press(page, '5', '8');
      await wait(page, '#setbox', '241');
      await press(page, 'ArrowDown', 'Enter', 'ArrowDown', 'Enter');
      await shot(page, '40-otobus-ayar');
      await press(page, 'Backspace', 'Backspace');
      await wait(page, '#busnote', 'dakika kaldı');
      assert.strictEqual(await text(page, '#busnote'), '240 — Batıkent Metro-Çeşme' + '4 dakika kaldı' + '2 durak uzaklıkta' + 'Sonraki araç: 17 dakika');
      await shot(page, '41-otobus-haber');
      await settle(page, 13000);
      assert.ok(!(await shown(page, 'busnote')));
      await wait(page, '#bus', '23:20tarifeli kalkış');
      assert.ok(/^240[34] dk2 durak241/.test(await text(page, '#bus')), await text(page, '#bus'));
      assert.ok((await text(page, '#bus')).endsWith('Mutlu Günler Sitesi'));
      await shot(page, '42-otobus-kutu');
      assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.source), 0, 'yayın kesilmez');
      await press(page, 'Backspace');
      assert.ok(await shown(page, 'home') && !(await shown(page, 'bus')));
      assert.ok((await text(page, '#home')).includes('240  ·  '));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'otobüs: aynı araç aynı dakikada bir kez söylenir; bağlantı kopunca eski süre canlı gibi durmaz'() {
      const page = await start({ 240: [590] });
      await pick(page);
      await press(page, 'Backspace', 'Backspace');
      await wait(page, '#busnote', '9 dakika kaldı');
      await settle(page, 13000);
      page.ego.eta = { 240: [540] };
      await settle(page, 40000);
      assert.ok(!(await shown(page, 'busnote')), 'yinelenmez');
      page.ego.eta = { 240: [200] };
      for (let i = 0; i < 14 && !(await shown(page, 'busnote')); i += 1) await settle(page, 5000);
      assert.ok((await text(page, '#busnote')).includes('3 dakika kaldı'), '5 dakika eşiği');
      await settle(page, 13000);
      page.ego.down = true;
      await settle(page, 95000);
      assert.ok(/ bilgisi$/.test(await text(page, '#bus')), await text(page, '#bus'));
      const hits = page.ego.hits.length;
      await settle(page, 130000);
      assert.ok((await text(page, '#bus')).includes('Bilgi alınamıyor') && !/\d dk/.test(await text(page, '#bus')), await text(page, '#bus'));
      assert.ok(page.ego.hits.length - hits <= 3, 'hata olunca seyrek sorar');
      assert.deepStrictEqual(page.errors, []);
    },
    async 'otobüs: kapatınca kutu da istekler de biter'() {
      const page = await start({ 240: [2000] });
      await pick(page);
      await press(page, 'Backspace', 'Backspace');
      await wait(page, '#bus', '33 dk');
      await press(page, 't');
      await toRow(page, 'Ankara otobüsü');
      await press(page, 'Enter', 'Enter');
      assert.ok((await text(page, '#settings .row.focus')).startsWith('Kapalı'));
      const hits = page.ego.hits.length;
      await press(page, 'Backspace', 'Backspace');
      await settle(page, 200000);
      assert.strictEqual(page.ego.hits.length, hits);
      assert.ok(!(await shown(page, 'bus')));
      assert.deepStrictEqual(page.errors, []);
    }
  };
};
