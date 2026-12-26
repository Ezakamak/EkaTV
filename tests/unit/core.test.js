'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');

test('attempt istisnayı yakalar, döngüsel nesne gösterilebilir', () => {
  const { EKA } = load();
  assert.deepStrictEqual({ ...EKA.util.attempt(() => { throw new Error('x'); }) }, { ok: false, error: 'Error: x' });
  const a = {}; a.me = a;
  assert.strictEqual(EKA.util.show(a), '{me={}}');
  assert.strictEqual(EKA.util.show('abcdef', 4), 'abc…');
});

test('adım süresi dolarsa akış sürer, geç cevap ikinci kez ilerletmez', async () => {
  const { EKA } = load();
  const seen = [];
  await new Promise((end) => EKA.runSteps([
    { name: 'takılan', timeout: 20, run: (d) => { setTimeout(d, 60); }, onTimeout: () => seen.push('süre') },
    { name: 'patlayan', run: () => { throw new Error('b'); }, onError: () => seen.push('hata') },
    { name: 'son', run: (d) => { seen.push('son'); setTimeout(d, 80); } }
  ], end));
  assert.deepStrictEqual(seen, ['süre', 'hata', 'son']);
});

test('kara kutu: yarım kalan adım işaretlenir, tekrarlanmaz, temizlenir', () => {
  const { EKA } = load();
  EKA.journal.begin('kanal.a');
  let j = new EKA.Journal(EKA.store);
  assert.ok(j.hasCrashed('kanal.a') && !j.hasCrashed('kanal'));
  j.begin('kanal.ab');
  j = new EKA.Journal(EKA.store);
  assert.deepStrictEqual([...j.list()].sort(), ['kanal.a', 'kanal.ab']);
  j.clear();
  assert.strictEqual(new EKA.Journal(EKA.store).list().length, 0);
});

test('kara kutu: normal biten ve istisna atan çağrı iz bırakmaz', () => {
  const { EKA } = load();
  EKA.journal.guard('x', () => 1);
  EKA.journal.guard('y', () => { throw new Error('z'); });
  assert.strictEqual(new EKA.Journal(EKA.store).list().length, 0);
});

test('tuş tekrarı, uzun basış ve bırakma ayrılır', () => {
  const { EKA } = load();
  EKA.orsay.keys.init();
  const r = new EKA.KeyRouter(EKA.orsay.keys.codeToName);
  const got = [];
  r.push({ onKey: (e) => { got.push([e.name, e.repeat, e.isLong]); } });
  r.down(29461, 0); r.down(29461, 200); r.down(29461, 500); r.down(29461, 800); r.down(29461, 1000);
  r.up(29461); r.down(29461, 1100); r.down(4, 1200);
  assert.deepStrictEqual(got.map((x) => x.join()), ['DOWN,false,false', 'DOWN,true,false', 'DOWN,true,false', 'DOWN,true,false', 'DOWN,true,true', 'DOWN,false,false', 'LEFT,false,false']);
});

test('kanal karşılaştırma: DVB üçlüsü öncelikli, veri yoksa karar verilmez', () => {
  const { channels: c } = load().EKA;
  const n = (o) => c.normalize(o);
  assert.strictEqual(c.same(n({ programNumber: 5, transportStreamID: 9 }), n({ major: 2, programNumber: 5, transportStreamID: 9 })), true);
  assert.strictEqual(c.same(n({ major: 1, programNumber: 5, transportStreamID: 9 }), n({ major: 2, programNumber: 5, transportStreamID: 9 })), false);
  assert.strictEqual(c.same(n({ programNumber: -1, transportStreamID: -1 }), n({ programNumber: -1, transportStreamID: -1 })), null);
  assert.strictEqual(c.same(n({ major: 1, minor: 2 }), n({ major: '1', minor: '2' })), true);
  assert.strictEqual(c.same(n({ major: 1, minor: 2 }), n({ major: 1, minor: 3 })), false);
  assert.strictEqual(c.same(n({}), n({})), null);
  assert.strictEqual(n({ major: 0 }).major, 0);
});

test('Status 0 açıklaması kontrol isteğine dayanır', () => {
  const { explain } = load().EKA.net;
  assert.match(explain({ kind: 'ok' }, { kind: 'zero' }), /TLS/);
  assert.match(explain({ kind: 'zero' }, { kind: 'zero' }), /internet bağlantısı/);
  assert.match(explain({ kind: 'ok' }, { kind: 'http', status: 403 }), /TLS kuruldu/);
});
