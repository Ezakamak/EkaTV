/* Sonuçları metne çevirir ve kullanıcının telefonundaki kurulum aracına gönderir. İnternete gitmez. */
EKA.report = (function () {
  var ui = EKA.ui;
  var DEFAULT_HOST = '172.20.10.1';   // iOS kişisel erişim noktasının sabit adresi
  var page = 0;
  var node = null;
  var status = null;
  var list = null;
  var editing = null;
  var LINES = 17;
  var KEY = ['A.model', 'A.firmware', 'C.tam', 'C.ses', 'C.menu', 'C.kucuk', 'B.aktif', 'B.liste', 'B.degistir', 'B.goruntu', 'B.don', 'F.http', 'F.https', 'F.telefon'];
  var FIRST = 'BCADFEG';

  function host() { return EKA.store.get('host') || DEFAULT_HOST; }

  function text() {
    var d = new Date();
    var out = ['EkaTV Diagnostics ' + EKA.VERSION + '  ' + d.getFullYear() + '-' + EKA.util.pad(d.getMonth() + 1) + '-' + EKA.util.pad(d.getDate()) + ' ' + EKA.util.clock(d)];
    var r = EKA.results.list();
    var line = [];
    /* İlk sayfanın fotoğrafı tek başına karar verdirmeli. */
    for (var k = 0; k < KEY.length; k += 1) {
      var it = EKA.results.get(KEY[k]);
      line.push(KEY[k] + '=' + (it ? it.status : 'YOK'));
    }
    out.push('OZET ' + line.join('  '), '');
    r.sort(function (a, b) { return FIRST.indexOf(a.id.charAt(0)) - FIRST.indexOf(b.id.charAt(0)) || a.seq - b.seq; });
    for (var i = 0; i < r.length; i += 1) {
      out.push(r[i].id + ' ' + r[i].status + (r[i].by === 'user' ? '*' : '') + ' ' + r[i].detail);
    }
    var c = EKA.journal.list();
    out.push('', '* kullanıcı cevabı', 'Donduran adımlar: ' + (c.length ? c.join(', ') : 'yok'));
    return out.join('\n');
  }
  function full() {
    var list0 = EKA.tests.channels();
    var out = [text(), '', '--- Günlük ---'].concat(EKA.log.lines());
    out.push('', '--- Kanal listesi (' + list0.length + ' kayıt) ---');
    for (var i = 0; i < list0.length && i < 1500; i += 1) { out.push(EKA.tests.describe(list0[i])); }
    return out.join('\n');
  }
  function send(cb) {
    EKA.net.request({ method: 'POST', url: 'http://' + host() + '/ekatv/report', type: 'text/plain;charset=UTF-8', body: full(), timeout: 10000 }, function (r) {
      cb(r.kind === 'ok', r.kind === 'ok' ? 'Rapor telefona gönderildi. Dosyayı oradan paylaşabilirsin.' : 'Telefona gönderilemedi (' + EKA.net.describe(r) + '). Bu ekranın fotoğrafını çek.');
    });
  }

  /* Satırları ekran genişliğine böler; fotoğrafta her şey okunur. */
  function wrapped() {
    var src = text().split('\n');
    var out = [];
    for (var i = 0; i < src.length; i += 1) {
      var s = src[i];
      do { out.push(s.substring(0, 76)); s = s.length > 76 ? '    ' + s.substring(76) : ''; } while (s);
    }
    return out;
  }
  function pages() { return Math.max(1, Math.ceil(wrapped().length / LINES)); }
  function draw() {
    if (!node) { return; }
    page = Math.max(0, Math.min(page, pages() - 1));
    ui.setText(node, wrapped().slice(page * LINES, (page + 1) * LINES).join('\n'));
    if (editing !== null) {
      ui.setText(status, 'Telefon IP adresi: ' + editing + '_    Rakamları yaz, sarı: nokta, sol: sil, OK: kaydet');
    } else {
      ui.setText(status, list || 'Sayfa ' + (page + 1) + '/' + pages());
    }
  }
  function edit(ev) {
    if (/^[0-9]$/.test(ev.name || '') && editing.length < 15) { editing += ev.name;
    } else if (ev.name === 'YELLOW' && editing.length < 15) { editing += '.';
    } else if (ev.name === 'LEFT') { editing = editing.substring(0, editing.length - 1);
    } else if (ev.name === 'RETURN') { editing = null;
    } else if (ev.name === 'ENTER') {
      if (/^(\d{1,3}\.){3}\d{1,3}$/.test(editing)) { EKA.store.set('host', editing); editing = null; list = 'Kaydedildi: ' + host(); } else { editing = ''; }
    }
    draw();
    return true;
  }

  return {
    host: host, text: text, full: full, send: send,
    section: {
      id: 'rapor', title: 'Rapor', lead: 'Sonuçlar telefonundaki kurulum ekranına gönderilir. Kurulum aracı açık kalmalı.',
      hint: 'OK: telefona gönder     Yukarı/aşağı: sayfa     Mavi: telefon IP     RETURN: menü',
      build: function (root) {
        status = ui.el('div', 'small warn', '');
        node = ui.el('div', '');
        node.id = 'reporttext';
        root.appendChild(node);
        root.appendChild(status);
        draw();
      },
      refresh: draw,
      leave: function () { node = null; editing = null; list = null; },
      onKey: function (ev) {
        if (editing !== null) { return edit(ev); }
        if (ev.name === 'DOWN' || ev.name === 'UP') { list = null; page += ev.name === 'DOWN' ? 1 : -1; draw(); return true; }
        if (ev.name === 'BLUE') { editing = ''; draw(); return true; }
        if (ev.name === 'ENTER' && !ev.repeat) {
          list = 'Gönderiliyor…';
          draw();
          send(function (ok, msg) { list = msg; draw(); });
          return true;
        }
        return false;
      }
    }
  };
}());
