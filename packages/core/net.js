/* Ağ denemeleri. "Status 0" tek başına hiçbir şey söylemez; kontrol istekleriyle birlikte yorumlanır. */
EKA.net = (function () {
  var OFF = 600000;
  var skew = null;           // sunucu saati - televizyon saati

  /* Samsung'un motoru biten isteği kendiliğinden bellekten atmıyor. */
  function free(xhr) { EKA.util.attempt(function () { if (xhr.destroy) { xhr.destroy(); } }); }
  /* opts: { url, method, type, body, timeout, headers }. Cevap: { kind, status, text, ms, error, date, etag }; 304 -> kind 'same'. */
  function request(opts, cb) {
    var xhr = new XMLHttpRequest();
    var start = new Date().getTime();
    var done = false;
    var timer;
    function header(name) { return EKA.util.attempt(function () { return xhr.getResponseHeader(name); }).value || ''; }
    function finish(kind, extra) {
      if (done) { return; }
      done = true;
      clearTimeout(timer);
      xhr.onreadystatechange = null;
      var status = 0;
      var text = '';
      EKA.util.attempt(function () { status = xhr.status; text = xhr.responseText || ''; });
      var r = { kind: kind, status: status, text: text, ms: new Date().getTime() - start, error: extra || '', date: Date.parse(header('Date')) || null, etag: header('ETag') };
      if (xhr.readyState !== 4) { EKA.util.attempt(function () { xhr.abort(); }); }
      free(xhr);
      cb(r);
    }
    timer = setTimeout(function () { finish('timeout'); }, opts.timeout || 8000);
    var r = EKA.util.attempt(function () {
      xhr.open(opts.method || 'GET', opts.url, true);
      if (opts.type) { xhr.setRequestHeader('Content-Type', opts.type); }
      for (var h in opts.headers) { if (opts.headers.hasOwnProperty(h)) { xhr.setRequestHeader(h, opts.headers[h]); } }
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) { return; }
        finish(xhr.status === 304 ? 'same' : (xhr.status >= 200 && xhr.status < 400 ? 'ok' : (xhr.status ? 'http' : 'zero')));
      };
      xhr.send(opts.body || null);
    });
    if (!r.ok) { finish('exception', r.error); }
    return { abort: function () { finish('abort'); } };
  }
  /*
   * Aynı bilginin farklı yollarını (http/https, parçalı/bütün) sırayla dener, her birini bir kez. from: geçen sefer çalışan yol.
   * read(metin) çözemezse null döner; again(r) false derse sıradaki yola geçilmez. cb(cevap, okunan ya da null, yol).
   */
  function first(ways, from, read, again, cb) {
    (function ask(n) {
      var at = (from + n) % ways.length;
      request(ways[at], function (r) {
        sync(r.date);
        var value = r.kind === 'ok' ? read(r.text) : null;
        if (value === null && r.kind !== 'same' && n + 1 < ways.length && again(r)) { ask(n + 1); } else { cb(r, value, at); }
      });
    }(0));
  }
  /*
   * Televizyonun saati bir saat, hatta bir gün şaşabiliyor; doğrusu cevapların Date başlığından öğrenilir ve saklanır.
   * Küçük farklar önbellekten gelen eski başlık da olabilir, dikkate alınmaz.
   */
  function sync(date) {
    var off = date - new Date().getTime();
    if (!date || Math.abs(off - ahead()) < OFF) { return; }
    skew = Math.abs(off) < OFF ? 0 : Math.round(off / 60000) * 60000;
    EKA.cache.set('skew', skew);
  }
  function ahead() {
    if (skew === null) { skew = EKA.cache ? Number(EKA.cache.get('skew')) || 0 : 0; }
    return skew;
  }
  /*
   * Ekrana yazılacak saat; ms televizyonun saatiyle bir an, verilmezse şimdi. Televizyonun saati şaşıyorsa Türkiye saati
   * (hep UTC+3) kaynakların saatinden kurulur.
   */
  function wall(ms) {
    if (ms === undefined) { ms = new Date().getTime(); }
    if (!ahead()) { return new Date(ms); }
    var t = new Date(ms + ahead() + 3 * 3600000);
    return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds());
  }
  function describe(r) {
    if (r.kind === 'ok') { return 'HTTP ' + r.status + ', ' + r.ms + ' ms, ' + r.text.length + ' karakter'; }
    if (r.kind === 'http') { return 'Sunucu cevap verdi ama hata döndü: HTTP ' + r.status; }
    if (r.kind === 'timeout') { return 'Cevap gelmedi (' + r.ms + ' ms): ağ, yönlendirme veya sunucu'; }
    if (r.kind === 'exception') { return 'İstek başlatılamadı: ' + r.error; }
    return 'Status 0, ' + r.ms + ' ms: bağlantı kurulamadı';
  }
  /* Ayarlar ekranı için kısası. 'ok' burada "geldi ama okunamadı" demektir. */
  function brief(r) {
    return { ok: 'cevap okunamadı', http: 'HTTP ' + r.status, timeout: 'cevap gelmedi' }[r.kind] || 'bağlantı kurulamadı';
  }
  /*
   * HTTPS başarısızlığını sınıflar. Aynı sunucunun HTTP hali çalışıyorsa DNS ve
   * yönlendirme sağlamdır; geriye TLS/sertifika veya CORS kalır.
   */
  function explain(http, https) {
    if (https.kind === 'ok') { return 'HTTPS çalışıyor'; }
    if (http.kind === 'ok' && (https.kind === 'zero' || https.kind === 'exception')) {
      return 'HTTP çalışıyor, HTTPS kurulamıyor: büyük olasılıkla TLS sürümü veya kök sertifika';
    }
    if (http.kind === 'ok' && https.kind === 'timeout') { return 'HTTP çalışıyor, HTTPS zaman aşımına uğruyor'; }
    if (https.kind === 'http') { return 'TLS kuruldu; sorun sunucunun cevabında (HTTP ' + https.status + ')'; }
    return 'HTTP de HTTPS de başarısız: internet bağlantısı veya DNS';
  }
  return {
    request: request, first: first, describe: describe, brief: brief, explain: explain, sync: sync, ahead: ahead, wall: wall, free: free,
    now: function () { return new Date().getTime() + ahead(); }
  };
}());
