/* Yılbaşı: dönem, geri sayım, süs, kar ve müzik. Yalnız ana ekranda; ekran kapanınca zamanlayıcı bırakmaz. */
EKA.festive = (function () {
  var D = EKA.data;
  var ui = EKA.ui;
  var SONGS = [
    { file: 'assets/muzik-1.mp3', title: 'Wish Background', by: 'Kevin MacLeod', site: 'incompetech.com' },
    { file: 'assets/muzik-2.mp3', title: 'Powdersnow', by: 'Matthew C. Wright', site: 'matthewcwright.com' }
  ];
  /* Dallardaki lambaların ortası. Lambanın kendisi dal resminin içindedir; burada yalnız hafif bir hale titrer. */
  var LAMPS = [[34, 34], [188, 46], [50, 124], [1082, 30], [1240, 58], [1252, 128]];
  var HALO = 48;
  var home = null;
  var lamps = [];
  var second = null;

  /* 10 Aralık - 5 Ocak. Saati ayarlanmamış televizyonda süs de geri sayım da çıkmaz. */
  function season(d) {
    var m = d.getMonth();
    return d.getFullYear() >= 2024 && ((m === 11 && d.getDate() >= 10) || (m === 0 && d.getDate() <= 5));
  }
  function on() { return Boolean(D.setting('festive')) && season(EKA.net.wall()); }

  /*
   * null ya da { big, label, value, spark, near }. big: 31 Aralık 18:00 - 1 Ocak 03:00 arası büyük sayaç; spark: son dakika ve
   * sonrası; near: 23:30 - 00:10, ekran kendiliğinden yayına dönmesin.
   */
  function countdown(d) {
    var pad = EKA.util.pad;
    if (d.getMonth() === 0) {
      if (d.getDate() !== 1) { return null; }
      return { big: d.getHours() < 3, label: 'Mutlu yıllar', value: String(d.getFullYear()), done: true, spark: true, near: d.getHours() === 0 && d.getMinutes() < 10 };
    }
    if (d.getMonth() !== 11) { return null; }
    if (d.getDate() < 31) { return { big: false, label: 'Yeni yıla ' + (32 - d.getDate()) + ' gün' }; }
    var left = Math.max(0, Math.ceil((new Date(d.getFullYear() + 1, 0, 1).getTime() - d.getTime()) / 1000));
    var h = Math.floor(left / 3600);
    var m = Math.floor(left / 60) % 60;
    if (d.getHours() < 18) { return { big: false, label: 'Yeni yıla ' + Math.round(left / 3600) + ' saat' }; }
    return { big: true, label: 'Yeni yıla kalan süre', value: (h ? h + ':' + pad(m) : m) + ':' + pad(left % 60), spark: left <= 60, near: left <= 1800 };
  }

  /* ---- Süs ---- */
  function show(node) {
    home = node;
    var want = on();
    ui.toggle(document.body, 'festive', want);
    if (!want) { hide(); return; }
    for (var i = lamps.length; i < LAMPS.length; i += 1) {
      var n = ui.el('img', 'lamp l' + (i % 3));
      n.src = 'assets/hale.png';
      n.style.left = LAMPS[i][0] - HALO / 2 + 'px';
      n.style.top = LAMPS[i][1] - HALO / 2 + 'px';
      n.width = n.height = HALO;
      lamps.push(n);
      document.getElementById('hfront').appendChild(n);
    }
    EKA.snow.start(document.getElementById('hfront'), { level: EKA.store.get('snow'), busy: EKA.app.loading, decor: node, log: EKA.log.add, done: function (level) {
      if (EKA.store.get('snow') !== level) { EKA.store.set('snow', level); }
    } });
  }
  function hide() { clearInterval(second); second = null; EKA.snow.stop(); }
  /* Büyük sayaç varken saniyede bir çağrılır. */
  function everySecond(fn) {
    if (fn && !second) { second = setInterval(fn, 1000); }
    if (!fn) { clearInterval(second); second = null; }
  }

  /* ---- Müzik ---- */
  function files() { var out = []; for (var i = 0; i < SONGS.length; i += 1) { out.push(SONGS[i].file); } return out; }
  /* changed(ok): yayın ile kış gecesi arasında geçince; başlamadıysa ya da kendiliğinden bittiyse ok false. track: sıradaki parçada. */
  function music(want, changed, track) {
    var M = EKA.orsay.music;
    if (!want) { M.stop(function () { changed(true); }); return true; }
    if (!on() || M.active()) { return false; }
    M.start(files(), function (ok) {
      if (!ok) { D.setSetting('music', false); EKA.live.toast('Müzik başlatılamadı', 4000); }
      changed(ok);
      if (ok) { EKA.snow.measure(); }
    }, function () { changed(false); }, track);
    return true;
  }

  return {
    on: on, season: season, countdown: countdown, show: show, hide: hide, everySecond: everySecond, music: music,
    song: function () { return SONGS[EKA.orsay.music.track()]; }, songs: SONGS,
    /* Süs ayarı değişince ana ekran açık değilken de sınıf doğru kalsın. */
    apply: function () { ui.toggle(document.body, 'festive', on()); if (!on() && home) { hide(); } }
  };
}());
