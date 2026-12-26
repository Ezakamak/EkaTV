'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { load, ROOT } = require('./helpers');

const list = (w) => new Promise((d) => w.EKA.orsay.channel.load(w.EKA.journal, null, d));

test('SEF listesi: uydu modu yoklanarak bulunur, izlenen kanal içindedir', async () => {
  const w = load('?satmode=7&channels=50');
  const r = await list(w);
  assert.ok(r.ok && r.hasCurrent);
  assert.strictEqual(r.via, 'SEF mod 7');
  assert.strictEqual(r.channels.length, 50);
  assert.strictEqual(r.channels[3].program, 1003);
});

test('SEF yoksa webapis listesi bitiş indeksiyle istenir', async () => {
  const w = load('?nosef=1&satmode=3');
  const r = await list(w);
  assert.ok(r.ok);
  assert.strictEqual(r.via, 'webapis mod 3');
  assert.strictEqual(r.channels.length, 320);
});

test('kanal yoksa başarısızlık nedeniyle döner, sahte liste üretilmez', async () => {
  const w = load('?satmode=99');
  const r = await list(w);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.channels.length, 0);
});

test('kanal açma yalnız aktif kanal değişince başarılıdır', async () => {
  const w = load();
  const target = w.EKA.channels.normalize({ major: 9, minor: 65534 });
  const r = await new Promise((d) => w.EKA.orsay.channel.tune(target, w.EKA.journal, d));
  assert.ok(r.ok);
  assert.strictEqual(r.method, 'webapis.tune');
  assert.strictEqual(w.EKA_SIM.state.at, 8);
});

test('küçük pencere: 1280x720 tasarım 960x540 tabanına çevrilir, onHide korunur', () => {
  const w = load();
  const V = w.EKA.orsay.video;
  let mine = 0;
  w.onHide = () => { mine += 1; };
  V.init();
  V.setRect(V.rects[0], 400, 200, 640, 360);
  assert.deepStrictEqual([...w.EKA_SIM.state.rect], [300, 150, 480, 270]);
  w.onHide();
  assert.strictEqual(mine, 1);
  assert.ok(w.EKA_SIM.calls.includes('webapis.onHide'));
  V.restore();
  assert.deepStrictEqual([...w.EKA_SIM.state.rect], [-1, 0, 0, 0]);
});

test('hiçbir şeye dokunulmadıysa çıkışta kaynak değiştirilmez', () => {
  const w = load();
  w.EKA.orsay.video.init();
  const before = w.EKA_SIM.calls.length;
  w.EKA.orsay.video.restore();
  assert.strictEqual(w.EKA_SIM.calls.length, before);
});

test('kaynak kodunda tarama, silme veya düzenleme çağrısı yoktur', () => {
  const dir = path.join(ROOT, 'packages/platform-orsay');
  const code = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  for (const bad of [/AutoProgram/i, /DeleteChannel/i, /Channel_?(Delete|Edit|Add|Save|Lock)/i, /DiSEqC/i, /LNB/, /Scan/i, /GetDUID|GetMAC|getDeviceID/i]) {
    assert.doesNotMatch(code, bad);
  }
});
