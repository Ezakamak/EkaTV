/* Ayarlar: OK değeri değiştirir. Geri alınamayan işlemler ikinci OK ister. */
EKA.settingsScreen = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var PHONE = '172.20.10.1';   // iOS kişisel erişim noktasının sabit adresi
  var WAIT = 'Gönderiliyor…';
  var sent = '';
  var armed = null;
  var picking = null;        // açık seçim listesi: 'city', 'team' ya da 'bus'
  var stop = '';             // yazılmakta olan durak numarası
  var found = null;          // durak sorgusunun sonucu: { stop, name, lines, note }
  var direct = false;        // ana ekrandaki karttan gelindi; seçince oraya dönülür
  var home = false;          // ana ekrandan gelindi; Return oraya döner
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
      { id: 'team', title: 'Takımım', value: teamName(), help: 'Maçları, skoru ve golleri ana ekranda gösterir. Seçmeden hiçbir istek gönderilmez.' + tried(EKA.matches),
        run: function () { picking = 'team'; } },
      { title: 'Gol bildirimi', value: D.setting('goals') ? 'Açık' : 'Kapalı', help: 'Takımın oynarken golü köşede gösterir; maçı verebilecek kanallardayken göstermez. Maç boyunca iki dakikada bir sorar; bir maç 1-2 MB tutar.',
        run: function () { D.setSetting('goals', !D.setting('goals')); } },
      { title: 'Haberler', value: D.setting('news') ? 'Açık' : 'Kapalı', help: 'Kaynaklar: BBC News Türkçe, Euronews, CNN Türk. Yalnız ana ekran açıkken, günde en çok yarım megabayt.' + tried(EKA.news),
        run: function () { D.setSetting('news', !D.setting('news')); } },
      { id: 'city', title: 'Hava durumu', value: EKA.cities.find(D.setting('city')) ? D.setting('city') : 'Kapalı',
        help: 'Ana ekranda gösterilir. Seçtiğin ilin koordinatı Open-Meteo.com\'a gönderilir, başka bilgi gitmez.' + tried(EKA.weather),
        run: function () { picking = 'city'; } },
      { id: 'bus', title: 'Ankara otobüsü', value: busName(), help: 'Seçtiğin EGO otobüsü durağına kaç dakikada gelecek, yayının üstünde köşede durur. Yayın kesilmez.' + tried(EKA.buses),
        run: function () { stop = ''; found = null; picking = 'bus'; } },
      { title: 'Yılbaşı süsleri', value: D.setting('festive') ? 'Açık' : 'Kapalı', help: '10 Aralık ile 5 Ocak arasında ana ekranda çam dalları, kar ve geri sayım.',
        run: function () { D.setSetting('festive', !D.setting('festive')); EKA.store.set('snow', null); EKA.snow.reset(); EKA.festive.apply(); } },
      { title: 'Yılbaşı müziği', value: D.setting('music') ? 'Açık' : 'Kapalı', help: 'Ana ekranda mavi tuşla da açılır. Yayın durur, kış gecesi gelir; bir dakika dokunmazsan yalnız manzara kalır. Açık bırakırsan EkaTV ana ekranla açılınca kendiliğinden başlar.',
        run: function () { D.setSetting('music', !D.setting('music')); } },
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
    out.push({ title: 'Kanal adlarını gönder', value: sent || 'Telefona', help: 'Önce telefonda kumandayı aç: Kanallar > Televizyondan al. Dosya olarak almak için kurulum aracı açık olsun. Liste internete çıkmaz.',
      run: send });
    out.push({ title: 'Müziğin sahipleri', value: 'CC BY 4.0', help: credits(), run: function () {} });
    if (EKA.journal.list().length) {
      out.push({ title: 'Atlanan adımlar', value: 'Yeniden dene', help: 'Televizyonu donduran çağrılar atlanıyor: ' + EKA.journal.list().join(', '),
        run: function () { EKA.journal.clear(); } });
    }
    out.push({ title: 'Hakkında', value: EKA.VERSION, help: D.all().length + ' kayıt, ' + D.named().length + ' tanesi listede. Kaynak: ' + (EKA.app.listVia() || 'okunamadı') + '. Kayıt yeri: ' + EKA.store.kind + '. Kar: ' + EKA.snow.stats() + '.',
      run: function () {} });
    return out;
  }
  function tried(source) { return source.note() ? ' Son deneme: ' + source.note() : ''; }
  function credits() {
    var out = [];
    for (var i = 0; i < EKA.festive.songs.length; i += 1) { var s = EKA.festive.songs[i]; out.push('"' + s.title + '" ' + s.by + ' (' + s.site + ')'); }
    return out.join('; ') + '. creativecommons.org/licenses/by/4.0. Kısaltıldı, sesi ayarlandı.';
  }
  function teams() {
    var out = [];
    var all = EKA.matches.teams();
    function add(t) { out.push({ id: t.key, title: t.name, value: '', help: 'Skorlar ESPN ve FIFA\'nın açık adreslerinden gelir; resmî bir hizmet değildir.', run: function () { EKA.matches.choose(t.key); done(); } }); }
    for (var i = 0; i < all.length; i += 1) { add(all[i]); }
    return out;
  }
  function teamName() {
    var all = EKA.matches.teams();
    for (var i = 0; i < all.length; i += 1) { if (all[i].key === EKA.matches.team()) { return all[i].key === 'yok' ? 'Kapalı' : all[i].name; } }
    return 'Seç';
  }
  function cities() {
    var out = [{ id: 'yok', title: 'Kapalı', value: '', help: 'Hiçbir istek gönderilmez.', run: function () { choose('yok'); } }];
    function add(c) { out.push({ id: c.name, title: c.name, value: '', help: 'Hava verisi: Open-Meteo.com. Kanal + ve − ile sayfa sayfa geçilir.', run: function () { choose(c.name); } }); }
    for (var i = 0; i < EKA.cities.list.length; i += 1) { add(EKA.cities.list[i]); }
    return out;
  }
  function choose(name) { EKA.weather.choose(name); done(); }

  /* ---- Otobüs ---- */
  function busName() { var s = EKA.buses.saved(); return EKA.buses.on() ? s.lines.join(', ') : 'Kapalı'; }
  function look(code) {
    found = { stop: code, note: 'Aranıyor…', lines: [] };
    EKA.buses.lookup(code, function (name, r) {
      if (!found || found.stop !== code) { return; }
      found = name ? { stop: code, name: name, lines: r, note: '' } : { stop: code, lines: [], note: r };
      /* Tek hatlı durakta seçecek bir şey yok. */
      if (name && r.length === 1) { EKA.buses.choose(code, name, [r[0].code]); }
      if (picking === 'bus' && node.style.display === 'block') { draw(list.index); }
    });
  }
  function toggleLine(code) {
    var s = EKA.buses.saved();
    var lines = s.stop === found.stop ? (s.lines || []).slice(0) : [];
    var i = lines.indexOf(code);
    if (i >= 0) { lines.splice(i, 1); } else if (lines.length < EKA.buses.MAX) { lines.push(code); } else { EKA.live.toast('En çok ' + EKA.buses.MAX + ' hat seçilir'); return; }
    EKA.buses.choose(found.stop, found.name, lines);
  }
  function busItems() {
    var s = EKA.buses.saved();
    var here = found && found.name ? found : null;
    var out = [];
    var VIEWS = { hep: 'Hep köşede', yakin: 'Yaklaşınca' };
    var TELLS = { az: '10 ve 5 dakika kala', cok: '15, 10, 5, 3 dakika kala', son: '5 dakika kala', yok: 'Kapalı' };
    function next(all, now) { var keys = []; for (var k in all) { if (all.hasOwnProperty(k)) { keys.push(k); } } return keys[(keys.indexOf(now) + 1) % keys.length]; }
    out.push({ title: 'Göster', value: EKA.buses.on() ? 'Açık' : 'Kapalı', help: s.stop ? 'Kapalıyken EGO\'ya hiçbir istek gönderilmez.' : 'Önce durak numarasını yaz.',
      run: function () { if (s.stop && s.lines.length) { EKA.buses.save({ on: !s.on }); EKA.buses.update(); } } });
    out.push({ id: 'stop', title: 'Durak numarası', value: stop ? stop + '_' : (found ? found.stop : s.stop || 'Yaz'), help: (found && found.note) || (here ? here.name : s.name || '') ||
      'Kumandanın rakamlarıyla yaz: durak tabelasındaki 5 haneli numara.', run: function () { if (!stop && s.stop) { look(s.stop); } } });
    for (var i = 0; here && here.lines.length > 1 && i < here.lines.length; i += 1) { out.push(lineItem(here.lines[i], s)); }
    if (s.stop) {
      out.push({ title: 'Görünüm', value: VIEWS[s.when], help: 'Yaklaşınca: kutu yalnız araç 15 dakikadan yakınken çıkar.', run: function () { EKA.buses.save({ when: next(VIEWS, s.when) }); } });
      out.push({ title: 'Haber ver', value: TELLS[s.tell], help: 'Yayının üstünde 12 saniye büyük yazıyla gösterir. Her araç için bir kez.', run: function () { EKA.buses.save({ tell: next(TELLS, s.tell) }); } });
    }
    out.push({ title: 'Bilginin kaynağı', value: 'EGO', help: 'Veri EGO Genel Müdürlüğü\'nün otobüs servisinden gelir; EkaTV\'nin EGO ile bağlantısı yoktur. Süreler tahmindir. Yalnız durak ve hat numarası gönderilir; açıkken saatte en çok 2 MB tutar.', run: function () {} });
    return out;
  }
  function lineItem(l, s) {
    return { title: l.code + '  ' + l.name, value: s.stop === found.stop && s.lines.indexOf(l.code) >= 0 ? 'Seçili' : '', help: 'OK ile seç ya da bırak. En çok ' + EKA.buses.MAX + ' hat.', run: function () { toggleLine(l.code); } };
  }
  /* Rakamlar durak numarasıdır; beşinci rakamda aranır. */
  function typeStop(name) {
    stop = (stop + name).slice(0, 5);
    var code = stop;
    if (code.length === 5) { stop = ''; look(code); }
    draw(1);
  }

  function done() { if (direct) { direct = false; EKA.app.go('home', { back: true }); } else { picking = null; } }
  function find(all, id) { for (var i = 0; i < all.length; i += 1) { if (all[i].id === id) { return i; } } return 0; }
  var PAGES = {
    city: { title: 'Hava durumu', items: cities, at: function () { return find(cities(), D.setting('city') || 'İstanbul'); } },
    team: { title: 'Takımım', items: teams, at: function () { return find(teams(), EKA.matches.team()); } },
    bus: { title: 'Ankara otobüsü', items: busItems, at: function () { return EKA.buses.saved().stop ? 0 : 1; } }
  };
  function chosen() { return PAGES[picking].at(); }
  function count() { ui.setText(document.getElementById('setcount'), list.index + 1 + ' / ' + list.items.length); }
  function draw(i) {
    ui.setText(document.getElementById('settitle'), picking ? PAGES[picking].title : 'Ayarlar');
    list.setItems(picking ? PAGES[picking].items() : items(), i, picking ? i - 3 : 0);
    ui.setText(help, list.items[list.index].help);
    count();
  }
  return {
    init: function () {
      node = document.getElementById('settings');
      help = document.getElementById('sethelp');
      list = new ui.List({ rows: 8, render: function (cell, it) { cell.appendChild(ui.el('span', 'side', it.value)); cell.appendChild(document.createTextNode(it.title)); },
        select: function (it, i) {
          var was = picking;
          it.run();
          if (node.style.display !== 'block') { return; }
          draw(picking === was ? i : (picking ? chosen() : find(items(), was)));
        }, move: function (it) { ui.setText(help, it.help); count(); } });
      document.getElementById('setbox').appendChild(list.node);
    },
    /* arg: 'team', 'city' ya da 'bus' doğrudan o seçimi açar. */
    open: function (arg) {
      armed = null;
      picking = arg || null;
      direct = Boolean(arg);
      home = /^(home|reader)$/.test(EKA.app.before());
      if (sent !== WAIT) { sent = ''; }
      list.focus(true);
      draw(picking ? chosen() : 0);
      node.style.display = 'block';
    },
    close: function () { node.style.display = 'none'; },
    onKey: function (ev) {
      if (picking === 'bus' && /^[0-9]$/.test(ev.name || '')) { if (!ev.repeat) { typeStop(ev.name); } return; }
      if (picking === 'bus' && stop && ev.name === 'RETURN') { stop = ''; draw(1); return; }
      if (ev.name === 'UP' || ev.name === 'DOWN') { if (armed) { armed = null; draw(list.index); } }
      if (list.onKey(ev) || ev.repeat) { return; }
      if (ev.name === 'RETURN' && direct) { done(); return; }
      if (ev.name === 'RETURN' && picking) { var was = picking; picking = null; draw(find(items(), was)); return; }
      if (ev.name === 'RETURN' && home) { EKA.app.go('home', { back: true }); return; }
      if (ev.name === 'RETURN' || ev.name === 'TOOLS') { EKA.app.go('live'); }
    }
  };
}());
