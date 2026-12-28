/* Açılış, ekran geçişleri, güvenli çıkış. */
EKA.VERSION = '{{version}}';

/* Aynı anda tek ekran açıktır; tuşlar yalnız ona gider. Exit bu katmana hiç gelmez. */
EKA.app = (function () {
  var screens = {};
  var active = null;
  var before = '';           // şimdiki ekrandan önceki
  var current = '';
  var via = null;
  var loading = true;
  var top = null;            // açık menü ya da soru; tuşlar önce ona gider
  function resumed() { EKA.homeScreen.scene(false); if (active && active.refresh) { active.refresh(); } }
  function go(name, arg) {
    var next = screens[name];
    if (top && !top.stays) { top.close(); }
    if (active === next && !arg) { return; }
    /* Müzik yalnız ana ekranla okuma ekranında çalar. */
    if (name !== 'home' && name !== 'reader' && EKA.orsay.music.active()) { EKA.orsay.music.stop(resumed); }
    if (active) { active.close(); }
    active = next;
    before = current;
    current = name;
    active.open(arg);
  }
  /* modal(h): h öne geçer. modal(null, h): yalnız h öndeyse kapanır. */
  function modal(h, from) {
    if (!h) { if (top === from) { top = null; } return; }
    var old = top;
    top = h;
    if (old && old !== h) { old.close(); }
  }
  return {
    modal: modal,
    init: function () {
      screens = { live: EKA.live.screen, list: EKA.listScreen, home: EKA.homeScreen, reader: EKA.readerScreen, search: EKA.searchScreen, settings: EKA.settingsScreen };
      EKA.live.init();
      EKA.buses.init();
      EKA.listScreen.init();
      EKA.homeScreen.init();
      EKA.readerScreen.init();
      EKA.searchScreen.init();
      EKA.settingsScreen.init();
      EKA.channelMenu.init();
    },
    go: go,
    /* Ayarlar geldiği yere döner. */
    before: function () { return before; },
    /* Haber ve maçların göründüğü ekranlar. */
    reading: function () { return active === screens.home || active === screens.reader; },
    /* Tam ekran veya soldaki panel açıkken bilgi paneli çizilmez. */
    covers: function () { return active !== screens.live; },
    changed: function () { if (active && active.refresh) { active.refresh(); } },
    onKey: function (ev) { var h = top || active; if (h) { h.onKey(ev); } return true; },
    loaded: function (v) { loading = false; via = v; if (active && active.refresh) { active.refresh(); } },
    loading: function () { return loading; },
    listVia: function () { return via; }
  };
}());

EKA.main = (function () {
  var O = EKA.orsay;
  var leaving = false;
  var ticker = null;
  var router = null;

  function onError(message, file, line) {
    EKA.log.add('HATA: ' + message + ' (' + String(file).split('/').pop() + ':' + line + ')');
    EKA.util.attempt(function () { EKA.live.toast('Hata: ' + message + ' (' + line + ')', 8000); });
    return false;
  }
  function safely(id, fn) {
    if (EKA.journal.hasCrashed(id)) { return; }
    var r = EKA.journal.guard(id, fn);
    if (!r.ok) { EKA.log.add(id + ': ' + r.error); }
  }
  /* Saklanan cevap başka bir sürümden kalmış ve okunamıyorsa atılır; açılışı durdurmaz. */
  function recall(key, init) {
    if (EKA.util.attempt(init).ok) { return; }
    EKA.cache.set(key, null);
    init();
  }
  function prepare() {
    safely('acilis.tuslar', O.keys.registerDefault);
    safely('acilis.ses', O.system.volumeBanner);
    safely('acilis.bosta', O.system.keepAwake);
  }
  function boot() {
    window.onerror = onError;
    EKA.store = O.system.openStore();
    EKA.cache = O.system.openStore('onbellek');
    /* 0.6.0 bunları ayarların dosyasında tutuyordu. */
    var moved = ['news', 'matches', 'weather', 'skew'];
    for (var i = 0; i < moved.length; i += 1) { if (EKA.store.get(moved[i]) !== null) { EKA.store.set(moved[i], undefined); } }
    EKA.journal = new EKA.Journal(EKA.store);
    EKA.data.init();
    recall('weather', function () { EKA.weather.init(); EKA.weather.day(); });
    recall('news', function () { EKA.news.init(); EKA.news.list(); });
    recall('matches', function () { EKA.matches.init(); EKA.matches.list(); });
    EKA.matches.onEvent = EKA.live.score;
    EKA.festive.apply();
    EKA.reminders.init();
    O.keys.init();
    window.onHide = function () { EKA.log.add('onHide'); O.music.abort(); EKA.homeScreen.scene(false); };
    document.getElementById('anchor').focus();
    router = new EKA.KeyRouter(O.keys.codeToName);
    router.push(EKA.app);
    EKA.app.init();
    document.onkeydown = onKeyDown;
    document.onkeyup = function (e) { router.up((e || window.event).keyCode); };
    O.system.start(ready, prepare);
  }
  function ready() {
    prepare();
    safely('acilis.kaynak', O.video.init);
    /* TV kaynağında açılmadıysak yayını getir; çıkışta eski kaynağa dönülür. */
    if (!O.video.isTv(O.video.source())) { safely('goruntu.setsource', O.video.strategies[1].run); }
    EKA.app.go(EKA.data.setting('start') === 'home' ? 'home' : 'live');
    EKA.buses.update();
    ticker = setInterval(function () {
      EKA.homeScreen.tick();
      EKA.live.corner();
      EKA.reminders.check(new Date().getTime());
      if (!EKA.homeScreen.visible()) { EKA.matches.update(EKA.app.reading(), EKA.app.changed); }
      EKA.readerScreen.refresh();
      EKA.buses.update();
    }, 20000);
    O.channel.loadFast(EKA.journal, function (r) {
      if (r.ok) { EKA.data.setChannels(r.channels); }
      safely('acilis.olay', O.channel.listen);
      EKA.live.sync();
      EKA.app.loaded(r.ok ? r.via : null);
      if (!r.ok) { EKA.live.toast('Kanal listesi okunamadı', 5000); EKA.log.add(r.errors.join('; ')); }
    });
  }
  function onKeyDown(e) {
    e = e || window.event;
    var name = O.keys.codeToName(e.keyCode);
    /* Exit asla engellenmez. */
    if (name === 'EXIT') { exit(true); return true; }
    if (O.keys.isSystem(name)) { return true; }
    router.down(e.keyCode, new Date().getTime());
    if (name === 'RETURN') { O.system.blockKey(e); }
    return false;
  }
  /* İzlenen kanalda kalınır; pencere ve kaynak bulunduğu gibi bırakılır. */
  function cleanup() {
    if (leaving) { return; }
    leaving = true;
    clearInterval(ticker);
    EKA.live.stop();
    EKA.util.attempt(EKA.homeScreen.close);
    O.guide.stop();
    O.music.abort(true);
    EKA.journal.end();
    O.video.restore();
  }
  function exit(toTv) { cleanup(); O.system.leave(toTv); }
  function unload() {
    if (EKA.journal) { cleanup(); }
    O.plugins.closeAll();
  }
  return { boot: boot, unload: unload, exit: exit };
}());
