'use strict';
/* Paketteki gerçek kaynakları, tarayıcısız sahte Orsay penceresinde çalıştırır. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');

function load(search, app0) {
  const store = {};
  const w = {
    location: { search: search || '' }, setTimeout, clearTimeout, setInterval, clearInterval, JSON, Date, Math, parseInt, isNaN, String, Error, RegExp,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  };
  w.window = w;
  vm.createContext(w);
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, (app0 || 'apps/diagnostics/app.json')), 'utf8'));
  const files = ['packages/platform-browser/simulator.js'].concat(app.scripts.filter((f) => /^packages\/(core|platform-orsay)/.test(f)));
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  w.EKA.orsay.plugins.createObject = w.EKA_SIM.plugin;
  w.EKA.store = w.EKA.orsay.system.openStore();
  w.EKA.cache = w.EKA.orsay.system.openStore('onbellek');
  w.EKA.journal = new w.EKA.Journal(w.EKA.store);
  return w;
}
module.exports = { load, ROOT };
