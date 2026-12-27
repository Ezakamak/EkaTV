/* Açılış, menü ve rehberli test. */
EKA.VERSION = '{{version}}';

EKA.main = (function () {
  var O = EKA.orsay;
  var T = EKA.tests;
  var leaving = false;

  var guide = EKA.shell.resultSection({
    id: 'rehber', prefix: 'G.', title: 'Rehberli test', heading: 'Rehberli test',
    lead: 'Bütün testleri sırayla yapar, yaklaşık 5 dakika sürer. Başlamadan önce televizyonda bir uydu kanalı açık olmalı.',
    actions: function () {
      var a = [{ label: T.busy() ? 'Test sürüyor, bekle…' : 'Testi başlat', run: T.once(guided), help: 'Ekrandaki sorulara bakıp Evet veya Hayır demen yeterli.' }];
      if (EKA.journal.list().length) {
        a.push({ label: 'Atlanan adımları yeniden dene', help: 'Önceki açılışta yarım kalan adımlar güvenlik için atlanıyor. Bunu seçersen tekrar denenirler.',
          run: function () { EKA.journal.clear(); EKA.shell.refresh(); } });
      }
      return a;
    }
  });
  function progress(n, text, status) { EKA.results.set('G.' + n, 'Adım ' + n + '/6', status || EKA.STATUS.INFO, text); EKA.shell.refresh(); }
  function guided(done) {
    var part = [
      ['Platform bilgisi', T.platform, 20000], ['Uydu kanalları okunuyor', T.satellite, 110000], ['Ağ denetimi', T.network, 120000],
      ['Canlı yayın ve kanal değiştirme', EKA.live.run, 1500000], ['Otomatik başlatma bilgisi', T.autostart, 5000],
      ['Kumanda', function (d) { EKA.remote.whenDone(d); EKA.shell.go('kumanda'); }, 600000]
    ];
    var steps = [];
    function step(i) {
      return { name: part[i][0], timeout: part[i][2],
        run: function (d) { progress(i + 1, part[i][0]); part[i][1](function () { progress(i + 1, part[i][0] + ': tamamlandı'); d(); }); },
        onTimeout: function () { progress(i + 1, part[i][0] + ': süre doldu', EKA.STATUS.WARN); },
        onError: function (e) { progress(i + 1, part[i][0] + ': ' + e, EKA.STATUS.FAIL); } };
    }
    for (var i = 0; i < part.length; i += 1) { steps.push(step(i)); }
    EKA.runSteps(steps, function () {
      done();
      EKA.shell.go('rapor');
      EKA.report.section.onKey({ name: 'ENTER' });
    });
  }

  var sections = [
    guide,
    EKA.shell.resultSection({ id: 'platform', prefix: 'A.', title: 'Platform', lead: 'Televizyonun kendisi ve kullanılabilen arayüzler. Eksik olan uygulamayı durdurmaz.',
      actions: function () { return [{ label: 'Yeniden oku', run: T.once(T.platform) }]; } }),
    EKA.shell.resultSection({ id: 'uydu', prefix: 'B.', title: 'Uydu kanalları', lead: 'Kayıtlı kanalları yalnızca okur. Tarama yapmaz, listeyi ve çanak ayarlarını değiştirmez.',
      actions: function () {
        var a = [{ label: T.busy() ? 'Okunuyor…' : 'Kanalları oku', run: T.once(T.satellite) }];
        if (T.channels().length) { a.push({ label: 'Yayın üstünde kanal listesi (' + T.channels().length + ')', run: T.once(EKA.live.browse), help: 'Yayın açıkken listeden kanal seçip açabilirsin.' }); }
        return a;
      } }),
    EKA.shell.resultSection({ id: 'yayin', prefix: 'C.', title: 'Canlı yayın', lead: 'Yayını tam ekran, menünün arkasında ve küçük pencerede dener. Gördüğünü sana sorar.',
      actions: function () { return [{ label: 'Yayın testini başlat', run: T.once(EKA.live.run) }]; } }),
    EKA.remote,
    EKA.shell.resultSection({ id: 'otomatik', prefix: 'E.', title: 'Otomatik başlatma', lead: 'Bu uygulama kendini açılışa eklemez. Deneme ayrı Ticker Test paketiyle yapılır.',
      actions: function () { return [{ label: 'Bilgileri oku', run: T.once(T.autostart) }]; } }),
    EKA.shell.resultSection({ id: 'ag', prefix: 'F.', title: 'Ağ', lead: 'HTTP, HTTPS ve telefona erişim. Oynatma testi yayını yaklaşık bir dakika keser.',
      actions: function () { return [{ label: T.busy() ? 'Deneniyor…' : 'Ağ testini başlat', run: T.once(T.network) }, { label: 'Oynatma testi', help: 'Dört dosyayı altışar saniye oynatır. a-Shell açık kalmalı.', run: T.once(T.media) }]; } }),
    EKA.report.section
  ];

  /* Yakalanmamış hata boş ekran bırakmasın: fotoğrafı çekilebilecek yere yazılır. */
  function onError(message, file, line) {
    var text = 'HATA: ' + message + ' (' + String(file).split('/').pop() + ':' + line + ')';
    EKA.log.add(text);
    EKA.util.attempt(function () { EKA.ui.setText(document.getElementById('hint'), text); });
    return false;
  }
  function safely(id, fn) {
    if (EKA.journal.hasCrashed(id)) { EKA.log.add(id + ' atlandı: önceki açılışta dondu'); return; }
    var r = EKA.journal.guard(id, fn);
    if (!r.ok) { EKA.log.add(id + ': ' + r.error); }
  }
  function prepare() {
    safely('acilis.tuslar', O.keys.registerDefault);
    safely('acilis.ses', O.system.volumeBanner);
    safely('acilis.bosta', function () {
      var idle = O.system.keepAwake();
      if (!idle.ok) { throw new Error(idle.error); }
    });
  }

  function boot() {
    window.onerror = onError;
    EKA.store = O.system.openStore();
    EKA.store.set('boots', (EKA.store.get('boots') || 0) + 1);
    EKA.journal = new EKA.Journal(EKA.store);
    EKA.results = new EKA.Results();
    O.keys.init();
    window.onHide = function () { EKA.log.add('onHide'); };
    document.getElementById('anchor').focus();
    document.onkeydown = onKeyDown;
    document.onkeyup = function (e) {
      EKA.shell.router().up((e || window.event).keyCode);
      EKA.remote.keyUp();
    };
    O.system.start(ready, prepare);
  }
  function ready(via) {
    EKA.startedVia = via;
    prepare();
    safely('acilis.kaynak', O.video.init);
    EKA.shell.init(new EKA.KeyRouter(O.keys.codeToName), sections);
    EKA.results.onChange = EKA.shell.refresh;
    crashes();
    lastExit();
  }
  /* Önceki oturum bir çağrıda donduysa sonuçlara yazılır; adım kendiliğinden denenmez. */
  function crashes() {
    var c = EKA.journal.list();
    if (c.length) { EKA.results.set('G.kara', 'Kara kutu', EKA.STATUS.CRASH, 'Önceki açılışta şu adımda kalındı: ' + c.join(', ')); }
  }
  function lastExit() {
    if (!EKA.store.get('askExit')) { return; }
    EKA.store.set('askExit', 0);
    EKA.shell.ask('Geçen sefer çıkınca TV yayını normal döndü mü?', 'Görüntü ve ses geri geldiyse Evet.', function (v) {
      EKA.results.set('C.cikis', 'Çıkışta yayına dönüş', v === true ? EKA.STATUS.PASS : (v === false ? EKA.STATUS.FAIL : EKA.STATUS.SKIP), 'önceki oturum', 'user');
    });
  }
  function onKeyDown(e) {
    e = e || window.event;
    var name = O.keys.codeToName(e.keyCode);
    /* Exit asla engellenmez. */
    if (name === 'EXIT') { exit(true); return true; }
    if (O.keys.isSystem(name)) { return true; }
    EKA.shell.router().down(e.keyCode, new Date().getTime());
    if (name === 'RETURN') { O.system.blockKey(e); }
    return false;
  }
  function cleanup() {
    if (leaving) { return; }
    leaving = true;
    EKA.journal.end();
    EKA.store.set('askExit', 1);
    O.player.abort();
    EKA.live.goHome();
    O.video.restore();
  }
  function exit(toTv) { cleanup(); O.system.leave(toTv); }
  function unload() {
    if (EKA.journal) { cleanup(); }
    O.plugins.closeAll();
  }
  return { boot: boot, unload: unload, exit: exit };
}());
