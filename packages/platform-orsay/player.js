/* Samsung oynatıcısıyla kısa medya denemesi. Yayın kaynağını değiştirir; bitince geri alır. */
EKA.orsay.player = (function () {
  var P = EKA.orsay.plugins;
  var SOURCE_MEDIA = 43;
  var ERRORS = { 1: 'bağlantı kurulamadı', 2: 'yetki hatası', 3: 'yayın bulunamadı', 4: 'ağ koptu', 6: 'biçim çözülemedi' };

  var current = null;

  /* cb({ ok, detail }). Başarı = oynatma süresinin gerçekten ilerlemesi. */
  function probe(url, cb) {
    var finished = false;
    var player = null;
    var before = EKA.orsay.video.source();
    var seen = [];
    var timer;
    function finish(ok, detail) {
      if (finished) { return; }
      finished = true;
      current = null;
      clearTimeout(timer);
      EKA.util.attempt(function () { player.OnEvent = null; player.Execute('Stop'); });
      if (before !== null && before !== SOURCE_MEDIA) {
        EKA.util.attempt(function () { EKA.orsay.video.setSource(before); });
      }
      setTimeout(function () { cb({ ok: ok, detail: detail + (seen.length ? ' [olay ' + seen.join(',') + ']' : '') }); }, 800);
    }
    current = finish;
    timer = setTimeout(function () { finish(false, '15 sn içinde oynatma başlamadı'); }, 15000);
    var r = EKA.util.attempt(function () {
      player = P.sef('Player');
      player.OnEvent = function (type, data) {
        type = parseInt(type, 10);
        if (seen[seen.length - 1] !== type && seen.length < 12) { seen.push(type); }
        if (ERRORS[type]) { finish(false, ERRORS[type]); return; }
        if (type === 14 && parseInt(data, 10) > 500) { finish(true, 'oynadı'); }
      };
      EKA.orsay.video.setSource(SOURCE_MEDIA);
      var a = player.Execute('InitPlayer', url);
      var b = player.Execute('StartPlayback', 0);
      EKA.log.add('Oynatıcı: init ' + a + ', start ' + b);
    });
    if (!r.ok) { finish(false, r.error); }
  }
  /* Uygulama kapanırken oynatma açık kalmamalı. */
  function abort() { if (current) { current(false, 'yarıda kesildi'); } }
  return { probe: probe, abort: abort };
}());
