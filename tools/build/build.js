'use strict';
/*
 * apps/<ad>/app.json tarifinden televizyon paketi üretir.
 *   dist/<Id>_<sürüm>_Europe_<tarih>.zip  televizyona giden paket (simülatör kodu içermez)
 *   dist/tv/<Id>/          aynı paketin açık hali
 *   dist/sim/<Id>/         tarayıcı simülatörü (SIMULATOR ibareli)
 *   dist/manifest.json, dist/widgetlist.xml, dist/SHA256SUMS, dist/ekatv-install.py
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeZip } = require('./zip');

const ROOT = path.join(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');
// --logolar: kişisel paket. Kanal logoları marka olduğu için yayınlanan pakete girmez. bkz. tools/logos/hazirla.js
const LOGOS = process.argv.includes('--logolar') ? path.join(ROOT, 'ozel', 'logolar') : null;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

// Orsay sürüm biçimi 0.100 gibidir; her sürümde artmazsa TV güncellemeyi atlayabilir.
const [vMajor, vMinor, vPatch] = pkg.version.split('.').map(Number);
const TV_VERSION = vMajor + '.' + String(vMinor * 100 + vPatch).padStart(3, '0');
// Bazı televizyonlar SDK'nın Ad_sürüm_Bölge_YYYYAAGG.zip adlandırmasını bekliyor.
const zipName = (id) => id + '_' + TV_VERSION + '_Europe_' + pkg.releaseDate + '.zip';
// Televizyon .js dosyasını Latin-1 okuyabildiği için kaynak saf ASCII'ye çevrilir.
const ascii = (s) => s.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function bundle(files) {
  return files.map((f) => '/* ' + f + ' */\n' + read(f).trimEnd() + '\n').join('\n');
}

function writeTree(dir, files) {
  for (const name of Object.keys(files)) {
    if (name.endsWith('/')) continue;
    const dest = path.join(dir, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, files[name]);
  }
}

function buildApp(name) {
  const dir = 'apps/' + name;
  const app = JSON.parse(read(dir + '/app.json'));
  const fill = (s) => s.replace(/\{\{version\}\}/g, pkg.version).replace(/\{\{tvversion\}\}/g, TV_VERSION);
  const files = {};
  const logos = LOGOS && app.scripts.includes('packages/core/logos.js') ? fs.readdirSync(LOGOS).filter((f) => /^[a-z0-9]+\.png$/.test(f)).sort() : [];
  files['app.js'] = Buffer.from(ascii(fill(bundle(app.scripts))
    .replace('{};/*LOGOLAR*/', JSON.stringify(Object.fromEntries(logos.map((f) => [f.slice(0, -4), 1]))) + ';')));
  files['app.css'] = Buffer.from(bundle(app.styles));
  const html = fill(read(dir + '/index.html'));
  files['index.html'] = Buffer.from(html.replace('<!--SIM-->\n', ''));
  files['config.xml'] = Buffer.from(fill(read(dir + '/config.xml')));
  files['widget.info'] = Buffer.from(read(dir + '/widget.info'));
  for (const f of fs.readdirSync(path.join(ROOT, dir, 'assets')).sort()) {
    files['assets/'] = Buffer.alloc(0); // çalıştığı bilinen paketlerde klasör girdisi de var
    files['assets/' + f] = fs.readFileSync(path.join(ROOT, dir, 'assets', f));
  }
  for (const f of logos) {
    files['logos/'] = Buffer.alloc(0);
    files['logos/' + f] = fs.readFileSync(path.join(LOGOS, f));
  }
  writeTree(path.join(DIST, 'tv', app.id), files);
  const zip = writeZip(files);
  fs.writeFileSync(path.join(DIST, zipName(app.id)), zip);

  // Simülatör: aynı paket + sahte Orsay katmanı. ZIP'e asla girmez.
  const sim = Object.assign({}, files);
  sim['simulator.js'] = Buffer.from(read('packages/platform-browser/simulator.js'));
  sim['index.html'] = Buffer.from(html
    .replace(/^.*\$MANAGER_WIDGET.*\n/gm, '')
    .replace('<!--SIM-->', '<script src="simulator.js"></script>'));
  writeTree(path.join(DIST, 'sim', app.id), sim);

  return {
    id: app.id, title: app.title, description: app.description,
    file: zipName(app.id), size: zip.length, sha256: sha256(zip), default: app.default === true
  };
}

function widgetlist(packages, host) {
  const items = packages.map((p) =>
    '<widget id="' + xml(p.id) + '">\n<title>' + xml(p.title) + '</title>\n' +
    '<compression type="zip" size="' + p.size + '"/>\n<description>' + xml(p.description) + '</description>\n' +
    '<download>http://' + host + '/' + p.file + '</download>\n</widget>\n').join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rsp stat="ok">\n<list>\n' + items + '</list>\n</rsp>\n';
}

function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  const apps = fs.readdirSync(path.join(ROOT, 'apps'))
    .filter((n) => fs.existsSync(path.join(ROOT, 'apps', n, 'app.json'))).sort();
  const packages = apps.map(buildApp);
  // Oynatma testi için telefonun sunduğu küçük medya dosyaları (kendi ürettiğimiz test deseni)
  const media = [['ekatv-test.mp4', 'video/mp4'], ['ekatv-test.mp3', 'audio/mpeg']].map(([file, type]) => {
    const data = fs.readFileSync(path.join(ROOT, 'tools/testing/media', file));
    fs.writeFileSync(path.join(DIST, file), data);
    return { file, type, size: data.length, sha256: sha256(data) };
  });
  fs.writeFileSync(path.join(DIST, 'manifest.json'),
    JSON.stringify({ schema: 1, version: pkg.version, packages, media }, null, 2) + '\n');
  fs.writeFileSync(path.join(DIST, 'widgetlist.xml'), widgetlist(packages.filter((p) => p.default), '172.20.10.1'));
  const installer = path.join(ROOT, 'tools/installer/ekatv_install.py');
  if (fs.existsSync(installer)) fs.copyFileSync(installer, path.join(DIST, 'ekatv-install.py'));
  const sums = fs.readdirSync(DIST).filter((f) => fs.statSync(path.join(DIST, f)).isFile()).sort()
    .map((f) => sha256(fs.readFileSync(path.join(DIST, f))) + '  ' + f + '\n').join('');
  fs.writeFileSync(path.join(DIST, 'SHA256SUMS'), sums);
  for (const p of packages) console.log(p.file.padEnd(46) + String(p.size).padStart(8) + ' bayt  ' + p.sha256.slice(0, 16));
}

module.exports = { widgetlist };
if (require.main === module) main();
