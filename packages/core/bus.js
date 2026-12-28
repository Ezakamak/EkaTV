/*
 * EGO (Ankara) otobüs servisinin adresleri ve cevapları. Servis belgesizdir, anahtar istemez.
 * Canlı araç ile tarifedeki kalkış ayrı tutulur; okunamayan cevap null'dur.
 */
EKA.bus = (function () {
  var HOST = 'https://egocptsrvand.ego.gov.tr/';
  var PASSED = 999999;

  function url(path, args) { return HOST + path + '?' + args; }
  function text(v) { return v === null || v === undefined || typeof v === 'object' ? '' : String(v).replace(/^\s+|\s+$/g, ''); }
  function number(v) { var t = text(v).replace(',', '.'); return t === '' || isNaN(Number(t)) ? null : Number(t); }
  /* "BATIKENT METRO-ÇEŞME" -> "Batıkent Metro-Çeşme". Motorun küçültmesi İ/I harflerinde güvenilmez. */
  function title(name) {
    var out = '';
    var start = true;
    name = text(name);
    for (var i = 0; i < name.length; i += 1) {
      var c = name.charAt(i);
      out += start ? c : (c === 'I' ? 'ı' : (c === 'İ' ? 'i' : c.toLowerCase()));
      start = /[\s\-\/(.,]/.test(c);
    }
    return out;
  }
  function table(body, key) {
    var d = EKA.util.attempt(function () { return JSON.parse(body); }).value;
    var t = d && d[key || 'table'];
    return t && typeof t === 'object' && t.length !== undefined && !(t.length === 0 && text(d.status).toUpperCase() === 'FALSE') ? t : null;
  }

  /* { buses: [{ id, at, stops }], planned: '23:05', name } ya da null. at: durağa varış anı; now: cevabın geldiği an. Yakından uzağa. */
  function board(body, now) {
    var t = table(body);
    if (!t) { return null; }
    var out = { buses: [], planned: '', name: '' };
    for (var i = 0; i < t.length; i += 1) {
      var r = t[i] || {};
      var id = text(r.plaka_no) || (text(r.arac_no) === '-' ? '' : text(r.arac_no));
      var s = number(r.saniye);
      var own = number(r.durak_sira_no);
      var mine = number(r.secili_durak_sira_no);
      var away = own !== null && mine !== null ? mine - own : null;
      out.name = out.name || title(r.hat_ad);
      if (!id) {
        var m = /(\d{1,2}):(\d{2})/.exec(text(r.sure));
        if (m && !out.planned) { out.planned = EKA.util.pad(m[1]) + ':' + m[2]; }
      } else if (s !== null && s >= 0 && s < 6 * 3600 && s !== PASSED && text(r.durum) !== 'gecti' && !(away !== null && away < 0)) {
        out.buses.push({ id: id, at: now + s * 1000, stops: away });
      }
    }
    out.buses.sort(function (a, b) { return a.at - b.at; });
    return out;
  }
  /* Durak adı; durak yoksa ''. */
  function stopName(body) { var t = table(body); return t ? (t.length ? title(t[0].ad) : '') : null; }
  /* Duraktan geçen otobüs hatları: [{ code, name }] */
  function lines(body) {
    var t = table(body);
    var out = [];
    for (var i = 0; t && i < t.length; i += 1) { if (text(t[i].kod) && !/METRO|ANKARAY|BANL/.test(text(t[i].tur))) { out.push({ code: text(t[i].kod), name: title(t[i].ad) }); } }
    return t ? out : null;
  }

  return {
    /* Hattaki araçlar, varışları bu durağa göre. */
    lineUrl: function (line, stop) { return url('mblSrv14/service.asp', 'FNC=Otobus&VER=3.1.0&LAN=tr&HAT=' + encodeURIComponent(line) + '&DURAK=' + stop); },
    stopUrl: function (stop) { return url('hibrit/action.asp', 'FNC=Durak&KOD=' + stop); },
    linesUrl: function (stop) { return url('hibrit/action.asp', 'FNC=DuraktanGecenHatlar&KOD=' + stop); },
    board: board, stopName: stopName, lines: lines, title: title,
    /* Yakın araç varken sık, yokken seyrek; hata olunca giderek seyrek (ms). */
    pace: function (at, now, fails) {
      if (fails) { return Math.min(300, 20 * Math.pow(2, Math.min(fails, 5) - 1)) * 1000; }
      var min = at ? (at - now) / 60000 : 99;
      return (at ? (min < 6 ? 20 : (min < 16 ? 30 : 60)) : 90) * 1000;
    }
  };
}());
