/*
 * "Şimdi / sonra": program bilgisi yalnız televizyonun kendisinden gelir, dış servis yoktur.
 *   1) Açık kanal: SEF 'TV' eklentisi. Bilgi (EIT) kanal açıldıktan saniyeler sonra gelir; süreli yeniden denenir.
 *   2) Diğer kanallar ve 1 boşsa: televizyonun UPnP servisi, YALNIZ GetCurrentProgramInformationURL (salt okunur).
 * Kaynaklar ve doğrulanmamış kısımlar: docs/research/01-channel-window-api.md. Kayıt, kanal düzenleme ve ayar çağrısı yoktur, eklenmemelidir.
 *
 * Sonuç: { now: {title, start, end} | null, next: {title, start, end} | null, source: 'tv' | 'upnp' } ya da null.
 * start/end epoch milisaniyedir; televizyon güvenilir saat vermediyse null olur, tahmin edilmez.
 */
EKA.orsay.guide = (function () {
  var P = EKA.orsay.plugins;
  /* Kanal açıldıktan sonra deneme anları. Uyduda EIT p/f en geç 2 sn'de, 8 günlük akış 10 sn'de bir yinelenir (TS 101 211, 4.4.1). */
  var RETRY = [1200, 3000, 6000, 12000, 25000];
  var AGAIN = [0, 3000, 8000, 20000];                    // kanal uzun süredir açıksa
  var CONFIRM = 3000;                               // bundan önce okunan bilgi önceki kanaldan kalmış olabilir, bir kez daha okunur
  var KEEP = 300000;                                // bitiş saati bilinmeyen ya da boş çıkan sonucun ömrü
  var WINDOW = 6 * 3600;
  var EVENTS = { 201: true, 202: true, 204: true }; // EPG tamam, EIT değişti, program değişti
  var PORT = 7676;
  var CONTROL = '/smp_4_';
  var URN = 'urn:samsung.com:service:MainTVAgent2:1';
  var REST = [60000, 600000, 1800000];              // n. hatadan sonra bekleme; sonrasında kapanana kadar sorulmaz
  var MAX_TEXT = 3000000;
  var SLICE = 25;                                   // çözümleme tek seferde arayüzü en çok bu kadar meşgul eder
  var active = null;                                // { channel, since, value, until, stale }
  var job = null;
  var map = null;                                   // { at, list: { major: [kayıt] } }
  var waiting = null;
  var fails = 0;
  var retryAt = 0;
  var lastError = '';
  var sample = '';                                  // indirilen dosyanın başı; biçimi televizyonda ölçmek için
  var tested = {};

  function ms() { return new Date().getTime(); }
  function note(text) { lastError = text; EKA.log.add('Rehber: ' + text); }

  /* ---- Ortak model ---- */
  function decode(s) {
    var names = { lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&' };
    return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|lt|gt|quot|apos|amp);/gi, function (all, k) {
      if (k.charAt(0) !== '#') { return names[k.toLowerCase()]; }
      var n = /^#x/i.test(k) ? parseInt(k.substring(2), 16) : parseInt(k.substring(1), 10);
      return n > 31 && n < 65536 ? String.fromCharCode(n) : ' ';
    });
  }
  /* Okunamayan alan -1 döner; bu bir ad değildir. */
  function title(v) {
    if (v === null || v === undefined) { return null; }
    var s = String(v).replace(/[\x00-\x1f\x80-\x9f]+/g, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '');
    return s === '' || /^-\d+$/.test(s) ? null : s;
  }
  function span(name, start, end) {
    var ok = start !== null && end !== null && end > start && end - start <= 86400000;
    return { title: name, start: ok ? start : null, end: ok ? end : null };
  }
  /* Saati bilinen programlardan şimdiyi ve sıradakini seçer. */
  function pick(list, now) {
    var out = { now: null, next: null };
    for (var i = 0; i < list.length; i += 1) {
      var p = list[i];
      if (p && p.start !== null) {
        if (p.start <= now && now < p.end) { out.now = p; } else if (p.start > now && (!out.next || p.start < out.next.start)) { out.next = p; }
      }
    }
    return out;
  }
  /* Saklanan sonucu şimdiye uydurur: biten program düşer, sıradaki başladıysa öne geçer. */
  function roll(v) {
    if (!v) { return null; }
    var t = pick([v.now, v.next], ms());
    var now = v.now && v.now.start === null ? v.now : t.now;
    return now || t.next ? { now: now, next: t.next, source: v.source } : null;
  }

  /* ---- 1. yol: televizyon eklentisi ---- */
  function call(plugin, method, a, b) {
    if (b !== undefined) { return P.exec(plugin, method, a, b); }
    return a !== undefined ? P.exec(plugin, method, a) : P.exec(plugin, method);
  }
  /* Bir yolun ilk kullanımı bir bütün olarak kara kutuya yazılır; televizyonu bir kez donduran yol bir daha denenmez. */
  function guarded(id, run) {
    if (tested[id] || !EKA.journal) { return run(); }
    if (EKA.journal.hasCrashed(id)) { throw new Error(id + ' önceki açılışta dondu'); }
    var r = EKA.journal.guard(id, run);
    if (!r.ok) { throw new Error(r.error); }
    tested[id] = true;
    return r.value;
  }
  function positive(v) { var n = Number(v); return n > 0 ? n : null; }
  /*
   * Eklenti saatleri UTC epoch saniyedir (Time.GetEpochTime ile aynı taban). Televizyonun saati ile tarayıcının
   * saati çeyrek saatin katı kadar ayrıysa (saat dilimi hatası) fark düzeltilir.
   */
  function clock() {
    var r = EKA.util.attempt(function () { return positive(call('Time', 'GetEpochTime')); });
    var here = Math.floor(ms() / 1000);
    var tv = r.ok && r.value > 1000000000 ? r.value : here;
    return { tv: tv, shift: Math.round((here - tv) / 900) * 900 };
  }
  function fromPlugin(name, start, duration, shift) {
    var t = title(name);
    var s = positive(start);
    var d = positive(duration);
    if (!t) { return null; }
    return s && d ? span(t, (s + shift) * 1000, (s + shift + d) * 1000) : span(t, null, null);
  }
  function readPlugin() {
    var c = clock();
    var now = ms();
    var list = [];
    var cur = fromPlugin(call('TV', 'GetPresentProgram_Title'), call('TV', 'GetPresentProgram_StartTime'), call('TV', 'GetPresentProgram_Duration'), c.shift);
    /* Listenin ilk kaydı çoğu zaman şu anki programdır; seçim sıraya göre değil saate göre yapılır. */
    EKA.util.attempt(function () {
      if (Number(call('TV', 'GetProgramList', c.tv, WINDOW)) < 0) { return; }
      var n = Math.min(Number(call('TV', 'GetProgramList_Size')) || 0, 4);
      for (var i = 0; i < n; i += 1) {
        list.push(fromPlugin(call('TV', 'GetProgram_Title', i), call('TV', 'GetProgram_StartTime', i), call('TV', 'GetProgram_Duration', i), c.shift));
      }
    });
    var t = pick(list, now);
    if (!cur) { cur = t.now; } else if (cur.start !== null && (now < cur.start - 120000 || now > cur.end + 300000)) {
      cur = t.now && t.now.title === cur.title ? t.now : span(cur.title, null, null);
    }
    return cur || t.next ? { now: cur, next: t.next, source: 'tv' } : null;
  }

  function isActive(channel) {
    var r = EKA.util.attempt(function () { return EKA.orsay.channel.current(); });
    return r.ok && r.value.ok && EKA.channels.same(r.value.channel, channel) === true;
  }
  function plan(since) {
    var gone = ms() - since;
    var out = [];
    if (gone >= RETRY[2]) { return AGAIN.slice(0); }
    for (var i = 0; i < RETRY.length; i += 1) { if (RETRY[i] >= gone) { out.push(RETRY[i] - gone); } }
    return out;
  }
  function tell(j) {
    var subs = j.subs.slice(0);
    for (var i = 0; i < subs.length; i += 1) { EKA.util.attempt(function () { subs[i](j.value, j.done); }); }
  }
  function finish(j) {
    if (j.done) { return; }
    clearTimeout(j.timer);
    j.done = true;
    if (job === j) { job = null; }
    if (active && active.channel === j.channel) {
      active.value = j.value || roll(active.value);
      active.until = j.value && j.value.now && j.value.now.end ? j.value.now.end : ms() + KEEP;
    }
    tell(j);
  }
  function drop(j) { if (j.done) { return; } clearTimeout(j.timer); j.value = null; j.done = true; if (job === j) { job = null; } tell(j); }
  function begin(channel) {
    var base = ms();
    var j = { channel: channel, subs: [], value: null, timer: null, done: false, asked: false, times: plan(active.since), n: 0, last: 0 };
    active.stale = false;
    function schedule() { j.timer = setTimeout(attempt, Math.max(0, base + j.times[j.n] - ms())); }
    function attempt() {
      if (j.done) { return; }
      clearTimeout(j.timer);
      if (!isActive(channel)) { drop(j); return; }
      j.last = ms();
      j.n += 1;
      var r = EKA.util.attempt(function () { return guarded('rehber.oku', readPlugin); });
      if (!r.ok) { note(r.error); j.n = j.times.length; }
      var fresh = r.ok ? r.value : null;
      var sure = ms() - active.since >= CONFIRM;
      /* İlk okunan önceki kanaldan kalmış olabilir: sonraki okuma boşsa atılır. */
      if (fresh) { j.value = fresh; j.early = !sure; } else if (r.ok && sure && j.early) { j.value = null; j.early = false; }
      if (fresh && fresh.now && fresh.next && sure) { finish(j); return; }
      /* Sıradaki program gelmese de ad bekletilmez; ekranlar peek() ile okur. */
      if (fresh && sure) { active.value = fresh; active.until = fresh.now && fresh.now.end ? fresh.now.end : ms() + KEEP; }
      if (fresh) { tell(j); }
      if (!(j.value && j.value.now) && !j.asked && (j.n >= 3 || j.n >= j.times.length)) {
        j.asked = true;
        refresh(function () {
          var v = lookup(channel);
          j.asked = 'done';
          if (j.done) { return; }
          if (v && !(j.value && j.value.now)) { j.value = v; tell(j); }
          if (j.n >= j.times.length) { finish(j); }
        });
      }
      if (j.n < j.times.length) { schedule(); return; }
      /* UPnP cevabı bekleniyorsa işi o bitirir. */
      if (j.asked !== true) { finish(j); }
    }
    j.now = attempt;
    schedule();
    return j;
  }

  /* ---- 2. yol: televizyonun UPnP servisi ---- */
  function address() {
    var type = Number(call('Network', 'GetActiveType'));   // 1 kablolu, 0 kablosuz, -1 bağlı değil
    if (type !== 0 && type !== 1) { throw new Error('ağ bağlı değil'); }
    var ip = String(call('Network', 'GetIP', type));
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || /^(0|127)\./.test(ip)) { throw new Error('yerel adres okunamadı'); }
    return ip;
  }
  /*
   * Bu servis Content-Length'i bir fazla bildirebiliyor; tarayıcı gelmeyecek baytı bekler. Bu yüzden gelen metin
   * saklanır: ends eşleşince beklenmez, süre dolunca eldeki metin kullanılır.
   */
  function http(url, body, action, ends, cb) {
    var xhr = new XMLHttpRequest();
    var text = '';
    var done = false;
    var timer = null;
    function end(error) {
      if (done) { return; }
      done = true;
      clearTimeout(timer);
      xhr.onreadystatechange = null;
      EKA.util.attempt(function () { xhr.abort(); });
      EKA.net.free(xhr);
      cb(text ? '' : error, text);
    }
    var r = EKA.util.attempt(function () {
      xhr.open(body ? 'POST' : 'GET', url, true);
      if (body) {
        xhr.setRequestHeader('Content-Type', 'text/xml; charset="utf-8"');
        xhr.setRequestHeader('SOAPACTION', '"' + URN + '#' + action + '"');
      }
      xhr.onreadystatechange = function () {
        if (done || xhr.readyState < 3) { return; }
        EKA.util.attempt(function () { if (xhr.status === 200 && xhr.responseText) { text = xhr.responseText; } });
        if (text.length > MAX_TEXT) { text = ''; end('cevap çok büyük'); return; }
        if (xhr.readyState === 4) { end('HTTP ' + xhr.status); } else if (ends && ends.test(text)) { end(''); }
      };
      timer = setTimeout(function () { end('cevap gelmedi'); }, 8000);
      xhr.send(body || null);
    });
    if (!r.ok) { end(r.error); }
  }
  function field(text, name) {
    var m = new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>').exec(text);
    return m ? decode(m[1]).replace(/^\s+|\s+$/g, '') : null;
  }
  function envelope(action) {
    return '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
      '<s:Body><u:' + action + ' xmlns:u="' + URN + '"></u:' + action + '></s:Body></s:Envelope>';
  }
  /* Dosya yarım geldiyse (kök etiketi kapanmamışsa) bir kez daha istenir, kaydı çok olan kullanılır. */
  function fetchFile(url, first, cb) {
    http(url, null, null, null, function (err, data) {
      if (err && !first) { cb(err); return; }
      sample = data.substring(0, 400) || sample;
      parse(data, function (list, count, whole) {
        if (first && first.count >= count) { list = first.list; count = first.count; } else if (count && !whole && !first) {
          fetchFile(url, { list: list, count: count }, cb);
          return;
        }
        cb(count ? '' : 'program kaydı yok', list, count);
      });
    });
  }
  function download(cb) {
    var action = 'GetCurrentProgramInformationURL';
    var ip = EKA.util.attempt(function () { return guarded('rehber.adres', address); });
    if (!ip.ok) { cb(ip.error); return; }
    http('http://' + ip.value + ':' + PORT + CONTROL, envelope(action), action, /<\/[\w]+:Envelope>/, function (err, text) {
      var result = field(text, 'Result');
      var url = field(text, 'CurrentProgInfoURL');
      if (err || result !== 'OK') { cb(err || 'sonuç ' + result); return; }
      /* Yalnız televizyonun kendi adresine gidilir. */
      if (!url || url.indexOf('http://' + ip.value + ':') !== 0) { cb('beklenmeyen adres'); return; }
      fetchFile(url, null, cb);
    });
  }
  /* cb(hata). Aynı anda tek istek; sonuç KEEP boyunca saklanır, hata sayısı sınırlıdır. */
  function refresh(cb) {
    if (map && ms() - map.at < KEEP) { cb(''); return; }
    if (waiting) { waiting.push(cb); return; }
    if (fails > REST.length || ms() < retryAt) { cb(lastError || 'kapalı'); return; }
    waiting = [cb];
    download(function (err, list, count) {
      var subs = waiting;
      waiting = null;
      if (err) {
        retryAt = ms() + (REST[fails] || 0);
        fails += 1;
        note('UPnP: ' + err);
      } else {
        fails = 0;
        map = { at: ms(), list: list, count: count };
      }
      for (var i = 0; i < subs.length; i += 1) { subs[i](err); }
    });
  }
  function lookup(channel) {
    var list = map && ms() - map.at < 2 * KEEP && channel && channel.major !== null ? map.list['c' + channel.major] : null;
    var hit = null;
    for (var i = 0; list && i < list.length; i += 1) {
      var e = list[i];
      /* Aynı numara iki yayın türünde olabilir; servis numarası biliniyorsa tutmalıdır, belirsizlikte bilgi verilmez. */
      if (e.program === null || channel.program === null || Number(e.program) === Number(channel.program)) {
        if (hit) { return null; }
        hit = e;
      }
    }
    if (!hit) { return null; }
    var t = pick(hit.programs, ms());
    var only = hit.programs.length === 1 && hit.programs[0].start === null ? hit.programs[0] : null;
    return t.now || only || t.next ? { now: t.now || only, next: t.next, source: 'upnp' } : null;
  }

  /* ---- Program dosyası: UTF-8 XML ---- */
  /*
   * Bilinen: her kanal için bir MajorCh ve bir Title (UE H6400'de çalışan koddan). Saat alanlarının adı ve biçimi
   * belgesiz; bu yüzden birkaç ad ve biçim tanınır, tanınmayan saat null kalır.
   */
  function when(text, now) {
    var s = String(text).replace(/^\s+|\s+$/g, '');
    var m;
    if (/^\d{13}$/.test(s)) { return Number(s); }
    if (/^[12]\d{9}$/.test(s)) { return Number(s) * 1000; }
    m = /^(\d{4})[\-\/.]?(\d\d)[\-\/.]?(\d\d)[T \/]?(\d\d)[:\/]?(\d\d)(?:[:\/]?(\d\d))?(?:\.\d+)?\s*(Z|[+\-]\d\d:?\d\d)?$/.exec(s);
    if (m) {
      var p = [Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0)];
      if (!m[7]) { return new Date(p[0], p[1], p[2], p[3], p[4], p[5]).getTime(); }
      var z = m[7] === 'Z' ? 0 : (m[7].charAt(0) === '-' ? -1 : 1) * (Number(m[7].substr(1, 2)) * 60 + Number(m[7].slice(-2)));
      return Date.UTC(p[0], p[1], p[2], p[3], p[4], p[5]) - z * 60000;
    }
    m = /^(\d\d?):(\d\d)(?::(\d\d))?\s*(AM|PM)?$/i.exec(s);
    if (!m || Number(m[1]) > 23) { return null; }
    var h = m[4] ? Number(m[1]) % 12 + (/p/i.test(m[4]) ? 12 : 0) : Number(m[1]);
    var d = new Date(now);
    var t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, Number(m[2]), Number(m[3] || 0)).getTime();
    return t - now > 43200000 ? t - 86400000 : (now - t > 43200000 ? t + 86400000 : t);
  }
  function lasts(text) {
    var m = /^\s*(\d\d?):(\d\d)(?::(\d\d))?\s*$/.exec(text);
    var n = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0) : Number(text);
    return n >= 60 && n <= 86400 ? n * 1000 : null;
  }
  /* node altındaki ilk eşleşen yaprağın metni. */
  function leaf(node, re) {
    if (!node.kids.length) { return re.test(node.name) && node.text ? decode(node.text) : null; }
    for (var i = 0; i < node.kids.length; i += 1) {
      var v = leaf(node.kids[i], re);
      if (v !== null) { return v; }
    }
    return null;
  }
  function programOf(node, name, now) {
    var a = leaf(node, /^(prog(ram)?)?start(time)?$/);
    var b = leaf(node, /^(prog(ram)?)?end(time)?$/);
    var c = leaf(node, /^(prog(ram)?)?duration$/);
    var from = a === null ? null : when(a, now);
    var to = b === null ? null : when(b, now);
    if (from !== null && to !== null && to < from && a.length <= 11) { to += 86400000; }
    if (from !== null && to === null && c !== null && lasts(c)) { to = from + lasts(c); }
    var p = span(name, from, to);
    /* Saat verilmiş ama anlaşılamamış ya da eskiyse programın şimdi yayında olduğu söylenemez. */
    if (a !== null && p.start === null && (from === null || from > now || now - from > WINDOW * 1000)) { return null; }
    return p;
  }
  function records(majors, titles, now) {
    var out = {};
    var count = 0;
    var flat = majors.length === titles.length;
    function add(major, scope, programs) {
      var key = 'c' + Number(decode(major.text));
      if (!programs.length || key === 'cNaN') { return; }
      if (!out[key]) { out[key] = []; }
      out[key].push({ program: scope ? leaf(scope, /^prog(ram)?num(ber)?$/) : null, programs: programs });
      count += 1;
    }
    /* Kanalın kutusu: içinde yalnız bir MajorCh bulunan en geniş düğüm. */
    for (var i = 0; i < majors.length; i += 1) {
      var box = majors[i];
      while (box.up && box.up.majors === 1) { box = box.up; }
      box.found = [];
      majors[i].box = box;
    }
    for (i = 0; i < titles.length; i += 1) {
      var part = titles[i];
      var name = title(decode(part.text));
      while (!part.found && part.up && part.up.titles === 1) { part = part.up; }
      var home = part;
      while (home && !home.found) { home = home.up; }
      var p = home && name ? programOf(part, name, now) : null;
      if (p) { home.found.push(p); }
    }
    for (i = 0; i < majors.length; i += 1) {
      if (majors[i].box.titles) { add(majors[i], majors[i].box, majors[i].box.found); } else if (flat && title(decode(titles[i].text))) {
        add(majors[i], null, [span(title(decode(titles[i].text)), null, null)]);
      }
    }
    return { list: out, count: count };
  }
  /* cb({ 'c' + major: [{ program, programs }] }, kayıt sayısı, dosya tam mı). Parça parça çalışır. */
  function parse(text, cb) {
    var re = /<(\/?)(?:[\w\-]+:)?([A-Za-z_][\w.\-]*)(?:\s[^>]*?)?(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>/g;
    var root = { name: '', kids: [], up: null, text: '', majors: 0, titles: 0 };
    var at = root;
    var pos = 0;
    var majors = [];
    var titles = [];
    function count(node, key) { for (var n = node; n; n = n.up) { n[key] += 1; } }
    function open(name) {
      var n = { name: name, kids: [], up: at, text: '', majors: 0, titles: 0 };
      at.kids.push(n);
      if (name === 'majorch') { majors.push(n); count(n, 'majors'); }
      if (/^(prog(ram)?)?title$/.test(name)) { titles.push(n); count(n, 'titles'); }
      return n;
    }
    function close(name) {
      var n = at;
      while (n && n.name !== name) { n = n.up; }
      if (n && n.up) { at = n.up; }
    }
    function slice() {
      var began = ms();
      var m;
      do {
        m = re.exec(text);
        if (!m) { break; }
        if (!at.kids.length && at.text.length < 500) { at.text += text.substring(pos, m.index); }
        pos = re.lastIndex;
        if (m[4] !== undefined && m[2] === undefined) {
          at.text += m[4].replace(/&/g, '&amp;');
        } else if (m[1]) { close(m[2].toLowerCase()); } else {
          var n = open(m[2].toLowerCase());
          if (!m[3]) { at = n; }
        }
      } while (ms() - began < SLICE);
      if (m) { setTimeout(slice, 5); return; }
      var r = records(majors, titles, ms());
      cb(r.list, r.count, at === root);
    }
    setTimeout(slice, 0);
  }

  /* ---- Dışarıya açık yüz ---- */
  /* Kanal gerçekten değişince çağrılır; deneme anları buradan sayılır. */
  function tuned(channel) {
    if (active && EKA.channels.same(active.channel, channel) === true) { return; }
    if (job) { drop(job); }
    active = { channel: channel, since: ms(), value: null, until: 0, stale: false };
  }
  /* Beklemeden bilinen bilgi; yoksa null. Liste çizerken bu kullanılır. */
  function peek(channel) {
    if (active && active.value && EKA.channels.same(active.channel, channel) === true) {
      var v = ms() < active.until || (active.value.next && active.value.now && active.value.now.end) ? roll(active.value) : null;
      if (v) { return v; }
    }
    return lookup(channel);
  }
  /*
   * cb(bilgi | null, bitti) bilgi geldikçe çağrılır, son çağrıda bitti = true. Dönen işlev aboneliği bırakır.
   * Bir kanal için en çok RETRY kadar deneme yapılır; sonuç boşsa KEEP dolmadan yeniden denenmez.
   */
  function watch(channel, cb) {
    var off = false;
    function send(v, done) { if (!off) { off = done; cb(v, done); } }
    function other() { refresh(function () { send(lookup(channel), true); }); }
    setTimeout(function () {
      if (off) { return; }
      if (!isActive(channel)) { other(); return; }
      if (!active || EKA.channels.same(active.channel, channel) !== true) {
        tuned(channel);
        active.since = 0;
      }
      if (!job && !active.stale && ms() < active.until) { send(peek(channel), true); return; }
      if (!job) { job = begin(active.channel); }
      if (job.value) { send(job.value, false); }
      if (!off) { job.subs.push(send); }
    }, 0);
    return function () { off = true; };
  }
  /* Tek cevap: ilk bilgi ya da null. */
  function get(channel, cb) {
    var sent = false;
    var release = watch(channel, function (v, done) {
      if (sent || (!done && !(v && v.now))) { return; }
      sent = true;
      release();
      cb(v);
    });
    return release;
  }
  /* Televizyon olayı. 201/202/204 gelince beklemeden bir kez daha okunur. true: açık kanalın bilgisi yenilenmeli. */
  function event(id) {
    if (!EVENTS[id]) { return false; }
    if (job) {
      if (ms() - job.last > 1000 && ms() - active.since > 1000) { setTimeout(job.now, 0); }
      return false;
    }
    if (active) { active.stale = true; }
    return Boolean(active);
  }
  function stop() { if (job) { drop(job); } active = null; }

  return {
    tuned: tuned, watch: watch, get: get, peek: peek, event: event, refresh: refresh, stop: stop, parse: parse,
    /* Tanı için: hangi yol ne dedi. */
    state: function () { return { running: Boolean(job), upnp: map ? map.count : 0, fails: fails, closed: fails > REST.length, error: lastError, sample: sample }; }
  };
}());
