/* Açılış, ekran geçişleri, güvenli çıkış. */
EKA.VERSION = '{{version}}';

/* Aynı anda tek ekran açıktır; tuşlar yalnız ona gider. Exit bu katmana hiç gelmez. */
EKA.app = (function () {
  var screens = {};
  var active = null;
  var via = null;
  var loading = true;
  var top = null;            // açık menü ya da soru; tuşlar önce ona gider
  function go(name, arg) {
    var next = screens[name];
    if (top && !top.stays) { top.close(); }
    if (active === next && !arg) { return; }
    if (active) { active.close(); }
    active = next;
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
      screens = { live: EKA.live.screen, list: EKA.listScreen, home: EKA.homeScreen, search: EKA.searchScreen, settings: EKA.settingsScreen };
      EKA.live.init();
      EKA.listScreen.init();
      EKA.homeScreen.init();
      EKA.searchScreen.init();
      EKA.settingsScreen.init();
      EKA.channelMenu.init();
    },
    go: go,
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
  function prepare() {
    safely('acilis.tuslar', O.keys.registerDefault);
    safely('acilis.ses', O.system.volumeBanner);
    safely('acilis.bosta', O.system.keepAwake);
  }
  function boot() {
    window.onerror = onError;
    EKA.store = O.system.openStore();
    EKA.journal = new EKA.Journal(EKA.store);
    EKA.data.init();
    EKA.weather.init();
    EKA.reminders.init();
    O.keys.init();
    window.onHide = function () { EKA.log.add('onHide'); };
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
    if (!O.video.isTv(O.video.original())) { safely('goruntu.setsource', O.video.strategies[1].run); }
    EKA.app.go(EKA.data.setting('start') === 'home' ? 'home' : 'live');
    ticker = setInterval(function () { EKA.homeScreen.tick(); EKA.live.corner(); EKA.reminders.check(new Date().getTime()); }, 20000);
    O.channel.loadFast(EKA.journal, function (r) {
      if (r.ok) { EKA.data.setChannels(r.channels); }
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
