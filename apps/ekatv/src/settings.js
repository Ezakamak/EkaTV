/* Ayarlar: OK değeri değiştirir. Geri alınamayan işlemler ikinci OK ister. */
EKA.settingsScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var CITY_ROW = 3;
  var PHONE = '172.20.10.1';   // iOS kişisel erişim noktasının sabit adresi
  var WAIT = 'Gönderiliyor…';
  var sent = '';
  var armed = null;
  var picking = false;       // il listesi açık
  var list, node, help;

  function cycle(key, values) {
    for (var i = 0; i < values.length; i += 1) { if (values[i] === D.setting(key)) { break; } }
    D.setSetting(key, values[(i + 1) % values.length]);
  }
  function sure(id, fn, text) {
    if (armed !== id) { armed = id; return; }
    armed = null;
    fn();
    EKA.live.toast(text);
  }
  /* Kurulum aracı /ekatv/report adresine gelen metni telefonda dosyaya yazar. */
  function send() {
    var all = D.all();
    var out = ['EkaTV kanal adları ' + EKA.VERSION, ''];
    for (var i = 0; i < all.length; i += 1) {
      var n = D.name(all[i]);
      out.push([D.number(all[i]), n || '(ad yok)', all[i].onid + '.' + all[i].tsid + '.' + all[i].program, EKA.logos.file(n) ? 'logo' : '-'].join('\t'));
    }
    if (sent === WAIT) { return; }
    sent = WAIT;
    EKA.net.request({ method: 'POST', url: 'http://' + PHONE + '/ekatv/report', type: 'text/plain;charset=UTF-8', body: out.join('\n'), timeout: 10000 }, function (r) {
      sent = r.kind === 'ok' ? 'Gönderildi' : 'Gönderilemedi';
      if (node.style.display === 'block' && !picking) { draw(list.index); }
    });
  }
  function items() {
    var out = [
      { title: 'Açılışta', value: D.setting('start') === 'home' ? 'Ana ekran' : 'Canlı yayın', help: 'EkaTV açılınca hangi ekran gelsin.',
        run: function () { cycle('start', ['live', 'home']); } },
      { title: 'Bilgi paneli', value: D.setting('banner') + ' saniye', help: 'Kanal değişince alttaki panelin ekranda kalma süresi.',
        run: function () { cycle('banner', [3, 5, 8]); } },
      { title: 'Kanal tuşları', value: D.setting('zap') === 'favs' ? 'Yalnız favoriler' : 'Bütün kanallar',
        help: 'Kanal + ve - ile hangi kanallarda gezilsin. En az iki favori yoksa bütün kanallar gezilir.',
        run: function () { cycle('zap', ['all', 'favs']); } },
      { title: 'Hava durumu', value: D.setting('city') || 'Kapalı',
        help: 'Ana ekranda gösterilir. Seçtiğin ilin koordinatı Open-Meteo.com\'a gönderilir, başka bilgi gitmez.' + (EKA.weather.note() ? ' Son deneme: ' + EKA.weather.note() : ''),
        run: function () { picking = true; } },
      { title: 'Adsız kanallar', value: D.setting('nameless') ? 'Göster' : 'Gizle',
        help: 'Televizyonun ad vermediği kayıtlar. Gizliyken de Tümü sekmesinde ve numarasıyla açılabilir.',
        run: function () { D.setSetting('nameless', !D.setting('nameless')); } },
      { title: 'Favorileri temizle', value: armed === 'favs' ? 'Emin misin? OK' : String(D.favs().length), help: 'Yalnızca EkaTV favorileri silinir. Televizyonun listesine dokunulmaz.',
        run: function () { sure('favs', D.clearFavs, 'Favoriler temizlendi'); } },
      { title: 'Son izlenenleri temizle', value: armed === 'recents' ? 'Emin misin? OK' : String(D.recents().length), help: 'Ana ekrandaki geçmişi siler.',
        run: function () { sure('recents', D.clearRecents, 'Son izlenenler temizlendi'); } }
    ];
    out.push({ title: 'Gizli kanallar', value: armed === 'hidden' ? 'Hepsi dönsün mü? OK' : String(D.hiddenCount()), help: 'Listede yeşil tuşla gizlediklerin. Tek tek geri almak için Tümü sekmesinde yeşil tuşa bas.',
      run: function () { sure('hidden', D.showAll, 'Gizli kanallar geri geldi'); } });
    out.push({ title: 'Köşede saat', value: D.setting('clock') ? 'Açık' : 'Kapalı', help: 'Yayın izlerken sağ üstte saat durur.',
      run: function () { D.setSetting('clock', !D.setting('clock')); } });
    out.push({ title: 'Ses gelmiyorsa', value: 'Sabitle', help: 'Televizyon, "Diğer Uygulamalar"dan açılınca sesi vermiyor. EkaTV\'yi Smart Hub\'ın ilk ekranına sabitle ve oradan aç.',
      run: function () {} });
    out.push({ title: 'Kanal adlarını gönder', value: sent || 'Telefona', help: 'Logosu eksik kanalları tamamlamak için. Telefonda kurulum aracı açık olmalı. Yalnız numara, ad ve yayın kimliği gider; internete çıkmaz.',
      run: send });
    if (EKA.journal.list().length) {
      out.push({ title: 'Atlanan adımlar', value: 'Yeniden dene', help: 'Televizyonu donduran çağrılar atlanıyor: ' + EKA.journal.list().join(', '),
        run: function () { EKA.journal.clear(); } });
    }
    out.push({ title: 'Hakkında', value: EKA.VERSION, help: D.all().length + ' kayıt, ' + D.named().length + ' tanesi listede. Kaynak: ' + (EKA.app.listVia() || 'okunamadı') + '. Kayıt yeri: ' + EKA.store.kind + '.',
      run: function () {} });
    return out;
  }
  function cities() {
    var out = [{ title: 'Kapalı', value: '', help: 'Hiçbir istek gönderilmez.', run: function () { choose(''); } }];
    function add(c) { out.push({ title: c.name, value: '', help: 'Hava verisi: Open-Meteo.com', run: function () { choose(c.name); } }); }
    for (var i = 0; i < EKA.cities.list.length; i += 1) { add(EKA.cities.list[i]); }
    return out;
  }
  function choose(name) { EKA.weather.choose(name); picking = false; }
  function chosen() {
    for (var i = 0; i < EKA.cities.list.length; i += 1) { if (EKA.cities.list[i].name === D.setting('city')) { return i + 1; } }
    return 0;
  }
  function draw(i) { ui.setText(document.getElementById('settitle'), picking ? 'Hava durumu' : 'Ayarlar'); list.setItems(picking ? cities() : items(), i); ui.setText(help, list.items[list.index].help); }
  return {
    init: function () {
      node = document.getElementById('settings');
      help = document.getElementById('sethelp');
      list = new ui.List({ rows: 8, render: function (cell, it) { cell.appendChild(ui.el('span', 'side', it.value)); cell.appendChild(document.createTextNode(it.title)); },
        select: function (it, i) {
          var was = picking;
          it.run();
          draw(picking === was ? i : (picking ? chosen() : CITY_ROW));
        }, move: function (it) { ui.setText(help, it.help); } });
      document.getElementById('setbox').appendChild(list.node);
    },
    open: function () { armed = null; picking = false; if (sent !== WAIT) { sent = ''; } list.focus(true); draw(0); node.style.display = 'block'; },
    close: function () { node.style.display = 'none'; },
    onKey: function (ev) {
      if (ev.name === 'UP' || ev.name === 'DOWN') { if (armed) { armed = null; draw(list.index); } }
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'RETURN' && picking) { picking = false; draw(CITY_ROW); return; }
      if (ev.name === 'RETURN' || ev.name === 'TOOLS') { EKA.app.go('live'); }
    }
  };
}());
