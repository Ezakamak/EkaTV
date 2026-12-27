/*
 * Uydu kanalları: YALNIZCA okuma ve kanal değiştirme. Tarama, silme, düzenleme,
 * frekans/LNB/DiSEqC ayarı yapan hiçbir çağrı bu dosyada yoktur ve olmamalıdır.
 */
EKA.orsay.channel = (function () {
  var P = EKA.orsay.plugins;
  var FIELDS = [
    ['major', 'GetChannel_Major'], ['minor', 'GetChannel_Minor'], ['channelName', 'GetChannel_Name'],
    ['channelType', 'GetChannel_Type'], ['ptc', 'GetChannel_PTC'], ['programNumber', 'GetChannel_ProgramNumber'],
    ['transportStreamID', 'GetChannel_TransportStreamID'], ['originalNetworkID', 'GetChannel_OriginNetID'],
    ['serviceName', 'GetChannel_ServiceName']
  ];
  var CURRENT = [
    ['major', 'GetCurrentChannel_Major'], ['minor', 'GetCurrentChannel_Minor'], ['channelName', 'GetCurrentChannel_Name'],
    ['channelType', 'GetCurrentChannel_Type'], ['ptc', 'GetCurrentChannel_PTC'], ['programNumber', 'GetCurrentChannel_ProgramNumber'],
    ['transportStreamID', 'GetCurrentChannel_TransportStreamID'], ['originalNetworkID', 'GetCurrentChannel_OriginNetID'],
    ['serviceName', 'GetCurrentChannel_ServiceName']
  ];
  var TYPES = { 1: 'TV', 2: 'ATV', 3: 'DTV', 4: 'CATV', 5: 'CDTV', 6: 'PATV', 7: 'PDTV', 8: 'SDTV', 9: 'FREESAT' };
  var MAX_MODE = 15;          // uydu değeri belgesiz; bkz. araştırma 2.4
  var MAX_CHANNELS = 5000;
  var DEADLINE = 70000;
  var BUDGET_MS = 60;         // tek seferde arayüzü en çok bu kadar meşgul et

  function sefCurrent() {
    var raw = {};
    var any = false;
    for (var i = 0; i < CURRENT.length; i += 1) {
      raw[CURRENT[i][0]] = read(CURRENT[i][1]);
      if (i !== 1 && i < 3 && raw[CURRENT[i][0]] !== null) { any = true; }
    }
    if (!any) { throw new Error('SEF aktif kanalı bildirmedi'); }
    return raw;
  }
  function read(method, index) {
    var r = EKA.util.attempt(function () {
      return index === undefined ? P.exec('Window', method) : P.exec('Window', method, index);
    });
    return r.ok && r.value !== undefined && r.value !== null && r.value !== '' && !(Number(r.value) < 0) ? r.value : null;
  }
  function webCurrent() {
    var c = P.webapi('tv.channel').getCurrentChannel(0);
    var n = c ? EKA.channels.normalize(c) : null;
    if (!n || (n.major === null && n.name === null)) { throw new Error('boş veya -1 döndü'); }
    return c;
  }
  /* { ok, channel, via, error } — iki yol da denenir, hangisinin cevap verdiği söylenir. */
  function current() {
    var a = EKA.util.attempt(webCurrent);
    if (a.ok) { return { ok: true, channel: EKA.channels.normalize(a.value), via: 'webapis' }; }
    var b = EKA.util.attempt(sefCurrent);
    if (b.ok) { return { ok: true, channel: EKA.channels.normalize(b.value), via: 'SEF' }; }
    return { ok: false, channel: null, via: null, error: a.error + ' | ' + b.error };
  }
  function currentType() {
    var t = read('GetCurrentChannel_Type');
    return t === null ? null : t + (TYPES[t] ? ' ' + TYPES[t] : '');
  }

  /* Kanal haritasında hangi TV modunda kaç kayıt var? */
  function probe(mode) {
    var found = P.exec('Window', 'FindChannel', 0, mode);
    /* Hata dönüşünden sonra önceki modun listesi yerinde kalabilir; onu sayma. */
    var size = Number(found) < 0 ? 0 : parseInt(P.exec('Window', 'GetChannel_Size'), 10);
    return { mode: mode, found: found, size: size > 0 ? Math.min(size, MAX_CHANNELS) : 0,
      first: size > 0 ? read('GetChannel_Name', 0) : null, type: size > 0 ? read('GetChannel_Type', 0) : null };
  }

  /* SEF listesini parça parça okur. cb(err, rawList, ms) */
  function loadSef(mode, progress, stopped, cb) {
    var list = [];
    var start = new Date().getTime();
    var info = EKA.util.attempt(function () { return probe(mode); });
    if (!info.ok) { cb(info.error, []); return; }
    var size = info.value.size;
    function chunk() {
      var t = new Date().getTime();
      while (list.length < size && new Date().getTime() - t < BUDGET_MS) {
        var raw = {};
        for (var f = 0; f < FIELDS.length; f += 1) { raw[FIELDS[f][0]] = read(FIELDS[f][1], list.length); }
        list.push(raw);
      }
      if (progress) { progress(list.length, size); }
      if (list.length < size && !stopped()) { setTimeout(chunk, 10); return; }
      cb(null, list, new Date().getTime() - start);
    }
    chunk();
  }

  /* webapis listesi. 5. argüman verilmezse bazı sürümlerde liste boş gelir. */
  function loadWeb(mode, cb) {
    var done = false;
    var start = new Date().getTime();
    function finish(err, list) {
      if (done) { return; }
      done = true;
      clearTimeout(timer);
      cb(err, list || [], new Date().getTime() - start);
    }
    var timer = setTimeout(function () { finish('cevap gelmedi'); }, 15000);
    var r = EKA.util.attempt(function () {
      P.webapi('tv.channel').getChannelList(function (list) { finish(null, list); },
        function (e) { finish(EKA.util.errorText(e)); }, mode, 0, MAX_CHANNELS);
    });
    if (!r.ok) { finish(r.error); }
  }

  function contains(list, channel) {
    for (var i = 0; i < list.length; i += 1) {
      if (EKA.channels.same(EKA.channels.normalize(list[i]), channel) === true) { return i; }
    }
    return -1;
  }

  /*
   * Kanal listesini bulur. Aktif kanalı içeren liste tercih edilir; uydu izlenirken
   * bu, uydu listesidir. DEADLINE dolarsa o ana kadar okunan en iyi liste verilir.
   * cb({ ok, channels, via, probes, ms, hasCurrent, errors })
   */
  function load(journal, progress, cb) {
    var out = { ok: false, channels: [], via: null, probes: [], ms: 0, hasCurrent: false, errors: [] };
    var now = current();
    var tries = [];
    var best = null;
    var ended = false;
    var limit = new Date().getTime() + DEADLINE;
    function stopped() { return ended || new Date().getTime() > limit; }

    function consider(err, raw, ms, via) {
      if (err) { out.errors.push(via + ': ' + err); }
      if (raw.length) {
        var at = now.ok ? contains(raw, now.channel) : -1;
        if (at >= 0 || !best || raw.length > best.raw.length) { best = { raw: raw, ms: ms, via: via, has: at >= 0 }; }
      }
      if (ended) { return; }
      if ((best && best.has) || stopped()) { finish(); } else { setTimeout(nextTry, 0); }
    }
    function finish() {
      if (ended) { return; }
      ended = true;
      journal.end();
      if (stopped() && new Date().getTime() > limit) { out.errors.push('süre sınırına ulaşıldı'); }
      if (best) {
        out.ok = true;
        out.via = best.via;
        out.ms = best.ms;
        out.hasCurrent = best.has;
        out.fields = EKA.channels.fields(best.raw);
        for (var i = 0; i < best.raw.length; i += 1) { out.channels.push(EKA.channels.normalize(best.raw[i])); }
      }
      cb(out);
    }
    function nextTry() {
      var t = tries.shift();
      if (!t || (t.web && best)) { finish(); return; }
      if (journal.hasCrashed(t.id)) { out.errors.push(t.via + ': önceki açılışta dondu, atlandı'); nextTry(); return; }
      journal.begin(t.id);
      t.run(function (err, raw, ms) { journal.end(); consider(err, raw, ms, t.via); });
    }
    function sefTry(mode) {
      return { id: 'liste.sef' + mode, via: 'SEF mod ' + mode, run: function (d) { loadSef(mode, progress, stopped, d); } };
    }
    function webTry(mode) {
      return { id: 'liste.web' + mode, via: 'webapis mod ' + mode, web: true, run: function (d) { loadWeb(mode, d); } };
    }

    var seen = {};
    /* Her modu ayrı turda yokla; arayüz arada çizilebilsin. */
    function probeMode(m) {
      if (m > MAX_MODE || stopped()) { ready(); return; }
      var id = 'mod.' + m;
      if (journal.hasCrashed(id)) {
        out.errors.push('mod ' + m + ': önceki açılışta dondu, atlandı');
      } else {
        var r = journal.guard(id, function () { return probe(m); });
        if (!r.ok) {
          out.errors.push('mod ' + m + ': ' + r.error);
          if (m === 0) { ready(); return; }
        } else {
          out.probes.push(r.value);
          var key = r.value.size + '|' + r.value.first;
          if (r.value.size && !seen[key]) { seen[key] = true; tries.push({ size: r.value.size, t: sefTry(m) }); }
        }
      }
      setTimeout(function () { probeMode(m + 1); }, 10);
    }
    function ready() {
      var i;
      tries.sort(function (a, b) { return b.size - a.size; });
      for (i = 0; i < tries.length; i += 1) { tries[i] = tries[i].t; }
      for (i = 0; i <= 4; i += 1) { tries.push(webTry(i)); }
      nextTry();
    }
    setTimeout(function () { probeMode(0); }, 50);
  }

  /*
   * Hızlı yol: UE46F8000'de FindChannel mod 0 bütün uydu listesini veriyor (1,4 sn). Liste izlenen
   * kanalı içermiyorsa ya da boşsa bütün modları deneyen load() çalışır.
   */
  function loadFast(journal, cb) {
    var id = 'liste.sef0';
    var now = current();
    if (journal.hasCrashed(id)) { load(journal, null, cb); return; }
    journal.begin(id);
    loadSef(0, null, function () { return false; }, function (err, raw, ms) {
      journal.end();
      if (err || !raw.length || (now.ok && contains(raw, now.channel) < 0)) { load(journal, null, cb); return; }
      var out = { ok: true, channels: [], via: 'SEF mod 0', ms: ms, hasCurrent: now.ok, errors: [] };
      for (var i = 0; i < raw.length; i += 1) { out.channels.push(EKA.channels.normalize(raw[i])); }
      cb(out);
    });
  }

  /* Televizyon olaylarını numarasıyla kaydeder; sinyal var/yok kanıtı buradan gelir. */
  var events = [];
  var EVENTS = { 101: 'sinyal yok', 102: 'ayar başladı', 103: 'ayar başarılı', 110: 'desteklenmeyen sinyal', 113: 'kanal değişti',
    114: 'kaynak değişti', 116: 'SetChannel bitti', 117: 'çözünürlük', 126: 'kaynak bağlandı', 201: 'EPG tamam', 202: 'EPG değişti', 204: 'program değişti' };
  function listen() {
    return EKA.util.attempt(function () {
      var tv = P.sef('TV');
      tv.OnEvent = function (a, b) {
        /* SEF'te kimlik 2. argümandır, eski eklentide ilk. */
        var id = parseInt(b, 10);
        if (!EVENTS[id]) { id = EVENTS[parseInt(a, 10)] ? parseInt(a, 10) : (isNaN(id) ? parseInt(a, 10) : id); }
        events.push({ id: id, time: new Date().getTime() });
        if (events.length > 60) { events.shift(); }
        if (EKA.orsay.guide) { EKA.orsay.guide.event(id); }
      };
      for (var k in EVENTS) { if (EVENTS.hasOwnProperty(k)) { P.exec('TV', 'SetEvent', parseInt(k, 10)); } }
    });
  }
  function eventsSince(time) {
    var out = [];
    for (var i = 0; i < events.length; i += 1) { if (events[i].time >= time) { out.push(events[i].id); } }
    return out;
  }

  /* Aktif kanal beklenene dönene kadar yoklar. Komutun hata vermemesi başarı sayılmaz. */
  function waitFor(check, timeout, cb) {
    var start = new Date().getTime();
    (function poll() {
      var c = current();
      var ms = new Date().getTime() - start;
      if (c.ok && check(c.channel)) { cb(true, c.channel, ms); return; }
      if (ms >= timeout) { cb(false, c.channel, ms); return; }
      setTimeout(poll, 250);
    }());
  }

  function tuneMethods(ch) {
    var major = parseInt(ch.major, 10);
    var minor = ch.minor === null ? 65534 : parseInt(ch.minor, 10);
    var list = [
      { name: 'webapis.tune', run: function () {
        P.webapi('tv.channel').tune({ major: major, minor: minor }, function () {}, function (e) {
          EKA.log.add('webapis.tune hata: ' + EKA.util.errorText(e));
        }, 0);
        return 'gönderildi';
      } },
      { name: 'SEF SetChannel', run: function () { return P.exec('Window', 'SetChannel', major, minor); } }
    ];
    if (minor !== 65534) {
      list.push({ name: 'SEF SetChannel 65534', run: function () { return P.exec('Window', 'SetChannel', major, 65534); } });
    }
    list.push({ name: 'Eski SetChannel', run: function () { return P.legacy('WINDOW').SetChannel(major, minor); } });
    return list;
  }
  /* cb({ ok, method, ms, channel, tries, events }). stopped() true olunca kalan yollar denenmez. */
  function tune(ch, journal, cb, stopped) {
    function halted() { return !!stopped && stopped(); }
    var out = { ok: false, method: null, ms: 0, channel: null, tries: [], events: [] };
    var began = new Date().getTime();
    if (ch.major === null || isNaN(parseInt(ch.major, 10))) { out.tries.push('kanalda major yok'); cb(out); return; }
    var methods = tuneMethods(ch);
    function finish() { out.events = eventsSince(began); cb(out); }
    (function next() {
      var m = methods.shift();
      if (!m || halted()) { finish(); return; }
      var id = 'kanal.' + m.name;
      if (journal.hasCrashed(id)) { out.tries.push(m.name + ': önceki açılışta dondu'); next(); return; }
      var r = journal.guard(id, m.run);
      if (!r.ok) { out.tries.push(m.name + ': ' + r.error); next(); return; }
      waitFor(function (c) { return halted() || EKA.channels.same(ch, c) === true; }, 5000, function (ok, c, ms) {
        ok = ok && EKA.channels.same(ch, c) === true;
        out.tries.push(m.name + ': dönüş ' + r.value + (ok ? ', doğrulandı' : ', kanal değişmedi'));
        out.channel = c;
        if (!ok) { next(); return; }
        out.ok = true;
        out.method = m.name;
        out.ms = ms;
        finish();
      });
    }());
  }
  /* Sıradaki kanala geçer; başarı = aktif kanalın gerçekten farklı olması. */
  function seek(up, journal, cb) {
    var before = current();
    var id = 'kanal.seek';
    if (journal.hasCrashed(id)) { cb({ ok: false, error: 'önceki açılışta dondu, atlandı' }); return; }
    var r = journal.guard(id, function () { return P.exec('Window', 'SetChannel_Seek', up ? 3 : 4, 0); });
    if (!r.ok) { cb({ ok: false, error: r.error }); return; }
    waitFor(function (c) { return before.ok && EKA.channels.same(before.channel, c) === false; }, 5000, function (ok, c, ms) {
      cb({ ok: ok, channel: c, ms: ms, error: ok ? '' : 'dönüş ' + r.value + ', kanal değişmedi' });
    });
  }

  /* Çıkarken, sonucu beklemeden tek komutla kanala dön. */
  function send(ch) {
    return EKA.util.attempt(function () { return P.exec('Window', 'SetChannel', parseInt(ch.major, 10), ch.minor === null ? 65534 : parseInt(ch.minor, 10)); });
  }

  function program() {
    var p = P.webapi('tv.channel').getCurrentProgram(0);
    if (!p) { throw new Error('boş döndü'); }
    return p;
  }
  /* Yalnızca açık kanalın yayın akışı alınabilir. cb(err, list) */
  function schedule(channel, cb) {
    var done = false;
    function finish(e, l) { if (!done) { done = true; clearTimeout(timer); cb(e, l || []); } }
    var timer = setTimeout(function () { finish('cevap gelmedi'); }, 8000);
    var r = EKA.util.attempt(function () {
      var now;
      var t = EKA.util.attempt(function () { return P.webapi('tv.info').getEpochTime(); });
      now = t.ok && t.value > 0 ? t.value : Math.floor(new Date().getTime() / 1000);
      P.webapi('tv.channel').getProgramList(channel.raw, now, function (l) { finish(null, l); },
        function (e) { finish(EKA.util.errorText(e)); }, 6 * 3600);
    });
    if (!r.ok) { finish(r.error); }
  }

  return {
    current: current, currentType: currentType, load: load, loadFast: loadFast, tune: tune, seek: seek, send: send, program: program, schedule: schedule,
    listen: listen, eventsSince: eventsSince, eventName: function (id) { return EVENTS[id] || 'olay'; },
    typeName: function (t) { return TYPES[t] || null; }
  };
}());
