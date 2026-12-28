/* global fetch */
'use strict';
/* dist/ içindeki sürümü indirme sunucusuna (Cloudflare R2) koyar. Önce: npm run all
 *   node tools/build/yayinla.js --klasor <klasör>     yalnız sunucudaki düzeni yerelde kurar
 *   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node tools/build/yayinla.js
 *
 * Adresler (https://indir.ekatech.net/):
 *   ekatv/kur.py                       kurulum aracı, hep son sürüm
 *   ekatv/EkaTV.zip                    hepsi bir arada, hep son sürüm (internetsiz kurulum)
 *   ekatv/latest/download/…            son sürümün manifest'i ve kurulum aracı
 *   ekatv/download/v<sürüm>/…          o sürümün dosyaları; bir kez konur, değişmez
 */
const fs = require('fs');
const path = require('path');
const { writeZip, readZip } = require('./zip');

const DIST = path.join(__dirname, '../../dist'), BUCKET = process.env.EKATV_R2_BUCKET || 'ekatech-downloads';
const TYPES = { zip: 'application/zip', json: 'application/json', py: 'text/plain; charset=utf-8', mp3: 'audio/mpeg', mp4: 'video/mp4' };

/** Sunucuya konacak nesneler: önce sürümün dosyaları, en son "son sürüm" adresleri. */
function plan(dist) {
  const read = (file) => fs.readFileSync(path.join(dist, file));
  const manifest = JSON.parse(read('manifest.json')), kinds = manifest.packages.concat(manifest.media);
  for (const p of manifest.packages) {
    // Kanal logoları markadır; kişisel pakette bulunur, yayınlanmaz.
    if (Object.keys(readZip(read(p.file))).some((n) => n.startsWith('logos/'))) throw new Error(p.file + ' kanal logosu içeriyor. "npm run build" ile yeniden derle.');
  }
  const names = ['manifest.json', 'ekatv-install.py', 'widgetlist.xml', 'SHA256SUMS'].concat(kinds.map((k) => k.file)), files = {};
  for (const name of names) files[name] = read(name);
  const fixed = 'ekatv/download/v' + manifest.version + '/', out = [];
  const add = (key, body, cache, name) => out.push({ key, body, cache, name, type: TYPES[key.split('.').pop()] || 'text/plain; charset=utf-8' });
  for (const name of names) add(fixed + name, files[name], 'public, max-age=31536000, immutable');
  const fresh = 'public, max-age=300';
  add('ekatv/latest/download/ekatv-install.py', files['ekatv-install.py'], fresh);
  add('ekatv/latest/download/manifest.json', files['manifest.json'], fresh);
  add('ekatv/EkaTV.zip', writeZip(files), fresh, 'EkaTV-' + manifest.version + '.zip');
  add('ekatv/kur.py', files['ekatv-install.py'], fresh);
  return { version: manifest.version, fixed, objects: out };
}

async function upload({ version, fixed, objects }) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !token) throw new Error('CLOUDFLARE_ACCOUNT_ID ve CLOUDFLARE_API_TOKEN gerekli.');
  const url = (key) => `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${BUCKET}/objects/${key.split('/').map(encodeURIComponent).join('/')}`;
  const auth = { Authorization: 'Bearer ' + token };
  const old = await fetch(url(fixed + 'manifest.json'), { headers: auth });
  if (old.ok && !Buffer.from(await old.arrayBuffer()).equals(objects[0].body)) throw new Error('v' + version + ' daha önce başka içerikle yayınlanmış. Sürüm numarasını yükselt.');
  if (!old.ok && old.status !== 404) throw new Error('R2 yanıtı: ' + old.status);
  for (const o of objects) {
    const headers = Object.assign({ 'Content-Type': o.type, 'Cache-Control': o.cache }, auth);
    if (o.name) headers['Content-Disposition'] = 'attachment; filename="' + o.name + '"';
    const answer = await fetch(url(o.key), { method: 'PUT', headers, body: o.body });
    if (!answer.ok) throw new Error(o.key + ' yüklenemedi: ' + answer.status + ' ' + (await answer.text()).slice(0, 200));
    console.log(o.key.padEnd(66) + String(o.body.length).padStart(9) + ' bayt');
  }
}

async function main(args) {
  const work = plan(DIST);
  if (args[0] !== '--klasor') return upload(work);
  for (const o of work.objects) {
    const target = path.join(args[1], o.key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, o.body);
  }
  console.log('v' + work.version + ': ' + work.objects.length + ' dosya, ' + args[1]);
}

module.exports = { plan };
if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error('Yayınlanamadı: ' + e.message); process.exit(1); });
