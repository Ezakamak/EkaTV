/*
 * RSS 2.0 okuyucu. DOMParser kullanmaz; yarım kalmış (Range ile kesilmiş) belgeyi de okur, tamamlanmamış son haberi
 * atar. Çıktı düz metindir: ekrana textContent ile yazılmalı, innerHTML ile değil.
 */
EKA.feed = (function () {
  var HOUR = 3600000;
  var DAY = 24 * HOUR;
  var OLDEST = 36 * HOUR;
  var LONG = 4000;
  var MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';
  var ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '', zwj: '',
    lrm: '', rlm: '', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”',
    bdquo: '„', laquo: '«', raquo: '»', bull: '•', middot: '·', euro: '€', pound: '£', deg: '°', copy: '©', reg: '®',
    trade: '™', times: '×', frac12: '½', ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', auml: 'ä',
    Auml: 'Ä', szlig: 'ß', scedil: 'ş', Scedil: 'Ş', gbreve: 'ğ', Gbreve: 'Ğ', imath: 'ı', inodot: 'ı', Idot: 'İ',
    acirc: 'â', Acirc: 'Â', icirc: 'î', Icirc: 'Î', ucirc: 'û', Ucirc: 'Û', eacute: 'é', Eacute: 'É', egrave: 'è',
    agrave: 'à', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', atilde: 'ã', otilde: 'õ', aring: 'å', oslash: 'ø'
  };

  function codePoint(n) {
    if (!(n > 0) || n > 0x10FFFF || (n >= 0xD800 && n <= 0xDFFF)) { return ''; }
    if (n > 0xFFFF) {
      n -= 0x10000;
      return String.fromCharCode(0xD800 + (n >> 10), 0xDC00 + (n & 0x3FF));
    }
    return String.fromCharCode(n);
  }
  function decode(s) {
    return s.replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z][a-zA-Z0-9]{1,11});/g, function (all, name) {
      if (name.charAt(0) === '#') {
        var hex = name.charAt(1) === 'x' || name.charAt(1) === 'X';
        return codePoint(parseInt(name.substring(hex ? 2 : 1), hex ? 16 : 10));
      }
      return ENTITIES.hasOwnProperty(name) ? ENTITIES[name] : all;
    });
  }
  function strip(s) {
    return s.replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<\/?(p|br|div|li|ul|ol|h[1-6]|tr|td|img|figure|figcaption|blockquote)\b[^>]*>/gi, ' ')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '');
  }
  function squash(s) {
    return s.replace(/[\u0000-\u001f\u007f-\u00a0\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, ' ')
      .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffd]/g, '')
      .replace(/ {2,}/g, ' ').replace(/^ | $/g, '');
  }
  /* Kaçışlar iki, bazen üç kat olabiliyor: değişmeyene kadar, en çok üç kez çöz; her seferinde etiketleri at. */
  function clean(s) {
    /* Bazı kaynaklar özet yerine bütün haberi koyuyor; başı yeter, uzun metinde düzenli ifadeler ağırlaşır. */
    if (s.length > LONG) { s = s.substring(0, LONG).replace(/<[^<>]*$/, ''); }
    s = strip(s);
    for (var i = 0; i < 3; i += 1) {
      var next = strip(decode(s));
      if (next === s) { break; }
      s = next;
    }
    return squash(s);
  }

  /* CDATA bölümlerini belgeden çıkarır; içindeki "</item>" veya "<title>" taramayı bozamaz. */
  function mask(xml) {
    var parts = [];
    var out = '';
    var at = 0;
    var from;
    while ((from = xml.indexOf('<![CDATA[', at)) >= 0) {
      var to = xml.indexOf(']]>', from);
      out += xml.substring(at, from);
      if (to < 0) { return { xml: out, parts: parts }; }
      out += '\u0001' + parts.length + '\u0002';
      parts.push(xml.substring(from + 9, to));
      at = to + 3;
    }
    return { xml: out + xml.substring(at), parts: parts };
  }
  function nextTag(s, name, at) {
    var open = '<' + name;
    while ((at = s.indexOf(open, at)) >= 0) {
      if (/[>\/\s]/.test(s.charAt(at + open.length))) { return at; }
      at += open.length;
    }
    return -1;
  }
  /* İlk <name> öğesinin metni: CDATA geri konur, düz XML metninin kaçışı bir kez çözülür. Yoksa ''. */
  function value(item, name, parts) {
    var from = nextTag(item, name, 0);
    var end = from < 0 ? -1 : item.indexOf('>', from);
    var close = end < 0 || item.charAt(end - 1) === '/' ? -1 : item.indexOf('</' + name, end);
    if (close < 0) { return ''; }
    var bits = item.substring(end + 1, close).split(/(\u0001\d+\u0002)/);
    var out = '';
    for (var i = 0; i < bits.length; i += 1) {
      var m = /^\u0001(\d+)\u0002$/.exec(bits[i]);
      out += m ? parts[+m[1]] || '' : decode(bits[i]);
    }
    return out;
  }

  /* "Sun, 27 Dec 2026 15:00:00 +0300" -> ms. Okunamayan tarih ya da bilinmeyen saat dilimi 0: tahmin edilmez. */
  function time(s) {
    var m = /(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))? (?:([+-])(\d{2}):?(\d{2})|GMT|UTC?|Z)/.exec(squash(s));
    var month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
    if (month < 0 || month % 3) { return 0; }
    var zone = m[7] ? (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) : 0;
    return Date.UTC(+m[3], month / 3, +m[1], +m[4], +m[5] - zone, +(m[6] || 0));
  }
  function url(s) {
    s = squash(s);
    return /^https?:\/\/[^\s"'<>\\]+$/i.test(s) ? s : '';
  }

  /* Sınırı aşan metni cümle sonunda, olmuyorsa kelime sonunda "…" ile keser. */
  function cut(s, max) {
    if (!max || s.length <= max) { return s; }
    var re = /([^\s.!?…]+)[.!?…]+["'”’»)]*(?= ["'“‘«(]?[A-ZÇĞİÖŞÜÂÎÛ0-9])/g;
    var best = 0;
    var m;
    while ((m = re.exec(s)) && m.index + m[0].length <= max) {
      /* "27. madde", "Prof. Dr.", "A. Gül" cümle sonu değildir */
      if (m[1].length >= 3 && !/\d$/.test(m[1]) && !/^(prof|doç|doc|yrd|bkz|vb|vs|örn|mah|cad|sok|apt|şti|ltd|tel|yük|müh|gen|alb)$/i.test(m[1])) {
        best = m.index + m[0].length;
      }
    }
    if (best >= max * 0.45) { return s.substring(0, best); }
    var end = s.lastIndexOf(' ', max - 1);
    if (end < max * 0.6) { end = max - 1; }
    return s.substring(0, end).replace(/[\s,;:.\-–—(“"'‘]+$/, '') + '…';
  }

  function key(title) { return EKA.text.fold(title).replace(/[^a-z0-9]+/g, '') || title; }
  function unique(list) {
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var t = 't' + key(list[i].title);
      var l = list[i].link ? 'l' + list[i].link.replace(/[?#].*$/, '') : t;
      if (!seen[t] && !seen[l]) { out.push(list[i]); }
      seen[t] = seen[l] = true;
    }
    return out;
  }

  /*
   * opts: source   ekranda yazacak kaynak adı
   *       now      ms, doğru saat (EKA.net.now)
   *       summary  özet uzunluğu; verilmezse kesilmez
   *       shift    ms, saatini yanlış yayımlayan kaynak için
   *       skip     başlığı eşleşen haberi at (RegExp; küçük harfe ve Türkçesiz harflere çevrilmiş başlıkta aranır)
   *       site     bağlantısı buna uymayan haberin karekodu olmaz (RegExp)
   */
  function parse(xml, opts) {
    var doc = mask(xml);
    var text = doc.xml;
    var at = nextTag(text, 'item', 0);
    var out = [];
    while (at >= 0) {
      var end = text.indexOf('</item>', at);
      if (end < 0) { break; }
      var item = text.substring(at, end);
      at = nextTag(text, 'item', end);
      var title = clean(value(item, 'title', doc.parts));
      var when = time(value(item, 'pubDate', doc.parts));
      if (when) { when += opts.shift || 0; }
      /* Tarihsiz, eski veya bir saatten fazla ileri tarihli haber "bugünün haberi" diye gösterilmez. */
      if (!title || (opts.skip && opts.skip.test(EKA.text.fold(title))) || when < opts.now - OLDEST || when > opts.now + HOUR) { continue; }
      var summary = clean(value(item, 'description', doc.parts));
      var link = url(value(item, 'link', doc.parts)) || url(value(item, 'guid', doc.parts));
      out.push({
        title: title, summary: key(summary) === key(title) ? '' : cut(summary, opts.summary),
        link: opts.site && !opts.site.test(link) ? '' : link, time: when, source: opts.source
      });
    }
    return unique(out.sort(function (a, b) { return b.time - a.time; }));
  }
  /* Kaynakları sırayla karıştırır: çok yazan kaynak listeyi doldurmaz. */
  function merge(lists, limit) {
    var out = [];
    var more = true;
    for (var i = 0; more; i += 1) {
      more = false;
      for (var j = 0; j < lists.length; j += 1) {
        if (i < lists[j].length) { out.push(lists[j][i]); more = true; }
      }
    }
    return unique(out).slice(0, limit);
  }
  /* Türkiye takvimine göre kaçıncı gün */
  function dayNo(ms) { return Math.floor((ms + 3 * HOUR) / DAY); }
  function ago(then, now) {
    var min = Math.floor((now - then) / 60000);
    if (min < 5) { return 'az önce'; }
    if (min < 60) { return min + ' dk önce'; }
    if (min < 1440) { return Math.floor(min / 60) + ' saat önce'; }
    min = dayNo(now) - dayNo(then);
    return min < 2 ? 'dün' : min + ' gün önce';
  }
  return { parse: parse, merge: merge, ago: ago, clean: clean, cut: cut, time: time };
}());
