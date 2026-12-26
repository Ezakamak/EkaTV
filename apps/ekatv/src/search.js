/* Kanal arama: ekran klavyesi solda, sonuçlar sağda. */
EKA.searchScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').concat(['Boşluk', 'Sil', 'Temizle']);
  var COLS = 6;
  var at = 0;
  var text = '';
  var onList = false;
  var cells = [];
  var list, node, field, note;

  function init() {
    node = document.getElementById('search');
    field = document.getElementById('squery');
    note = document.getElementById('snote');
    var grid = document.getElementById('sgrid');
    for (var i = 0; i < KEYS.length; i += 1) {
      cells.push(ui.el('div', '', KEYS[i]));
      grid.appendChild(cells[i]);
    }
    list = new ui.List({ rows: 9, select: function (c) { EKA.app.go('live'); EKA.live.open(c); }, render: function (cell, c) {
      cell.appendChild(ui.el('span', 'no', D.number(c)));
      cell.appendChild(EKA.listScreen.chip(cell, c));
      cell.appendChild(document.createTextNode(D.title(c)));
    } });
    document.getElementById('sresults').appendChild(list.node);
  }
  function drawKeys() {
    for (var i = 0; i < cells.length; i += 1) { cells[i].className = (i >= 36 ? 'skey wide' : 'skey') + (!onList && i === at ? ' focus' : ''); }
    list.focus(onList);
  }
  function update() {
    var found = D.search(text);
    ui.setText(field, text || 'Kanal adı veya numarası');
    ui.toggle(field, 'muted', !text);
    list.setItems(found, 0);
    ui.setText(note, !text ? '' : (found.length ? found.length + ' kanal' : 'Sonuç yok'));
  }
  function type(k) {
    if (k === 'Sil') { text = text.slice(0, -1); } else if (k === 'Temizle') { text = ''; } else if (text.length < 20) { text += k === 'Boşluk' ? ' ' : k; }
    update();
  }
  function move(name) {
    var wide = at >= 36;
    if (name === 'RIGHT') {
      if ((wide ? at === 38 : at % COLS === COLS - 1)) { if (list.items.length) { onList = true; } } else { at += 1; }
    }
    if (name === 'LEFT' && (wide ? at > 36 : at % COLS > 0)) { at -= 1; }
    if (name === 'DOWN' && !wide) { at = at + COLS < 36 ? at + COLS : 36 + Math.floor(at % COLS / 2); }
    if (name === 'UP') { if (wide) { at = 30 + (at - 36) * 2; } else if (at >= COLS) { at -= COLS; } }
    drawKeys();
  }
  return {
    init: init,
    open: function () { at = 0; onList = false; text = ''; update(); drawKeys(); node.style.display = 'block'; },
    close: function () { node.style.display = 'none'; },
    onKey: function (ev) {
      var n = ev.name;
      if (/^[0-9]$/.test(n || '')) { if (!ev.repeat) { type(n); } return; }
      if (n === 'RETURN') { if (!ev.repeat) { EKA.app.go('live'); } return; }
      if (onList) {
        if (n === 'LEFT') { onList = false; drawKeys(); return; }
        list.onKey(ev);
        return;
      }
      if (n === 'ENTER') { if (!ev.repeat || KEYS[at] === 'Sil') { type(KEYS[at]); } return; }
      move(n);
    }
  };
}());
