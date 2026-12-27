/*
 * Kar yağışı. Taneler küçük <img> düğümleridir; hareketi CSS yapar (home.css), JavaScript kare çizmez.
 * Fren: birkaç taneyle başlar, zamanlayıcı gecikmesini ölçer, televizyon rahatsa çoğaltır, zorlanırsa azaltır ya da kaldırır.
 * Ölçüm bitince çalışan zamanlayıcı kalmaz. stop() düğümleri ve zamanlayıcıları siler.
 *
 *   start(kutu, { level: kayitli, busy: fn (uygulama hala yukleniyor mu), decor: isiklarin kutusu, log: fn, done: fn(duzey) })
 *   key()      her tuşta, işin başında çağrılır; arayüz ağırlaşırsa karı azaltır
 *   measure()  müzik başlayınca gibi durumlarda bir kez daha ölçer
 *   level()    0-4;  stats() Hakkında satırı için metin;  reset() ölçümü unutur
 */
EKA.snow = (function () {
  var COUNT = [0, 6, 12, 18, 24];   // düzey başına tane
  var WIDTH = 1280;
  var STEP = 50;                    // ölçüm adımı, ms
  var QUIET = 500;                  // tuştan sonra bu süre ölçüme katılmaz
  var LATE = 20;                    // boştaki gecikmenin üstüne izin verilen ortalama, ms
  var SPIKE = 60;                   // en kötü onda birin sınırı, ms
  var MIN_FPS = 20;
  var KEY_WAIT = 30;
  var KEY_SLOW = 70;                // son beş tuşun ortancası bunu aşarsa kar azalır, ms
  /* Küçük ve keskin taneler çok, büyük ve yumuşak olanlar az. */
  var KINDS = [{ src: 'tane-1.png', size: 7, time: 15 }, { src: 'tane-2.png', size: 13, time: 12 }, { src: 'tane-3.png', size: 28, time: 10 }];
  var box = null;
  var opts = {};
  var flakes = [];
  var lv = 0;
  var cap = COUNT.length - 1;       // yavaşlık görülünce iner, oturum boyunca çıkmaz
  var known = null;                 // bu oturumda ölçülmüş düzey
  var base = null;                  // karsız gecikme; uygulama her açıldığında bir kez ölçülür
  var timer = null;
  var keyTimer = null;
  var frame = null;
  var lastKey = 0;
  var keys = [];
  var blamed = null;                // { ms, lv }: tuş yavaş diye kar azaltılmadan önceki ortanca ve düzey; sonraki beş tuşta sınanır
  var deaf = false;                 // suç karda çıkmadı, tuşlara bakılmaz
  var last = { late: null, fps: null, key: null, why: '' };

  function now() { return new Date().getTime(); }
  function sorted(list) { return list.slice(0).sort(function (a, b) { return a - b; }); }
  function part(n) { return n - Math.floor(n); }
  function note(text) { if (opts.log) { opts.log('kar: ' + text); } }

  /* Altın oranla dağıtılır: kaç tane olursa olsun ekrana eşit yayılır. spread: havada başlasın. */
  function flake(i, spread) {
    var kind = KINDS[i % 6 === 5 ? 2 : (i % 2)];
    var n = document.createElement('img');     // belgeye göre new Image() bellek sızdırır
    var time = kind.time + 5 * part(i * 0.382);
    var delay = spread ? -time * part(i * 0.755 + 0.1) : 6 * part(i * 0.569);
    var x = 10 + (WIDTH - 40) * part(i * 0.618 + 0.21);
    /* Sütununa göre yol: yanlar, sekmelerin altı, kanal adı ile saatin arası. */
    n.className = x < 320 || x > 950 ? 'sa' : (x > 600 && x < 830 ? 'sc' : 'sb');
    if (n.className === 'sb') { time *= 0.7; }
    n.width = n.height = kind.size;
    n.alt = '';
    n.style.left = Math.round(x) + 'px';
    n.style.webkitAnimationDuration = n.style.animationDuration = time.toFixed(1) + 's';
    n.style.webkitAnimationDelay = n.style.animationDelay = delay.toFixed(1) + 's';
    n.src = 'assets/' + kind.src;
    return n;
  }
  function drop() { EKA.ui.drop(flakes.pop()); }
  function set(n, spread) {
    lv = Math.max(0, Math.min(n, COUNT.length - 1));
    while (flakes.length > COUNT[lv]) { drop(); }
    while (flakes.length < COUNT[lv]) { flakes.push(box.appendChild(flake(flakes.length, spread))); }
  }
  function calm(on) { if (opts.decor) { EKA.ui.toggle(opts.decor, 'calm', on); } }
  function lower(why) {
    blamed = null;
    set(lv - 1);
    cap = known = lv;
    last.why = why;
    calm(lv === 0);
    note(why + ', ' + COUNT[lv] + ' taneye indi');
  }

  /* count kez STEP ms bekler, ne kadar geç uyandığını toplar. Tuşa basılan anlar sayılmaz. */
  function probe(count, done) {
    var late = [];
    var frames = 0;
    var from = now();
    var due = from + STEP;
    var ask = window.webkitRequestAnimationFrame;
    clearTimeout(timer);
    function count1() { frames += 1; frame = ask.call(window, count1); }
    function tick() {
      var t = now();
      var d = t - due;
      /* Saat ayarı değişirse ölçü anlamsızdır. */
      if (d > -STEP && d < 5000 && t - lastKey > QUIET) { late.push(Math.max(0, d)); }
      if (late.length < count) { due = now() + STEP; timer = setTimeout(tick, STEP); return; }
      timer = null;
      endFrames();
      var sum = 0;
      for (var i = 0; i < late.length; i += 1) { sum += late[i]; }
      done({ avg: Math.round(sum / late.length), high: sorted(late)[Math.floor(late.length * 0.9)], fps: frames > 1 ? Math.round(frames * 1000 / Math.max(1, t - from)) : null });
    }
    endFrames();
    if (ask) { frame = ask.call(window, count1); }
    timer = setTimeout(tick, STEP);
  }
  function endFrames() {
    var end = window.webkitCancelAnimationFrame || window.webkitCancelRequestAnimationFrame;
    if (frame !== null && end) { end.call(window, frame); }
    frame = null;
  }
  function slow(r) {
    var idle = base || 0;
    last.late = r.avg;
    last.fps = r.fps;
    return r.avg > idle + LATE || r.high > idle + SPIKE || (r.fps !== null && r.fps < MIN_FPS);
  }
  function later(ms, fn) { clearTimeout(timer); timer = setTimeout(fn, ms); }

  /* Bir kötü ölçüm rastlantı olabilir (hava durumu geldi, logo çözüldü); ikincisi düzeyi indirir. */
  function judge(grow, again) {
    later(400, function () {
      probe(16, function (r) {
        if (slow(r)) {
          if (!again) { judge(grow, true); return; }
          lower('gecikme ' + r.avg + ' ms, ' + r.fps + ' kare');
          if (lv > 0) { judge(false); } else { finish(); }
          return;
        }
        if (grow && lv < cap) { set(lv + 1); judge(true); return; }
        finish();
      });
    });
  }
  function finish() {
    known = lv;
    calm(lv === 0);
    note(COUNT[lv] + ' tane, gecikme ' + last.late + ' ms (boşta ' + base + '), ' + last.fps + ' kare');
    if (opts.done) { opts.done(lv); }
  }

  function start(container, options) {
    if (box && box.parentNode === container) { return; }
    stop();
    opts = options || {};
    if (known === null && typeof opts.level === 'number') { known = Math.max(0, Math.min(Math.floor(opts.level), COUNT.length - 1)); }
    box = document.createElement('div');
    box.className = 'snowbox';
    container.appendChild(box);                // en sonda: bkz. snow.css
    keys = [];
    calm(base !== null && known === 0);
    /* Boştaki gecikme bu oturumda ölçüldüyse hemen başlar; düzey de belliyse aynı düzeyle. */
    if (base !== null) {
      if (known !== 0) { set(known || 1, known !== null); judge(known === null); }
      return;
    }
    /* Ekran yeni kuruldu, kanal listesi de okunuyor olabilir; onlar bitsin, sonra karsız gecikme ölçülsün. */
    later(500, function begin() {
      if (opts.busy && opts.busy()) { later(500, begin); return; }
      probe(10, function (r) {
        base = Math.min(r.avg, 40);
        /* Geçen seferki düzeyle, ekrana yayılmış başlar. Yine çoğalabilir: bir defalık yavaşlık kalıcı olmasın. */
        set(known || 1, known !== null);
        judge(true);
      });
    });
  }
  function stop() {
    clearTimeout(timer);
    clearTimeout(keyTimer);
    timer = keyTimer = null;
    endFrames();
    if (!box) { return; }
    while (flakes.length) { drop(); }
    if (box.parentNode) { box.parentNode.removeChild(box); }
    box = null;
    lv = 0;
  }
  /* Tuşun işi, yerleşim ve boyama bitene kadar geçen süre. Aynı anda tek ölçüm yapılır. */
  function key() {
    var from = now();
    lastKey = from;
    if (!box || keyTimer !== null) { return; }
    keyTimer = setTimeout(function () {
      keyTimer = null;
      var d = now() - from - KEY_WAIT;
      if (d < 0 || d > 5000) { return; }
      keys.push(d);
      if (keys.length > 5) { keys.shift(); }
      last.key = sorted(keys)[Math.floor(keys.length / 2)];
      if (keys.length < 5 || deaf) { return; }
      var was = blamed;
      blamed = null;
      if (was && last.key > was.ms * 0.85) {
        deaf = true;
        cap = COUNT.length - 1;
        set(was.lv, true);
        known = lv;
        calm(false);
        note('tuşlar kar azalınca hızlanmadı, geri kondu');
        return;
      }
      /* Tek adımda altı taneye iner: fark ancak böyle ölçülür, tuş da hemen hızlanır. */
      if (last.key > KEY_SLOW && lv > 0) {
        was = { ms: last.key, lv: lv };
        keys = [];
        lv = Math.min(lv, 2);
        lower('tuş ' + last.key + ' ms');
        blamed = was;
      }
    }, KEY_WAIT);
  }
  function measure() { if (box && lv > 0 && timer === null) { judge(false); } }
  function level() { return box ? lv : (known === null ? 0 : known); }
  function reset() { known = null; cap = COUNT.length - 1; blamed = null; deaf = false; }
  function stats() {
    if (known === null && last.late === null) { return 'ölçülmedi'; }
    return COUNT[known === null ? lv : known] + ' tane, gecikme ' + (last.late === null ? '?' : last.late) + '/' + (base === null ? '?' : base) + ' ms' +
      (last.fps === null ? '' : ', ' + last.fps + ' kare/sn') + (last.key === null ? '' : ', tuş ' + last.key + ' ms') + (last.why ? ' (' + last.why + ')' : '');
  }
  return { start: start, stop: stop, key: key, measure: measure, reset: reset, level: level, stats: stats,
    busy: function () { return timer !== null || keyTimer !== null || frame !== null; } };
}());
