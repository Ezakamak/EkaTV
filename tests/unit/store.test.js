'use strict';
/* Televizyonun dosya sistemi: yarım kalan yazma ayarları silmez, büyük veri ayrı dosyadadır. */
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');

function open(files) {
  const w = load('');
  w.curWidget = { id: 'EkaTV' };
  w.FileSystem = function () {
    this.isValidCommonPath = () => 1;
    this.openCommonFile = (path, mode) => {
      if (mode === 'r') { return path in files ? { readAll: () => files[path] } : null; }
      return { writeAll: (t) => { files[path] = t; } };
    };
    this.closeCommonFile = () => {};
  };
  return w.EKA.orsay.system.openStore;
}

test('yazarken elektrik kesilirse açılıştaki yedek kullanılır', () => {
  const files = {};
  const store = open(files);
  store().set('favs', ['a', 'b']);
  store().set('banner', 5);
  files['EkaTV/ekatv.json'] = files['EkaTV/ekatv.json'].slice(0, 20);
  const s = store();
  assert.strictEqual(s.kind, 'FileSystem');
  assert.strictEqual(JSON.stringify(s.get('favs')), '["a","b"]');
  s.set('favs', ['c']);
  assert.strictEqual(JSON.stringify(store().get('favs')), '["c"]');
});

test('her ad ayrı dosyadır', () => {
  const files = {};
  const store = open(files);
  store('onbellek').set('news', 'uzun');
  store().set('favs', []);
  assert.ok(!files['EkaTV/ekatv.json'].includes('uzun'));
  assert.strictEqual(store('onbellek').get('news'), 'uzun');
});
