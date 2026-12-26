/* C: canlı yayın senaryoları ve kanal değiştirme. Görüntüyü yalnızca kullanıcı doğrulayabilir. */
EKA.live = (function () {
  var S = EKA.STATUS;
  var V = EKA.orsay.video;
  var C = EKA.orsay.channel;
  var SMALL = [780, 64, 436, 245];
  var way = null;      // çalışan görüntüleme yöntemi
  var home = null;     // test sırasında ayrıldığımız kanal
  /* Test sürerken gizli menü tuş almasın. Exit bu katmana hiç gelmez, her zaman çalışır. */
  var shield = { onKey: function () { return true; } };

  function answer(id, label, v, detail) {
    EKA.results.set(id, label, v === true ? S.PASS : (v === false ? S.FAIL : S.SKIP), detail + (v === null ? ' (cevapsız)' : ''), 'user');
  }
  function finish(done) {
    EKA.shell.router().remove(shield);
    V.restore();
    EKA.shell.live(false);
    done();
  }

  /* 1. Tam ekran yayın: çalışan ilk yöntem bulunana kadar sırayla. */
  function full(blind, next) {
    var i = 0;
    EKA.results.set('C.kaynak', 'Açılış kaynağı', V.isTv(V.original()) ? S.PASS : S.WARN,
      'GetSource ' + V.original() + (V.isTv(V.original()) ? ' (TV)' : ' — TV kaynağı değil; uydu kanalı açıkken başlat') + ', çözünürlük ' + V.resolution());
    (function attempt() {
      var s = V.strategies[i];
      if (!s) {
        EKA.results.set('C.tam', 'Tam ekran yayın', S.FAIL, 'Hiçbir yöntem görüntü getirmedi', 'user');
        blind();
        return;
      }
      i += 1;
      var id = 'goruntu.' + s.id;
      if (EKA.journal.hasCrashed(id)) { attempt(); return; }
      var r = EKA.journal.guard(id, s.run);
      EKA.log.add('Yayın yöntemi ' + s.id + ': ' + (r.ok ? r.value : r.error));
      if (!r.ok) { attempt(); return; }
      setTimeout(function () {
        EKA.shell.ask('Arkada canlı TV yayını görüyor musun?', 'Yöntem ' + i + '/' + V.strategies.length + ': ' + s.label, function (v) {
          if (v === false) { attempt(); return; }
          answer('C.tam', 'Tam ekran yayın', v, s.label + ', kaynak ' + V.source());
          if (v === null) { blind(); return; }
          way = s;
          next();
        });
      }, i === 1 ? 300 : 2500);
    }());
  }
  function sound(next) {
    EKA.shell.ask('Kanalın sesi geliyor mu?', 'Ses kısıksa kumandadan aç; ses tuşları normal çalışmalı.', function (v) {
      answer('C.ses', 'Yayın sesi', v, 'ses düzeyi ' + EKA.orsay.system.volume());
      next();
    });
  }
  function menuOver(next) {
    var began = new Date().getTime();
    EKA.shell.panel(channelList(function () {}).node);
    EKA.shell.ask('Soldaki menü yarı saydam ve yayın arkada kesilmeden sürüyor mu?', 'Menü açılırken görüntü veya ses kesildiyse Hayır de.', function (v) {
      var ev = C.eventsSince(began);
      answer('C.menu', 'Yayın üstünde menü', v, ev.length ? 'olaylar ' + ev.join(',') : 'yayın olayı gelmedi');
      EKA.shell.panel(null);
      next();
    });
  }
  function small(next) {
    var i = 0;
    var full0 = V.rect();
    (function attempt() {
      var m = V.rects[i];
      if (!m) {
        EKA.results.set('C.kucuk', 'Küçük pencere', S.FAIL, 'Üç yöntem de yayını çerçeveye oturtmadı; ilk ölçü ' + full0, 'user');
        EKA.shell.frame(null);
        V.resetRect();
        setTimeout(next, 800);
        return;
      }
      i += 1;
      var id = 'pencere.' + m.id;
      if (EKA.journal.hasCrashed(id)) { attempt(); return; }
      EKA.journal.begin(id);
      var r = V.setRect(m, SMALL[0], SMALL[1], SMALL[2], SMALL[3]);
      EKA.journal.end();
      if (!r.ok) { EKA.log.add(m.id + ': ' + r.error); attempt(); return; }
      EKA.shell.frame(SMALL);
      setTimeout(function () {
        EKA.shell.ask('Yayın sağ üstteki sarı çerçevenin tam içinde mi?', 'Yöntem ' + i + '/' + V.rects.length + ': ' + m.label, function (v) {
          if (v === false) { EKA.log.add(m.id + ' oturmadı, ölçü ' + V.rect()); V.resetRect(); attempt(); return; }
          answer('C.kucuk', 'Küçük pencere', v, m.label + ', dönüş ' + r.value + ', ölçü ' + V.rect());
          EKA.shell.frame(null);
          V.resetRect();
          setTimeout(function () {
            EKA.shell.ask('Yayın yeniden tam ekran oldu mu?', 'Küçük pencereden geri dönüş.', function (b) {
              answer('C.geri', 'Tam ekrana dönüş', b, 'ölçü ' + V.rect());
              next();
            });
          }, 1200);
        });
      }, 1200);
    }());
  }

  /* Listeden, izlenenle aynı tipte bir komşu kanal seçer. */
  function neighbour(now) {
    var list = EKA.tests.channels();
    var at = -1;
    var i;
    for (i = 0; i < list.length; i += 1) { if (EKA.channels.same(list[i], now) === true) { at = i; break; } }
    for (i = 1; i < list.length; i += 1) {
      var c = list[(at + i + list.length) % list.length];
      if (c.major !== null && (at < 0 || c.type === list[at].type)) { return c; }
    }
    return null;
  }
  function change(next) {
    var before = C.current();
    var target = before.ok ? neighbour(before.channel) : null;
    if (!target) { seekOnly(next); return; }
    home = before.channel;
    EKA.shell.toast('Kanal değiştiriliyor: ' + EKA.channels.label(target));
    C.tune(target, EKA.journal, function (r) {
      EKA.shell.toast('');
      var text = r.tries.join('; ') + (r.events.length ? '; olaylar ' + r.events.join(',') : '');
      EKA.results.set('B.degistir', 'Listeden kanal açma', r.ok ? S.PASS : S.FAIL, EKA.channels.label(target) + ': ' + text + (r.ok ? '; ' + r.ms + ' ms' : ''));
      if (!r.ok) { seekOnly(next); return; }
      EKA.shell.ask('Kanal değişti mi? Şimdi “' + EKA.channels.label(target) + '” açık olmalı.', 'Şifreli veya görüntüsüz bir kanal çıkmış olabilir; eski kanaldan ayrıldıysa yine Evet de.', function (v) {
        answer('B.goruntu', 'Kanal gözle değişti', v, r.method);
        EKA.shell.toast('Eski kanala dönülüyor…');
        C.tune(before.channel, EKA.journal, function (b) {
          EKA.shell.toast('');
          if (b.ok) { home = null; }
          EKA.results.set('B.don', 'Eski kanala dönüş', b.ok ? S.PASS : S.FAIL, EKA.channels.label(before.channel) + (b.ok ? ', ' + b.ms + ' ms' : ': ' + b.tries.join('; ')));
          next();
        });
      });
    });
  }
  function seekOnly(next) {
    EKA.shell.toast('Sıradaki kanala geçiliyor…');
    C.seek(true, EKA.journal, function (r) {
      EKA.shell.toast('');
      EKA.results.set('B.sonraki', 'Kanal + / − komutu', r.ok ? S.PASS : S.FAIL, r.ok ? EKA.channels.label(r.channel) + ', ' + r.ms + ' ms' : r.error);
      if (!r.ok) { next(); return; }
      C.seek(false, EKA.journal, function () { next(); });
    });
  }

  function run(done) {
    EKA.shell.live(true);
    EKA.shell.router().push(shield);
    EKA.tests.listen();
    /* Görüntü yoksa bile kanal komutu denenir: sonucu API'den doğrulanır. */
    full(function () { change(function () { finish(done); }); }, function () {
      EKA.runSteps([
        { name: 'ses', timeout: 130000, run: sound },
        { name: 'menü', timeout: 130000, run: menuOver },
        { name: 'küçük pencere', timeout: 520000, run: small },
        { name: 'kanal değiştirme', timeout: 200000, run: change }
      ], function () { finish(done); });
    });
  }

  function channelList(onSelect) {
    var now = C.current();
    var items = EKA.tests.channels();
    var at = 0;
    for (var i = 0; i < items.length; i += 1) { if (EKA.channels.same(items[i], now.channel) === true) { at = i; break; } }
    var list = new EKA.ui.List({ rows: 11, render: function (cell, c) { cell.appendChild(document.createTextNode(EKA.channels.label(c))); }, select: onSelect });
    list.setItems(items, at);
    list.focus(true);
    return list;
  }

  /* Serbest kullanım: yayın üstünde gerçek kanal listesi. OK açar, RETURN çıkar. */
  function browse(done) {
    var tuning = false;
    var visible = true;
    EKA.shell.live(true);
    if (way && way.id !== 'saydam') { EKA.util.attempt(way.run); }
    var list = channelList(function (c) {
      if (tuning) { return; }
      tuning = true;
      EKA.shell.toast('Açılıyor: ' + EKA.channels.label(c));
      C.tune(c, EKA.journal, function (r) {
        tuning = false;
        EKA.shell.toast(r.ok ? EKA.channels.label(r.channel) + '  açıldı, ' + r.ms + ' ms' : 'Açılamadı: ' + r.tries.join('; '), 4000);
        EKA.log.add('Kanal ' + EKA.channels.label(c) + ' ' + (r.ok ? r.method : 'açılamadı'));
      });
    });
    EKA.shell.panel(list.node);
    EKA.shell.toast('OK: kanalı aç     Sol: listeyi gizle     RETURN: bitir', 6000);
    var handler = { onKey: function (ev) {
      if (ev.name === 'RETURN' && !ev.repeat) {
        EKA.shell.router().remove(handler);
        finish(done);
      } else if (ev.name === 'LEFT' || (!visible && ev.name === 'ENTER')) {
        if (ev.repeat) { return true; }
        visible = !visible;
        EKA.shell.panel(visible ? list.node : null);
      } else if (visible) { list.onKey(ev); }
      return true;
    } };
    EKA.shell.router().push(handler);
  }

  /* Test ortasında çıkılırsa izlenen kanala dön. */
  function goHome() { if (home) { C.send(home); home = null; } }

  return { run: run, browse: browse, goHome: goHome };
}());
