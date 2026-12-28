/*
 * Kanal verisi, favoriler, son izlenenler, ayarlar. Hepsi uygulamanın kendi dosyasında durur;
 * televizyonun kanal veritabanına hiçbir şey yazılmaz.
 */
EKA.data = (function () {
  /* team: '' sorulmadı, 'yok' maç gösterme, 'hepsi' takım seçmeden göster, 'gs'... takım anahtarı (EKA.football.teams). city: '' sorulmadı, 'yok' kapalı. bus: null hiç açılmadı, bkz. buses.js. */
  var DEFAULTS = { start: 'home', banner: 5, nameless: false, zap: 'all', city: '', clock: false, news: true, team: '', goals: true, festive: true, music: false, bus: null };
  var RECENT_MAX = 12;
  var POPULAR = ['trt1', 'atv', 'kanald', 'showtv', 'startv', 'now', 'tv8', 'trthaber', 'ntv', 'cnnturk', 'haberturk', 'trtspor', 'aspor', 'kanal7', 'teve2', 'beyaztv', 'tv360', 'trtcocuk'];
  var all = [];
  var byKey = {};
  var names = {};
  var favs = [];
  var recents = [];
  var hidden = [];
  var settings = {};
  var anyNamed = false;
  var groups = null;
  var picks = null;
  var lost = null;           // son çıkarılan favori ve yeri: yanlış basış geri alınınca sırası bozulmaz

  function listOf(v) { return v && typeof v === 'object' && v.length !== undefined ? v : []; }
  function init() {
    names = EKA.store.get('names') || {};
    favs = listOf(EKA.store.get('favs'));
    recents = listOf(EKA.store.get('recents'));
    hidden = listOf(EKA.store.get('hidden'));
    settings = EKA.store.get('settings') || {};
  }
  /* Yayın kimliği: kanal numarası değişse de favori kaybolmaz. */
  function key(c) {
    return c.program !== null && c.tsid !== null ? c.onid + '.' + c.tsid + '.' + c.program : 'no.' + c.major;
  }
  function name(c) { return c.name !== null ? c.name : (names[key(c)] || null); }
  function number(c) { return c.number !== null ? c.number : c.major; }
  function title(c) { return name(c) || 'Adsız kanal'; }

  function setChannels(list) {
    all = list;
    groups = picks = null;
    byKey = {};
    anyNamed = false;
    for (var i = 0; i < all.length; i += 1) {
      var k = key(all[i]);
      if (!byKey[k]) { byKey[k] = all[i]; }
      if (name(all[i])) { anyNamed = true; }
    }
  }
  /* Bu televizyonda bazı kayıtların adı boş geliyor. Hepsi adsızsa hiçbirini saklama. */
  function visible(c) { return !isHidden(c) && (setting('nameless') || !anyNamed || name(c) !== null); }
  function named() {
    var out = [];
    for (var i = 0; i < all.length; i += 1) { if (visible(all[i])) { out.push(all[i]); } }
    return out;
  }
  function fromKeys(keys) {
    var out = [];
    for (var i = 0; i < keys.length; i += 1) { if (byKey[keys[i]]) { out.push(byKey[keys[i]]); } }
    return out;
  }
  /* Favori yokken ana ekranda duracak kanallar: en çok bilinenler, sonra listenin başı. HD olan yeğlenir. */
  function suggested() {
    if (picks) { return picks; }
    var by = {};
    var out = [];
    var list = named();
    for (var i = 0; i < list.length; i += 1) {
      var id = EKA.logos.id(name(list[i]));
      if (id && (!by[id] || (/ HD$/i.test(name(list[i])) && !/ HD$/i.test(name(by[id]))))) { by[id] = list[i]; }
    }
    for (i = 0; i < POPULAR.length && out.length < RECENT_MAX; i += 1) { if (by[POPULAR[i]]) { out.push(by[POPULAR[i]]); } }
    for (i = 0; i < list.length && out.length < RECENT_MAX; i += 1) { if (find(out, list[i]) < 0) { out.push(list[i]); } }
    picks = out;
    return out;
  }
  function indexOf(c) {
    for (var i = 0; c && i < all.length; i += 1) { if (EKA.channels.same(all[i], c) === true) { return i; } }
    return -1;
  }
  /* Listeden bir sonraki görünür kanal; başa/sona sarar. */
  function step(from, dir) {
    var mine = setting('zap') === 'favs' ? fromKeys(favs) : [];
    if (mine.length > 1) {
      var f = -1;
      for (var n = 0; from && n < mine.length; n += 1) { if (key(mine[n]) === key(from)) { f = n; } }
      if (f < 0) { return mine[dir > 0 ? 0 : mine.length - 1]; }
      return mine[(f + dir + mine.length) % mine.length];
    }
    var at = indexOf(from);
    if (at < 0 && dir < 0) { at = 0; }
    for (var i = 1; i <= all.length; i += 1) {
      var c = all[(at + dir * i + all.length * 2) % all.length];
      if (visible(c)) { return c; }
    }
    return null;
  }
  function byNumber(n) {
    for (var i = 0; i < all.length; i += 1) { if (String(number(all[i])) === String(n)) { return all[i]; } }
    return null;
  }
  function search(text) {
    var q = EKA.text.fold(text).replace(/^\s+|\s+$/g, '');
    var first = [];
    var rest = [];
    if (!q) { return []; }
    for (var i = 0; i < all.length; i += 1) {
      var n = name(all[i]);
      var at = n ? EKA.text.fold(n).indexOf(q) : -1;
      if (at === 0 || String(number(all[i])) === q) { first.push(all[i]); } else if (at > 0) { rest.push(all[i]); }
    }
    return first.concat(rest);
  }
  /* Listede adı boş olan kanal açılınca televizyon adını söylerse sakla. */
  function learn(item, found) {
    if (item.name !== null || !found || found.name === null || names[key(item)] === found.name) { return; }
    names[key(item)] = found.name;
    groups = picks = null;
    EKA.store.set('names', names);
  }

  function find(list, k) {
    for (var i = 0; i < list.length; i += 1) { if (list[i] === k) { return i; } }
    return -1;
  }
  function isFav(c) { return find(favs, key(c)) >= 0; }
  /* Gizlenen kanal yalnız EkaTV listesinden düşer; Tümü sekmesi, arama ve numarası çalışmaya devam eder. */
  function isHidden(c) { return hidden.length > 0 && find(hidden, key(c)) >= 0; }
  function toggleHidden(c) {
    var i = find(hidden, key(c));
    if (i >= 0) { hidden.splice(i, 1); } else { hidden.push(key(c)); }
    groups = picks = null;
    EKA.store.set('hidden', hidden);
    return i < 0;
  }
  function recentShown() {
    var out = [];
    var list = fromKeys(recents);
    for (var i = 0; i < list.length; i += 1) { if (!isHidden(list[i])) { out.push(list[i]); } }
    return out;
  }
  function toggleFav(c) {
    var k = key(c);
    var i = find(favs, k);
    if (i >= 0) { favs.splice(i, 1); lost = { k: k, i: i }; } else { favs.splice(lost && lost.k === k ? lost.i : favs.length, 0, k); }
    EKA.store.set('favs', favs);
    return i < 0;
  }
  /* Favoriyi görünen komşusuyla yer değiştirir. Kayıt taşıma bitince saveFavs ile yapılır. */
  function moveFav(c, dir) {
    var shown = fromKeys(favs);
    for (var i = 0; i < shown.length; i += 1) {
      if (key(shown[i]) !== key(c)) { continue; }
      if (!shown[i + dir]) { return false; }
      var a = find(favs, key(c));
      var b = find(favs, key(shown[i + dir]));
      favs[a] = favs[b];
      favs[b] = key(c);
      return true;
    }
    return false;
  }
  function watched(c) {
    var i = find(recents, key(c));
    if (i === 0) { return; }
    if (i > 0) { recents.splice(i, 1); }
    recents.unshift(key(c));
    recents = recents.slice(0, RECENT_MAX);
    EKA.store.set('recents', recents);
  }
  function setting(k) { return settings[k] === undefined ? DEFAULTS[k] : settings[k]; }
  function setSetting(k, v) { settings[k] = v; if (k === 'nameless') { groups = picks = null; } EKA.store.set('settings', settings); }

  return {
    key: key, find: function (k) { return byKey[k] || null; },
    isHidden: isHidden, toggleHidden: toggleHidden, hiddenCount: function () { return hidden.length; },
    showAll: function () { hidden = []; groups = picks = null; EKA.store.set('hidden', hidden); },
    init: init, setChannels: setChannels, indexOf: indexOf, step: step, byNumber: byNumber, search: search, learn: learn,
    name: name, number: number, title: title, isFav: isFav, toggleFav: toggleFav, watched: watched, setting: setting, setSetting: setSetting,
    moveFav: moveFav, saveFavs: function () { EKA.store.set('favs', favs); },
    groups: function () { if (!groups) { groups = EKA.groups.build(named(), name); } return groups; },
    all: function () { return all; }, named: named, suggested: suggested, favs: function () { return fromKeys(favs); }, recents: recentShown,
    clearFavs: function () { favs = []; EKA.store.set('favs', favs); },
    clearRecents: function () { recents = []; EKA.store.set('recents', recents); }
  };
}());
