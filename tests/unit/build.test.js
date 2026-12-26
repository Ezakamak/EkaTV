'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { writeZip, readZip } = require('../../tools/build/zip');
const { widgetlist } = require('../../tools/build/build');

test('ZIP yazılıp aynen okunur ve tekrarlanabilir', () => {
  const files = { 'config.xml': Buffer.from('a'.repeat(5000)), 'x.png': Buffer.from([1, 2, 3]), 'boş.txt': Buffer.alloc(0) };
  const a = writeZip(files);
  assert.ok(a.equals(writeZip(files)));
  const back = readZip(a);
  for (const n of Object.keys(files)) assert.ok(files[n].equals(back[n]), n);
});

test('bozuk ZIP fark edilir', () => {
  const z = writeZip({ a: Buffer.from('bcd') });
  z[31] ^= 255;
  assert.throws(() => readZip(z), /CRC/);
});

test('widgetlist özel karakterleri kaçırır', () => {
  const x = widgetlist([{ id: 'A', title: 'a&b <c>', description: 'd', size: 5, file: 'A.zip' }], '1.2.3.4');
  assert.match(x, /a&amp;b &lt;c&gt;/);
  assert.match(x, /<download>http:\/\/1\.2\.3\.4\/A\.zip<\/download>/);
});
