/* D: basılan her tuşu gösterir. Ses tuşları hiç istenmez; Exit her zaman uygulamayı kapatır. */
EKA.remote = (function () {
  var K = EKA.orsay.keys;
  var S = EKA.STATUS;
  var ui = EKA.ui;
  var seen = {};
  var unknown = {};
  var repeats = 0;
  var ups = 0;
  var lastReturn = 0;
  var volume = null;
  var timer = null;
  var tiles = {};
  var big = null;
  var small = null;
  var onDone = null;

  function list(map) {
    var out = [];
    for (var k in map) { if (map.hasOwnProperty(k)) { out.push(k); } }
    return out;
  }
  function record() {
    var got = list(seen);
    var missing = [];
    var all = K.names();
    for (var i = 0; i < all.length; i += 1) { if (!seen[all[i]] && !K.isSystem(all[i]) && all[i] !== 'EXIT') { missing.push(all[i]); } }
    if (!got.length) { return; }
    EKA.results.set('D.gelen', 'Uygulamaya gelen', S.PASS, got.length + ' tuş: ' + got.join(' '), 'user');
    EKA.results.set('D.gelmeyen', 'Gelmeyen / basılmayan', S.INFO, missing.join(' ') || 'yok', 'user');
    EKA.results.set('D.tekrar', 'Basılı tutma', S.INFO, repeats + ' tekrar olayı, ' + ups + ' bırakma olayı');
    if (list(unknown).length) { EKA.results.set('D.yeni', 'Tanınmayan kodlar', S.INFO, list(unknown).join(' ')); }
  }
  function states() {
    var reserved = [];
    var registered = [];
    var known = false;
    var all = K.names();
    for (var i = 0; i < all.length; i += 1) {
      var s = K.state(all[i]);
      if (s.reserved !== null || s.registered !== null) { known = true; }
      if (String(s.reserved) === '1') { reserved.push(all[i]); }
      if (String(s.registered) === '1') { registered.push(all[i]); }
    }
    EKA.results.set('D.sistem', 'TV’nin ayırdığı tuşlar', S.INFO, known ? (reserved.join(' ') || 'yok') : 'televizyon bildirmedi');
    EKA.results.set('D.kayitli', 'Kayıtlı tuşlar', S.INFO, known ? (registered.join(' ') || 'yok') : 'televizyon bildirmedi');
  }
  function watchVolume() {
    var v = EKA.orsay.system.volume();
    if (volume !== null && v !== null && v !== volume) {
      EKA.results.set('D.ses', 'TV ses tuşları', S.PASS, 'uygulama açıkken ses ' + volume + ' → ' + v);
      if (small) { ui.setText(small, 'Ses ' + v + ' (televizyon işledi)'); }
    }
    volume = v;
  }
  function monitor(ev) {
    var name = ev.name;
    if (name) { seen[name] = true; } else { unknown[ev.code] = true; }
    if (ev.repeat) { repeats += 1; }
    if (big) {
      ui.setText(big, name ? K.get(name).label : 'Bilinmeyen tuş');
      ui.setText(small, 'kod ' + ev.code + (ev.repeat ? ', basılı ' + ev.held + ' ms' : '') + (ev.isLong ? ', uzun basış' : ''));
      if (name && tiles[name]) { ui.toggle(tiles[name], 'seen', true); }
    }
  }

  return {
    id: 'kumanda', prefix: 'D.', title: 'Kumanda',
    lead: 'Kumandadaki tuşlara birer kez bas, birini de basılı tut. Exit’e basma: uygulamayı kapatır, gönderilmemiş rapor silinir.',
    hint: 'Bitirmek için RETURN tuşuna iki kez bas',
    build: function (root) {
      var top = ui.el('div', '');
      top.id = 'lastkey';
      big = ui.el('div', 'big', '—');
      small = ui.el('div', 'muted', 'Başlamak için OK veya sağ tuşa bas');
      top.appendChild(big);
      top.appendChild(small);
      root.appendChild(top);
      tiles = {};
      var all = K.names();
      for (var i = 0; i < all.length; i += 1) {
        if (K.isSystem(all[i])) { continue; }
        tiles[all[i]] = ui.el('div', 'key' + (seen[all[i]] ? ' seen' : ''), K.get(all[i]).label);
        root.appendChild(tiles[all[i]]);
      }
    },
    focus: function (on) {
      clearInterval(timer);
      EKA.shell.router().monitor = on ? monitor : null;
      K.testMode(on);
      if (on) {
        lastReturn = 0;
        states();
        volume = EKA.orsay.system.volume();
        timer = setInterval(watchVolume, 700);
        ui.setText(small, 'Bir tuşa bas');
      } else {
        record();
        if (onDone) { var f = onDone; onDone = null; f(); }
      }
    },
    leave: function () { big = small = null; tiles = {}; },
    keyUp: function () { ups += 1; },
    /* RETURN iki kez basılana kadar bütün tuşlar burada kalır. */
    onKey: function (ev) {
      if (ev.name !== 'RETURN' || ev.repeat) { return true; }
      var now = new Date().getTime();
      var twice = now - lastReturn < 2000;
      lastReturn = now;
      return !twice;
    },
    whenDone: function (fn) { onDone = fn; }
  };
}());
