/*
 * Haber başlıkları. Akışları televizyon doğrudan yayıncıdan alır; yalnız ana ekran açıkken, sırayla ve seyrek sorar.
 * Resim indirilmez. Bağlantı telefonunki olduğu için günlük üst sınır vardır.
 */
EKA.news = (function () {
  var MIN = 60000;
  var HOUR = 60 * MIN;
  var KEEP = 6 * HOUR;
  var OLDEST = 36 * HOUR;
  var WAIT = 3000;           // açılışta önce ekran çizilsin
  var DAILY = 500000;
  var LONGEST = 60000;       // karakter; en uzun akış 35 bin
  var LIMIT = 12;
  var PART = { Range: 'bytes=0-11999' };
  /* ways: denenecek yollar; ilk 12 KB'ı vermeyen sunucudan bütünü istenir. BBC metni kesilmeden yazılmak zorunda. */
  var SOURCES = [
    /* site: karekod yalnız kaynağın kendi adresine çizilir. BBC HTTP'den de veriyor, adres yolda değiştirilebilir. */
    { id: 'bbc', name: 'BBC News Türkçe', every: 30 * MIN, site: /^https?:\/\/(www\.)?bbc\.(com|co\.uk)\//, ways: [{ url: 'http://feeds.bbci.co.uk/turkce/rss.xml' }, { url: 'https://feeds.bbci.co.uk/turkce/rss.xml' }] },
    { id: 'euronews', name: 'Euronews', every: HOUR, site: /^https?:\/\/([a-z]+\.)?euronews\.com\//, ways: [{ url: 'https://tr.euronews.com/rss', headers: PART }, { url: 'https://tr.euronews.com/rss' }] },
    /* Türkiye saatini "GMT" diye yazıyor. */
    { id: 'cnnturk', name: 'CNN Türk', every: HOUR, site: /^https?:\/\/(www\.)?cnnturk\.com\//, summary: 400, shift: -3 * HOUR, skip: /canli izle|hangi kanalda|ne zaman|saat kacta|\bkac gun\b/,
      ways: [{ url: 'https://www.cnnturk.com/feed/rss/turkiye/news', headers: PART }, { url: 'https://www.cnnturk.com/feed/rss/turkiye/news' }] }
  ];
  var saved = { day: '', used: 0, src: {} };    // src[id]: { time, list, tag, way }
  var tried = {};
  var fails = {};
  var notes = {};
  var busy = false;
  var open = false;
  var timer = null;
  var say = null;
  var shown = '[]';

  function on() { return EKA.data.setting('news') === true; }
  function init() {
    var v = EKA.cache.get('news');
    saved = v && v.src ? v : { day: '', used: 0, src: {} };
    for (var i = 0; i < SOURCES.length; i += 1) {
      var id = SOURCES[i].id;
      if (!saved.src[id] || !saved.src[id].list) { saved.src[id] = { time: 0, list: [], tag: '', way: 0 }; }
    }
  }
  function list() {
    var now = EKA.net.now();
    function fresh(h) { return now - h.time < OLDEST; }      // hiç yenilenmeyen akış da "değişmedi" der
    var lists = [];
    for (var i = 0; on() && i < SOURCES.length; i += 1) {
      var s = saved.src[SOURCES[i].id];
      if (now >= s.time && now - s.time < KEEP) { lists.push(s.list.filter(fresh)); }
    }
    var out = EKA.feed.merge(lists, LIMIT);
    for (i = 0; i < out.length; i += 1) {
      var h = out[i];
      var ago = EKA.feed.ago(h.time, now);
      out[i] = { title: h.title, summary: h.summary, link: h.link, time: h.time, source: h.source, ago: ago, short: h.source + ' · ' + ago.replace(/^(\d.*) önce$/, '$1') };
    }
    return out;
  }
  function tell() {
    var now = JSON.stringify(list());
    if (now === shown || !say) { return; }
    shown = now;
    say();
  }

  function due(s, now) {
    var got = saved.src[s.id].time;
    var wait = fails[s.id] ? Math.min(60, 5 * Math.pow(2, fails[s.id])) * MIN : 0;    // 10, 20, 40, 60 dk
    if (tried[s.id] && now >= tried[s.id] && now - tried[s.id] < wait) { return false; }
    return now < got || now - got >= s.every;
  }
  /* Yeni günde sayaç sıfırlanır, her kaynak en ucuz yoldan yeniden denenir. */
  function newDay(now) {
    var day = EKA.football.day(now);
    if (saved.day === day) { return; }
    saved.day = day;
    saved.used = 0;
    for (var id in saved.src) { if (saved.src.hasOwnProperty(id)) { saved.src[id].way = 0; } }
  }
  function next() {
    var now = EKA.net.now();
    timer = null;
    newDay(now);
    for (var i = 0; !busy && open && on() && saved.used < DAILY && i < SOURCES.length; i += 1) {
      if (due(SOURCES[i], now)) { ask(SOURCES[i]); }
    }
  }
  function ask(s) {
    var mine = saved.src[s.id];
    var ways = [];
    for (var i = 0; i < s.ways.length; i += 1) {
      var h = {};
      for (var k in s.ways[i].headers) { if (s.ways[i].headers.hasOwnProperty(k)) { h[k] = s.ways[i].headers[k]; } }
      if (mine.tag && i === mine.way) { h['If-None-Match'] = mine.tag; }
      ways.push({ url: s.ways[i].url, headers: h, timeout: 12000 });
    }
    busy = true;
    tried[s.id] = EKA.net.now();
    EKA.net.first(ways, mine.way, function (text) {
      /* Türkçe harf iki bayttır; başlıklar ve bağlantı kurma payıyla. */
      saved.used += Math.round(text.length * 1.1) + 5000;
      var got = EKA.feed.parse(text.substring(0, LONGEST), { source: s.name, now: EKA.net.now(), summary: s.summary, shift: s.shift, skip: s.skip, site: s.site });
      return got.length ? got.slice(0, LIMIT) : null;
    }, function () { return open && on(); }, function (r, got, way) {
      busy = false;
      tried[s.id] = EKA.net.now();
      if (got || r.kind === 'same') {
        fails[s.id] = 0;
        notes[s.id] = '';
        mine.time = tried[s.id];
      } else {
        fails[s.id] = (fails[s.id] || 0) + 1;
        notes[s.id] = s.name + ': ' + EKA.net.brief(r);
        mine.tag = '';
      }
      if (got) { mine.list = got; mine.tag = r.etag; mine.way = way; }
      /* 304 ve bağlantı hatası dosyaya yazılmaz: değişen bir şey yok. */
      if (r.kind === 'ok') { EKA.cache.set('news', saved); }
      tell();
      /* Sıradaki kaynak hemen arkasından: kartlar okunurken yer değiştirmesin. */
      if (open && !timer) { timer = setTimeout(next, 500); }
    });
  }

  return {
    init: init, on: on, list: list,
    update: function (cb) {
      say = cb;
      if (!open) { open = true; timer = setTimeout(next, WAIT); } else if (!timer) { next(); }
      tell();
    },
    stop: function () { clearTimeout(timer); timer = null; open = false; say = null; },
    note: function () {
      var out = [];
      for (var i = 0; on() && i < SOURCES.length; i += 1) { if (notes[SOURCES[i].id]) { out.push(notes[SOURCES[i].id]); } }
      return on() && saved.used >= DAILY ? 'Günlük veri sınırı doldu' : out.join('; ');
    }
  };
}());
