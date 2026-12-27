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
  const source = () => w.EKA_SIM.calls.filter((c) => c.includes('SetSource')).length;
  w.EKA.orsay.video.restore();
  assert.strictEqual(source(), 0);
  /* Müzik yayını geri getirdi, sonra izleyen kumandadan HDMI seçti: ona dokunulmaz. */
  w.EKA.orsay.video.setSource(43);
  w.EKA.orsay.video.setSource(0);
  w.EKA_SIM.state.source = 31;
  w.EKA.orsay.video.restore();
  assert.strictEqual(w.EKA_SIM.state.source, 31);
});

test('kaynak oynatıcıda kalmışsa çıkışta yayına dönülür', () => {
  const w = load();
  w.EKA_SIM.state.source = 43;
  assert.strictEqual(w.EKA.orsay.video.init(), 0);
  w.EKA.orsay.video.restore();
  assert.strictEqual(w.EKA_SIM.state.source, 0);
});

test('kaynak kodunda tarama, silme veya düzenleme çağrısı yoktur', () => {
  const dir = path.join(ROOT, 'packages/platform-orsay');
  const code = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  for (const bad of [/AutoProgram/i, /DeleteChannel/i, /Channel_?(Delete|Edit|Add|Save|Lock)/i, /DiSEqC/i, /LNB/, /Scan/i, /GetDUID|GetMAC|getDeviceID/i]) {
    assert.doesNotMatch(code, bad);
  }
});

test('webapis -1 döndürürse aktif kanal SEF yolundan okunur', () => {
  const w = load('?current=minus');
  const c = w.EKA.orsay.channel.current();
  assert.strictEqual(c.via, 'SEF');
  assert.strictEqual(c.channel.major, 5);
});

test('hiçbir okuma yoksa aktif kanal ve kanal açma başarılı görünmez', async () => {
  const w = load('?current=minus&nosef=1');
  assert.strictEqual(w.EKA.orsay.channel.current().ok, false);
  w.setTimeout = (f) => setTimeout(f, 0);
  const real = Date.now();
  w.Date = class extends Date { getTime() { return real + (Date.now() - real) * 200; } };
  const r = await new Promise((d) => w.EKA.orsay.channel.tune(w.EKA.channels.normalize({ major: 9, minor: 1 }), w.EKA.journal, d));
  assert.strictEqual(r.ok, false);
});

test('başarısız mod, önceki modun listesiyle karışmaz', async () => {
  const w = load('?stale=1&satmode=2');
  const r = await list(w);
  assert.strictEqual(r.via, 'SEF mod 2');
  assert.deepStrictEqual([...r.probes].filter((p) => p.size).map((p) => p.mode), [2]);
});

test('açılamayan SEF eklentisi her çağrıda yeni nesne üretmez', () => {
  const w = load('?nosef=1');
  let made = 0;
  w.EKA.orsay.plugins.createObject = () => { made += 1; return {}; };
  for (let i = 0; i < 10; i++) w.EKA.orsay.system.volume();
  assert.strictEqual(made, 1);
});

test('ses tuşları iki yoldan da bırakılır; SEF kaydı başarısızsa yedek kullanılır', () => {
  const w = load('?keys=fail');
  w.EKA.orsay.keys.init();
  w.EKA.orsay.keys.registerDefault();
  for (const c of ['unregistKey 7', 'unregistKey 11', 'unregistKey 27', 'registKey 68']) assert.ok(w.EKA_SIM.calls.includes(c), c);
});

test('geç gelen onShow tuş kaydını tazeler', () => {
  const w = load();
  let ready = 0; let again = 0;
  w.EKA.orsay.system.start(() => { ready += 1; }, () => { again += 1; });
  w.onShow(); w.onShow();
  assert.deepStrictEqual([ready, again], [1, 1]);
});

test('oynatma sırasında çıkılırsa oynatıcı durur, yayın kaynağı geri gelir', () => {
  const w = load();
  w.EKA.orsay.video.init();
  w.EKA.orsay.player.probe('http://x/a.mp4', () => {});
  assert.strictEqual(w.EKA_SIM.state.source, 43);
  w.EKA.orsay.player.abort();
  assert.strictEqual(w.EKA_SIM.state.source, 0);
  assert.ok(w.EKA_SIM.calls.includes('Player.Stop'));
});
