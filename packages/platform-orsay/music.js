/*
 * Ana ekran müziği. Televizyonda tek oynatıcı var: çalarken kaynak MEDIA olur, yayının görüntüsü ve sesi durur
 * (UE46F8000'de denendi). HTML5 <audio> yok: Samsung'un motorunda onun ses ayarı televizyonunkini değiştiriyor.
 * Ses düzeyi ve sessize alma hiç değiştirilmez. Nasıl biterse bitsin yayın kaynağı geri alınır.
 */
EKA.orsay.music = (function () {
  var P = EKA.orsay.plugins;
  var V = EKA.orsay.video;
  var MEDIA = V.MEDIA;
  var START = 10000;         // süre bu kadar zamanda ilerlemezse vazgeç
  var STALL = 8000;
  var BACK = 5000;
  var SETTLE = 1500;
  var MARK = 'muzik';        // çalarken dosyada durur; açılışta duruyorsa televizyon müzik çalarken kapanmış ya da donmuştur
  var MAX = 3 * 3600000;     // unutulan müzik sabaha kadar çalmasın
  var run = null;            // { files, at, source, seen, tick, last, playing, cb, onEnd, onTrack, timer }
  var back = null;           // yayın dönerken bekleyenler
  var returning = null;
  var closed = false;        // uygulama kapanıyor

  function now() { return new Date().getTime(); }
  /* Oynatıcı mutlak yol ister; sayfanın kendi klasörü denendi ve çalıştı. */
  function path(file) { return decodeURIComponent(window.location.pathname).replace(/[^\/]*$/, '') + file; }

  function play(r) {
    var p = P.sef('Player');
    r.tick = now();
    r.last = -1;
    p.OnEvent = function (type, data) {
      type = parseInt(type, 10);
      if (run !== r) { return; }
      if (type === 14 && parseInt(data, 10) !== r.last) {
        r.last = parseInt(data, 10);
        r.tick = now();
        if (!r.playing && r.last > 300) { r.playing = true; r.cb(true); }
      }
      /* Parça bitti: sıradaki. Olay eklentinin içinden gelir, çağrı bir tur sonraya bırakılır. */
      if (type === 8) { setTimeout(function () { if (run === r) { r.at = (r.at + 1) % r.files.length; silence(); EKA.util.attempt(function () { play(r); }); if (r.onTrack) { r.onTrack(); } } }, 0); }
      if (type >= 1 && type <= 6 && type !== 5) { setTimeout(function () { if (run === r) { fail(r, 'oynatıcı hatası ' + type); } }, 0); }
    };
    p.Execute('InitPlayer', path(r.files[r.at]));
    p.Execute('StartPlayback', 0);
  }
  function silence() { EKA.util.attempt(function () { var p = P.sef('Player'); p.OnEvent = null; p.Execute('Stop'); }); }
  /* Oynatıcıyı susturur, kaynağı yayına çevirir. İzleyen bu arada başka bir kaynağa geçtiyse ona karışılmaz. */
  function halt() {
    var r = run;
    var s = V.source();
    clearInterval(r.timer);
    run = null;
    silence();
    r.seen = r.seen || s === MEDIA;
    if (r.source !== null && (!r.seen || s === MEDIA || s === null)) { EKA.util.attempt(function () { V.setSource(r.source); }); }
    EKA.store.set(MARK, null);
    return r;
  }
  function fail(r, why) {
    EKA.log.add('Müzik: ' + why);
    var cb = r.playing ? r.onEnd : function () { r.cb(false); };
    stop(cb);
  }

  /* files: paketteki dosyalar, sırayla döner. cb(oldu mu) bir kez; onEnd kendiliğinden biterse; onTrack sıradaki parçaya geçince. */
  function start(files, cb, onEnd, onTrack) {
    if (closed || run || back || !V.isTv(V.source()) || EKA.journal.hasCrashed('muzik')) { cb(false); return; }
    var r = { files: files, at: 0, source: V.source(), playing: false, cb: cb, onEnd: onEnd, onTrack: onTrack, began: now(), timer: null };
    run = r;
    EKA.store.set(MARK, true);
    var g = EKA.journal.guard('muzik', function () { V.setSource(MEDIA); play(r); });
    if (!g.ok) { fail(r, g.error); return; }
    r.timer = setInterval(function () {
      /* Kaynak birkaç saniyede MEDIA olur. İzleyen kumandadan başka kaynağa geçtiyse oynatıcı susar, yeni kaynağa dokunulmaz. */
      var s = V.source();
      if (s === MEDIA) { r.seen = true; }
      if (s !== null && s !== MEDIA && (r.seen || s !== r.source)) { r.source = null; fail(r, 'kaynak değişti'); return; }
      if (now() - r.tick > (r.playing ? STALL : START)) { fail(r, 'süre ilerlemedi'); return; }
      if (now() - r.began > MAX) { fail(r, 'süre sınırı'); }
    }, 1000);
  }

  /* cb yayın kaynağı geri gelince (en geç BACK sonra) çağrılır. */
  function stop(cb) {
    if (back) { if (cb) { back.push(cb); } return; }
    if (!run) { if (cb) { cb(); } return; }
    var r = halt();
    back = cb ? [cb] : [];
    var from = now();
    (function wait() {
      var s = V.source();
      var gone = now() - from;
      /* Kaynak daha MEDIA olmadan durdurulduysa önce ona, sonra yayına geçer; ikisi de bitsin. */
      if (r.source !== null && ((s === MEDIA || s === null) && gone < BACK || !r.seen && gone < SETTLE)) { returning = setTimeout(wait, 200); return; }
      var list = back;
      back = null;
      for (var i = 0; i < list.length; i += 1) { list[i](); }
    }());
  }
  /* Uygulama gizlenirken ya da kapanırken (last): beklemeden. Kapandıktan sonra bir daha başlamaz. */
  function abort(last) {
    if (last) { closed = true; }
    clearTimeout(returning);
    back = null;
    if (!run) { return; }
    halt();
  }
  return {
    start: start, stop: stop, abort: abort,
    /* Yayın şu an görünmüyor ya da dönmek üzere. */
    active: function () { return Boolean(run || back); },
    playing: function () { return Boolean(run && run.playing); },
    track: function () { return run ? run.at : 0; },
    /* Geçen sefer müzik düzgün bitmedi: kendiliğinden başlatılmamalı. */
    broken: function () { return Boolean(EKA.store.get(MARK)); }
  };
}());
