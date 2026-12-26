'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');
const APP = 'apps/ekatv/app.json';

test('kanal türü addan çıkarılır', () => {
  const { EKA } = load('', APP);
  const want = {
    'TRT 1': 'ulusal', 'TRT HABER HD': 'haber', 'TRT AVAZ HD': 'ulusal', 'TRT 3-SPOR': 'spor', 'TRT2 HD': 'ulusal', 'TRT MUZIK': 'muzik', 'TRT SPOR YILDIZ': 'spor',
    'TV 8 INT': 'ulusal', 'TELE 1 HD': 'haber', 'TRT ÇOCUK': 'cocuk', 'TRT Diyanet Çocuk': 'cocuk', 'TRT BELGESEL': 'belgesel', '24 HD': 'haber', 'HABERTÜRK': 'haber',
    'A SPOR HD': 'spor', 'atv HD': 'ulusal', 'RADYO 7': 'radyo', 'Kral Pop TV': 'muzik', 'ALIŞVERİŞ TV': 'alisveris', 'Semerkand': 'dini', 'KANAL 7 HD': 'ulusal',
    'XYZ TV': 'diger', 'KANAL 24 HD': 'haber', 'STARGATE': 'diger', '360 HD': 'ulusal', 'Deneme 360': 'diger', 'Test 24': 'diger'
  };
  for (const n of Object.keys(want)) assert.strictEqual(EKA.groups.of(n), want[n], n);
});

test('türler: boş tür yok, adsız atlanır, HD ek listedir', () => {
  const { EKA } = load('', APP);
  const g = EKA.groups.build([{ n: 'TRT HABER HD' }, { n: null }, { n: 'TRT 1' }], (c) => c.n);
  assert.deepStrictEqual(Array.from(g, (x) => x.title + x.items.length), ['Ulusal1', 'Haber1', 'HD ve 4K1']);
});

test('81 il, hepsi Türkiye sınırları içinde', () => {
  const { EKA } = load('', APP);
  assert.strictEqual(EKA.cities.list.length, 81);
  for (const c of EKA.cities.list) assert.ok(c.lat > 35.8 && c.lat < 42.2 && c.lon > 25.6 && c.lon < 44.9, c.name);
  assert.strictEqual(EKA.cities.find('Şanlıurfa').lat, '37.17');
  assert.strictEqual(EKA.cities.find(''), null);
});
