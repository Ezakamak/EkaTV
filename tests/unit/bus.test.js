'use strict';
/* EGO cevapları 28.12.2026 akşamı kaydedildi; plakalar değiştirildi. */
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');
const B = () => load('', 'apps/ekatv/app.json').EKA.bus;
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
const NOW = Date.parse('2026-12-28T20:02:30Z');
const LIVE = JSON.stringify({ table: [
  { arac_no: '-', sure: 'Sonraki Hareket Saati İlk Duraktan\n23:05 / 1 dk Sonra', detay: '', hat_kod: '240', hat_ad: 'BATIKENT METRO-ÇEŞME' },
  { arac_no: '10-212', plaka_no: '06 AA 0001', durak_sira_no: '1', secili_durak_sira_no: '35', saniye: '1405', sure: '24 dk', durum: '', doluluk: { message: 'no data' }, hat_kod: '240', hat_ad: 'BATIKENT METRO-ÇEŞME' },
  { arac_no: '10-207', plaka_no: '06 AA 0002', durak_sira_no: '41', secili_durak_sira_no: '35', saniye: '999999', sure: 'Geçti', durum: 'gecti', hat_kod: '240' },
  { arac_no: '10-3', saniye: 120, durak_sira_no: 33, secili_durak_sira_no: 35, hat_kod: '240' }
], message: '', status: 'TRUE' });

test('otobüs: canlı araçlar yakından uzağa, geçen sayılmaz, tarife ayrı', () => {
  same(B().board(LIVE, NOW), { buses: [{ id: '10-3', at: NOW + 120000, stops: 2 }, { id: '06 AA 0001', at: NOW + 1405000, stops: 34 }], planned: '23:05', name: 'Batıkent Metro-Çeşme' });
});
test('otobüs: okunamayan cevap null, boş cevap boştur', () => {
  for (const t of ['', '<html>Request Rejected</html>', '[]', '{"status":"TRUE"}', '{"table":[],"message":"Bakım","status":"FALSE"}']) assert.strictEqual(B().board(t, NOW), null, t);
  same(B().board('{"table":[],"message":"","status":"TRUE"}', NOW), { buses: [], planned: '', name: '' });
});
test('otobüs: durak adı ve hatlar; raylı hatlar atlanır', () => {
  assert.strictEqual(B().stopName('{"table":[{"ad":"MUTLU GÜNLER SİTESİ"}],"status":"TRUE"}'), 'Mutlu Günler Sitesi');
  assert.strictEqual(B().stopName('{"table":[],"status":"TRUE"}'), '');
  assert.strictEqual(B().stopName('bozuk'), null);
  same(B().lines(JSON.stringify({ table: [{ tur: 'EGO, OTOBÜS', kod: '240', ad: 'BATIKENT METRO-ÇEŞME' }, { tur: 'METRO, METRO', kod: 'M3', ad: 'X' }] })), [{ code: '240', name: 'Batıkent Metro-Çeşme' }]);
});
test('otobüs: sorma aralığı', () => {
  const b = B();
  assert.deepStrictEqual([3, 12, 30].map((m) => b.pace(NOW + m * 60000, NOW, 0)), [20000, 30000, 60000]);
  assert.strictEqual(b.pace(0, NOW, 0), 90000);
  assert.deepStrictEqual([1, 2, 9].map((n) => b.pace(0, NOW, n)), [20000, 40000, 300000]);
  assert.ok(b.lineUrl('220-7', '20458').startsWith('https://egocptsrvand.ego.gov.tr/mblSrv14/service.asp?FNC=Otobus&'));
});
