/* Yayın üstünde kanal listesi. Sol/sağ sekme değiştirir; Türler sekmesinde OK türün içine girer. */
EKA.listScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var IDLE = 25000;
  var TABS = [
    { id: 'named', title: 'Kanallar', items: D.named, empty: 'Kanal listesi okunamadı. Kanal tuşları yine çalışır.' },
    { id: 'favs', title: 'Favoriler', items: D.favs, empty: 'Henüz favori yok. Bir kanalın üstünde sarı tuşa bas.' },
    { id: 'groups', title: 'Türler', items: function () { return D.groups(); }, empty: 'Adı okunan kanal yok.' },
    { id: 'recents', title: 'Son', items: D.recents, empty: 'İzlediğin kanallar burada birikir.' },
    { id: 'all', title: 'Tümü', items: D.all, empty: 'Kanal listesi okunamadı.' }
  ];
  var tab = 0;
  var list = null;
  var idle = null;
  var group = null;          // açık türün kimliği
  var groupAt = 0;
  var moving = null;         // sırası değiştirilen favori
  var BAR = 520;
  var node, tabs, empty, count, foot, bar, thumb;

  function init() {
    node = document.getElementById('panel');
    tabs = document.getElementById('tabs');
    empty = document.getElementById('empty');
    count = document.getElementById('count');
    foot = document.getElementById('lfoot');
    bar = document.getElementById('lbar');
    thumb = document.getElementById('lthumb');
    list = new ui.List({ rows: 10, render: row, select: select, move: counter });
    document.getElementById('listbox').appendChild(list.node);
  }
  function select(c) {
    if (c.items) { groupAt = list.index; group = c.id; draw(); return; }
    /* İlk basış kanalı açar, liste kalır. Zaten açık kanala basınca liste kapanır. */
    if (playing(c)) { EKA.app.go('live'); return; }
    EKA.live.open(c);
    draw(list.index, true);
  }
  function playing(c) { return EKA.channels.same(c, EKA.live.heading()) === true; }
  function items() {
    if (group === null) { return TABS[tab].items(); }
    var all = D.groups();
    for (var i = 0; i < all.length; i += 1) { if (all[i].id === group) { return all[i].items; } }
    return [];
  }
  function row(cell, c) {
    if (c.items) { cell.appendChild(ui.el('span', 'side muted', c.items.length)); cell.appendChild(document.createTextNode(c.title)); return; }
    if (moving && EKA.channels.same(c, moving) === true) { ui.toggle(cell, 'moving', true); }
    var on = playing(c);
    if (D.isHidden(c)) { cell.appendChild(ui.el('span', 'side muted small', 'gizli')); }
    if (D.isFav(c)) { cell.appendChild(ui.el('span', 'side star')); }
    cell.appendChild(ui.el('span', 'no', D.number(c)));
    cell.appendChild(chip(cell, c));
    cell.appendChild(ui.el('span', D.name(c) ? (on ? 'on' : '') : 'muted', D.title(c)));
  }
  /* Logo, yoksa kısa ad. Aynı satır yeniden çizilirken resim nesnesi korunur; televizyon onu yeniden açmaz. */
  function chip(cell, c) {
    var name = D.name(c);
    var file = EKA.logos.file(name);
    if (!file) { return ui.el('span', 'chip t' + ((Number(c.program) || 0) % 6), EKA.logos.short(name)); }
    if (!cell.logo || cell.logo.getAttribute('src') !== file) { cell.logo = ui.el('img'); cell.logo.src = file; }
    var s = ui.el('span', 'chip');
    s.appendChild(cell.logo);
    return s;
  }
  function title() {
    var all = D.groups();
    for (var i = 0; i < all.length; i += 1) { if (all[i].id === group) { return all[i].title + ': '; } }
    return '';
  }
  function counter() {
    ui.setText(count, list.items.length ? (group === null ? '' : title()) + (list.index + 1) + ' / ' + list.items.length : '');
    ui.setText(foot, hint());
    scroll();
  }
  /* Uzun listede nerede olunduğunu gösteren ince çubuk. */
  function scroll() {
    var n = list.items.length;
    var long = n > list.rows;
    bar.style.display = long ? 'block' : 'none';
    if (!long) { return; }
    var size = Math.max(28, Math.round(BAR * list.rows / n));
    thumb.style.height = size + 'px';
    thumb.style.top = Math.round((BAR - size) * list.index / (n - 1)) + 'px';
  }
  function hint() {
    if (moving) { return 'Yukarı/aşağı: taşı  ·  OK: bırak'; }
    if (group !== null) { return 'Return: türlere dön  ·  Sarı: favori'; }
    if (TABS[tab].id === 'groups') { return 'OK: aç  ·  Türler kanal adından çıkarılır'; }
    var c = list.items[list.index];
    if (c && !c.items && playing(c)) { return 'Tamam: listeyi kapat  ·  Yeşil: seçenekler'; }
    return TABS[tab].id === 'favs' ? 'Sarı: çıkar  ·  Mavi: sırasını değiştir' : 'Yeşil: seçenekler  ·  Sarı: favori  ·  Kırmızı: ara';
  }
  /* true: tuş taşımaya aitti. */
  function moveKey(ev) {
    if (!moving) { return false; }
    var dir = ev.name === 'UP' ? -1 : (ev.name === 'DOWN' ? 1 : 0);
    if (dir) { if (D.moveFav(moving, dir)) { draw(list.index + dir, true); } return true; }
    if (!ev.repeat) { drop(); draw(list.index, true); }
    return true;
  }
  function drop() { if (moving) { moving = null; D.saveFavs(); } }
  /* keep: liste kaydırması yerinde kalır. */
  function draw(index, keep) {
    ui.clear(tabs);
    for (var i = 0; i < TABS.length; i += 1) { tabs.appendChild(ui.el('span', i === tab ? 'tab on' : 'tab', TABS[i].title)); }
    var shown = items();
    var at = index || 0;
    for (i = 0; index === undefined && i < shown.length; i += 1) { if (!shown[i].items && playing(shown[i])) { at = i; break; } }
    list.setItems(shown, at, keep ? list.top : 0);
    list.focus(true);
    ui.setText(empty, shown.length ? '' : (EKA.app.loading() ? 'Kanallar okunuyor…' : TABS[tab].empty));
    counter();
  }
  /* Kanal açılınca ya da liste yenilenince odak kullanıcının bıraktığı kanalda kalır. */
  function refresh() {
    var c = list.items[list.index];
    if (moving) { return; }
    if (!c) { draw(); return; }
    var now = items();
    var at = list.index;
    for (var i = 0; !c.items && i < now.length; i += 1) { if (EKA.channels.same(now[i], c) === true) { at = i; break; } }
    draw(at, true);
  }
  function wake() { clearTimeout(idle); idle = setTimeout(function () { EKA.app.go('live'); }, IDLE); }
  return {
    init: init, chip: chip,
    /* arg: sekme kimliği ya da { group: tür kimliği } */
    open: function (arg) {
      var id = arg && arg.group !== undefined ? 'groups' : arg;
      EKA.live.sync();
      tab = 0;
      group = null;
      for (var i = 0; i < TABS.length; i += 1) { if (TABS[i].id === id) { tab = i; } }
      if (id === 'groups' && arg !== id) {
        group = arg.group;
        var all = D.groups();
        for (i = 0; i < all.length; i += 1) { if (all[i].id === group) { groupAt = i; } }
      }
      node.style.display = 'block';
      draw();
      wake();
    },
    close: function () { drop(); clearTimeout(idle); node.style.display = 'none'; },
    refresh: refresh,
    onKey: function (ev) {
      wake();
      if (moveKey(ev) || EKA.live.digitKey(ev)) { return; }
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'LEFT' || ev.name === 'RIGHT') { tab = (tab + (ev.name === 'LEFT' ? TABS.length - 1 : 1)) % TABS.length; group = null; draw(); }
      if (ev.name === 'RETURN' && group !== null) { group = null; draw(groupAt); return; }
      if (ev.name === 'RETURN' || ev.name === 'CHLIST') { EKA.app.go('live'); }
      if (ev.name === 'YELLOW' && list.items.length && !list.items[list.index].items) { EKA.live.favourite(list.items[list.index]); draw(list.index, true); }
      if (ev.name === 'BLUE' && TABS[tab].id === 'favs' && list.items.length > 1) { moving = list.items[list.index]; draw(list.index, true); }
      if (ev.name === 'GREEN') { EKA.channelMenu.open(list.items[list.index], refresh); }
      if (ev.name === 'RED') { EKA.app.go('search'); }
      if (ev.name === 'TOOLS') { EKA.app.go('settings'); }
    }
  };
}());
