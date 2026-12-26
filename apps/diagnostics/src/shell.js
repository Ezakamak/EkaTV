/* Ekran iskeleti: soldaki menü, içerik alanı, yayın üstü katman ve soru kutusu. */
EKA.shell = (function () {
  var ui = EKA.ui;
  var nodes = {};
  var router = null;
  var menu = null;
  var sections = [];
  var active = null;
  var inContent = false;

  var ASK_DEAF = 800;

  function $(id) { return document.getElementById(id); }

  function init(keyRouter, list) {
    router = keyRouter;
    sections = list;
    var ids = ['shade', 'menu', 'content', 'hint', 'clock', 'overlay', 'panel', 'toast', 'ask', 'frame'];
    for (var i = 0; i < ids.length; i += 1) { nodes[ids[i]] = $(ids[i]); }
    menu = new ui.List({ rows: 8, cls: 'menu', render: renderMenu, select: enter, move: open });
    nodes.menu.appendChild(menu.node);
    router.push({ onKey: onKey });
    menu.setItems(sections, 0);
    menu.focus(true);
    open(sections[0]);
    tick();
    setInterval(tick, 20000);
  }
  function tick() { ui.setText(nodes.clock, EKA.util.clock(new Date())); }

  var MARK = { GECTI: ['good', 'Tamam'], KALDI: ['bad', 'Kaldı'], UYARI: ['warn', 'Uyarı'], COKTU: ['bad', 'Dondu'] };
  function renderMenu(cell, s) {
    var m = s.prefix ? MARK[EKA.results.summary(s.prefix)] : null;
    if (m) { cell.appendChild(ui.el('span', 'side small ' + m[0], m[1])); }
    cell.appendChild(document.createTextNode(s.title));
  }
  function refreshMenu() { if (menu) { menu.draw(); } }

  function open(s) {
    if (active && active.leave) { active.leave(); }
    active = s;
    ui.clear(nodes.content);
    nodes.content.appendChild(ui.el('h1', '', s.heading || s.title));
    nodes.content.appendChild(ui.el('div', 'lead', s.lead));
    s.build(nodes.content);
    hint();
  }
  function hint() {
    ui.setText(nodes.hint, inContent ? (active.hint || 'OK: seç     RETURN: menüye dön') : 'OK veya sağ: bölüme gir     RETURN: uygulamadan çık');
  }
  function enter() {
    inContent = true;
    menu.focus(false);
    if (active.focus) { active.focus(true); }
    hint();
  }
  function back() {
    inContent = false;
    if (active.focus) { active.focus(false); }
    menu.focus(true);
    hint();
  }
  function onKey(ev) {
    if (inContent) {
      if (active.onKey && active.onKey(ev)) { return true; }
      if ((ev.name === 'RETURN' || ev.name === 'LEFT') && !ev.repeat) { back(); }
      return true;
    }
    if (ev.name === 'RIGHT' && !ev.repeat) { enter(); return true; }
    if (ev.name === 'RETURN' && !ev.repeat) { EKA.main.exit(false); return true; }
    menu.onKey(ev);
    return true;
  }
  /* Bölüm değiştirir ve içeriğe odaklanır (rehberli test kullanır). */
  function go(id) {
    for (var i = 0; i < sections.length; i += 1) {
      if (sections[i].id === id) {
        if (inContent) { back(); }
        menu.setItems(sections, i);
        open(sections[i]);
        enter();
        return;
      }
    }
  }

  /* on: zemin kalkar, video düzlemi görünür. */
  function live(on) {
    nodes.shade.style.display = on ? 'none' : 'block';
    nodes.overlay.style.display = on ? 'block' : 'none';
    if (!on) { panel(null); toast(''); frame(null); }
  }
  function panel(node) {
    var old = nodes.panel.childNodes[1];
    if (old) { nodes.panel.removeChild(old); }
    if (node) { nodes.panel.appendChild(node); }
    nodes.panel.style.display = node ? 'block' : 'none';
    nodes.toast.style.left = node ? '500px' : '64px';
  }
  var toastTimer = null;
  function toast(text, ms) {
    clearTimeout(toastTimer);
    ui.setText(nodes.toast, text);
    nodes.toast.style.display = text ? 'block' : 'none';
    if (text && ms) { toastTimer = setTimeout(function () { toast(''); }, ms); }
  }
  function frame(r) {
    nodes.frame.style.display = r ? 'block' : 'none';
    if (r) {
      nodes.frame.style.left = (r[0] - 3) + 'px';
      nodes.frame.style.top = (r[1] - 3) + 'px';
      nodes.frame.style.width = r[2] + 'px';
      nodes.frame.style.height = r[3] + 'px';
    }
  }

  /*
   * Kullanıcıya görüneni sorar. cb(true | false | null). null: atlandı veya 2 dk cevapsız.
   * Soru her zaman ekranda kalır; görüntü gitse bile kullanıcı yolunu kaybetmez.
   */
  function ask(q, d, cb, labels) {
    var opts = labels || ['Evet', 'Hayır'];
    var index = 0;
    var opened = new Date().getTime();
    var timer = setTimeout(function () { done(null); }, 120000);
    var buttons = [];
    var handler = { onKey: function (ev) {
      /* Önceki sorudan taşan basış bu soruyu cevaplamasın. */
      if (ev.repeat || new Date().getTime() - opened < ASK_DEAF) { return true; }
      if (ev.name === 'LEFT' || ev.name === 'RIGHT') {
        index = Math.max(0, Math.min(opts.length - 1, index + (ev.name === 'LEFT' ? -1 : 1)));
        draw();
      } else if (ev.name === 'ENTER') { done(index === 0);
      } else if (ev.name === 'GREEN') { done(true);
      } else if (ev.name === 'RED' && opts.length > 1) { done(false);
      } else if (ev.name === 'RETURN') { done(null); }
      return true;
    } };
    function draw() {
      for (var i = 0; i < buttons.length; i += 1) { buttons[i].className = 'btn' + (i === index ? ' focus' : ''); }
    }
    function done(v) {
      clearTimeout(timer);
      router.remove(handler);
      nodes.ask.style.display = 'none';
      if (nodes.shade.style.display !== 'none') { nodes.overlay.style.display = 'none'; }
      cb(v);
    }
    ui.toggle(nodes.ask, 'narrow', nodes.panel.style.display === 'block');
    ui.clear(nodes.ask);
    nodes.ask.appendChild(ui.el('div', 'q', q));
    nodes.ask.appendChild(ui.el('div', 'd', d));
    for (var i = 0; i < opts.length; i += 1) {
      buttons.push(ui.el('span', 'btn', opts[i]));
      nodes.ask.appendChild(buttons[i]);
    }
    draw();
    nodes.overlay.style.display = 'block';
    nodes.ask.style.display = 'block';
    router.push(handler);
  }

  /*
   * Standart bölüm: önce eylem satırları, altında sonuçlar. actions() her çizimde sorulur.
   */
  function resultSection(o) {
    var list = null;
    var detail = null;
    function items() {
      var out = o.actions();
      return out.concat(EKA.results.list(o.prefix));
    }
    function show(item) { if (detail) { ui.setText(detail, item && item.detail ? item.detail : (item && item.help) || ''); } }
    o.build = function (root) {
      list = new ui.List({ rows: 9, cls: 'results', select: function (it) { if (it.run) { it.run(); } }, move: show,
        render: function (cell, it) {
          if (it.run) { cell.appendChild(document.createTextNode(it.label)); return; }
          var m = MARK[it.status] || ['muted', it.status === 'ATLANDI' ? 'Atlandı' : 'Bilgi'];
          cell.appendChild(ui.el('span', 'name', it.label));
          cell.appendChild(ui.el('span', 'state ' + m[0], m[1]));
          cell.appendChild(ui.el('span', 'text', it.detail));
        } });
      detail = ui.el('div', 'detail');
      root.appendChild(list.node);
      root.appendChild(detail);
      list.setItems(items(), 0);
      show(list.items[0]);
    };
    o.refresh = function () {
      if (!list || active !== o) { return; }
      var i = list.index;
      list.setItems(items(), i);
      show(list.items[list.index]);
    };
    o.focus = function (on) { list.focus(on); };
    o.onKey = function (ev) { return list.onKey(ev); };
    return o;
  }
  function refresh() {
    refreshMenu();
    if (active && active.refresh) { active.refresh(); }
  }

  return { init: init, go: go, live: live, panel: panel, toast: toast, frame: frame, ask: ask, resultSection: resultSection, refresh: refresh,
    router: function () { return router; } };
}());
