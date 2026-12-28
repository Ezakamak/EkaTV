/*
 * Ana ekran: üstte yayının göründüğü pencere, açık kanal ve saat; altta favoriler, bugün (maç, haber, hava),
 * son izlenen ve türler. İki satır görünür, aşağı inince içerik kayar. Kartlar kimlikleriyle saklanır:
 * veri gelince yalnız değişen kart yeniden çizilir, odak yerinden oynamaz.
 */
EKA.homeScreen = (function () {
  var D = EKA.data;
  var F = EKA.festive;
  var M = EKA.orsay.music;
  var ui = EKA.ui;
  var IDLE = 180000;                // sabit görüntü ekranda uzun kalmasın
  var SCENE = 60000;                // müzik çalarken bu kadar sonra yalnız manzara kalır
  var QUIET = 600;                  // tuşlara basılırken gelen veri bu kadar bekler
  var CALM = 6000;                  // açık bırakılmış müzik bu kadar tuşsuz kalınca başlar
  var LEFT = 64;
  var RIGHT = 1216;
  var GAP = 18;
  var HEAD = 38;                    // başlıktan karta; kartın üstündeki karın payı da bunun içinde
  var BETWEEN = 22;
  var FEW = 6;                      // bundan az favori varken ilk satır bilinen kanallarla dolar
  var FONT = 'Arial, Helvetica, sans-serif';
  var ACTIONS = [
    { title: 'Canlı TV', run: function () { EKA.app.go('live'); } },
    { title: 'Kanallar', run: function () { EKA.app.go('list'); } },
    { title: 'Ara', run: function () { EKA.app.go('search'); } },
    { title: 'Ayarlar', quiet: true, run: function () { EKA.app.go('settings'); } },
    { title: 'Smart Hub', quiet: true, run: function () { EKA.main.exit(false); } },
    { title: 'Çıkış', quiet: true, run: function () { EKA.main.exit(true); } }
  ];
  var rows = [];
  var at = 0;                       // odaktaki satır; 0 sekmeler
  var head = 1;                     // görünen iki satırın üstteki
  var idle = null;
  var timers = {};
  var node = {};
  var front = null;                 // ilk satır: { list, items, mixed }; ekran açıkken kartlar yer değiştirmez
  var hinted = '';                  // ekrandaki ipuçlarının imzası
  var first = false;                // EkaTV bu ekranla açıldı, daha kanala geçilmedi; müzik yalnız o zaman kendiliğinden başlar
  var wanted = false;               // izleyen müzik istiyor
  var starting = false;             // müzik başlatıldı, daha duyulmadı
  var failed = false;               // başlamadı ya da yarıda kaldı; artık yalnız tuşla denenir
  var touched = 0;                  // ekran açıldığından beri son tuşun anı

  function later(id, fn, ms) { clearTimeout(timers[id]); timers[id] = setTimeout(fn, ms); }
  function init() {
    var ids = ['home', 'hactions', 'hnow', 'hlogo', 'hno', 'hname', 'hprogram', 'hfrom', 'hbar', 'hfill', 'hto', 'hnext', 'hclock', 'hdate', 'hleft', 'hclabel', 'hcvalue', 'hhint', 'hrows', 'hmore'];
    for (var i = 0; i < ids.length; i += 1) { node[ids[i]] = document.getElementById(ids[i]); }
    rows = [
      { items: ACTIONS, i: 0, cells: [] },
      { id: 'favs', h: 108, key: D.key, sig: D.title, card: channelCard, channels: true },
      { id: 'today', title: 'Bugün', h: 146, key: function (t) { return t.key; }, sig: function (t) { return t.sig; }, card: todayCard },
      { id: 'recents', title: 'Son izlenen', h: 108, key: D.key, sig: D.title, card: channelCard, channels: true },
      { id: 'groups', title: 'Türler', h: 108, key: function (g) { return g.id; }, sig: function (g) { return g.items.length; }, card: groupCard }
    ];
    for (i = 0; i < ACTIONS.length; i += 1) {
      rows[0].cells.push(node.hactions.appendChild(ui.el('span', ACTIONS[i].quiet ? 'action quiet' : 'action', ACTIONS[i].title)));
    }
    for (i = 1; i < rows.length; i += 1) {
      var r = rows[i];
      r.n = i;
      r.i = r.top = 0;
      r.items = [];
      r.cells = {};
      r.node = node.hrows.appendChild(ui.el('div', 'hrow'));
      r.head = r.node.appendChild(ui.el('div', 'hhead', r.title || ''));
    }
  }

  /* ---- Kartlar ---- */
  function guideNow(c) { var g = EKA.orsay.guide.peek(c); return g && g.now ? g.now.title : ''; }
  /* Kartta ve başlıkta "HD" yazmaz. */
  function plain(c) { return D.title(c).replace(/ (HD|FHD|UHD|4K)$/i, ''); }
  /* Program biliniyorsa o, bilinmiyorsa numara ve ad. İkisi bir arada yazılmaz: "4 Sinema" kanal adı sanılır. Sığmayan addan numara düşer. */
  function caption(t, c) {
    var p = guideNow(c);
    var name = t.file ? plain(c) : '';
    ui.setText(t.cap, p || (name.length > 11 ? name : D.number(c) + (name ? '  ' + name : '')));
    ui.toggle(t.cap, 'air', Boolean(p));
  }
  function nameOf(text) { return ui.el('div', ui.fits(text, 151, 'bold 22px ' + FONT) ? 'tname one' : 'tname', text); }
  function channelCard(c) {
    var t = ui.el('div', 'tile');
    var file = EKA.logos.file(D.name(c));
    if (file) {
      var img = t.appendChild(ui.el('img', 'tlogo'));
      img.onerror = function () { t.replaceChild(nameOf(plain(c)), img); };
      img.src = file;
    } else { t.appendChild(nameOf(plain(c))); }
    t.appendChild(ui.el('div', 'star'));
    t.file = file;
    t.cap = t.appendChild(ui.el('div', 'tcap'));
    caption(t, c);
    return t;
  }
  function groupCard(g) {
    var t = ui.el('div', 'tile');
    t.appendChild(nameOf(g.title));
    t.appendChild(ui.el('div', 'tcap', g.items.length + ' kanal'));
    return t;
  }
  /* İki yazılı satır: solda metin, sağda isteğe bağlı ikinci metin. */
  function line(cls, text, side, sideCls) {
    var n = ui.el('div', cls);
    if (side) {
      var s = n.appendChild(ui.el('span', 'side' + (sideCls ? ' ' + sideCls : '')));
      if (sideCls) { s.appendChild(ui.el('span', 'livedot')); }
      s.appendChild(document.createTextNode(side));
    }
    n.appendChild(document.createTextNode(text));
    return n;
  }
  /* Arma yerine iki renk; rengi bilinmeyen takımda gri. */
  function badge(team) {
    var b = ui.el('span', 'badge');
    var c = team.colors || ['#59616c', '#59616c'];
    b.style.background = c[0];
    b.style.background = '-webkit-linear-gradient(left, ' + c[0] + ' 50%, ' + c[1] + ' 50%)';
    return b;
  }
  function teamLine(team, cls, badgeLast) {
    var n = ui.el('div', 'team ' + cls + (ui.fits(team.name, 230, 'bold 30px ' + FONT) ? '' : ' long'));
    if (!badgeLast) { n.appendChild(badge(team)); }
    n.appendChild(document.createTextNode(team.name));
    if (badgeLast) { n.appendChild(badge(team)); }
    return n;
  }
  /* Bugünkü maçta saat, başka günün maçında tarih büyük yazılır: "4 Ocak" ve altta "Pazartesi 20:30". */
  function matchCard(t, x) {
    var v = x.view;
    var on = v.live || v.state === 'half';
    var words = v.when.split(' ');
    var n = /^\d/.test(v.when) ? 2 : 1;
    var dated = v.state === 'pre' && !v.today && /^(\d|Yarın)/.test(v.when);
    var foot = v.pens ? 'Penaltılar ' + v.pens[0] + ' - ' + v.pens[1] : (v.today ? v.network : words.slice(dated ? n : 0).join(' '));
    ui.toggle(t, 'dated', dated);
    t.appendChild(line('ttop', v.league, v.stale || v.status, on && !v.stale ? 'livetext' : ''));
    t.appendChild(teamLine(v.home, 'ev'));
    t.appendChild(teamLine(v.away, 'dep', x.full));
    if (v.hs !== null && x.full) {
      t.appendChild(ui.el('div', 'bigscore', v.hs + ' - ' + v.as));
    } else if (v.hs !== null) {
      t.appendChild(ui.el('div', 'goals ev', v.hs));
      t.appendChild(ui.el('div', 'goals dep', v.as));
    } else if (dated) { t.appendChild(ui.el('div', 'kick', words.slice(0, n).join(' '))); } else if (v.clock && v.state === 'pre') { t.appendChild(ui.el('div', 'kick', v.clock)); }
    t.appendChild(line('tfoot', foot, x.more ? x.more + ' maç daha' : ''));
  }
  function weatherCard(t, w) {
    var then = w.tomorrow ? 'Yarın ' + w.tomorrow.sky.toLowerCase() + ', ' + w.tomorrow.max + '° / ' + w.tomorrow.min + '°' : '';
    t.appendChild(line('ttop', w.city, 'Open-Meteo.com'));
    t.appendChild(ui.el('div', 'team ev', w.sky));
    t.appendChild(ui.el('div', 'team dep', w.max + '° / ' + w.min + '°' + (w.rain ? '  ·  yağış %' + w.rain : ''))).className += ' degrees';
    t.appendChild(ui.el('div', 'kick', w.now));
    t.appendChild(line('tfoot', then));
  }
  function todayCard(x) {
    var t = ui.el('div', x.full ? 'tile full' : 'tile wide');
    if (x.view) { matchCard(t, x); }
    if (x.weather) { weatherCard(t, x.weather); }
    if (x.title) {
      t.appendChild(ui.el('div', 'ttitle', ui.clip(x.title, 336, 3, 'bold 24px ' + FONT)));
      t.appendChild(line('tfoot', x.foot));
    }
    return t;
  }
  function moreToday(v) {
    var all = EKA.matches.list();
    var n = 0;
    for (var i = 0; i < all.length; i += 1) { if (all[i].today && all[i].id !== v.id) { n += 1; } }
    return n;
  }
  /* Bugün satırı: takımının ya da günün maçı, hava, haberler. Sorulmamış iki şey için birer kart; seçilince kaybolurlar. */
  function today() {
    var out = [];
    var v = EKA.matches.main();
    var news = EKA.news.list();
    var w = EKA.weather.day();
    if (v) {
      var more = moreToday(v);
      var full = v.mine && (v.live || v.state === 'half') && v.hs !== null;
      out.push({ key: 'mac', view: v, full: full, more: more, sig: [v.id, v.state, v.live, v.status, v.stale, v.hs, v.as, v.clock, v.when, full, more].join('|'),
        run: function () { EKA.app.go('reader', { page: 'matches', id: v.id }); } });
    } else if (EKA.matches.team() === '') {
      out.push({ key: 'takim', title: 'Takımını seç', foot: 'Maçı, skoru ve golleri burada gör', sig: '', run: function () { EKA.app.go('settings', 'team'); } });
    } else if (EKA.matches.empty()) {
      var e = EKA.matches.empty();
      out.push({ key: 'mac', title: e.name, foot: e.text, sig: e.name + e.text, run: function () { EKA.app.go('settings', 'team'); } });
    }
    var bus = EKA.buses.card();
    if (bus) { out.push({ key: 'otobus', title: bus.title, foot: bus.foot, sig: bus.title + bus.foot, run: function () { EKA.app.go('settings', 'bus'); } }); }
    function add(n) {
      out.push({ key: 'h' + n.link + n.title, title: n.title, foot: n.short, sig: n.short, run: function () { EKA.app.go('reader', { page: 'news', id: n.link }); } });
    }
    if (w) {
      out.push({ key: 'hava', weather: w, sig: [w.city, w.now, w.sky, w.max, w.min, w.rain].join('|'), run: function () { EKA.app.go('settings', 'city'); } });
    } else if (!D.setting('city')) {
      out.push({ key: 'il', title: 'Hava için ilini seç', foot: 'Bugünün ve yarının havası', sig: '', run: function () { EKA.app.go('settings', 'city'); } });
    }
    for (var i = 0; i < news.length; i += 1) { add(news[i]); }
    return out;
  }

  /* ---- Satırlar ---- */
  function width(row, item) { return row.id === 'today' ? (item.full ? 762 : 372) : 177; }
  /* Karın biçimi karttaki sıraya bağlıdır; komşu kartlarda hiç aynı olmaz. İki kart enindeki kartta iki örtü durur. */
  function dress(t, row, k) {
    if (t.k === k) { return; }
    t.k = k;
    for (var i = 0; i < t.caps.length; i += 1) { t.caps[i].className = 'cap ' + (row.id === 'today' ? 'g g' + ((k + i) % 3 + 1) : 'c' + ((k * 2 + row.n) % 5 + 1)); }
  }
  function build(row, item) {
    var t = row.card(item);
    t.caps = [];
    for (var i = 0; i < (item.full ? 2 : 1); i += 1) {
      t.caps.push(t.appendChild(ui.el('div', 'cap')));
      t.caps[i].style.left = i * 390 + 'px';
    }
    return t;
  }
  /* Görünen kartları yerleştirir. Aynı kart yeniden üretilmez; televizyon logoyu bir daha açmaz. */
  function layout(r) {
    var row = rows[r];
    var x = LEFT;
    var shown = {};
    for (var k = row.top; k < row.items.length && x < 1280; k += 1) {
      var item = row.items[k];
      var id = 'k' + row.key(item);
      var sig = row.sig(item);
      var t = row.cells[id];
      if (!t || t.sig !== sig) {
        if (t) { ui.drop(t); }
        t = row.cells[id] = build(row, item);
        t.sig = sig;
        row.node.appendChild(t);
      } else if (t.cap) { caption(t, item); }
      dress(t, row, k);
      var w = width(row, item);
      t.style.left = x + 'px';
      ui.toggle(t, 'peek', x + w > RIGHT);
      if (row.id === 'favs') { ui.toggle(t, 'fav', front.mixed && D.isFav(item)); ui.toggle(t, 'gone', !front.mixed && !D.isFav(item)); }
      ui.toggle(t, 'focus', r === at && k === row.i);
      shown[id] = true;
      x += w + GAP;
    }
    for (var old in row.cells) { if (row.cells.hasOwnProperty(old) && !shown[old]) { ui.drop(row.cells[old]); delete row.cells[old]; } }
  }
  function tab(on) { for (var i = 0; i < ACTIONS.length; i += 1) { ui.toggle(rows[0].cells[i], 'focus', on && i === rows[0].i); } }
  /* from ilk görünen kartken to'nun sağ kenarı */
  function end(row, from, to) {
    var x = LEFT - GAP;
    for (var k = from; k <= to; k += 1) { x += GAP + width(row, row.items[k]); }
    return x;
  }
  /* Odaktaki kart bütünüyle görünene kadar satırı kaydırır. */
  function scroll(row) {
    if (row.i < row.top) { row.top = row.i; }
    while (row.top < row.i && end(row, row.top, row.i) > RIGHT) { row.top += 1; }
    /* Satır kısaldıysa sağda boşluk bırakmadan geri kayar. */
    while (row.top > 0 && end(row, row.top - 1, row.items.length - 1) <= RIGHT) { row.top -= 1; }
  }
  function moveIn(next) {
    var row = rows[at];
    if (next < 0 || next >= row.items.length) { return; }
    row.i = next;
    if (at === 0) { tab(true); return; }
    scroll(row);
    layout(at);
    hint();
  }
  function neighbour(r, dir) {
    do { r += dir; } while (rows[r] && !rows[r].items.length);
    return rows[r] ? r : -1;
  }
  function moveTo(dir) {
    var next = neighbour(at, dir);
    if (next < 0) { return; }
    at = next;
    tab(at === 0);
    place();
    hint();
  }
  /* Satırların yeri, görünen iki satır ve altta kalanların adı. Görünmeyen satırın kartları çizilmez. */
  function place() {
    var y = 0;
    var second;
    var below = [];
    if (at > 0) { if (at < head) { head = at; } else if (at !== head && at !== neighbour(head, 1)) { head = neighbour(at, -1) > 0 ? neighbour(at, -1) : at; } }
    if (!rows[head].items.length) { head = neighbour(head, 1) > 0 ? neighbour(head, 1) : Math.max(1, neighbour(head, -1)); }
    second = neighbour(head, 1);
    for (var r = 1; r < rows.length; r += 1) {
      var row = rows[r];
      var on = row.items.length > 0 && (r === head || r === second);
      ui.toggle(row.node, 'shown', on);
      if (on) { layout(r); }
      if (!row.items.length) { continue; }
      row.y = y;
      row.node.style.top = y + 'px';
      y += HEAD + row.h + BETWEEN;
      if (second > 0 && r > second) { below.push(row.title); }
    }
    var shift = 'translateY(' + -(rows[head].y || 0) + 'px)';
    if (node.hrows.style.webkitTransform !== shift) { node.hrows.style.webkitTransform = shift; node.hrows.style.transform = shift; }
    ui.clear(node.hmore);
    if (below.length) {
      node.hmore.appendChild(document.createTextNode(below.join('  ·  ')));
      node.hmore.appendChild(ui.el('span', 'chev'));
      node.hmore.style.top = 322 + rows[second].y - rows[head].y + 'px';
    }
  }
  function indexIn(list, c) {
    for (var i = 0; c && i < list.length; i += 1) { if (EKA.channels.same(list[i], c) === true) { return i; } }
    return 0;
  }
  /* Favori azken satır bilinen kanallarla dolar. Ekran açıkken favori ekleyip çıkarmak kartları yerinden oynatmaz. */
  function channels() {
    if (front && front.list === D.all()) { return front.items; }
    var items = D.favs().slice(0);
    var more = items.length < FEW ? D.suggested() : [];
    front = { list: D.all(), items: items, mixed: more.length > 0 };
    for (var i = 0; i < more.length; i += 1) { if (!D.isFav(more[i])) { items.push(more[i]); } }
    return items;
  }
  /* Verileri okur, satırları tazeler. Odak kartın kimliğini izler; kart gittiyse yerinde kalır. */
  function fill() {
    var fresh = [null, channels(), today(), D.recents(), D.groups()];
    /* Kanal listesi ekrandan sonra geldi: ilk satır odağın üstünde saklı kalmasın. */
    if (!rows[1].items.length && fresh[1].length) { head = 1; }
    rows[1].title = front.mixed ? 'Kanallar' : 'Favoriler';
    ui.setText(rows[1].head, rows[1].title);
    for (var r = 1; r < rows.length; r += 1) {
      var row = rows[r];
      /* Odağın üstüne satır eklenip görüntü kaymasın: yukarı çıkılınca ya da ekran yeniden açılınca gelir. */
      if (row.id === 'today' && !row.items.length && at > r) { continue; }
      /* Başında duran satır başında kalır: öne gelen maç ya da yeni haber solda saklı kalmaz. */
      var start = row.top === 0;
      var was = row.items[row.i] && (r === at || row.i > 0) ? row.key(row.items[row.i]) : null;
      row.items = fresh[r];
      for (var k = 0; was !== null && k < row.items.length; k += 1) { if (row.key(row.items[k]) === was) { row.top += start ? 0 : k - row.i; row.i = k; break; } }
      row.i = Math.min(row.i, Math.max(0, row.items.length - 1));
      row.top = Math.max(0, Math.min(row.top, row.i));
      if (row.items.length) { scroll(row); }
    }
    /* Tuşa basılmadıysa odak izlenen kanaldadır, o satırda yoksa ilkinde. Kanal listesi ekrandan sonra gelebilir. */
    if (!touched && rows[1].items.length) { at = head = 1; rows[1].i = indexIn(rows[1].items, EKA.live.current()); scroll(rows[1]); }
    if (!rows[at].items.length) { at = Math.max(neighbour(at, 1), 0); }
    tab(at === 0);
    place();
    hint();
    channel();
  }

  /* ---- Üst bölüm ---- */
  function put(id, value) { ui.setText(node[id], value); node[id].style.display = value === '' ? 'none' : (id === 'hfrom' || id === 'hto' ? 'inline' : 'block'); }
  /* Logo, program ve sıradaki; program bilinmiyorsa kanal adı ve numara. Logosuz kanalda ad alt satırdadır. Müzik çalarken parçanın adı. */
  function channel() {
    var c = EKA.live.current();
    var song = starting || M.playing() ? F.song() : null;
    var p = c && !song ? EKA.live.programInfo() : null;
    var file = c && !song ? EKA.logos.file(D.name(c)) : null;
    var no = c && D.number(c) !== null ? 'Kanal ' + D.number(c) : '';
    var bar = Boolean(p && p.part !== null);
    var next = p && p.next ? 'Sonra ' + p.next.title : '';
    if (bar && !file) { next = plain(c) + (next ? '  ·  ' + next : ''); }
    ui.toggle(node.hnow, 'haslogo', Boolean(file));
    ui.toggle(node.hnow, 'plain', !p);
    if (file && node.hlogo.getAttribute('src') !== file) { node.hlogo.src = file; }
    put('hno', file && p ? no : '');
    put('hname', song ? song.title : (p ? p.title : (c ? plain(c) : 'Kanal bilgisi yok')));
    put('hfrom', song ? 'Müzik: ' + song.by : (bar ? EKA.util.clock(new Date(p.start)) : (p ? (file ? '' : plain(c)) : no)));
    put('hto', bar ? EKA.util.clock(new Date(p.end)) : '');
    put('hnext', song ? 'Yayın durdu. Return ile kanala dönersin.' : next);
    node.hbar.style.display = bar ? 'inline-block' : 'none';
    if (bar) { node.hfill.style.width = Math.round(p.part * 100) + '%'; }
    node.hprogram.style.display = node.hfrom.style.display === 'none' ? 'none' : 'block';
  }
  function key(box, cls, letter, text) {
    box.appendChild(ui.el('span', 'keycap ' + cls, letter));
    box.appendChild(document.createTextNode(text));
  }
  function hint() {
    var r = EKA.reminders.next();
    var row = rows[at];
    var h = node.hhint;
    var now = new Date().getTime();
    var note = r && r.channel && r.t > now && r.t - now < 86400000 ? EKA.reminders.label(r.t, now) + '  ' + (r.note || plain(r.channel)) : '';
    var it = row.channels ? row.items[row.i] : null;
    if (it && row.id === 'favs' && !front.mixed && D.isFav(it)) { it = null; }
    var sig = [note, it && D.isFav(it), F.on(), wanted, M.playing()].join('|');
    if (sig === hinted) { return; }
    hinted = sig;
    ui.clear(h);
    if (note) { h.appendChild(ui.el('span', 'hint', note)); }
    if (it) { key(h.appendChild(ui.el('span', 'hint')), 'yellow', 'C', D.isFav(it) ? 'Favoriden çıkar' : 'Favoriye ekle'); }
    if (!F.on()) { return; }
    var m = h.appendChild(ui.el('span', 'hint'));
    m.appendChild(ui.el('span', 'note'));
    m.appendChild(document.createTextNode(wanted ? (M.playing() ? 'Müzik açık' : 'Müzik başlıyor') : 'Müzik kapalı'));
    key(m, 'blue', 'D', wanted ? 'Kapat' : 'Aç');
  }
  function clock() {
    var d = EKA.net.wall();
    var c = F.on() ? F.countdown(d) : null;
    var big = Boolean(c && c.big);
    var w = EKA.weather.text();
    var day = EKA.text.date(d) + (w ? '  ·  ' + w : '');
    ui.setText(node.hclock, EKA.util.clock(d));
    ui.setText(node.hdate, big ? EKA.util.clock(d) + '  ·  ' + day : day);
    put('hleft', c && !big ? c.label : '');
    ui.toggle(node.home, 'counting', big);
    ui.toggle(node.home, 'hours', big && /:.*:/.test(c.value));
    ui.toggle(node.home, 'sparkle', big && Boolean(c.spark));
    if (big) { ui.setText(node.hclabel, c.label); ui.setText(node.hcvalue, c.value); }
    F.everySecond(big && !c.done ? clock : null);
  }
  function visible() { return node.home.style.display === 'block'; }
  /* 20 saniyede bir; ağ istekleri de buradan sorulur. */
  function tick() {
    if (!visible()) { return; }
    clock();
    channel();
    hint();
    EKA.weather.update(refresh);
    EKA.news.update(refresh);
    EKA.matches.update(true, EKA.app.changed);
  }
  /* Tuşlara basılırken kartlar yeniden çizilmez; son tuştan az sonra bir kez çizilir. */
  function refresh() {
    if (!visible()) { return; }
    var wait = touched + QUIET - new Date().getTime();
    if (wait > 0 && wait <= QUIET) { later('refresh', refresh, wait); return; }
    clock();
    fill();
  }

  /* ---- Müzik ---- */
  /* Yayınla kış gecesi arasındaki geçiş bitti. ok false: müzik başlamadı, kendiliğinden bitti ya da ekrandan çıkıldı. */
  function scene(ok) {
    starting = false;
    if (ok === false) { wanted = false; }
    ui.toggle(node.home, 'playing', M.playing());
    if (!M.playing()) { ui.toggle(node.home, 'rest', false); EKA.live.sync(); }
    if (visible()) { channel(); hint(); wake(); }
    drive();
  }
  /* İstek geçişin ortasında değiştiyse geçiş bitince scene() yeniden buraya gelir. */
  function drive() {
    if (wanted === (starting || M.playing()) || (wanted && M.active())) { return; }
    starting = F.music(wanted, function (ok) { failed = failed || !ok; scene(ok); }, function () { if (visible()) { channel(); } }) && wanted;
    /* Yayın hemen gider; ses gelene kadar siyah ekran değil kış gecesi görünür. */
    if (starting) { ui.toggle(node.home, 'playing', true); channel(); }
  }
  function music(on) { wanted = on; drive(); hint(); }
  /* Müziği susturan tuşlar; okuma ekranı da sorar. true: tuş kullanıldı. */
  function hush(ev) {
    if (!wanted || !/^(STOP|PAUSE|BLUE)$/.test(ev.name || '')) { return false; }
    if (!ev.repeat) { D.setSetting('music', false); ui.toggle(node.home, 'rest', false); music(false); }
    return true;
  }
  /* Müzik açık bırakıldıysa EkaTV açılınca, ana ekranda oyalanınca başlar. Kanaldan dönenin yayını ve takımının maçı kesilmez. */
  function arm() {
    clearTimeout(timers.music);
    if (!first || wanted || failed || M.broken() || !D.setting('music') || !F.on()) { return; }
    later('music', function () { if (EKA.app.loading() || EKA.matches.playing()) { arm(); } else { music(true); } }, CALM);
  }

  /* Boşta: müzik çalıyorsa yalnız manzara kalır, değilse yayına dönülür. Gece yarısına doğru sayaç, yayının üstünde tek başına kalır. */
  function rest() {
    var c = F.on() ? F.countdown(EKA.net.wall()) : null;
    if (!M.playing() && !(c && c.near)) { EKA.app.go('live'); return; }
    ui.toggle(node.home, 'rest', true);
    wake();
  }
  function wake() { clearTimeout(idle); idle = setTimeout(rest, M.playing() ? SCENE : IDLE); }
  function choose() {
    var row = rows[at];
    var it = row.items[row.i];
    if (it.run) { it.run(); } else if (row.id === 'groups') { EKA.app.go('list', { group: it.id }); } else { EKA.app.go('live'); EKA.live.open(it); }
  }

  return {
    init: init,
    /* arg.back: okuma ekranından dönüş; odak bırakıldığı kartta kalır. */
    open: function (arg) {
      EKA.live.sync();
      if (!(arg && arg.back)) {
        for (var r = 0; r < rows.length; r += 1) { rows[r].i = rows[r].top = 0; }
        at = head = 1;
        touched = 0;
        first = !EKA.app.before();
      }
      front = null;
      node.home.style.display = 'block';
      ui.toggle(node.home, 'playing', M.playing());
      F.show(node.home);
      clock();
      fill();
      EKA.live.follow();
      later('guide', function () { EKA.orsay.guide.refresh(refresh); }, 1500);
      later('tick', tick, 300);
      arm();
      wake();
    },
    close: function () {
      clearTimeout(idle);
      for (var k in timers) { if (timers.hasOwnProperty(k)) { clearTimeout(timers[k]); } }
      F.hide();
      EKA.news.stop();
      ui.toggle(node.home, 'rest', false);
      ui.toggle(node.home, 'counting', false);
      node.home.style.display = 'none';
    },
    refresh: refresh, tick: tick, visible: visible, scene: scene, hush: hush,
    /* Maç kartı şu an ekranda mı? */
    showsMatch: function () { return visible() && !/ rest( |$)/.test(' ' + node.home.className) && / shown( |$)/.test(' ' + rows[2].node.className) && rows[2].top === 0; },
    onKey: function (ev) {
      var row = rows[at];
      touched = new Date().getTime();
      EKA.snow.key();
      wake();
      arm();
      if (hush(ev)) { return; }
      /* İlk tuş yalnız ekranı uyandırır; rakam ise kanal numarasının başıdır, yutulmaz. */
      var asleep = / rest( |$)/.test(' ' + node.home.className);
      if (asleep) { ui.toggle(node.home, 'rest', false); }
      if (EKA.live.digitKey(ev) || asleep) { return; }
      if (ev.name === 'LEFT') { moveIn(row.i - 1); return; }
      if (ev.name === 'RIGHT') { moveIn(row.i + 1); return; }
      if (ev.name === 'UP') { moveTo(-1); return; }
      if (ev.name === 'DOWN') { moveTo(1); return; }
      if (ev.repeat) { return; }
      if (ev.name === 'ENTER') { choose(); return; }
      if (ev.name === 'RETURN') { EKA.app.go('live'); }
      if (ev.name === 'RED') { EKA.app.go('search'); }
      if (ev.name === 'CHLIST' || ev.name === 'GUIDE') { EKA.app.go('list'); }
      if (ev.name === 'TOOLS') { EKA.app.go('settings'); }
      /* Kanal listesi okunurken kaynak değiştirilmez; hush() müziği kapatan basışı önceden aldı. */
      if (ev.name === 'BLUE' && F.on() && !EKA.app.loading()) { D.setSetting('music', true); music(true); }
      if (ev.name === 'GREEN' && row.channels) { EKA.channelMenu.open(row.items[row.i], function () { front = null; fill(); }); }
      if (ev.name === 'YELLOW' && row.channels) { EKA.live.favourite(row.items[row.i]); fill(); }
    }
  };
}());
