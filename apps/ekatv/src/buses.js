/*
 * Otobüs kutusu: kapalı gelir. Açılınca seçilen durak ve hatlar için EGO'ya televizyonun kendisi sorar; telefon ve sunucu gerekmez.
 * Yayın kesilmez, kutu hep aynı köşededir. Eski bilgi canlı gibi durmaz: önce saati yazılır, sonra dakikalar silinir.
 */
EKA.buses = (function () {
  var B = EKA.bus;
  var D = EKA.data;
  var ui = EKA.ui;
  var MIN = 60000;
  var AGING = 75000;
  var OLD = 180000;
  var NEAR = 15;             // "yaklaşınca" görünümünde kutunun geldiği dakika
  var STEPS = [15, 10, 5, 3];
  var MAX = 3;
  var got = {};              // hat -> { time, buses, planned, name }
  var tried = {};
  var fails = {};
  var told = {};             // hat/araç -> { at, min }: her araca her eşik bir kez
  var notes = '';
  var busy = false;
  var drawn = '';
  var node, notice, noticeTimer;

  function saved() { return D.setting('bus') || {}; }
  function save(change) {
    var s = saved();
    var next = { on: s.on, stop: s.stop || '', name: s.name || '', lines: s.lines || [], when: s.when || 'hep', tell: s.tell || 'az' };
    for (var k in change) { if (change.hasOwnProperty(k)) { next[k] = change[k]; } }
    D.setSetting('bus', next);
    drawn = '';
    draw();
  }
  function on() { var s = saved(); return Boolean(s.on && s.stop && s.lines && s.lines.length); }

  /* ---- İstek ---- */
  /* En çok bekleyen hat; hiçbirinin zamanı gelmediyse null. */
  function due(now) {
    var best = null;
    var late = 0;
    for (var i = 0; i < saved().lines.length; i += 1) {
      var line = saved().lines[i];
      var g = got[line];
      var wait = tried[line] ? now - tried[line] - B.pace(g && g.buses[0] ? g.buses[0].at : 0, now, fails[line]) : Infinity;
      if (tried[line] > now) { wait = Infinity; }       // televizyonun saati düzeldi
      if (wait > -1500 && (best === null || wait > late)) { best = line; late = wait; }
    }
    return best;
  }
  function update() {
    var now = EKA.net.now();
    if (on()) { announce(now); }
    draw();
    if (!on() || busy) { return; }
    var line = due(now);
    var stop = saved().stop;
    if (line === null) { return; }
    busy = true;
    tried[line] = now;
    EKA.net.request({ url: B.lineUrl(line, stop), timeout: 12000 }, function (r) {
      busy = false;
      EKA.net.sync(r.date);
      now = EKA.net.now();
      if (stop !== saved().stop) { update(); return; }
      var b = r.kind === 'ok' ? B.board(r.text, now) : null;
      tried[line] = now;
      if (b) {
        fails[line] = 0;
        notes = '';
        b.time = now;
        got[line] = b;
        announce(now);
      } else { fails[line] = (fails[line] || 0) + 1; notes = EKA.net.brief(r); }
      draw();
      EKA.app.changed();
      if (due(now) !== null) { update(); }              // öbür hatlar beklemesin
    });
  }

  /* ---- Haber: seçilen dakikalara gelince büyük kutu ---- */
  function steps() { return { cok: STEPS, az: [10, 5], son: [5] }[saved().tell] || []; }
  /* Yayın ekranında değilken söylenmez; dönünce bilgi hâlâ tazeyse söylenir. */
  function announce(now) {
    var all = saved().lines;
    for (var i = 0; !EKA.app.covers() && i < all.length; i += 1) {
      var g = got[all[i]];
      if (g && now - g.time >= 0 && now - g.time < AGING) { tell(all[i], g, now); }
    }
  }
  function tell(line, b, now) {
    var best = null;
    for (var i = 0; i < b.buses.length; i += 1) {
      var v = b.buses[i];
      if (v.at < now - MIN) { continue; }
      var key = line + '/' + v.id;
      var t = told[key];
      /* Aynı araç bir sonraki turunda yeniden sayılır. */
      if (!t || v.at - t.at > 25 * MIN) { t = told[key] = { at: v.at, min: 99 }; }
      t.at = v.at;
      var all = steps();
      var hit = 99;
      for (var k = 0; k < all.length; k += 1) { if (v.at - now <= all[k] * MIN) { hit = Math.min(hit, all[k]); } }
      if (hit < t.min) { t.min = hit; if (!best) { best = { bus: v, next: b.buses[i + 1] }; } }
    }
    if (best) { show(line, b, best.bus, best.next, now); }
  }
  function minutes(at, now) { return Math.max(0, Math.floor((at - now) / MIN)); }
  function left(at, now) { var m = minutes(at, now); return m ? m + ' dakika kaldı' : 'Durağa giriyor'; }
  function show(line, b, v, next, now) {
    ui.clear(notice);
    notice.appendChild(ui.el('div', 'stitle', line + (b.name ? ' — ' + b.name : '')));
    notice.appendChild(ui.el('div', 'sline', left(v.at, now)));
    if (v.stops) { notice.appendChild(ui.el('div', 'small', v.stops + ' durak uzaklıkta')); }
    if (next) { notice.appendChild(ui.el('div', 'small', 'Sonraki araç: ' + minutes(next.at, now) + ' dakika')); }
    notice.style.display = 'block';
    node.style.display = 'none';
    drawn = '';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { notice.style.display = 'none'; draw(); }, 12000);
  }

  /* ---- Kutu ---- */
  /* Bir hattın gösterilecek hali: { big, small, near } */
  function row(line, now) {
    var g = got[line];
    var age = g ? now - g.time : -1;
    if (!g || age < 0 || age > OLD) { return { big: '—', small: g || fails[line] ? 'Bilgi alınamıyor' : 'Soruluyor', min: null }; }
    var v = null;
    for (var i = 0; i < g.buses.length && !v; i += 1) { if (g.buses[i].at > now - MIN) { v = g.buses[i]; } }
    if (v) {
      var m = minutes(v.at, now);
      return { big: m ? m + ' dk' : 'Geliyor', small: v.stops ? v.stops + ' durak' : '', min: m, age: age };
    }
    return g.planned ? { big: g.planned, small: 'tarifeli kalkış', plan: true, min: null, age: age } : { big: '—', small: 'Yolda araç yok', min: null, age: age };
  }
  function draw() {
    if (!node) { return; }
    var s = saved();
    var now = EKA.net.now();
    var shown = on() && !EKA.app.covers() && notice.style.display !== 'block';
    var rows = [];
    var closest = 99;
    var oldest = 0;
    for (var i = 0; shown && i < s.lines.length; i += 1) {
      var r = row(s.lines[i], now);
      if (r.min !== null) { closest = Math.min(closest, r.min); }
      if (r.age > oldest) { oldest = r.age; }
      rows.push(r);
    }
    if (s.when === 'yakin' && closest > NEAR) { shown = false; }
    var foot = (s.name || 'Durak ' + s.stop) + (oldest > AGING ? '  ·  ' + EKA.util.clock(EKA.net.wall(new Date().getTime() - oldest)) + ' bilgisi' : '');
    var sig = shown ? foot : '';
    for (i = 0; i < rows.length; i += 1) { sig += '|' + rows[i].big + rows[i].small; }
    if (sig === drawn) { return; }
    drawn = sig;
    node.style.display = shown ? 'block' : 'none';
    if (!shown) { return; }
    ui.clear(node);
    for (i = 0; i < rows.length; i += 1) {
      var n = node.appendChild(ui.el('div', 'bus' + (rows[i].min !== null && rows[i].min <= 5 ? ' near' : '') + (rows[i].plan ? ' plan' : '')));
      n.appendChild(ui.el('span', 'bline', s.lines[i]));
      n.appendChild(ui.el('span', 'bbig', rows[i].big));
      n.appendChild(ui.el('span', 'bsmall', rows[i].small));
    }
    node.appendChild(ui.el('div', 'bfoot', foot));
  }

  /* ---- Ayarlar ---- */
  /* cb(ad, hatlar) ya da cb(null, neden). */
  function lookup(stop, cb) {
    EKA.net.request({ url: B.stopUrl(stop), timeout: 12000 }, function (a) {
      var name = a.kind === 'ok' ? B.stopName(a.text) : null;
      if (!name) { cb(null, name === '' ? 'Bu numarada durak yok' : 'EGO\'ya ulaşılamadı: ' + EKA.net.brief(a)); return; }
      EKA.net.request({ url: B.linesUrl(stop), timeout: 12000 }, function (r) {
        var all = r.kind === 'ok' ? B.lines(r.text) : null;
        if (!all || !all.length) { cb(null, all ? 'Bu duraktan otobüs geçmiyor' : 'Hatlar alınamadı: ' + EKA.net.brief(r)); return; }
        cb(name, all);
      });
    });
  }
  function reset() { got = {}; tried = {}; fails = {}; told = {}; notes = ''; }

  return {
    MAX: MAX,
    init: function () { node = document.getElementById('bus'); notice = document.getElementById('busnote'); },
    update: update, draw: draw, on: on, saved: saved, save: save, lookup: lookup,
    choose: function (stop, name, lines) { reset(); save({ stop: stop, name: name, lines: lines, on: lines.length > 0 }); update(); },
    /* Ana ekrandaki kart: { title, foot } ya da null. */
    card: function () {
      if (!on()) { return null; }
      var s = saved();
      var r = row(s.lines[0], EKA.net.now());
      return { title: s.lines[0] + '  ·  ' + r.big, foot: (r.small ? r.small + '  ·  ' : '') + s.name };
    },
    open: function () { if (on()) { announce(EKA.net.now()); } draw(); },
    hide: function () { node.style.display = notice.style.display = 'none'; drawn = ''; },
    note: function () { return notes; }
  };
}());
