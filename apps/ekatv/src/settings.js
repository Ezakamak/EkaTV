/* Ayarlar: OK değeri değiştirir. Geri alınamayan işlemler ikinci OK ister. */
EKA.settingsScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var armed = null;
  var list, node, help;

  function cycle(key, values) {
    for (var i = 0; i < values.length; i += 1) { if (values[i] === D.setting(key)) { break; } }
    D.setSetting(key, values[(i + 1) % values.length]);
  }
  /* Her OK sıradaki yöntemi hemen uygular ve açılış için saklar; ses gelince kullanıcı durur. */
  function nextSound() {
    var n = (D.setting('sound') + 1) % (EKA.live.sounds.length + 1);
    if (n && !EKA.live.fixSound(n)) { EKA.live.toast(EKA.live.sounds[n - 1].name + ': yapılamadı'); }
    D.setSetting('sound', n);
  }
  function soundItem() {
    var n = D.setting('sound');
    return { title: 'Ses gelmiyorsa', value: n ? n + '. ' + EKA.live.sounds[n - 1].name : 'Kapalı',
      help: 'Ses yokken OK\'a bas, 5 saniye dinle; gelmezse yine bas. Ses gelince bırak, her açılışta uygulanır. Açılışta: ' +
        EKA.main.soundAtStart() + '. Şimdi: ' + EKA.orsay.sound.text(EKA.orsay.sound.state()),
      run: nextSound };
  }
  function sure(id, fn, text) {
    if (armed !== id) { armed = id; return; }
    armed = null;
    fn();
    EKA.live.toast(text);
  }
  function items() {
    var out = [
      { title: 'Açılışta', value: D.setting('start') === 'home' ? 'Ana ekran' : 'Canlı yayın', help: 'EkaTV açılınca hangi ekran gelsin.',
        run: function () { cycle('start', ['live', 'home']); } },
      { title: 'Bilgi paneli', value: D.setting('banner') + ' saniye', help: 'Kanal değişince alttaki panelin ekranda kalma süresi.',
        run: function () { cycle('banner', [3, 5, 8]); } },
      { title: 'Adsız kanallar', value: D.setting('nameless') ? 'Göster' : 'Gizle',
        help: 'Televizyonun ad vermediği kayıtlar. Gizliyken de Tümü sekmesinde ve numarasıyla açılabilir.',
        run: function () { D.setSetting('nameless', !D.setting('nameless')); } },
      { title: 'Favorileri temizle', value: armed === 'favs' ? 'Emin misin? OK' : String(D.favs().length), help: 'Yalnızca EkaTV favorileri silinir. Televizyonun listesine dokunulmaz.',
        run: function () { sure('favs', D.clearFavs, 'Favoriler temizlendi'); } },
      { title: 'Son izlenenleri temizle', value: armed === 'recents' ? 'Emin misin? OK' : String(D.recents().length), help: 'Ana ekrandaki geçmişi siler.',
        run: function () { sure('recents', D.clearRecents, 'Son izlenenler temizlendi'); } }
    ];
    out.push(soundItem());
    if (EKA.journal.list().length) {
      out.push({ title: 'Atlanan adımlar', value: 'Yeniden dene', help: 'Televizyonu donduran çağrılar atlanıyor: ' + EKA.journal.list().join(', '),
        run: function () { EKA.journal.clear(); } });
    }
    out.push({ title: 'Hakkında', value: EKA.VERSION, help: D.all().length + ' kayıt, ' + D.named().length + ' tanesi listede. Kaynak: ' + (EKA.app.listVia() || 'okunamadı') + '. Kayıt yeri: ' + EKA.store.kind + '.',
      run: function () {} });
    return out;
  }
  function draw(i) { list.setItems(items(), i); ui.setText(help, list.items[list.index].help); }
  return {
    init: function () {
      node = document.getElementById('settings');
      help = document.getElementById('sethelp');
      list = new ui.List({ rows: 8, render: function (cell, it) { cell.appendChild(ui.el('span', 'side', it.value)); cell.appendChild(document.createTextNode(it.title)); },
        select: function (it, i) { it.run(); draw(i); }, move: function (it) { ui.setText(help, it.help); } });
      document.getElementById('setbox').appendChild(list.node);
    },
    open: function () { armed = null; list.focus(true); draw(0); node.style.display = 'block'; },
    close: function () { node.style.display = 'none'; },
    onKey: function (ev) {
      if (ev.name === 'UP' || ev.name === 'DOWN') { if (armed) { armed = null; draw(list.index); } }
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'RETURN' || ev.name === 'TOOLS') { EKA.app.go('live'); }
    }
  };
}());
