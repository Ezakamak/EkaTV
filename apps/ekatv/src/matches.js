/*
 * Günün maçları, takip edilen takım, canlı skor. Takım seçilmeden hiçbir istek gitmez. Ne zaman ne sorulacağını
 * EKA.football.plan söyler; burada istek yapılır, sonuç saklanır, ekrana verilecek hale getirilir.
 */
EKA.matches = (function () {
  var F = EKA.football;
  var D = EKA.data;
  var MIN = 60000;
  var HOUR = 60 * MIN;
  var LIMIT = 20;
  var TIMEOUT = 9000;
  var saved = { matches: [], tried: {}, fails: {}, calendar: null, http: '' };      // http: HTTPS'in tutmadığı gün
  var written = '';
  var seen = {};             // takımın maçında bu açılışta görülen son durum
  var notes = {};
  var busy = false;
  var visible = false;
  var say = null;
  var shown = '';
  var tuned = { list: null, hidden: 0, by: {} };
  var api;

  function team() { return D.setting('team'); }
  function teams() {
    var out = F.teams();
    out.unshift({ key: 'hepsi', name: 'Bütün maçlar' });
    out.push({ key: 'yok', name: 'Maçları gösterme' });
    return out;
  }
  function on() { return team() !== '' && team() !== 'yok'; }
  /* Takip edilen takım; yoksa ''. Ligden düşüp listeden çıkmış takım da takip edilmez. */
  function followed() {
    var known = F.teams();
    for (var i = 0; i < known.length; i += 1) { if (known[i].key === team()) { return team(); } }
    return '';
  }
  function init() {
    var v = EKA.cache.get('matches');
    saved = v && v.matches && v.tried && v.fails ? v : { matches: [], tried: {}, fails: {}, calendar: null, http: '' };
    written = mark();
  }
  function choose(key) {
    if (key === team()) { return; }
    D.setSetting('team', key);
    saved.matches = [];
    saved.tried = {};
    saved.fails = {};
    seen = {};
    notes = {};
    save();
  }

  /* Dosyaya yazmaya değer olan: yalnız dakikası ilerleyen maç ve beş dakikada bir sorulan liste sayılmaz. */
  function mark() {
    var out = [saved.http, saved.calendar && saved.calendar.join()];
    for (var i = 0; i < saved.matches.length; i += 1) {
      var m = saved.matches[i];
      out.push(m.id, m.state, m.state === 'live' ? '' : m.label, m.hs, m.as, m.time, m.timeKnown, m.goals.length, m.reds.length);
    }
    for (var k in saved.tried) { if (saved.tried.hasOwnProperty(k) && k.indexOf(':') < 0) { out.push(k, Math.floor(saved.tried[k] / (3 * HOUR))); } }
    return out.join('|');
  }
  function save() {
    var old = EKA.net.now() - 8 * 24 * HOUR;
    for (var k in saved.tried) { if (saved.tried[k] < old) { delete saved.tried[k]; delete saved.fails[k]; } }
    var now = mark();
    if (now === written) { return; }
    written = now;
    EKA.cache.set('matches', saved);
  }

  /* ------------------------------------------------------------------ istek */

  function ask(r) {
    var key = team();
    var shownThen = visible;
    var cup = r.url.indexOf('https://api.fifa.com') === 0;
    /* FIFA HTTP'yi HTTPS'e çeviriyor, ikinci yolu yoktur. */
    var ways = [{ url: r.url, timeout: TIMEOUT }];
    if (!cup) { ways.push({ url: r.url.replace('https', 'http'), timeout: TIMEOUT }); }
    busy = true;
    saved.tried[r.key] = EKA.net.now();
    EKA.net.first(ways, saved.http === F.day(EKA.net.now()) && !cup ? 1 : 0, function (text) {
      var got = EKA.util.attempt(function () { return r.parse(text, EKA.net.now()); }).value || null;
      if (got && r.league === 'tur.1') { saved.calendar = F.calendar(text) || saved.calendar; }
      return got;
    }, function (a) { return a.kind !== 'http' && visible === shownThen && key === team(); }, function (a, got, way) {
      var now = EKA.net.now();
      busy = false;
      if (key !== team()) { return; }
      saved.tried[r.key] = now;
      notes[cup ? 'cup' : 'league'] = got ? '' : (cup ? 'Kupa maçları: ' : 'Lig maçları: ') + EKA.net.brief(a);
      if (got) {
        delete saved.fails[r.key];
        if (r.key === 'tur.1/week') { saved.tried['tur.1/' + r.day] = now; }      // aynı adres
        if (!cup) { saved.http = way === 1 ? F.day(now) : ''; }
        saved.matches = F.merge(saved.matches, got, now, r);
        save();
        watch(now);
      } else {
        /* Cevap gelip de okunamadıysa az sonra da okunamaz. */
        saved.fails[r.key] = (saved.fails[r.key] || 0) + (a.kind === 'ok' ? 3 : 1);
      }
      tell();
    });
  }
  /*
   * Takımın maçında ne değişti? İki cevap arası 10 dakikayı geçtiyse haber eskidir, söylenmez. Skor bir an geri gidip
   * dönebilir (sunucu önbelleği): düşüş ancak iki cevap üst üste görülürse kabul edilir, aynı gol iki kez söylenmez.
   */
  function watch(now) {
    for (var i = 0; i < saved.matches.length; i += 1) {
      var m = saved.matches[i];
      var step = { pre: 0, live: 1, half: 1, done: 2 }[m.state];
      if (m.got !== now || step === undefined || !F.involves(m, followed())) { continue; }
      var s = seen[m.id];
      var hs = m.hs || 0;
      var as = m.as || 0;
      if (!s || now < s.at || now - s.at > 10 * MIN) { seen[m.id] = { step: step, hs: hs, as: as, at: now, down: false }; continue; }
      var down = hs < s.hs || as < s.as;
      var home = hs > s.hs;
      var away = as > s.as;
      var type = step === 2 && s.step === 1 ? 'end' : ((home || away) && step === 1 ? 'goal' : (step === 1 && !s.step ? 'start' : ''));
      if (!down || s.down) { s.hs = hs; s.as = as; }
      s.down = down;
      s.step = Math.max(s.step, step);
      s.at = now;
      if (type && D.setting('goals') && api.onEvent) { api.onEvent({ type: type, side: type === 'goal' && home !== away ? (home ? 'home' : 'away') : null, view: view(m, now) }); }
    }
  }

  /* ------------------------------------------------------------------ ekrana verilen */

  /* Kanal listesinde aramak uzun sürer (yüzlerce ad); liste değişene kadar bir kez yapılır. */
  function carriers(net) {
    if (tuned.list !== D.all() || tuned.hidden !== D.hiddenCount()) { tuned = { list: D.all(), hidden: D.hiddenCount(), by: {} }; }
    if (!tuned.by[net]) {
      var all = D.named();
      var names = [];
      for (var i = 0; i < all.length; i += 1) { names.push(D.name(all[i])); }
      var at = F.channels(net, names);
      tuned.by[net] = [];
      for (i = 0; i < at.length; i += 1) { tuned.by[net].push(all[at[i]]); }
    }
    return tuned.by[net];
  }
  function until(m, now) {
    var min = Math.floor((m.time - now) / MIN);
    if (m.state !== 'pre' || !m.timeKnown || m.time <= now || min >= 1440) { return ''; }
    if (min < 5) { return 'Birazdan'; }
    var hours = Math.floor(min / 60);
    return (hours ? hours + ' saat ' : '') + (min % 60 ? min % 60 + ' dk ' : '') + 'sonra';
  }
  function view(m, now) {
    var over = m.state === 'done' || m.state === 'off';
    var old = F.stale(m, now);
    var net = over ? '' : F.network(m);
    return {
      id: m.id, league: F.leagues[m.league] || '', home: m.home, away: m.away, mine: F.involves(m, followed()), state: m.state, live: F.on(m) && !old,
      hs: m.hs, as: m.as, pens: m.pens, clock: m.timeKnown ? F.clock(m.time) : '', status: m.label || (m.state === 'pre' && m.timeKnown && now - m.time > 5 * MIN ? 'Başladı' : ''), when: F.when(m, now), until: until(m, now),
      stale: old ? F.clock(m.got) + ' itibarıyla' : '', network: net, channels: carriers(net), goals: m.goals, reds: m.reds,
      time: m.time - EKA.net.ahead(), timeKnown: m.timeKnown, today: F.isToday(m, now)      // time: televizyonun saatiyle, hatırlatıcı için
    };
  }
  function main() {
    var now = EKA.net.now();
    var m = on() ? F.choose(saved.matches, followed(), now) : null;
    return m ? view(m, now) : null;
  }
  function list() {
    var now = EKA.net.now();
    var all = on() ? F.sort(saved.matches, followed(), now).slice(0, LIMIT) : [];
    for (var i = 0; i < all.length; i += 1) { all[i] = view(all[i], now); }
    return all;
  }
  function tell() {
    if (!visible || !say) { return; }
    var out = [];
    var first = main();
    var all = list();
    if (first) { out.push(first.id); } else if (empty()) { out.push(empty().text); }
    for (var i = 0; i < all.length; i += 1) {
      var v = all[i];
      out.push(v.id, v.state, v.hs, v.as, v.pens, v.status, v.when, v.until, v.stale, v.goals.length, v.reds.length, v.channels.length);
    }
    out = out.join('|');
    if (out === shown) { return; }
    shown = out;
    say();
  }

  /* Takımın maçı saatine göre oynanıyor ya da başlamak üzere; son haber eski ya da hiç gelmemiş olsa da doğru. */
  function playing() {
    var now = EKA.net.now();
    for (var i = 0; on() && i < saved.matches.length; i += 1) {
      var m = saved.matches[i];
      if (F.involves(m, followed()) && m.timeKnown && m.state !== 'done' && m.state !== 'off' && now > m.time - 15 * MIN && now < m.time + (F.on(m) ? 240 : 150) * MIN) { return true; }
    }
    return false;
  }
  /* Şimdi sorulması gerekenler, önemlisi önce. */
  function due(onScreen) {
    return F.plan({ visible: onScreen, goals: D.setting('goals') && !!followed(), team: followed(), matches: saved.matches, tried: saved.tried, fails: saved.fails, calendar: saved.calendar }, EKA.net.now());
  }
  /* Seçim yapıldı ama gösterilecek maç yokken kartta duran: { name, text } ya da null. */
  function empty() {
    var all = on() ? teams() : [];
    for (var i = 0; i < all.length; i += 1) {
      if (all[i].key === team()) {
        return { name: all[i].name, text: busy || due(true).length ? 'Maçlar aranıyor' : (notes.league || notes.cup ? 'Maç bilgisi alınamadı' : 'Yakında maç görünmüyor') };
      }
    }
    return null;
  }

  api = {
    init: init, team: team, teams: teams, choose: choose, main: main, list: list, empty: empty, playing: playing, onEvent: null,
    update: function (nowVisible, cb) {
      visible = !!nowVisible;
      say = cb;
      if (on() && !busy) {
        var r = due(visible)[0];
        if (r) { ask(r); }
      }
      tell();
    },
    note: function () {
      var out = [];
      if (on() && notes.league) { out.push(notes.league); }
      if (on() && notes.cup) { out.push(notes.cup); }
      return out.join('; ');
    }
  };
  return api;
}());
