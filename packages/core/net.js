/* Ağ denemeleri. "Status 0" tek başına hiçbir şey söylemez; kontrol istekleriyle birlikte yorumlanır. */
EKA.net = (function () {
  function request(opts, cb) {
    var xhr = new XMLHttpRequest();
    var start = new Date().getTime();
    var done = false;
    var timer;
    function finish(kind, extra) {
      if (done) { return; }
      done = true;
      clearTimeout(timer);
      xhr.onreadystatechange = null;
      var status = 0;
      var text = '';
      EKA.util.attempt(function () { status = xhr.status; text = xhr.responseText || ''; });
      cb({ kind: kind, status: status, text: text, ms: new Date().getTime() - start, error: extra || '' });
    }
    timer = setTimeout(function () {
      finish('timeout');
      EKA.util.attempt(function () { xhr.abort(); });
    }, opts.timeout || 8000);
    var r = EKA.util.attempt(function () {
      xhr.open(opts.method || 'GET', opts.url, true);
      if (opts.type) { xhr.setRequestHeader('Content-Type', opts.type); }
      xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) { finish(xhr.status >= 200 && xhr.status < 400 ? 'ok' : (xhr.status ? 'http' : 'zero')); }
      };
      xhr.send(opts.body || null);
    });
    if (!r.ok) { finish('exception', r.error); }
    return { abort: function () { finish('abort'); EKA.util.attempt(function () { xhr.abort(); }); } };
  }
  function describe(r) {
    if (r.kind === 'ok') { return 'HTTP ' + r.status + ', ' + r.ms + ' ms, ' + r.text.length + ' karakter'; }
    if (r.kind === 'http') { return 'Sunucu cevap verdi ama hata döndü: HTTP ' + r.status; }
    if (r.kind === 'timeout') { return 'Cevap gelmedi (' + r.ms + ' ms): ağ, yönlendirme veya sunucu'; }
    if (r.kind === 'exception') { return 'İstek başlatılamadı: ' + r.error; }
    return 'Status 0, ' + r.ms + ' ms: bağlantı kurulamadı';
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
  return { request: request, describe: describe, explain: explain };
}());
