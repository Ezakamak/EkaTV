/* A: platform, B: kanal okuma, E: otomatik başlatma bilgisi, F: ağ. Hiçbiri görüntüyü değiştirmez. */
EKA.tests = (function () {
  var S = EKA.STATUS;
  var O = EKA.orsay;
  var channels = [];
  var running = false;

  function set(id, label, status, detail, by) { EKA.results.set(id, label, status, detail, by); }

  /* ---- A ---- */
  function platform(done) {
    var list = O.system.info();
    for (var i = 0; i < list.length; i += 1) {
      var soft = list[i].id === 'legwin' || list[i].id === 'product';
      set('A.' + list[i].id, list[i].label, list[i].ok ? S.PASS : (soft ? S.WARN : S.FAIL), list[i].value);
    }
    var st = EKA.store;
    set('A.depo', 'Kalıcı kayıt', st.kind === 'bellek' ? S.FAIL : S.PASS,
      st.kind + ' kullanılıyor (FileSystem: ' + st.fileSystem + ', localStorage: ' + st.localStorage + ')');
    var boots = (st.get('boots') || 0);
    set('A.acilis', 'Açılış sayısı', boots > 1 ? S.PASS : S.INFO, boots + '. açılış' + (boots > 1 ? '; kayıt kapatıp açınca korunuyor' : ''));
    var d = new Date();
    set('A.saat', 'Tarih ve saat', d.getFullYear() >= 2024 ? S.PASS : S.FAIL,
      d.toString() + (d.getFullYear() >= 2024 ? '' : ' — yanlış saat HTTPS sertifikalarını geçersiz kılar'));
    set('A.baslangic', 'Hazır olayı', EKA.startedVia === 'onShow' ? S.PASS : S.WARN, EKA.startedVia);
    done();
  }

  /* ---- B ---- */
  function describe(c) {
    var t = O.channel.typeName(c.type);
    return EKA.channels.label(c) + ' | ' + c.major + '/' + c.minor + ' ptc ' + c.ptc + ' sid ' + c.program + ' tsid ' + c.tsid + ' onid ' + c.onid +
      (c.type !== null ? ' tip ' + c.type + (t ? ' ' + t : '') : '');
  }
  function readCurrent() {
    var c = O.channel.current();
    set('B.aktif', 'Aktif kanal', c.ok && (c.channel.name !== null || c.channel.major !== null) ? S.PASS : S.FAIL,
      c.ok ? describe(c.channel) + ' (' + c.via + ')' : c.error);
    var type = O.channel.currentType();
    set('B.tip', 'Yayın tipi', type === null ? S.WARN : S.INFO, type === null ? 'okunamadı' : type);
    return c;
  }
  function readList(done) {
    set('B.liste', 'Kanal listesi', S.INFO, 'okunuyor…');
    var shown = 0;
    O.channel.load(EKA.journal, function (n, total) {
      var t = new Date().getTime();
      if (t - shown > 400) { shown = t; EKA.results.progress('B.liste', 'okunuyor… ' + n + ' / ' + total); }
    }, function (r) {
      channels = r.channels;
      var modes = [];
      var any = false;
      for (var i = 0; i < r.probes.length; i += 1) {
        any = any || r.probes[i].size > 0;
        modes.push(r.probes[i].mode + ':' + r.probes[i].size + '/' + r.probes[i].found + (r.probes[i].type !== null ? '(tip ' + r.probes[i].type + ')' : ''));
      }
      set('B.liste', 'Kanal listesi', r.ok ? (r.hasCurrent ? S.PASS : S.WARN) : S.FAIL,
        r.ok ? channels.length + ' kanal, ' + r.via + ', ' + r.ms + ' ms' + (r.hasCurrent ? '; izlenen kanal listede' : '; izlenen kanal listede YOK')
          : 'Kanal okunamadı. ' + r.errors.join('; '));
      set('B.modlar', 'TV modları', any ? S.INFO : S.WARN, modes.length ? 'mod:kayıt/dönüş  ' + modes.join('  ') : 'FindChannel çağrılamadı');
      if (r.ok) {
        set('B.alanlar', 'Kanal alanları', S.INFO, r.fields.join(', '));
        set('B.ornek', 'İlk kanallar', S.INFO, sample(channels));
        var by = {};
        for (i = 0; i < channels.length; i += 1) { by[channels[i].type] = (by[channels[i].type] || 0) + 1; }
        set('B.tipler', 'Tip dağılımı', S.INFO, EKA.util.show(by));
        set('B.yok', 'Bulunmayan bilgi', S.INFO, 'Şifreli yayın, favori ve radyo bilgisi için belgelenmiş Orsay alanı yok');
      }
      if (r.errors.length) { set('B.hatalar', 'Okuma notları', S.INFO, r.errors.join('; ')); }
      done();
    });
  }
  function sample(list) {
    var out = [];
    for (var i = 0; i < list.length && i < 5; i += 1) { out.push(describe(list[i])); }
    return out.join('  •  ');
  }
  function readEpg(done) {
    var p = EKA.util.attempt(O.channel.program);
    set('B.program', 'Şu anki program', p.ok && p.value.title ? S.PASS : S.WARN, p.ok ? EKA.util.show(p.value) : p.error);
    var c = O.channel.current();
    if (!c.ok) { set('B.epg', 'Yayın akışı', S.SKIP, 'aktif kanal okunamadı'); done(); return; }
    O.channel.schedule(c.channel, function (err, list) {
      set('B.epg', 'Yayın akışı', list.length ? S.PASS : S.WARN, err || list.length + ' program' + (list.length ? ', ilk: ' + EKA.util.show(list[0], 120) : ''));
      done();
    });
  }
  function listen() {
    var l = EKA.journal.hasCrashed('yayin.olay') ? { ok: false, error: 'önceki açılışta dondu, atlandı' } : EKA.journal.guard('yayin.olay', function () {
      var r = O.channel.listen();
      if (!r.ok) { throw new Error(r.error); }
    });
    set('B.olay', 'Yayın olayları', l.ok ? S.PASS : S.WARN, l.ok ? 'dinleniyor' : l.error);
  }
  function satellite(done) {
    listen();
    readCurrent();
    EKA.runSteps([
      { name: 'Kanal listesi', timeout: 90000, run: readList, onTimeout: function () { set('B.liste', 'Kanal listesi', S.FAIL, '90 saniyede bitmedi'); } },
      { name: 'EPG', timeout: 10000, run: readEpg }
    ], done);
  }

  /* ---- E ---- */
  function autostart(done) {
    var q = EKA.util.attempt(function () { return window.location.search; });
    set('E.nasil', 'Nasıl açıldı', S.INFO, q.ok && q.value ? EKA.util.show(q.value, 160) : 'parametresiz açıldı');
    var id = EKA.util.attempt(function () { return window.curWidget.id; });
    set('E.kimlik', 'Uygulama kimliği', id.ok && id.value ? S.INFO : S.WARN, id.ok ? id.value : id.error);
    set('E.ticker', 'Auto Ticker', S.INFO, 'Samsung belgesi ticker uygulamalarını yalnız ABD ve Kore için tanımlıyor. Kesin cevap için EkaTV Ticker Test paketi ayrıca kurulmalı.');
    done();
  }

  /* ---- F ---- */
  function get(url, timeout, cb) { EKA.net.request({ url: url, timeout: timeout }, cb); }
  function image(url, cb) {
    var img = new Image();
    var ended = false;
    function end(ok, why) { if (!ended) { ended = true; clearTimeout(t); img.onload = img.onerror = null; cb(ok, why); } }
    var t = setTimeout(function () { end(false, 'zaman aşımı'); }, 8000);
    img.onload = function () { end(true, img.width + 'x' + img.height); };
    img.onerror = function () { end(false, 'yüklenemedi'); };
    img.src = url;
  }
  function phoneUrl(path) { return 'http://' + EKA.report.host() + path; }

  function network(done) {
    var http = null;
    var hosts = ['https://example.com/', 'https://httpbin.org/json', 'https://github.com/', 'https://www.google.com/'];
    var works = [];
    /* Bu çağrılar geçit ve DNS'e ping atar, arayüzü bekletebilir: her biri ayrı adım ve kara kutuda. */
    var native = {};
    function nativeStep(method) {
      return { name: method, run: function (d) {
        var id = 'ag.' + method;
        if (EKA.journal.hasCrashed(id)) { native[method] = 'dondu, atlandı'; d(); return; }
        if (method !== 'GetActiveType' && !(Number(native.GetActiveType) >= 0)) { d(); return; }
        setTimeout(function () {
          var r = EKA.journal.guard(id, function () { return method === 'GetActiveType' ? O.system.network(method) : O.system.network(method, native.GetActiveType); });
          native[method] = r.ok ? r.value : r.error;
          if (method === 'CheckDNS' || method === 'GetActiveType') {
            set('F.yerel', 'TV ağ denetimi', String(native.CheckDNS) === '1' ? S.PASS : S.WARN, EKA.util.show(native));
          }
          d();
        }, 50);
      } };
    }
    var steps = [
      nativeStep('GetActiveType'), nativeStep('CheckPhysicalConnection'), nativeStep('CheckGateway'), nativeStep('CheckDNS'),
      { name: 'HTTP', run: function (d) {
        get('http://example.com/', 8000, function (r) {
          http = r;
          set('F.http', 'HTTP + DNS', r.kind === 'ok' ? S.PASS : S.FAIL, EKA.net.describe(r));
          set('F.cors', 'CORS engeli', r.kind === 'ok' ? S.PASS : S.INFO,
            r.kind === 'ok' ? 'izin başlığı olmayan siteden veri okunabildi' : 'HTTP çalışmadan ölçülemez');
          d();
        });
      } },
      { name: 'JSON', run: function (d) {
        get('http://httpbin.org/json', 8000, function (r) {
          var j = EKA.util.attempt(function () { return JSON.parse(r.text); });
          set('F.json', 'JSON okuma', r.kind === 'ok' && j.ok ? S.PASS : S.FAIL, r.kind === 'ok' ? (j.ok ? 'çözümlendi' : j.error) : EKA.net.describe(r));
          d();
        });
      } }
    ];
    function httpsStep(url, first) {
      return { name: url, run: function (d) {
        get(url, 8000, function (r) {
          var host = url.split('/')[2];
          if (r.kind === 'ok' || r.kind === 'http') { works.push(host); }
          set('F.tls.' + host, 'HTTPS ' + host, r.kind === 'ok' ? S.PASS : S.WARN, EKA.net.describe(r) + (first ? ' — ' + EKA.net.explain(http, r) : ''));
          d();
        });
      } };
    }
    for (var i = 0; i < hosts.length; i += 1) { steps.push(httpsStep(hosts[i], i === 0)); }
    steps.push({ name: 'HTTPS özeti', run: function (d) {
      set('F.https', 'HTTPS genel', works.length === hosts.length ? S.PASS : (works.length ? S.WARN : S.FAIL), works.length + '/' + hosts.length + ' sunucu ile TLS kuruldu');
      d();
    } });
    steps.push({ name: 'Zaman aşımı', run: function (d) {
      get('http://10.255.255.1/', 2500, function (r) {
        set('F.zaman', 'Zaman aşımı', r.ms < 4500 ? S.PASS : S.FAIL, 'yanıtsız adres ' + r.ms + ' ms içinde bırakıldı');
        d();
      });
    } });
    steps.push({ name: 'HTTP görsel', run: function (d) {
      image('http://httpbin.org/image/png', function (ok, why) { set('F.gorsel', 'HTTP görsel', ok ? S.PASS : S.FAIL, why); d(); });
    } });
    steps.push({ name: 'Telefon', run: function (d) {
      get(phoneUrl('/ekatv/ping'), 5000, function (r) {
        set('F.telefon', 'Telefona erişim', r.kind === 'ok' ? S.PASS : S.WARN, EKA.report.host() + ': ' + EKA.net.describe(r));
        d();
      });
    } });
    /* Salt okunur: televizyonun kendi UPnP tanımı. SEF kanal yolu kapalıysa yedek yol olabilir. */
    steps.push({ name: 'UPnP', run: function (d) {
      get('http://127.0.0.1:7676/smp_2_', 5000, function (r) {
        var m = r.text.match(/<SCPDURL>[^<]*<\/SCPDURL>/g);
        if (r.kind !== 'ok' || !m) { set('F.upnp', 'TV UPnP servisi', S.INFO, EKA.net.describe(r)); d(); return; }
        get('http://127.0.0.1:7676' + m[0].replace(/<\/?SCPDURL>/g, ''), 5000, function (s) {
          var names = s.text.match(/<action>\s*<name>[^<]*/g) || [];
          for (var k = 0; k < names.length; k += 1) { names[k] = names[k].replace(/[\s\S]*<name>/, ''); }
          set('F.upnp', 'TV UPnP servisi', names.length ? S.PASS : S.INFO, names.length + ' işlem: ' + names.join(' '));
          d();
        });
      });
    } });
    EKA.runSteps(steps, done);
  }

  /* Paketteki dosyanın oynatıcıya verilebilecek yolları; hangisinin geçerli olduğu belgelerde açık değil. */
  function packaged(file) {
    var out = [];
    var here = EKA.util.attempt(function () { return decodeURIComponent(window.location.pathname).replace(/[^\/]*$/, ''); });
    var id = EKA.util.attempt(function () { return window.curWidget.id; });
    if (here.ok && here.value.length > 1) { out.push(here.value + file); }
    if (id.ok && id.value) { out.push('/mtd_down/widgets/user/' + id.value + '/' + file); }
    if (out.length) { out.push('file://' + out[0]); }
    return out;
  }
  /* Oynatıcı yayın kaynağını kısa süre değiştirir; bu yüzden ayrı ve isteğe bağlıdır. */
  function media(done) {
    var PLAY = 6000;
    var list = [
      ['F.mp4', 'MP4 oynatma', phoneUrl('/media/ekatv-test.mp4')],
      ['F.mp3', 'MP3 oynatma', phoneUrl('/media/ekatv-test.mp3')],
      ['F.muzik', 'Paketteki müzik', packaged('assets/muzik.mp3')],
      ['F.hls', 'HLS oynatma', 'http://devimages.apple.com/iphone/samples/bipbop/bipbopall.m3u8|COMPONENT=HLS']
    ];
    var steps = [];
    function step(m) {
      var urls = typeof m[2] === 'string' ? [m[2]] : m[2];
      return { name: m[1], timeout: 30000 * urls.length, run: function (d) {
        if (EKA.journal.hasCrashed(m[0])) { set(m[0], m[1], S.CRASH, 'önceki açılışta televizyon dondu, atlandı'); d(); return; }
        EKA.shell.toast(m[1] + ' deneniyor…');
        EKA.journal.begin(m[0]);
        (function next(i) {
          O.player.probe(urls[i], function (r) {
            if (!r.ok && urls[i + 1]) { EKA.log.add(m[0] + ' ' + urls[i] + ': ' + r.detail); next(i + 1); return; }
            EKA.journal.end();
            set(m[0], m[1], r.ok ? S.PASS : S.FAIL, r.detail + (urls.length > 1 ? ' (' + (i + 1) + '. yol)' : ''));
            d();
          }, PLAY);
        }(0));
      } };
    }
    for (var i = 0; i < list.length; i += 1) { steps.push(step(list[i])); }
    EKA.shell.live(true);
    EKA.runSteps(steps, function () { EKA.shell.live(false); done(); });
  }

  /* Aynı anda tek test. */
  function once(fn) {
    return function () {
      if (running) { return; }
      running = true;
      fn(function () { running = false; EKA.shell.refresh(); });
    };
  }
  return {
    platform: platform, satellite: satellite, autostart: autostart, network: network, media: media, once: once, listen: listen,
    describe: describe, channels: function () { return channels; }, busy: function () { return running; }
  };
}());
