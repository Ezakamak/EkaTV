/*
 * Canlı yayın düzlemi. Yayın HTML'in altındadır; sayfa saydamsa görünür.
 * Başlangıç kaynağı kaydedilir, değiştirdiysek restore() geri yükler.
 */
EKA.orsay.video = (function () {
  var P = EKA.orsay.plugins;
  var MEDIA = 43;            // televizyonun kendi oynatıcısı
  var original = null;
  var mine = null;           // en son bizim istediğimiz kaynak
  var rectTouched = false;

  function source() {
    var r = EKA.util.attempt(function () { return parseInt(P.exec('Window', 'GetSource'), 10); });
    return r.ok && !isNaN(r.value) && r.value >= 0 ? r.value : null;
  }
  function isTv(s) { return s !== null && s >= 0 && s <= 14; }
  /* Uygulama müzik çalarken yarıda kaldıysa kaynak oynatıcıda kalmış olabilir; dönülecek yer yayındır. */
  function init() { original = source(); if (original === MEDIA) { original = 0; } return original; }

  /* Kaynağı değiştiren herkes buradan geçer; restore() böylece geri almayı bilir. */
  function setSource(id) {
    mine = id;
    return P.exec('Window', 'SetSource', id);
  }

  /* Yayını görünür kılma yolları, en zararsızından başlayarak. */
  var strategies = [
    { id: 'saydam', label: 'Yalnızca saydam sayfa', run: function () { return 'çağrı yok'; } },
    { id: 'setsource', label: 'SEF SetSource(TV)', run: function () { return setSource(isTv(original) ? original : 0); } },
    { id: 'previous', label: 'SEF SetPreviousSource', run: function () { var r = P.exec('Window', 'SetPreviousSource'); mine = source(); return r; } },
    { id: 'webapis', label: 'webapis setSource(TV)', run: function () {
      mine = 0;
      P.webapi('tv.window').setSource({ type: 0, number: 0 }, function () {}, function () {}, 0);
      return 'gönderildi';
    } }
  ];

  /* Dikdörtgen her zaman 1280x720 tasarım pikselidir. */
  var rects = [
    { id: 'webapis', label: 'webapis setRect', run: function (x, y, w, h) {
      var ours = window.onHide;
      var ok = P.webapi('tv.window').setRect({ left: x, top: y, width: w, height: h }, 0);
      /* setRect window.onHide'ın üzerine yazabiliyor; ikisi de çalışsın. */
      var theirs = window.onHide;
      if (ours && theirs !== ours) { window.onHide = function () { EKA.util.attempt(theirs); ours(); }; }
      return ok;
    } },
    { id: 'sef960', label: 'SEF SetScreenRect 960x540', run: function (x, y, w, h) {
      return P.exec('Window', 'SetScreenRect', Math.round(x * 0.75), Math.round(y * 0.75), Math.round(w * 0.75), Math.round(h * 0.75));
    } },
    { id: 'sef1280', label: 'SEF SetScreenRect 1280x720', run: function (x, y, w, h) { return P.exec('Window', 'SetScreenRect', x, y, w, h); } }
  ];
  function setRect(method, x, y, w, h) {
    rectTouched = true;
    return EKA.util.attempt(function () { return method.run(x, y, w, h); });
  }
  function resetRect() {
    rectTouched = false;
    return EKA.util.attempt(function () { return P.exec('Window', 'SetScreenRect', -1, 0, 0, 0); });
  }
  function rect() {
    var r = EKA.util.attempt(function () { return P.exec('Window', 'GetScreenRect'); });
    return r.ok ? r.value : null;
  }
  function resolution() {
    var r = EKA.util.attempt(function () { return P.exec('Window', 'GetResolution'); });
    return r.ok ? r.value : null;
  }
  /* Uygulama kapanmadan önce televizyonu bulduğumuz gibi bırak. */
  function restore() {
    if (rectTouched) { resetRect(); }
    var now = source();
    /* İzleyen bu arada kumandadan başka kaynak seçtiyse ona dokunulmaz. */
    if (now === MEDIA || (mine !== null && original !== null && now !== original && (now === null || now === mine))) {
      EKA.util.attempt(function () { P.exec('Window', 'SetSource', original || 0); });
    }
    mine = null;
  }
  return {
    MEDIA: MEDIA, init: init, source: source, setSource: setSource, isTv: isTv, strategies: strategies, rects: rects, setRect: setRect, resetRect: resetRect,
    rect: rect, resolution: resolution, restore: restore, original: function () { return original; }
  };
}());
