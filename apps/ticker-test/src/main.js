/*
 * Tek amacı: televizyon açılınca kendiliğinden başlatıldı mı? Her açılışın saatini kaydeder.
 * Güvenlik: ekranı kaplamaz, kanala/kaynağa dokunmaz, 60 sn sonra kapanır,
 * kırmızı tuşla kalıcı olarak susturulur.
 */
EKA.ticker = (function () {
  var S = EKA.orsay.system;
  var KEYS = { RETURN: 88, EXIT: 45, RED: 108, GREEN: 20, BLUE: 22 };
  var AUTO_CLOSE = 60;
  var store = null;
  var timer = null;
  var note = '';
  var left = AUTO_CLOSE;

  function put(id, text) {
    var n = document.getElementById(id);
    while (n.firstChild) { n.removeChild(n.firstChild); }
    n.appendChild(document.createTextNode(text));
  }
  function stamp() {
    var d = new Date();
    return EKA.util.pad(d.getDate()) + '.' + EKA.util.pad(d.getMonth() + 1) + ' ' + EKA.util.clock(d) + ':' + EKA.util.pad(d.getSeconds());
  }
  function boot() {
    store = S.openStore();
    var log = store.get('log') || [];
    log.push(stamp());
    while (log.length > 6) { log.shift(); }
    store.set('log', log);
    store.set('count', (store.get('count') || 0) + 1);
    document.getElementById('anchor').focus();
    document.onkeydown = key;
    S.start(ready, registerAll);
  }
  function ready() {
    registerAll();
    if (store.get('muted')) { AUTO_CLOSE = 8; left = 8; }
    draw();
    timer = setInterval(function () {
      left -= 1;
      /* Yayına döner; Return gibi Smart Hub'ı açmaz. */
      if (left <= 0) { close(true); return; }
      draw();
    }, 1000);
  }
  function registerAll() {
    for (var k in KEYS) {
      if (KEYS.hasOwnProperty(k) && k !== 'EXIT') { register(KEYS[k]); }
    }
  }
  function register(code) {
    EKA.util.attempt(function () { EKA.orsay.plugins.exec('AppCommon', 'RegisterKey', code); });
  }
  function draw() {
    put('line1', 'EkaTV Ticker Test: ' + store.get('count') + '. açılış   (' + left + ' sn sonra kapanır)');
    put('line2', note || (store.get('muted') ? 'Susturuldu. Yeşil: yeniden aç. ' : 'RETURN: kapat   Mavi: EkaTV\'yi aç   Kırmızı: sustur. ') + 'Açılışlar: ' + store.get('log').join('  |  ') + '   Kayıt: ' + store.kind);
  }
  function key(e) {
    e = e || window.event;
    if (e.keyCode === KEYS.EXIT) { close(true); return true; }
    if (e.keyCode === KEYS.RETURN) { S.blockKey(e); close(false); }
    if (e.keyCode === KEYS.RED) { store.set('muted', 1); draw(); }
    if (e.keyCode === KEYS.BLUE) { launch(); }
    if (e.keyCode === KEYS.GREEN) { store.set('muted', 0); draw(); }
    return false;
  }
  /* Şeritten ana uygulama açılabiliyor mu? Kimliğin biçimi bilinmediği için ekrana yazılır. */
  function launch() {
    var own = String(EKA.util.attempt(function () { return window.curWidget.id; }).value);
    var id = own.indexOf('EkaTVTickerTest') >= 0 ? own.replace('EkaTVTickerTest', 'EkaTV') : 'EkaTV';
    var r = S.launch(id);
    left = 60;
    note = 'Mavi: "' + id + '" istendi' + (r.ok ? '' : ', hata: ' + r.error) + '   Şeridin kimliği: ' + own;
    draw();
  }
  function close(toTv) { clearInterval(timer); S.leave(toTv); }
  function unload() { clearInterval(timer); EKA.orsay.plugins.closeAll(); }
  return { boot: boot, unload: unload };
}());
