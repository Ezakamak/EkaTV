/* Yeşil tuş: bir kanalın seçenekleri. Favori, gizleme ve hatırlatma yalnız EkaTV'nin kendi kaydına yazılır. */
EKA.channelMenu = (function () {
  var D = EKA.data;
  var R = EKA.reminders;
  var ui = EKA.ui;
  var IDLE = 25000;
  var ROWS = 6;
  var node, title, list;
  var channel = null;
  var done = null;           // kapanınca altındaki ekran yenilenir
  var times = false;
  var idle = null;

  function now() { return new Date().getTime(); }
  function init() {
    node = document.getElementById('menu');
    title = document.getElementById('mtitle');
    list = new ui.List({ rows: ROWS, select: function (it) { it.run(); }, render: function (cell, it) {
      if (it.value) { cell.appendChild(ui.el('span', 'side muted', it.value)); }
      cell.appendChild(document.createTextNode(it.title));
    } });
    document.getElementById('mbox').appendChild(list.node);
  }
  function finish(text) { close(); EKA.live.toast(text); }
  function items() {
    var c = channel;
    var t = R.time(c);
    return [
      { title: D.isFav(c) ? 'Favorilerden çıkar' : 'Favorilere ekle', run: function () { close(); EKA.live.favourite(c); if (done) { done(); } } },
      { title: D.isHidden(c) ? 'Listede göster' : 'Listeden gizle', run: function () { finish(D.title(c) + (D.toggleHidden(c) ? ' gizlendi. Tümü sekmesinde durur' : ' yeniden listede')); } },
      t === null ? { title: 'Hatırlat', value: 'Saat seç', run: function () { times = true; draw(); } } :
        { title: 'Hatırlatmayı sil', value: R.label(t, now()), run: function () { R.remove(c); finish('Hatırlatma silindi'); } }
    ];
  }
  function slots() {
    var out = [];
    var all = R.slots(now());
    function add(t) {
      out.push({ title: R.label(t, now()), run: function () { R.add(channel, t); finish(R.label(t, now()) + ': ' + D.title(channel) + ' hatırlatılacak'); } });
    }
    for (var i = 0; i < all.length; i += 1) { add(all[i]); }
    return out;
  }
  function draw() {
    ui.setText(title, times ? 'Ne zaman?' : D.title(channel));
    list.setItems(times ? slots() : items(), 0);
    document.getElementById('mbox').style.height = Math.min(ROWS, list.items.length) * 52 + 'px';
    list.focus(true);
  }
  function wake() { clearTimeout(idle); idle = setTimeout(close, IDLE); }
  function close() {
    clearTimeout(idle);
    node.style.display = 'none';
    EKA.app.modal(null, handler);
    if (done) { done(); }
  }
  var handler = {
    close: close,
    onKey: function (ev) {
      wake();
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'RETURN' && times) { times = false; draw(); return; }
      if (ev.name === 'RETURN' || ev.name === 'GREEN' || ev.name === 'LEFT') { close(); }
    }
  };
  return {
    init: init,
    open: function (c, after) {
      if (!c || c.items || D.indexOf(c) < 0) { return; }
      channel = c;
      done = after || null;
      times = false;
      draw();
      node.style.display = 'block';
      EKA.app.modal(handler);
      wake();
    }
  };
}());
