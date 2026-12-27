/* Küçük arayüz yardımcıları. Yalnızca değişen düğüm güncellenir; dış kütüphane yok. */
EKA.ui = {
  el: function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.appendChild(document.createTextNode(String(text))); }
    return n;
  },
  /* Samsung'un belgesi: silinen düğüm bellekten ancak deleteChild ile hemen çıkar. Yeniden kullanılacak düğümde kullanılmaz. */
  drop: function (node) { if (node.parentNode.deleteChild) { node.parentNode.deleteChild(node); } else { node.parentNode.removeChild(node); } },
  clear: function (node) { while (node.firstChild) { node.removeChild(node.firstChild); } },
  setText: function (node, text) {
    text = String(text);
    if (node.firstChild && node.firstChild.nodeType === 3 && !node.firstChild.nextSibling) {
      if (node.firstChild.nodeValue !== text) { node.firstChild.nodeValue = text; }
      return;
    }
    EKA.ui.clear(node);
    node.appendChild(document.createTextNode(text));
  },
  toggle: function (node, cls, on) {
    var name = (' ' + node.className + ' ').replace(' ' + cls + ' ', ' ').replace(/^\s+|\s+$/g, '');
    name = on ? (name ? name + ' ' : '') + cls : name;
    if (node.className !== name) { node.className = name; }
  },
  /* Yazı ölçmek için tuval; yoksa null. Sayfa yerleşimi hesaplatılmaz. */
  pencil: function () {
    if (EKA.ui.pen === undefined) { EKA.ui.pen = EKA.util.attempt(function () { return document.createElement('canvas').getContext('2d'); }).value || null; }
    return EKA.ui.pen;
  },
  fits: function (text, width, font) {
    var g = EKA.ui.pencil();
    if (g) { g.font = font; }
    return !g || g.measureText(text).width <= width;
  },
  /* Metni kelime sınırında, `lines` satıra sığacak yerden "…" ile keser. */
  clip: function (text, width, lines, font) {
    var g = EKA.ui.pencil();
    if (!g) { return text; }
    g.font = font;
    var words = String(text).split(' ');
    var line = '';
    var used = 1;
    for (var i = 0; i < words.length; i += 1) {
      var next = line ? line + ' ' + words[i] : words[i];
      if (line && g.measureText(next).width > width) {
        if (used === lines) {
          while (line.indexOf(' ') > 0 && g.measureText(line + '…').width > width) { line = line.substring(0, line.lastIndexOf(' ')); i -= 1; }
          return words.slice(0, i).join(' ').replace(/[\s,;:.\-–(“"'‘]+$/, '') + '…';
        }
        used += 1;
        next = words[i];
      }
      line = next;
    }
    return text;
  }
};

/*
 * Sanal liste: kaç öğe olursa olsun yalnızca `rows` kadar satır DOM'da durur.
 * render(rowNode, item, index) satırı doldurur; select(item, index) OK tuşudur.
 */
EKA.ui.List = function (opts) {
  this.rows = opts.rows;
  this.render = opts.render;
  this.select = opts.select;
  this.move = opts.move;
  this.items = [];
  this.index = 0;
  this.top = 0;
  this.focused = false;
  this.node = EKA.ui.el('div', 'list ' + (opts.cls || ''));
  this.cells = [];
  for (var i = 0; i < this.rows; i += 1) {
    var row = EKA.ui.el('div', 'row');
    this.cells.push(row);
    this.node.appendChild(row);
  }
};
EKA.ui.List.prototype.setItems = function (items, index, top) {
  this.items = items;
  this.index = Math.max(0, Math.min(index || 0, items.length - 1));
  this.top = Math.max(0, Math.min(top || 0, items.length - this.rows));
  this.draw();
};
EKA.ui.List.prototype.focus = function (on) { this.focused = on; this.draw(); };
EKA.ui.List.prototype.draw = function () {
  if (this.index < this.top) { this.top = this.index; }
  if (this.index >= this.top + this.rows) { this.top = this.index - this.rows + 1; }
  for (var i = 0; i < this.rows; i += 1) { this.paint(i); }
};
EKA.ui.List.prototype.paint = function (i) {
  var n = this.top + i;
  var cell = this.cells[i];
  var has = n < this.items.length;
  cell.style.visibility = has ? 'visible' : 'hidden';
  EKA.ui.clear(cell);
  cell.className = 'row' + (has && n === this.index ? (this.focused ? ' focus' : ' current') : '');
  if (has) { this.render(cell, this.items[n], n); }
};
EKA.ui.List.prototype.step = function (delta) {
  var n = Math.max(0, Math.min(this.index + delta, this.items.length - 1));
  if (n === this.index || n < 0) { return false; }
  var old = this.index;
  this.index = n;
  /* Liste kaymadıysa yalnız iki satır değişir. */
  if (n >= this.top && n < this.top + this.rows) { this.paint(old - this.top); this.paint(n - this.top); } else { this.draw(); }
  if (this.move) { this.move(this.items[n], n); }
  return true;
};
/* Tuşu işlediyse true. Uzun basmada adım büyür. */
EKA.ui.List.prototype.onKey = function (ev) {
  var jump = ev.isLong ? 4 : 1;
  if (ev.name === 'UP') { this.step(-jump); return true; }
  if (ev.name === 'DOWN') { this.step(jump); return true; }
  if (ev.name === 'CH_UP') { this.step(-this.rows); return true; }
  if (ev.name === 'CH_DOWN') { this.step(this.rows); return true; }
  if (ev.name === 'ENTER' && !ev.repeat) {
    if (this.items.length && this.select) { this.select(this.items[this.index], this.index); }
    return true;
  }
  return false;
};
