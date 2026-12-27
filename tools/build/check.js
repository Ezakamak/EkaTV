'use strict';
/* Üretilen paketleri denetler: ES5, CSS, XML, ZIP düzeni, ikonlar, sahte veri sızıntısı. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const acorn = require('acorn');
const { XMLValidator, XMLParser } = require('fast-xml-parser');
const { readZip } = require('./zip');

const DIST = path.join(__dirname, '..', '..', 'dist');
const errors = [];
const fail = (where, msg) => errors.push(where + ': ' + msg);

// 2013 WebKit'inde (≈535) bulunmayan veya güvenilmeyen CSS
const BAD_CSS = [/display\s*:\s*(grid|flex|inline-flex)/, /backdrop-filter/, /var\(--/, /\bcalc\(/, /@supports/,
  /position\s*:\s*sticky/, /\d(vh|vw)\b/, /object-fit/, /\bgap\s*:/, /\binset\s*:/, /clamp\(/, /aspect-ratio/];
// ES5 sözdizimi geçerli olsa da 2013 motorunda bulunmayan çalışma zamanı API'leri
const BAD_JS = [/\bnew Promise\b/, /\bfetch\(/, /\bnew (Map|Set|WeakMap|Proxy)\b/, /\bSymbol\b/, /Object\.assign\b/,
  /Array\.from\b/, /\.includes\(/, /\.(startsWith|endsWith|padStart|repeat)\(/, /\.closest\(/, /\brequestAnimationFrame\b/];
const REQUIRED = ['config.xml', 'index.html', 'widget.info', 'app.js', 'app.css'];
const ICONS = { ThumbIcon: [106, 87], BigThumbIcon: [115, 95], ListIcon: [85, 70], BigListIcon: [95, 78] };

function checkXml(where, text) {
  const r = XMLValidator.validate(text);
  if (r !== true) { fail(where, 'geçersiz XML: ' + r.err.msg); return null; }
  return new XMLParser({ ignoreAttributes: false }).parse(text);
}

function checkZip(p) {
  const buf = fs.readFileSync(path.join(DIST, p.file));
  const at = (n) => p.file + '/' + n;
  if (buf.length !== p.size) fail(p.file, 'boyut manifest ile uyuşmuyor');
  if (crypto.createHash('sha256').update(buf).digest('hex') !== p.sha256) fail(p.file, 'SHA-256 uyuşmuyor');
  const files = readZip(buf);
  for (const r of REQUIRED) if (!files[r]) fail(p.file, r + ' kök dizinde yok');
  for (const n of Object.keys(files)) {
    if (!/^[A-Za-z0-9_./-]+$/.test(n) || n.includes('..') || n.startsWith('/')) fail(at(n), 'uygunsuz dosya adı');
    if (/simulator/i.test(n)) fail(at(n), 'simülatör dosyası pakete girmiş');
  }
  const js = files['app.js'].toString();
  if (/[^\x00-\x7f]/.test(js)) fail(at('app.js'), 'ASCII dışı karakter var');
  try { acorn.parse(js, { ecmaVersion: 5 }); } catch (e) { fail(at('app.js'), 'ES5 değil: ' + e.message); }
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const re of BAD_JS) if (re.test(code)) fail(at('app.js'), 'eski motorda yok: ' + re);
  if (/SIMULATOR|FAKE_CHANNEL/.test(code)) fail(at('app.js'), 'simülatör verisi pakete girmiş');
  const css = files['app.css'].toString().replace(/\/\*[\s\S]*?\*\//g, '');
  for (const re of BAD_CSS) if (re.test(css)) fail(at('app.css'), 'eski motorda yok: ' + re);

  for (const m of css.matchAll(/url\(([^)]+)\)/g)) if (!files[m[1]]) fail(at('app.css'), 'eksik dosya: ' + m[1]);
  for (const m of code.matchAll(/'(assets\/[^']+\.[a-z0-9]+)'/g)) if (!files[m[1]]) fail(at('app.js'), 'eksik dosya: ' + m[1]);

  const html = files['index.html'].toString();
  if (/https?:\/\//.test(html)) fail(at('index.html'), 'uzak kaynak kullanıyor');
  for (const m of html.matchAll(/(?:src|href)="(?!\$MANAGER_WIDGET|javascript:)([^"#]+)"/g)) {
    if (!files[m[1]]) fail(at('index.html'), 'eksik dosya: ' + m[1]);
  }
  const cfg = checkXml(at('config.xml'), files['config.xml'].toString());
  if (cfg) {
    const text = (v) => (v && typeof v === 'object' ? v['#text'] : v);
    for (const tag of Object.keys(ICONS)) {
      const png = files[text(cfg.widget[tag])];
      if (!png) { fail(at('config.xml'), tag + ' dosyası yok'); continue; }
      const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
      if (size.join() !== ICONS[tag].join()) fail(at('config.xml'), tag + ' boyutu ' + size);
    }
    const res = /Screen Resolution\s*=\s*(\d+)x(\d+)/.exec(files['widget.info'].toString());
    if (!res || +res[1] !== +text(cfg.widget.width) || +res[2] !== +text(cfg.widget.height)) {
      fail(p.file, 'widget.info ve config.xml çözünürlüğü farklı');
    }
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
manifest.packages.forEach(checkZip);
const list = checkXml('widgetlist.xml', fs.readFileSync(path.join(DIST, 'widgetlist.xml'), 'utf8'));
if (list) {
  for (const w of [].concat(list.rsp.list.widget)) {
    const p = manifest.packages.find((x) => x.id === w['@_id']);
    if (!p || +w.compression['@_size'] !== fs.statSync(path.join(DIST, p.file)).size) fail('widgetlist.xml', w['@_id'] + ' boyutu yanlış');
  }
}
const installer = fs.readFileSync(path.join(DIST, 'ekatv-install.py'), 'utf8');
if (!installer.includes('INSTALLER_VERSION = \'' + manifest.version + '\'')) fail('ekatv-install.py', 'INSTALLER_VERSION sürümle aynı değil');
if (errors.length) { console.error('PAKET DENETİMİ BAŞARISIZ\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('Paket denetimi geçti: ' + manifest.packages.map((p) => p.file).join(', '));
