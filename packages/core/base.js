/* EkaTV çekirdeği. ES5; platforma özgü hiçbir şey içermez. */
var EKA = window.EKA || {};
window.EKA = EKA;

EKA.util = {
  /* Çağrıyı çalıştırır; istisna uygulamayı asla düşürmez. */
  attempt: function (fn, ctx) {
    try {
      return { ok: true, value: fn.call(ctx) };
    } catch (e) {
      return { ok: false, error: EKA.util.errorText(e) };
    }
  },
  errorText: function (e) {
    if (e === null || e === undefined) { return 'bilinmeyen hata'; }
    if (typeof e === 'string') { return e; }
    var text = (e.name ? e.name + ': ' : '') + (e.message || '');
    if (e.code !== undefined) { text += ' (kod ' + e.code + ')'; }
    return text || String(e);
  },
  pad: function (n, len) {
    var s = String(n);
    while (s.length < (len || 2)) { s = '0' + s; }
    return s;
  },
  clock: function (d) {
    return EKA.util.pad(d.getHours()) + ':' + EKA.util.pad(d.getMinutes());
  },
  /* Ham API değerini kısa ve güvenli metne çevirir (döngüsel nesneler dahil). */
  show: function (v, max) {
    var s;
    if (v === undefined) { return 'undefined'; }
    if (v === null) { return 'null'; }
    if (typeof v === 'function') { return 'function'; }
    if (typeof v === 'object') {
      s = [];
      var r = EKA.util.attempt(function () {
        for (var k in v) {
          if (typeof v[k] !== 'function') { s.push(k + '=' + (typeof v[k] === 'object' ? '{}' : v[k])); }
        }
      });
      s = r.ok ? '{' + s.join(' ') + '}' : '[nesne okunamadı]';
    } else {
      s = String(v);
    }
    max = max || 200;
    return s.length > max ? s.substring(0, max - 1) + '…' : s;
  }
};

/* Sınırlı günlük: bellekte en çok 200 satır. */
EKA.log = (function () {
  var lines = [];
  return {
    add: function (text) {
      var d = new Date();
      lines.push(EKA.util.clock(d) + ':' + EKA.util.pad(d.getSeconds()) + ' ' + text);
      if (lines.length > 200) { lines.shift(); }
    },
    lines: function () { return lines.slice(0); }
  };
}());

/*
 * Sıralı adım çalıştırıcı. Adım: function (done). done çağrılmazsa süre dolunca
 * akış devam eder; geç gelen cevap yok sayılır.
 */
EKA.runSteps = function (steps, onEnd) {
  var i = 0;
  var cancelled = false;
  var timer = null;
  function next() {
    if (cancelled) { return; }
    if (i >= steps.length) { if (onEnd) { onEnd(); } return; }
    var step = steps[i];
    var finished = false;
    i += 1;
    function done() {
      if (finished) { return; }
      finished = true;
      clearTimeout(timer);
      timer = setTimeout(next, 0);
    }
    timer = setTimeout(function () {
      if (finished) { return; }
      EKA.log.add('Süre doldu: ' + (step.name || 'adım'));
      if (step.onTimeout) { step.onTimeout(); }
      done();
    }, step.timeout || 10000);
    var r = EKA.util.attempt(function () { step.run(done); });
    if (!r.ok) {
      EKA.log.add('Hata: ' + (step.name || 'adım') + ' ' + r.error);
      if (step.onError) { step.onError(r.error); }
      done();
    }
  }
  timer = setTimeout(next, 0);
  return { cancel: function () { cancelled = true; clearTimeout(timer); } };
};
