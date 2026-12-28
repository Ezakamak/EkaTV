/* Yayın ekranı: kanal değiştirme, bilgi paneli, rakamla seçim. */
EKA.live = (function () {
  var C = EKA.orsay.channel;
  var G = EKA.orsay.guide;
  var D = EKA.data;
  var ui = EKA.ui;
  var ZAP_WAIT = 300;       // kanal tuşuna art arda basılırken yalnız son kanal açılır
  var DIGIT_WAIT = 1800;
  var RECENT_AFTER = 8000;
  var cur = null;           // listedeki aktif kanal
  var since = 0;
  var prev = null;
  var target = null;
  var busy = false;
  var digits = '';
  var timers = {};
  var node = {};
  var unwatch = function () {};

  function later(id, fn, ms) { clearTimeout(timers[id]); timers[id] = setTimeout(fn, ms); }
  function show(n, on) { n.style.display = on ? 'block' : 'none'; }
  function init() {
    var ids = ['score', 'banner', 'bnumber', 'blogo', 'bname', 'binfo', 'bclock', 'bbar', 'bfill', 'cclock', 'digits', 'toast'];
    for (var i = 0; i < ids.length; i += 1) { node[ids[i]] = document.getElementById(ids[i]); }
  }

  function toast(text, ms) {
    ui.setText(node.toast, text);
    show(node.toast, true);
    later('toast', function () { show(node.toast, false); }, ms || 3000);
  }

  /* Takip edilen takımın maçı: başladı, gol, bitti. Maç kartı ekrandayken ya da maçı verebilecek kanal izlenirken yazılmaz. */
  function score(ev) {
    var v = ev.view;
    if (EKA.homeScreen.showsMatch() || EKA.readerScreen.showsMatch()) { return; }
    for (var i = 0; !EKA.orsay.music.active() && i < v.channels.length; i += 1) { if (EKA.channels.same(v.channels[i], cur) === true) { return; } }
    ui.clear(node.score);
    node.score.appendChild(ui.el('div', 'stitle', ev.type === 'goal' ? 'Gol' : (ev.type === 'start' ? 'Maç başladı' : 'Maç bitti')));
    node.score.appendChild(ui.el('div', 'sline', v.home.name + '  ' + (v.hs === null ? 0 : v.hs) + ' - ' + (v.as === null ? 0 : v.as) + '  ' + v.away.name));
    var more = detail(ev, v);
    if (more) { node.score.appendChild(ui.el('div', 'small', more)); }
    show(node.score, true);
    later('score', function () { show(node.score, false); }, 10000);
  }

  /* Golün kendi dakikası ve atan; kaynak daha yazmadıysa maçın dakikası. Penaltılarla biten maçta penaltılar. */
  function detail(ev, v) {
    var g = null;
    var n = 0;
    if (ev.type === 'end') { return v.pens ? 'Penaltılar ' + v.pens[0] + ' - ' + v.pens[1] : ''; }
    if (ev.type !== 'goal') { return ''; }
    for (var i = 0; i < v.goals.length; i += 1) { if (v.goals[i].side === ev.side) { g = v.goals[i]; n += 1; } }
    /* Skor ayrıntıdan önce gelebilir: sayı tutmuyorsa eldeki son gol eskisidir. */
    return g && g.minute && n === (ev.side === 'home' ? v.hs : v.as) ? g.minute + '. dakika' + (g.name ? ', ' + g.name : '') : v.status;
  }

  /* Televizyona sor, sonucu listedeki kayda bağla. Müzik çalarken yayın kaynağı kapalıdır, cevap anlamsız olur. */
  function sync() {
    if (EKA.orsay.music.active()) { return cur; }
    var r = C.current();
    if (r.ok) { settle(r.channel); }
    return cur;
  }
  function settle(found) {
    var i = D.indexOf(found);
    var item = i >= 0 ? D.all()[i] : found;
    D.learn(item, found);
    G.tuned(item);
    if (cur && EKA.channels.same(cur, item) === true) { cur = item; return; }
    if (cur && new Date().getTime() - since > 3000) { prev = cur; }
    cur = item;
    since = new Date().getTime();
    later('recent', function () { if (D.indexOf(cur) >= 0) { D.watched(cur); } }, RECENT_AFTER);
  }

  function open(c, wait) {
    if (!c) { return; }
    target = c;
    banner(c, true);
    later('tune', go, wait || 0);
  }
  /* Aynı anda tek komut. Yeni hedef gelirse eskisinin yedek yolları denenmez. */
  function go() {
    if (busy || !target) { return; }
    if (EKA.orsay.music.active()) { EKA.orsay.music.stop(function () { EKA.homeScreen.scene(false); go(); }); return; }
    var mine = target;
    if (cur && EKA.channels.same(cur, mine) === true) { target = null; banner(cur); return; }
    busy = true;
    C.tune(mine, EKA.journal, function (r) {
      busy = false;
      if (target !== mine) { go(); return; }
      target = null;
      if (r.ok) {
        settle(r.channel);
        banner(cur);
      } else {
        EKA.log.add('Kanal açılamadı ' + EKA.channels.label(mine) + ': ' + r.tries.join('; '));
        hideBanner();
        toast(D.title(mine) + ' açılamadı', 4000);
        sync();
      }
      EKA.app.changed();
    }, function () { return target !== mine; });
  }
  function zap(dir) { open(D.step(target || cur, dir), ZAP_WAIT); }
  function previous() { if (prev) { open(prev); } else { toast('Önceki kanal yok'); } }

  /* ---- Bilgi paneli ---- */
  function hideBanner() { clearTimeout(timers.banner); clearTimeout(timers.program); show(node.banner, false); }
  function logo(file) {
    ui.toggle(node.banner, 'haslogo', Boolean(file));
    if (file && node.blogo.getAttribute('src') !== file) { node.blogo.src = file; }
  }
  function info(text) {
    ui.toggle(node.banner, 'hasinfo', Boolean(text));
    ui.setText(node.binfo, text);
  }
  function banner(c, stay) {
    if (!c || EKA.app.covers()) { return; }
    ui.setText(node.bnumber, D.number(c) === null ? '' : D.number(c));
    ui.setText(node.bname, D.title(c));
    logo(EKA.logos.file(D.name(c)));
    info('');
    ui.setText(node.bclock, EKA.util.clock(EKA.net.wall()));
    show(node.bbar, false);
    show(node.banner, true);
    clearTimeout(timers.program);
    if (stay) { clearTimeout(timers.banner); return; }
    later('program', program, 700);
    later('banner', hideBanner, D.setting('banner') * 1000);
  }
  /* Program bilgisi yalnızca televizyon gerçekten verirse yazılır. next: sıradaki program ya da null. */
  function programInfo() {
    var g = cur ? G.peek(cur) : null;
    var p = g && g.now;
    if (!p) { return null; }
    var part = p.start === null ? -1 : (new Date().getTime() - p.start) / (p.end - p.start);
    return { title: p.title, start: p.start, end: p.end, next: g.next, part: part >= 0 && part <= 1 ? part : null };
  }
  function draw() {
    var p = programInfo();
    if (!p || target || node.banner.style.display !== 'block') { return; }
    info(p.title);
    if (p.part !== null) {
      node.bfill.style.width = Math.round(p.part * 100) + '%';
      show(node.bbar, true);
    }
  }
  function program() {
    draw();
    unwatch();
    unwatch = G.watch(cur, function () { draw(); EKA.app.changed(); });
  }

  /* ---- Rakamla kanal ---- */
  function digit(n) {
    digits = (digits + n).slice(-4);
    var c = D.byNumber(parseInt(digits, 10));
    ui.setText(node.digits, digits + (c ? '  ' + D.title(c) : ''));
    show(node.digits, true);
    later('digits', commit, DIGIT_WAIT);
  }
  function clearDigits() { clearTimeout(timers.digits); digits = ''; show(node.digits, false); }
  function commit() {
    var text = digits;
    clearDigits();
    if (text === '0') { EKA.app.go('live'); previous(); return; }
    var c = text ? D.byNumber(parseInt(text, 10)) : null;
    if (c) { EKA.app.go('live'); open(c); } else if (text) { toast(parseInt(text, 10) + ' numaralı kanal yok'); }
  }
  /* true: tuş rakam girişine aitti. */
  function digitKey(ev) {
    if (/^[0-9]$/.test(ev.name || '')) { if (!ev.repeat) { digit(ev.name); } return true; }
    if (!digits) { return false; }
    if (ev.name === 'ENTER') { if (!ev.repeat) { commit(); } return true; }
    if (ev.name === 'RETURN') { clearDigits(); return true; }
    clearDigits();
    return false;
  }

  function favourite(c) {
    if (!c || D.indexOf(c) < 0) { return; }
    toast(D.title(c) + (D.toggleFav(c) ? ' favorilere eklendi' : ' favorilerden çıkarıldı'));
  }

  /* Köşedeki saat yalnız tam ekran yayında ve ayar açıksa görünür. */
  function corner() {
    var on = D.setting('clock') && !EKA.app.covers();
    if (on) { ui.setText(node.cclock, EKA.util.clock(EKA.net.wall())); }
    show(node.cclock, on);
  }
  var screen = {
    open: function () { sync(); banner(target || cur); corner(); EKA.buses.open(); },
    close: function () { hideBanner(); show(node.cclock, false); EKA.buses.hide(); },
    onKey: function (ev) {
      var n = ev.name;
      if (digitKey(ev)) { return; }
      if (n === 'CH_UP' || n === 'UP') { zap(1); return; }
      if (n === 'CH_DOWN' || n === 'DOWN') { zap(-1); return; }
      if (ev.repeat) { return; }
      if (n === 'ENTER' || n === 'CHLIST' || n === 'LEFT' || n === 'GUIDE') { EKA.app.go('list'); }
      if (n === 'RETURN') { EKA.app.go('home'); }
      if (n === 'INFO' || n === 'RIGHT') {
        if (node.banner.style.display === 'block' && !target) { hideBanner(); } else { sync(); banner(target || cur); }
      }
      if (n === 'PRECH') { previous(); }
      if (n === 'YELLOW') { favourite(cur); }
      if (n === 'RED') { EKA.app.go('search'); }
      if (n === 'GREEN') { EKA.app.go('list', 'favs'); }
      if (n === 'BLUE') { EKA.app.go('list', 'recents'); }
      if (n === 'TOOLS') { EKA.app.go('settings'); }
    }
  };
  function stop() {
    for (var k in timers) { if (timers.hasOwnProperty(k)) { clearTimeout(timers[k]); } }
  }

  return {
    init: init, score: score, screen: screen, corner: corner, open: open, sync: sync, toast: toast, digitKey: digitKey, clearDigits: clearDigits, favourite: favourite,
    programInfo: programInfo, follow: program, stop: stop, current: function () { return cur; },
    /* Açılmakta olan kanal, yoksa açık olan. */
    heading: function () { return target || cur; }
  };
}());
