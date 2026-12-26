/* Yayın ekranı: kanal değiştirme, bilgi paneli, rakamla seçim. */
EKA.live = (function () {
  var C = EKA.orsay.channel;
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
  var back = null;          // ses için komşu kanala geçildiyse dönülecek kanal
  var digits = '';
  var timers = {};
  var node = {};

  function later(id, fn, ms) { clearTimeout(timers[id]); timers[id] = setTimeout(fn, ms); }
  function show(n, on) { n.style.display = on ? 'block' : 'none'; }
  function init() {
    var ids = ['banner', 'bnumber', 'bname', 'binfo', 'bstar', 'bbar', 'bfill', 'digits', 'toast'];
    for (var i = 0; i < ids.length; i += 1) { node[ids[i]] = document.getElementById(ids[i]); }
  }

  function toast(text, ms) {
    ui.setText(node.toast, text);
    show(node.toast, true);
    later('toast', function () { show(node.toast, false); }, ms || 3000);
  }

  /* Televizyona sor, sonucu listedeki kayda bağla. */
  function sync() {
    var r = C.current();
    if (r.ok) { settle(r.channel); }
    return cur;
  }
  function settle(found) {
    var i = D.indexOf(found);
    var item = i >= 0 ? D.all()[i] : found;
    D.learn(item, found);
    if (cur && EKA.channels.same(cur, item) === true) { cur = item; return; }
    if (cur && new Date().getTime() - since > 3000) { prev = cur; }
    cur = item;
    since = new Date().getTime();
    later('recent', function () { if (D.indexOf(cur) >= 0) { D.watched(cur); } }, RECENT_AFTER);
  }

  function open(c, wait) {
    if (!c) { return; }
    target = c;
    back = null;
    banner(c, 'Açılıyor…', true);
    later('tune', go, wait || 0);
  }
  /* Aynı anda tek komut. Yeni hedef gelirse eskisinin yedek yolları denenmez. */
  function go() {
    if (busy || !target) { return; }
    var mine = target;
    if (cur && EKA.channels.same(cur, mine) === true) { target = null; banner(cur); return; }
    busy = true;
    C.tune(mine, EKA.journal, function (r) {
      busy = false;
      if (target !== mine) { go(); return; }
      target = null;
      back = null;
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

  /*
   * Yayın sesini geri getirme yolları, en zararsızından başlayarak. Hangisinin işe yaradığını
   * kullanıcı Ayarlar'da bulur; seçilen her açılışta uygulanır. bkz. platform-orsay/sound.js
   */
  var SOUND = [
    { name: 'Sessizi kaldır', run: function () { return EKA.orsay.sound.unmute(); } },
    { name: 'Kaynağı yenile', run: function () { return EKA.orsay.video.strategies[1].run(); } },
    { name: 'Kanalı yeniden aç', run: function () {
      var r = C.send(cur);
      if (!r.ok) { throw new Error(r.error); }
      return r.value;
    } },
    { name: 'Komşu kanala gidip dön', run: neighbour }
  ];
  function neighbour() {
    var next = D.step(cur, 1);
    if (!next || EKA.channels.same(cur, next) === true) { throw new Error('komşu kanal yok'); }
    var home = cur;
    back = home;
    busy = true;
    C.tune(next, EKA.journal, function () {
      busy = false;
      if (!target) { target = home; }
      cur = null;
      go();
    }, function () { return target !== null; });
    return 'gönderildi';
  }
  /* n: 1..4, 0 kapalı. Dönüş yalnızca komutun gittiğini söyler; sesin geldiğini değil. */
  function fixSound(n) {
    var m = SOUND[n - 1];
    if (!m || !cur || busy || target) { return false; }
    var id = 'ses.' + n;
    if (EKA.journal.hasCrashed(id)) { return false; }
    var before = EKA.orsay.sound.text(EKA.orsay.sound.state());
    var r = EKA.journal.guard(id, m.run);
    EKA.log.add(id + ' (' + before + '): ' + (r.ok ? r.value : r.error));
    return r.ok;
  }

  /* ---- Bilgi paneli ---- */
  function hideBanner() { clearTimeout(timers.banner); clearTimeout(timers.program); show(node.banner, false); }
  function banner(c, info, stay) {
    if (!c || EKA.app.covers()) { return; }
    ui.setText(node.bnumber, D.number(c) === null ? '' : D.number(c));
    ui.setText(node.bname, D.title(c));
    ui.setText(node.bstar, D.isFav(c) ? 'Favori' : '');
    ui.setText(node.binfo, info || EKA.util.clock(new Date()));
    show(node.bbar, false);
    show(node.banner, true);
    clearTimeout(timers.program);
    if (stay) { clearTimeout(timers.banner); return; }
    later('program', program, 700);
    later('banner', hideBanner, D.setting('banner') * 1000);
  }
  /* Program bilgisi yalnızca televizyon gerçekten verirse yazılır; bu cihaz çoğu zaman -1 döndürüyor. */
  function programInfo() {
    var r = EKA.util.attempt(C.program);
    var p = r.ok ? r.value : null;
    var t = p && p.title;
    if (!t || typeof t !== 'string' || t === '-1') { return null; }
    var start = Number(p.startTime);
    var len = Number(p.duration);
    var part = start > 0 && len > 0 ? (new Date().getTime() / 1000 - start) / len : -1;
    return { title: t, part: part >= 0 && part <= 1 ? part : null };
  }
  function program() {
    var p = programInfo();
    if (!p) { return; }
    ui.setText(node.binfo, p.title);
    if (p.part !== null) {
      node.bfill.style.width = Math.round(p.part * 100) + '%';
      show(node.bbar, true);
    }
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
    if (text === '0') { previous(); return; }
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

  var screen = {
    open: function () { sync(); banner(target || cur); },
    close: hideBanner,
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
  /* Çıkarken komşu kanalda kalınmaz. */
  function stop() {
    if (back) { C.send(back); back = null; }
    for (var k in timers) { if (timers.hasOwnProperty(k)) { clearTimeout(timers[k]); } }
  }

  return {
    init: init, screen: screen, open: open, sync: sync, toast: toast, digitKey: digitKey, clearDigits: clearDigits, favourite: favourite,
    programInfo: programInfo, fixSound: fixSound, sounds: SOUND, stop: stop, current: function () { return cur; }
  };
}());
