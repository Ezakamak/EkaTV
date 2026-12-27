/* Haberler ve Maçlar: solda liste, sağda ayrıntı. Sağ/sol sayfa, yukarı/aşağı öğe değiştirir. */
EKA.readerScreen = (function () {
  var ui = EKA.ui;
  var IDLE = 600000;
  var ROWS = 6;
  var BAR = 548;             // kaydırma çizgisinin boyu
  var FONT = 'Arial, Helvetica, sans-serif';
  var TEXT = 352;            // haber metnine kalan yer, karekodun üstü
  var SMALL = 180;           // karekodun en büyük kenarı, beyaz çerçevesi dahil
  var LARGE = 456;           // 41 modüllük kod kenar boşluğuyla 9 px'ten 441, 49 modüllük 8 px'ten 456 eder
  var WIDTH = 648;
  var QR_WAIT = 250;         // hızlı gezinirken her haberin kodu hesaplanmasın
  var node = {};
  var pages = {};
  var page = null;           // açık sayfa; ekran kapalıyken null
  var big = false;           // karekod büyütüldü
  var drawn = '';            // tuvaldeki kod
  var codes = {};            // bağlantı -> kod ya da null
  var cuts = {};             // başlık -> listeye sığan hali
  var idle = null;
  var qrTimer = null;

  function add(box, cls, text) { return box.appendChild(ui.el('div', cls, text)); }
  function show(n, on) { n.style.display = on ? 'block' : 'none'; }
  function idOf(it) { return it.link || it.id || it.title; }
  function join(a, b) { return a && b ? a + '  ·  ' + b : a || b || ''; }
  function current(p) { p = p || page; return p.list.items[p.list.index]; }
  function key(box, letter, cls) {
    var n = add(box, 'rhint');
    n.appendChild(ui.el('span', 'rkey ' + cls, letter));
    return n.appendChild(ui.el('span'));
  }

  function init() {
    var root = node.root = document.getElementById('reader');
    add(root, 'rbranch');
    var tabs = add(root, 'rtabs');
    var box = add(root, 'rlist');
    node.bar = add(root, 'rbar');
    node.thumb = add(node.bar, 'rthumb');
    pages.news = { items: function () { return EKA.news.list().slice(0); }, detail: newsDetail, list: new ui.List({ rows: ROWS, render: newsRow, select: zoom, move: moved }) };
    pages.matches = { items: function () { return EKA.matches.list().slice(0); }, detail: matchDetail, list: new ui.List({ rows: ROWS, render: matchRow, select: act, move: moved }) };
    pages.news.tab = tabs.appendChild(ui.el('span', 'rtab', 'Haberler'));
    pages.matches.tab = tabs.appendChild(ui.el('span', 'rtab', 'Maçlar'));
    box.appendChild(pages.news.list.node);
    box.appendChild(pages.matches.list.node);
    buildNews(pages.news.box = add(root, 'rdetail'));
    buildMatch(pages.matches.box = add(root, 'rdetail rmatch'));
  }

  /* ---- Haber ---- */
  function buildNews(box) {
    node.text = add(box, 'rtext');
    node.source = add(node.text, 'rsource');
    node.head = add(node.text, 'rhead');
    node.sum = add(node.text, 'rsum');
    node.code = add(box, 'rcode');
    node.canvas = node.code.appendChild(ui.el('canvas'));
    node.phone = add(box, 'rphone');
    node.call = add(node.phone, 'rcall');
    node.ok = key(node.phone, 'OK', 'kok');
  }
  function newsRow(cell, it) {
    var k = cell.kit;
    if (!k) {
      k = cell.kit = { box: ui.el('div', 'rnews') };
      k.title = add(k.box, 'rtitle');
      k.note = add(k.box, 'rnote');
    }
    cell.appendChild(k.box);
    if (!cuts[it.title]) { cuts[it.title] = ui.clip(it.title, 404, 2, 'bold 22px ' + FONT); }
    ui.setText(k.title, cuts[it.title]);
    ui.setText(k.note, it.short);
  }
  function newsDetail(it) {
    ui.setText(node.source, join(it.source, it.ago));
    ui.setText(node.head, it.title);
    ui.setText(node.sum, it.summary);
    ui.toggle(node.text, 'dense', false);
    var dense = node.head.offsetHeight > 126 || node.text.offsetHeight > TEXT;
    ui.toggle(node.text, 'dense', dense);
    if (dense) {
      ui.setText(node.head, ui.clip(it.title, WIDTH - 4, 3, 'bold 28px ' + FONT));
      ui.setText(node.sum, ui.clip(it.summary, WIDTH - 4, Math.floor((TEXT - node.sum.offsetTop) / 32), '22px ' + FONT));
    }
    clearTimeout(qrTimer);
    if (codes[it.link] !== undefined) { paint(); return; }
    drawn = '';
    ui.toggle(pages.news.box, 'zoom', false);
    show(node.code, false);
    show(node.phone, false);
    qrTimer = setTimeout(paint, QR_WAIT);
  }
  function code(link) {
    if (codes[link] === undefined) { codes[link] = (link && node.canvas.getContext && EKA.qr.make(link)) || null; }
    return codes[link];
  }
  /* Modül başına tam piksel, çevrede dört modül beyaz. Aynı kod yeniden çizilmez. */
  function paint() {
    var link = current().link;
    var rows = code(link);
    show(node.code, rows);
    show(node.phone, rows);
    big = big && rows !== null;
    ui.toggle(pages.news.box, 'zoom', big);
    if (!rows || drawn === link + big) { return; }
    drawn = link + big;
    ui.setText(node.call, big ? 'Telefonunun kamerasını koda tut' : 'Haberin tamamı telefonunda');
    ui.setText(node.ok, big ? 'Habere dön' : 'Kodu büyüt');
    var unit = Math.floor((big ? LARGE : SMALL) / (rows.length + 8));
    var size = unit * rows.length;
    node.canvas.width = node.canvas.height = size;
    node.code.style.padding = unit * 4 + 'px';
    node.code.style.marginRight = big ? Math.round((WIDTH - size) / 2) - unit * 4 + 'px' : '0';
    var g = node.canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#000';
    for (var r = 0; r < rows.length; r += 1) {
      for (var c = 0; c < rows.length; c += 1) { if (rows[r][c]) { g.fillRect(c * unit, r * unit, unit, unit); } }
    }
  }
  function zoom() { clearTimeout(qrTimer); big = !big; paint(); }

  /* ---- Maç ---- */
  function buildMatch(box) {
    node.league = add(box, 'rsource');
    node.home = side(box, 'rhome');
    node.away = side(box, 'raway');
    node.score = add(box, 'rscore');
    node.hs = add(node.score, 'rhs');
    add(node.score, 'rdash', '-');
    node.as = add(node.score, 'ras');
    var mid = add(box, 'rmid');
    node.large = add(mid, 'rlarge');
    node.state = add(mid, 'rstate');
    node.extra = add(mid, 'rextra');
    node.channel = add(box, 'rchannel');
    node.logo = node.channel.appendChild(ui.el('img'));
    node.cname = add(node.channel, 'rcname');
    node.act = key(node.channel, 'OK', 'kok');
    node.pick = key(add(box, 'rpick'), 'C', 'kc');
  }
  function badge(box) {
    var b = add(box, 'rbadge');
    return { left: add(b, 'rb1'), right: add(b, 'rb2'), label: add(b, 'rb3') };
  }
  function side(box, cls) {
    var n = add(box, 'rside ' + cls);
    return { badge: badge(n), name: add(n, 'rteam'), goals: add(n, 'rgoals') };
  }
  /* Rengi bilinmeyen takımın yuvarlağı gri kalır; ayrıntıda içine kısa adı yazılır. */
  function team(n, t, mine) {
    n.badge.left.style.backgroundColor = t.colors ? t.colors[0] : '#59616c';
    n.badge.right.style.backgroundColor = t.colors ? t.colors[1] : '#59616c';
    ui.setText(n.badge.label, t.colors ? '' : t.short);
    ui.setText(n.name, t.name);
    ui.toggle(n.name, 'raccent', mine && t.key === EKA.matches.team());
  }
  function running(v) { return v.state === 'live' || v.state === 'half'; }
  function day(v) { return v.clock ? v.when.replace(' ' + v.clock, '') : ''; }
  /* Listenin sol sütunu: dakika, saat, kısa tarih ya da durum. Eskimiş canlı skor saatiyle yazılır. */
  function mark(v) {
    var m = /^(\d+(?:\+\d+)?)\. dakika/.exec(v.status);
    if (v.state === 'done') { return 'Bitti'; }
    if (v.stale) { return v.stale; }
    if (v.state === 'half') { return v.status === 'Devre arası' ? 'Devre' : v.status; }
    if (v.state !== 'pre') { return m ? m[1] + '\'' : v.status; }
    if (!v.clock) { return v.when; }
    return v.today ? v.clock : day(v).split(' ').slice(0, 2).join(' ') + '\n' + v.clock;
  }
  function matchRow(cell, v) {
    var k = cell.kit;
    if (!k) {
      k = cell.kit = { box: ui.el('div', 'rgame') };
      k.mark = add(add(k.box, 'rmark'), 'rmtext');
      k.home = line(k.box, 'rline');
      k.away = line(k.box, 'rline rlow');
    }
    cell.appendChild(k.box);
    ui.toggle(cell, 'rdone', v.state === 'done' || v.state === 'off');
    var text = mark(v);
    ui.setText(k.mark, text);
    k.mark.className = 'rmtext' + (v.live ? ' rlive' : '') + (text.length > 6 ? ' rsmall' : '');
    team(k.home, v.home, v.mine);
    team(k.away, v.away, v.mine);
    ui.setText(k.home.score, v.hs === null ? '' : v.hs);
    ui.setText(k.away.score, v.as === null ? '' : v.as);
  }
  function line(box, cls) {
    var n = add(box, cls);
    return { badge: badge(n), score: add(n, 'rnum'), name: add(n, 'rteam') };
  }
  function matchDetail(v) {
    var scored = v.hs !== null && v.as !== null;
    var pre = v.state === 'pre';
    ui.setText(node.league, join(v.league, pre ? '' : v.when));
    team(node.home, v.home, v.mine);
    team(node.away, v.away, v.mine);
    /* Adlardan biri iki satırsa goller yine aynı hizadan başlar. */
    node.home.name.style.minHeight = node.away.name.style.minHeight = '0';
    node.home.name.style.minHeight = node.away.name.style.minHeight = Math.max(node.home.name.offsetHeight, node.away.name.offsetHeight) + 'px';
    goals(node.home.goals, v, 'home');
    goals(node.away.goals, v, 'away');
    show(node.score, scored);
    if (scored) { ui.setText(node.hs, v.hs); ui.setText(node.as, v.as); }
    var large = scored ? '' : (pre ? v.clock || v.when : v.status);
    ui.setText(node.large, large);
    node.large.className = 'rlarge' + (pre && v.clock ? ' rclock' : '');
    ui.setText(node.state, scored ? v.status : (pre ? join(day(v), v.status) : ''));
    ui.toggle(node.state, 'rlive', v.live && scored);
    ui.setText(node.extra, v.stale || v.until || (v.pens ? (scored && /^Penaltı/.test(v.status) ? '' : 'Penaltılar ') + v.pens[0] + ' - ' + v.pens[1] : ''));
    ui.setText(node.pick, EKA.matches.team() === 'hepsi' ? 'Takımını seç' : 'Takımını değiştir');
    channel(v);
  }
  /* Aynı oyuncunun golleri tek satırda: "Yılmaz 23', 67' (pen.)" */
  function goals(box, v, where) {
    var rows = [];
    var at = {};
    for (var i = 0; i < v.goals.length; i += 1) {
      var g = v.goals[i];
      if (g.side !== where) { continue; }
      var id = 'g' + g.name;
      if (at[id] === undefined) { at[id] = rows.length; rows.push({ name: g.name, when: [] }); }
      rows[at[id]].when.push((g.minute ? g.minute + '\'' : '') + (g.type === 'p' ? ' (pen.)' : (g.type === 'kk' ? ' (k.k.)' : '')));
    }
    ui.clear(box);
    for (i = 0; i < rows.length; i += 1) {
      add(box, 'rgoal', rows[i].name + ' ').appendChild(ui.el('span', 'rmin', rows[i].when.join(', ')));
    }
  }
  /* Yayın hakkı kanal grubunda bilinir; listede tek aday olsa da tek kanal kesinmiş gibi yazılmaz. */
  function channel(v) {
    var c = v.channels[0];
    var on = (running(v) || v.state === 'pre') && Boolean(c || v.network);
    var name = !on ? '' : (v.network ? v.network + ' kanallarından biri' : EKA.data.title(c));
    var logo = on ? EKA.logos.file(v.network || EKA.data.name(c)) : null;
    show(node.channel, on);
    ui.toggle(node.channel, 'rnarrow', v.goals.length > 0);
    ui.setText(node.cname, name);
    show(node.logo, logo);
    if (logo && node.logo.getAttribute('src') !== logo) { node.logo.src = logo; }
    var todo = action(v);
    show(node.act.parentNode, todo);
    ui.setText(node.act, todo ? { open: 'Kanalı aç', add: 'Başlarken hatırlat', remove: 'Hatırlatmayı kaldır' }[todo] : '');
  }
  /* OK'in yapacağı iş ya da null. Başlama saati geçmiş maça hatırlatma kurulmaz. */
  function action(v) {
    var c = v.channels[0];
    if (!c || (v.state !== 'pre' && !running(v)) || (v.state === 'pre' && !v.timeKnown)) { return null; }
    if (running(v) || v.time <= new Date().getTime()) { return 'open'; }
    return EKA.reminders.time(c, pair(v)) === v.time ? 'remove' : 'add';
  }
  function pair(v) { return v.home.name + ' - ' + v.away.name; }
  function act(v) {
    var c = v.channels[0];
    var todo = action(v);
    if (todo === 'open') { EKA.app.go('live'); EKA.live.open(c); return; }
    if (todo === 'add') { EKA.reminders.add(c, v.time, pair(v)); EKA.live.toast('Maç başlarken haber vereceğim. EkaTV açık olmalı.', 4000); }
    if (todo === 'remove') { EKA.reminders.remove(c, pair(v)); EKA.live.toast('Hatırlatma kaldırıldı'); }
    channel(v);
  }

  /* ---- Ortak ---- */
  function moved() { big = false; scroll(); page.detail(current()); }
  function scroll() {
    var l = page.list;
    var n = l.items.length;
    show(node.bar, n > ROWS);
    if (n <= ROWS) { return; }
    var size = Math.round(BAR * ROWS / n);
    node.thumb.style.height = size + 'px';
    node.thumb.style.top = Math.round((BAR - size) * l.index / (n - 1)) + 'px';
  }
  function find(items, id) {
    for (var i = 0; i < items.length; i += 1) { if (idOf(items[i]) === id) { return i; } }
    return -1;
  }
  /* raw televizyonun kendi nesnesidir, karşılaştırmaya girmez. */
  function stamp(items) { return JSON.stringify(items, function (k, v) { return k === 'raw' ? undefined : v; }); }
  function put(items, index, top) {
    page.stamp = stamp(items);
    page.list.setItems(items, index, top);
    scroll();
    page.detail(current());
  }
  /* Sayfayı öne getirir. İçeriği yoksa öbürü, o da yoksa ana ekran açılır. */
  function turn(name, id, index) {
    var other = name === 'news' ? 'matches' : 'news';
    var items = pages[name].items();
    if (!items.length) {
      name = other;
      items = pages[name].items();
      id = index = undefined;
      if (!items.length) { home(); return; }
    }
    page = pages[name];
    for (var k in pages) {
      if (pages.hasOwnProperty(k)) {
        ui.toggle(pages[k].tab, 'on', pages[k] === page);
        show(pages[k].list.node, pages[k] === page);
        show(pages[k].box, pages[k] === page);
      }
    }
    headings();
    clearTimeout(qrTimer);
    big = false;
    page.list.focused = true;
    var at = find(items, id);
    put(items, at < 0 ? index : at, page.list.top);
  }
  function headings() {
    for (var k in pages) { if (pages.hasOwnProperty(k)) { pages[k].tab.style.display = pages[k] === page || pages[k].items().length ? 'inline-block' : 'none'; } }
  }
  /* Öbür sayfaya geçince orada bırakılan öğe bulunur. */
  function swap(name) {
    var last = current(pages[name]);
    if (page !== pages[name] && pages[name].items().length) { turn(name, last && idOf(last)); }
  }
  function home() { EKA.app.go('home', { back: true }); }
  /* Odak aynı öğede ve ekranda aynı yerde kalır. Listeden düşen haber okunurken silinmez, geçilince gider. */
  function refresh() {
    if (!page) { return; }
    var items = page.items();
    var l = page.list;
    var old = current();
    if (!items.length) { turn(page === pages.news ? 'news' : 'matches'); return; }
    headings();
    var at = find(items, idOf(old));
    if (at < 0) {
      at = Math.min(l.index, items.length);
      if (page === pages.news) { items.splice(at, 0, old); }
    }
    if (stamp(items) !== page.stamp) { put(items, at, l.top + at - l.index); }
  }
  /* Boşta: müzik çalıyorsa ana ekrana, değilse yayına dönülür. */
  function wake() { clearTimeout(idle); idle = setTimeout(function () { if (EKA.orsay.music.playing()) { home(); } else { EKA.app.go('live'); } }, IDLE); }

  return {
    init: init, refresh: refresh, showsMatch: function () { return page !== null && page === pages.matches; },
    /* arg: { page: 'news' | 'matches', id: bağlantı ya da maç, index } */
    open: function (arg) {
      arg = arg || {};
      node.root.style.display = 'block';
      wake();
      turn(arg.page === 'matches' ? 'matches' : 'news', arg.id, arg.index);
    },
    close: function () {
      clearTimeout(idle);
      clearTimeout(qrTimer);
      page = null;
      big = false;
      drawn = '';
      codes = {};
      cuts = {};
      pages.news.list.items = pages.matches.list.items = [];
      pages.news.list.top = pages.matches.list.top = 0;
      node.root.style.display = 'none';
    },
    onKey: function (ev) {
      wake();
      if (EKA.homeScreen.hush(ev) || EKA.live.digitKey(ev) || page.list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'RIGHT') { swap('matches'); }
      if (ev.name === 'LEFT') { swap('news'); }
      if (ev.name === 'RETURN') { if (big) { zoom(); } else { home(); } }
      if (ev.name === 'YELLOW' && page === pages.matches) { EKA.app.go('settings', 'team'); }
      if (ev.name === 'RED') { EKA.app.go('search'); }
      if (ev.name === 'CHLIST' || ev.name === 'GUIDE') { EKA.app.go('list'); }
      if (ev.name === 'TOOLS') { EKA.app.go('settings'); }
    }
  };
}());
