/* Hatırlatıcılar: seçilen saatte "kanalı aç" diye sorar, kendiliğinden kanal değiştirmez. Yalnız EkaTV açıkken çalışır. */
EKA.reminders = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var HALF = 1800000;
  var SLOTS = 12;
  var LATE = 600000;         // televizyon kapalıyken geçen saat sonradan sorulmaz
  var ASK = 60000;
  var CARE = 800;            // soru çıktığı anda başka iş için basılan tuş sayılmaz
  var list = [];
  var asking = null;
  var timer = null;
  var opened = 0;

  function init() {
    var v = EKA.store.get('reminders');
    list = [];
    for (var i = 0; v && i < v.length; i += 1) { if (v[i] && v[i].k && v[i].t > 0) { list.push(v[i]); } }
  }
  function save() { EKA.store.set('reminders', list); }
  /* note: maçın adı. Aynı kanalda bir kanal hatırlatması ve ayrı ayrı maçlar durabilir. */
  function find(c, note) {
    for (var i = 0; i < list.length; i += 1) { if (list[i].k === D.key(c) && (list[i].n || '') === (note || '')) { return i; } }
    return -1;
  }
  function remove(c, note) { var i = find(c, note); if (i >= 0) { list.splice(i, 1); save(); } }
  function add(c, t, note) {
    var i = find(c, note);
    if (i >= 0) { list.splice(i, 1); }
    list.push({ k: D.key(c), t: t, n: note || '' });
    list.sort(function (a, b) { return a.t - b.t; });
    save();
  }
  /* Sıradaki yarım saatler: 20:30, 21:00… */
  function slots(now) {
    var out = [];
    var off = EKA.net.ahead();               // yarım saatler ekrandaki saate göre
    var first = (Math.floor((now + off) / HALF) + 1) * HALF - off;
    for (var i = 0; i < SLOTS; i += 1) { out.push(first + i * HALF); }
    return out;
  }
  function label(t, now) {
    var d = EKA.net.wall(t);
    var n = EKA.net.wall(now);
    var clock = EKA.util.clock(d);
    if (d.toDateString() === n.toDateString()) { return clock; }
    return d.toDateString() === new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).toDateString() ? 'Yarın ' + clock : EKA.text.date(d) + ' ' + clock;
  }
  function check(now) {
    while (list.length && list[0].t <= now && !asking) {
      var r = list.shift();
      save();
      var c = D.find(r.k);
      if (c && now - r.t < LATE && (EKA.orsay.music.active() || EKA.channels.same(c, EKA.live.heading()) !== true)) { ask(c, r); }
    }
  }
  function ask(c, r) {
    var box = document.getElementById('remind');
    ui.clear(box);
    box.appendChild(ui.el('div', 'rname', r.n || EKA.util.clock(EKA.net.wall(r.t)) + '   ' + D.title(c)));
    if (r.n) { box.appendChild(ui.el('div', '', EKA.util.clock(EKA.net.wall(r.t)) + '   ' + D.title(c))); }
    box.appendChild(ui.el('div', 'muted small', 'OK: aç  ·  Başka tuş: kapat'));
    opened = new Date().getTime();
    box.style.display = 'block';
    asking = c;
    EKA.app.modal(prompt);
    clearTimeout(timer);
    timer = setTimeout(prompt.close, ASK);
  }
  var prompt = {
    stays: true,
    close: function () {
      clearTimeout(timer);
      asking = null;
      document.getElementById('remind').style.display = 'none';
      EKA.app.modal(null, prompt);
    },
    onKey: function (ev) {
      if (ev.repeat || new Date().getTime() - opened < CARE) { return; }
      var c = asking;
      prompt.close();
      if (ev.name === 'ENTER') { EKA.app.go('live'); EKA.live.open(c); }
    }
  };
  return {
    init: init, add: add, remove: remove, slots: slots, label: label, check: check,
    time: function (c, note) { var i = find(c, note); return i < 0 ? null : list[i].t; },
    next: function () { return list.length ? { channel: D.find(list[0].k), t: list[0].t, note: list[0].n } : null; }
  };
}());
