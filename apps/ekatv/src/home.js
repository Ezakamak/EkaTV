/* Ana ekran: arkada tam ekran canlı yayın, üstte sekmeler, altta favori, son izlenen ve tür kartları. */
EKA.homeScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var IDLE = 180000;                // sabit görüntü ekranda uzun kalmasın
  var PER_ROW = 6;
  var TONES = 6;
  var ACTIONS = [
    { title: 'Canlı TV', run: function () { EKA.app.go('live'); } },
    { title: 'Kanallar', run: function () { EKA.app.go('list'); } },
    { title: 'Ara', run: function () { EKA.app.go('search'); } },
    { title: 'Ayarlar', run: function () { EKA.app.go('settings'); } },
    { title: 'Smart Hub', run: function () { EKA.main.exit(false); } },
    { title: 'Çıkış', run: function () { EKA.main.exit(true); } }
  ];
  var rows = [];
  var at = 0;
  var idle = null;
  var node = {};
  var online = null;
  var checked = 0;

  function init() {
    var ids = ['home', 'hweather', 'hclock', 'hdate', 'hname', 'hprogram', 'hactions', 'hfavs', 'hrecents', 'hgroups'];
    for (var i = 0; i < ids.length; i += 1) { node[ids[i]] = document.getElementById(ids[i]); }
    rows = [
      { box: node.hactions, items: ACTIONS, i: 0, top: 0, actions: true },
      { box: node.hfavs, items: [], i: 0, top: 0, empty: 'Kanal listesinde sarı tuşla favori ekleyebilirsin.' },
      { box: node.hrecents, items: [], i: 0, top: 0, empty: 'İzlediğin kanallar burada görünür.' },
      { box: node.hgroups, items: [], i: 0, top: 0, empty: 'Adı okunan kanal yok.', groups: true }
    ];
  }
  function tone(c) {
    var n = Number(c.program) || Number(c.major) || 0;
    return 't' + (n % TONES);
  }
  function tile(cls, title, note, logo) {
    var t = ui.el('div', 'tile ' + cls);
    if (logo) {
      ui.toggle(t, 'haslogo', true);
      var img = ui.el('img', 'tlogo');
      img.src = logo;
      t.appendChild(img);
      t.appendChild(ui.el('div', 'tcap', note + '  ' + title));
      return t;
    }
    t.appendChild(ui.el('div', 'tname', title));
    t.appendChild(ui.el('div', 'tno', note));
    return t;
  }
  /* Satırı baştan kurar. Yalnız içerik veya kaydırma değişince çağrılır. */
  function drawRow(r) {
    var row = rows[r];
    ui.clear(row.box);
    row.cells = [];
    if (!row.items.length) { row.box.appendChild(ui.el('div', 'hempty muted small', row.empty)); return; }
    for (var i = row.top; i < row.items.length && i < row.top + PER_ROW; i += 1) {
      var t;
      if (row.actions) {
        t = ui.el('div', 'action', row.items[i].title);
      } else {
        var it = row.items[i];
        t = row.groups ? tile('t' + (i % TONES), it.title, it.items.length + ' kanal') : tile(tone(it), D.title(it), D.number(it), EKA.logos.file(D.name(it)));
      }
      row.cells.push(t);
      row.box.appendChild(t);
    }
    mark(r);
  }
  /* Odak yalnızca sınıf değiştirir; geçiş animasyonu böylece çalışır ve DOM yeniden kurulmaz. */
  function mark(r) {
    var row = rows[r];
    for (var i = 0; row.cells && i < row.cells.length; i += 1) { ui.toggle(row.cells[i], 'focus', r === at && row.top + i === row.i); }
  }
  function moveIn(next) {
    var row = rows[at];
    if (next < 0 || next >= row.items.length) { return; }
    row.i = next;
    if (next < row.top) { row.top = next; drawRow(at); } else if (next >= row.top + PER_ROW) { row.top = next - PER_ROW + 1; drawRow(at); } else { mark(at); }
  }
  function moveTo(dir) {
    var next = at + dir;
    while (rows[next] && !rows[next].items.length) { next += dir; }
    if (!rows[next]) { return; }
    var old = at;
    at = next;
    mark(old);
    mark(at);
    place();
  }
  function place() { ui.toggle(node.home, 'low', Boolean(rows[at].groups)); }
  /* Bir türe basınca listede o tür açılır. */
  function choose(row) {
    var it = row.items[row.i];
    if (row.actions) { it.run(); } else if (row.groups) { EKA.app.go('list', { group: it.id }); } else { EKA.app.go('live'); EKA.live.open(it); }
  }
  function fill() {
    var c = EKA.live.current();
    var p = c ? EKA.live.programInfo() : null;
    ui.setText(node.hname, c ? D.title(c) : 'Kanal bilgisi yok');
    ui.setText(node.hprogram, p ? p.title : (c && D.number(c) !== null ? 'Kanal ' + D.number(c) : ''));
    rows[1].items = D.favs();
    rows[2].items = D.recents();
    rows[3].items = D.groups();
    for (var r = 0; r < rows.length; r += 1) {
      rows[r].i = Math.min(rows[r].i, Math.max(0, rows[r].items.length - 1));
      rows[r].top = Math.min(rows[r].top, rows[r].i);
    }
    if (!rows[at].items.length) { at = 0; }
    for (r = 0; r < rows.length; r += 1) { drawRow(r); }
    place();
  }
  function tick() {
    var d = new Date();
    var r = EKA.reminders.next();
    ui.setText(node.hclock, EKA.util.clock(d));
    ui.setText(node.hweather, EKA.weather.text());
    if (node.home.style.display === 'block') { EKA.weather.update(weather); }
    ui.setText(node.hdate, EKA.text.date(d) + (online === false ? '  ·  Ağ yok' : '') + (r && r.channel ? '  ·  ' + EKA.util.clock(new Date(r.t)) + ' ' + D.title(r.channel) : ''));
  }
  /* Televizyonun kendi ağ denetimi; dakikada en çok bir kez. */
  function net() {
    var now = new Date().getTime();
    if (now - checked < 60000 || EKA.journal.hasCrashed('ag.gecit')) { return; }
    checked = now;
    var r = EKA.journal.guard('ag.gecit', function () {
      var S = EKA.orsay.system;
      return Number(S.network('CheckGateway', Number(S.network('GetActiveType')) === 1 ? 1 : 0));
    });
    online = r.ok ? r.value === 1 : null;
    tick();
  }
  function weather() { ui.setText(node.hweather, EKA.weather.text()); }
  function wake() { clearTimeout(idle); idle = setTimeout(function () { EKA.app.go('live'); }, IDLE); }
  var netTimer = null;

  return {
    init: init,
    open: function () {
      EKA.live.sync();
      for (var r = 0; r < rows.length; r += 1) { rows[r].i = 0; rows[r].top = 0; }
      at = D.favs().length ? 1 : (D.recents().length ? 2 : 0);
      fill();
      node.home.style.display = 'block';
      tick();
      netTimer = setTimeout(net, 800);
      wake();
    },
    close: function () {
      clearTimeout(idle);
      clearTimeout(netTimer);
      node.home.style.display = 'none';
    },
    refresh: fill, tick: tick,
    onKey: function (ev) {
      var row = rows[at];
      wake();
      if (EKA.live.digitKey(ev)) { return; }
      if (ev.name === 'LEFT') { moveIn(row.i - 1); return; }
      if (ev.name === 'RIGHT') { moveIn(row.i + 1); return; }
      if (ev.name === 'UP') { moveTo(-1); return; }
      if (ev.name === 'DOWN') { moveTo(1); return; }
      if (ev.repeat) { return; }
      if (ev.name === 'ENTER') { choose(row); return; }
      if (ev.name === 'RETURN') { EKA.app.go('live'); }
      if (ev.name === 'RED') { EKA.app.go('search'); }
      if (ev.name === 'CHLIST' || ev.name === 'GUIDE') { EKA.app.go('list'); }
      if (ev.name === 'TOOLS') { EKA.app.go('settings'); }
      if (ev.name === 'GREEN' && !row.actions && !row.groups) { EKA.channelMenu.open(row.items[row.i], fill); }
      if (ev.name === 'YELLOW' && !row.actions && !row.groups) { EKA.live.favourite(row.items[row.i]); fill(); }
    }
  };
}());
