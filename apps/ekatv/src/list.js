/* Yayın üstünde kanal listesi. Sol/sağ sekme değiştirir. */
EKA.listScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var IDLE = 25000;
  var TABS = [
    { id: 'named', title: 'Kanallar', items: D.named, empty: 'Kanal listesi okunamadı. Kanal tuşları yine çalışır.' },
    { id: 'favs', title: 'Favoriler', items: D.favs, empty: 'Henüz favori yok. Bir kanalın üstünde sarı tuşa bas.' },
    { id: 'recents', title: 'Son izlenen', items: D.recents, empty: 'İzlediğin kanallar burada birikir.' },
    { id: 'all', title: 'Tümü', items: D.all, empty: 'Kanal listesi okunamadı.' }
  ];
  var tab = 0;
  var list = null;
  var idle = null;
  var node, tabs, empty, count;

  function init() {
    node = document.getElementById('panel');
    tabs = document.getElementById('tabs');
    empty = document.getElementById('empty');
    count = document.getElementById('count');
    list = new ui.List({ rows: 10, render: row, select: function (c) { EKA.app.go('live'); EKA.live.open(c); }, move: counter });
    document.getElementById('listbox').appendChild(list.node);
  }
  function row(cell, c) {
    var on = EKA.channels.same(c, EKA.live.current()) === true;
    if (D.isFav(c)) { cell.appendChild(ui.el('span', 'side star')); }
    cell.appendChild(ui.el('span', 'no', D.number(c)));
    cell.appendChild(ui.el('span', D.name(c) ? (on ? 'on' : '') : 'muted', D.title(c)));
  }
  function counter() { ui.setText(count, list.items.length ? (list.index + 1) + ' / ' + list.items.length : ''); }
  function draw(index) {
    ui.clear(tabs);
    for (var i = 0; i < TABS.length; i += 1) { tabs.appendChild(ui.el('span', i === tab ? 'tab on' : 'tab', TABS[i].title)); }
    var items = TABS[tab].items();
    var at = index || 0;
    var now = EKA.live.current();
    for (i = 0; index === undefined && i < items.length; i += 1) { if (EKA.channels.same(items[i], now) === true) { at = i; break; } }
    list.setItems(items, at);
    list.focus(true);
    ui.setText(empty, items.length ? '' : (EKA.app.loading() ? 'Kanallar okunuyor…' : TABS[tab].empty));
    counter();
  }
  function wake() { clearTimeout(idle); idle = setTimeout(function () { EKA.app.go('live'); }, IDLE); }
  return {
    init: init,
    open: function (id) {
      EKA.live.sync();
      tab = 0;
      for (var i = 0; i < TABS.length; i += 1) { if (TABS[i].id === id) { tab = i; } }
      node.style.display = 'block';
      draw();
      wake();
    },
    close: function () { clearTimeout(idle); node.style.display = 'none'; },
    refresh: function () { draw(); },
    onKey: function (ev) {
      wake();
      if (EKA.live.digitKey(ev)) { return; }
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'LEFT' || ev.name === 'RIGHT') { tab = (tab + (ev.name === 'LEFT' ? TABS.length - 1 : 1)) % TABS.length; draw(); }
      if (ev.name === 'RETURN' || ev.name === 'CHLIST') { EKA.app.go('live'); }
      if (ev.name === 'YELLOW' && list.items.length) { EKA.live.favourite(list.items[list.index]); draw(list.index); }
      if (ev.name === 'RED') { EKA.app.go('search'); }
      if (ev.name === 'TOOLS') { EKA.app.go('settings'); }
    }
  };
}());
