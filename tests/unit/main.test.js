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

test('logo yalnız tam ad eşleşince verilir, logosuz pakette hiç verilmez', () => {
  const { EKA } = load('', APP);
  const want = { 'TRT 1': 'trt1', 'TRT 1 HD': 'trt1', 'TRT2 HD': 'trt2', 'TRT HABER HD': 'trthaber', 'atv HD': 'atv', 'TV 8 HD': 'tv8', 'TV 8 INT': 'tv8int', 'TV8,5': 'tv85', 'TV 8,5 HD': 'tv85',
    'TRT 3-SPOR': 'trt3spor', 'TRT ÇOCUK': 'trtcocuk', 'HABERTÜRK HD': 'haberturk', 'SHOW TÜRK': 'showturk', 'KANAL 7 AVRUPA': 'kanal7avrupa', 'KANAL 7 INT': null, 'MELTEM TV HD': 'meltemtv', 'EURO STAR': 'eurostar', 'STAR TV': 'startv', 'beIN SPORTS 1': 'beinsports1', 'beIN SPORTS 2': null, 'beIN MOVIES TURK': null, 'ASFTV': null, 'TV 1': null, 'ADA TV': null, 'TELE 5': null, 'BRT 2 HD': 'brt2', 'K KARDELEN TV': 'kardelentv', 'HRT TV': 'hrt', 'T.A.Y TV': 'taytv', 'ID': 'investigationdiscovery', 'RDS Social TV 4K test': null, 'TV': null, '360 HD': 'tv360', '24': 'kanal24', constructor: null, 'HD': null };
  for (const n of Object.keys(want)) assert.strictEqual(EKA.logos.id(n), want[n], n);
  const short = { 'KANAL 58 HD': 'K58', 'Deneme Kanalı 41': 'DK41', 'MELODI TV': 'MEL', 'TRT SPOR YILDIZ': 'TSY', 'TV 100': '100', 'HD': 'HD', 'ÇAY TV': 'ÇAY' };
  for (const n of Object.keys(short)) assert.strictEqual(EKA.logos.short(n), short[n], n);
  assert.strictEqual(EKA.logos.id(null), null);
  assert.strictEqual(EKA.logos.file('TRT 1'), null);
});

test('her logo kaynağının bir kanal adı, her kimliğin bir kaynağı var', () => {
  const src = require('../../tools/logos/kaynaklar.json');
  const code = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../packages/core/logos.js'), 'utf8');
  const ids = new Set(Array.from(code.slice(code.indexOf('SAME = {'), code.indexOf('};', code.indexOf('SAME = {'))).matchAll(/: '([a-z0-9]+)'/g), (m) => m[1]));
  assert.deepStrictEqual(Array.from(ids).sort(), Object.keys(src).sort());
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
