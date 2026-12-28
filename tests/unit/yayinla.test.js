'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { plan } = require('../../tools/build/yayinla');
const { writeZip, readZip } = require('../../tools/build/zip');

function dist(inside) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekatv-'));
  fs.writeFileSync(path.join(dir, 'EkaTV_1.zip'), writeZip(inside));
  fs.writeFileSync(path.join(dir, 'a.mp3'), 'ses');
  fs.writeFileSync(path.join(dir, 'ekatv-install.py'), 'print()');
  fs.writeFileSync(path.join(dir, 'SHA256SUMS'), '');
  fs.writeFileSync(path.join(dir, 'widgetlist.xml'), '');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: '1.2.3', packages: [{ file: 'EkaTV_1.zip' }], media: [{ file: 'a.mp3' }] }));
  return dir;
}

test('yayın: sürüm dosyaları önce, "son sürüm" adresleri en son konur', () => {
  const { objects } = plan(dist({ 'index.html': Buffer.from('x') })), keys = objects.map((o) => o.key);
  const first = keys.findIndex((k) => !k.startsWith('ekatv/download/v1.2.3/'));
  assert.deepStrictEqual(keys.slice(first), ['ekatv/latest/download/ekatv-install.py', 'ekatv/latest/download/manifest.json', 'ekatv/EkaTV.zip', 'ekatv/kur.py']);
  assert.strictEqual(keys[0], 'ekatv/download/v1.2.3/manifest.json');
  assert.ok(objects.slice(0, first).every((o) => /immutable/.test(o.cache)) && objects.slice(first).every((o) => /max-age=300$/.test(o.cache)));
  const all = objects.find((o) => o.key === 'ekatv/EkaTV.zip');
  assert.strictEqual(all.name, 'EkaTV-1.2.3.zip');
  assert.deepStrictEqual(Object.keys(readZip(all.body)).sort(), ['EkaTV_1.zip', 'SHA256SUMS', 'a.mp3', 'ekatv-install.py', 'manifest.json', 'widgetlist.xml']);
});

test('yayın: kanal logolu kişisel paket reddedilir', () => {
  assert.throws(() => plan(dist({ 'index.html': Buffer.from('x'), 'logos/trt1.png': Buffer.from('x') })), /kanal logosu/);
});
