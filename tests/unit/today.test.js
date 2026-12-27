'use strict';
/* Ana ekranın verisi (haber, maç, hava): sahte saat ve sahte ağla. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load, ROOT } = require('./helpers');

const MIN = 60000;
const H = 60 * MIN;
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);

/* tv.now: gerçek saat; tv.off: televizyonun saatindeki hata. tv.answer(adres, istek) -> { status, text } ya da null (bağlantı yok). */
function open(iso, settings, off) {
  const tv = { now: Date.parse(iso), off: off || 0, hits: [], writes: [], answer: () => null, header: true, hold: null };
  const w = load('', 'apps/ekatv/app.json');
  w.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [tv.now + tv.off])); } };
  let timers = [];
  w.setTimeout = (fn, ms) => { const t = { fn, at: tv.now + ms }; timers.push(t); return t; };
  w.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
  w.XMLHttpRequest = function () {
    const x = { headers: {}, readyState: 0, status: 0, responseText: '' };
    let reply = null;
    x.open = (m, url) => { x.url = url; };
    x.setRequestHeader = (k, v) => { x.headers[k] = v; };
    x.getResponseHeader = (k) => (!reply || !tv.header ? null : { Date: new Date(tv.now).toUTCString(), ETag: reply.etag || null }[k]);
    x.abort = () => {};
    x.send = () => {
      tv.hits.push(x.url);
      tv.last = x;
      const go = () => {
        reply = tv.answer(x.url, x);
        x.status = reply ? reply.status || 200 : 0;
        x.responseText = reply ? reply.text || '' : '';
        x.readyState = 4;
        if (x.onreadystatechange) { x.onreadystatechange(); }
      };
      if (tv.hold) { tv.hold.push(go); } else { go(); }
    };
    return x;
  };
  const start = () => { for (const f of ['data', 'weather', 'news', 'matches']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/ekatv/src', f + '.js'), 'utf8'), w, { filename: f }); w.EKA.data.init(); w.EKA.weather.init(); w.EKA.news.init(); w.EKA.matches.init(); };
  const set = w.EKA.cache.set;
  w.EKA.cache.set = (k, v) => { tv.writes.push(k); set(k, JSON.parse(JSON.stringify(v))); };
  w.EKA.store.set('settings', settings || {});
  start();
  /* Her 20 saniyede bir çalışan ana döngü */
  tv.run = (ms, step) => {
    for (const end = tv.now + ms; tv.now < end;) {
      tv.now += 20000;
      const due = timers.filter((t) => t.at <= tv.now);
      timers = timers.filter((t) => t.at > tv.now);
      due.forEach((t) => t.fn());
      step();
    }
  };
  tv.restart = start;
  tv.EKA = w.EKA;
  return tv;
}

const stamp = (ms) => new Date(ms).toUTCString();
const feed = (tv, n, name) => ({ etag: '"' + name + '"', text: '<rss><channel>' + Array.from({ length: n }, (_, i) => '<item><title>' + name + ' haberi ' + i + '</title><description>' + 'Özet. '.repeat(100) + '</description><link>https://' + name + '.example/' + i +
  '</link><pubDate>' + stamp(tv.start - (i + 1) * 12 * MIN) + '</pubDate></item>').join('') + '</channel></rss>' });
const host = (url) => new URL(url).protocol[4] + new URL(url).hostname;
const news = (tv, says) => () => tv.EKA.news.update(() => says && says.push(tv.EKA.news.list().length));
function newsTv(settings, off) {
  const tv = open('2026-12-27T15:00:00Z', settings, off);
  tv.start = tv.now;
  tv.answer = (url, x) => {
    if (x.headers['If-None-Match'] && tv.same) return { status: 304 };
    if (url.includes('bbci')) return feed(tv, 3, 'bbc');
    if (url.includes('euronews')) return feed(tv, 20, 'euro');
    return { text: feed(tv, 2, 'cnn').text.replace(/<pubDate>(.*?)<\/pubDate>/g, (_, d) => '<pubDate>' + stamp(Date.parse(d) + 3 * H) + '</pubDate>') };
  };
  return tv;
}

test('ağ: başlıklar gider, Date ve ETag döner, 304 "aynı" demektir', () => {
  const tv = open('2026-12-27T15:00:00Z');
  const get = (status) => { let r; tv.answer = () => ({ status, text: 'x', etag: '"e"' }); tv.EKA.net.request({ url: 'http://a.example/', headers: { Range: 'bytes=0-9' } }, (a) => { r = a; }); return r; };
  same([get(200).kind, get(206).kind, get(304).kind, get(404).kind], ['ok', 'ok', 'same', 'http']);
  same([get(200).date, get(200).etag, tv.last.headers], [tv.now, '"e"', { Range: 'bytes=0-9' }]);
  tv.header = false;
  same([get(200).date, get(200).etag], [null, '']);
});

test('haber: üç kaynak sırayla, ilk istek üç saniyeden önce değil, liste karışık ve en çok on iki', () => {
  const tv = newsTv();
  const says = [];
  news(tv, says)();
  assert.strictEqual(tv.hits.length, 0);
  tv.run(2 * MIN, news(tv, says));
  same(tv.hits.map(host), [':feeds.bbci.co.uk', 'str.euronews.com', 'swww.cnnturk.com']);
  same([says[0], says[says.length - 1]], [3, 12]);
  const l = tv.EKA.news.list();
  same([l[0].source, l[0].ago, l[0].short, l[1].short, l[2].source], ['BBC News Türkçe', '14 dk önce', 'BBC News Türkçe · 14 dk', 'Euronews · 14 dk', 'CNN Türk']);
  assert.strictEqual(l[0].summary.length, 599, 'BBC metni kesilmez');
  assert.ok(l[2].summary.length <= 400);
  assert.strictEqual(tv.last.headers.Range, 'bytes=0-11999');
  assert.strictEqual(tv.EKA.news.note(), '');
});

test('haber: dört saat açık ekran, istek sayısı; 304 dosyaya yazılmaz; kapalıyken istek yok', () => {
  const tv = newsTv();
  tv.same = true;
  tv.run(4 * H, news(tv));
  assert.strictEqual(tv.hits.length, 8 + 4 + 4);
  assert.strictEqual(tv.writes.length, 3 + 3, 'yalnız CNN Türk etiket vermiyor');
  assert.ok(tv.EKA.news.list().length);
  const off = newsTv({ news: false });
  off.run(H, news(off));
  same([off.hits.length, off.EKA.news.list().length, off.EKA.news.note()], [0, 0, '']);
});

test('haber: ağ yoksa seyrek dener, eski liste altı saat sonra gizlenir, yeniden açılışta saklanan liste gelir', () => {
  const tv = newsTv();
  const says = [];
  tv.run(2 * MIN, news(tv, says));
  tv.answer = () => null;
  tv.hits.length = tv.writes.length = 0;
  tv.run(5 * H, news(tv, says));
  assert.ok(tv.hits.length < 50, String(tv.hits.length));
  assert.strictEqual(tv.writes.length, 0);
  assert.match(tv.EKA.news.note(), /^BBC News Türkçe: bağlantı kurulamadı; Euronews/);
  tv.restart();
  assert.strictEqual(tv.EKA.news.list().length, 12);
  tv.run(H, news(tv, says));
  same([tv.EKA.news.list().length, says[says.length - 1]], [0, 0]);
});

test('haber: çalışan yol hatırlanır, parça vermeyen sunucudan bütünü istenir, HTML sayfası haber sayılmaz', () => {
  const tv = newsTv();
  const real = tv.answer;
  tv.answer = (url, x) => (url.startsWith('http:') || x.headers.Range ? { text: '<html>Giriş yapın</html>' } : real(url, x));
  tv.run(2 * MIN, news(tv));
  assert.strictEqual(tv.hits.length, 6);
  assert.strictEqual(tv.EKA.news.list().length, 12);
  tv.run(65 * MIN, news(tv));
  assert.strictEqual(tv.hits.length, 6 + 4, 'ikinci turda tek istek yeter');
  tv.answer = () => ({ text: '<html>' });
  tv.run(H, news(tv));
  assert.strictEqual(tv.EKA.news.list().length, 12, 'bozuk cevap eski listeyi silmez');
  assert.match(tv.EKA.news.note(), /okunamadı/);
});

test('haber: arama tuzağı başlık atılır, "birkaç gün" atılmaz; karekod yalnız kaynağın kendi adresine', () => {
  const tv = newsTv();
  const items = [['YILBAŞI TATİLİ KAÇ GÜN?', 'https://www.cnnturk.com/a'], ['Yağış birkaç gün sürecek', 'https://www.cnnturk.com/b'], ['Yabancı adres', 'https://baska.example/c']];
  tv.answer = (url) => ({ text: '<rss><channel>' + (url.includes('cnnturk') ? items : []).map((h) => '<item><title>' + h[0] + '</title><link>' + h[1] + '</link><pubDate>' + stamp(tv.now + 2 * H) + '</pubDate></item>').join('') + '</channel></rss>' });
  tv.run(2 * MIN, news(tv));
  same(tv.EKA.news.list().map((h) => h.title + ' ' + h.link), ['Yağış birkaç gün sürecek https://www.cnnturk.com/b', 'Yabancı adres ']);
});

test('haber: devasa cevap kesilerek okunur, günlük sınır dolunca durur, ertesi gün sürer', () => {
  const tv = newsTv();
  const big = feed(tv, 5, 'dev').text + ' '.repeat(300000);
  tv.answer = () => ({ text: big });
  tv.run(4 * H, news(tv));
  assert.strictEqual(tv.hits.length, 2);
  assert.strictEqual(tv.EKA.news.note(), 'Günlük veri sınırı doldu');
  tv.run(3 * H, news(tv));
  assert.strictEqual(tv.hits.length, 4, 'gece yarısı sayaç sıfırlanır');
});

test('haber: ekran kapanınca süren istek biter, yenisi ve yedek yol başlamaz, ekrana haber verilmez', () => {
  const tv = newsTv();
  const says = [];
  tv.hold = [];
  tv.run(40000, news(tv, says));
  assert.strictEqual(tv.hits.length, 1);
  tv.EKA.news.stop();
  tv.answer = () => null;
  tv.hold.shift()();
  same([tv.hits.length, says.length], [1, 0]);
  tv.run(H, () => {});
  assert.strictEqual(tv.hits.length, 1);
  news(tv)();
  tv.EKA.news.stop();
  tv.run(MIN, () => {});
  assert.strictEqual(tv.hits.length, 1, 'üç saniye dolmadan kapanan ekran istek bırakmaz');
});

test('haber: televizyonun saati bir saat ya da bir gün şaşsa da yaş doğrudur, saat hatası saklanır', () => {
  for (const off of [H, -H, 24 * H, -24 * H]) {
    const tv = newsTv({}, off);
    tv.run(3 * MIN, news(tv));
    assert.strictEqual(tv.EKA.news.list()[0].ago, '15 dk önce', String(off / H));
    tv.restart();
    assert.strictEqual(tv.EKA.net.now(), tv.now);
    tv.off = 0;
    tv.answer = () => ({ status: 500 });
    tv.run(2 * H, news(tv));
    assert.strictEqual(tv.EKA.net.now(), tv.now, 'saat düzelince düzeltme de kalkar');
  }
});

/* ---------------------------------------------------------------- maçlar */

const START = Date.parse('2027-01-16T17:00:00Z');
const espn = (o) => ({ id: '7', uid: 's:600~l:3946~e:7', date: new Date(o.time || START).toISOString(), competitions: [{ timeValid: true, status: { displayClock: (o.min || 0) + "'", type: { name: o.half ? 'STATUS_HALFTIME' : 'X', state: o.state || 'pre', completed: o.state === 'post' } },
  competitors: [{ homeAway: 'home', score: String(o.hs || 0), team: { id: '432' } }, { homeAway: 'away', score: String(o.as || 0), team: { id: '436' } }] }] });
/* tv.match: o anki maç durumu */
function matchTv(settings, iso, off) {
  const tv = open(iso || '2027-01-16T13:47:30Z', settings, off);
  tv.match = {};
  tv.events = [];
  tv.answer = (url) => {
    if (url.includes('fifa')) return { text: '{"Results":[]}' };
    if (url.includes('/all/teams/')) return { text: JSON.stringify({ team: { nextEvent: url.endsWith('/432') && tv.now < START ? [espn(tv.match)] : [] } }) };
    if (/scoreboard\/7$/.test(url)) return { text: JSON.stringify(espn(tv.match)) };
    return { text: JSON.stringify({ leagues: [{ calendarType: 'day', calendar: ['2027-01-16T07:00Z', '2027-05-30T07:00Z'] }], events: tv.empty ? [] : [espn(tv.match)] }) };
  };
  tv.EKA.matches.onEvent = (e) => tv.events.push(e.type + (e.side ? ':' + e.side : '') + ' ' + e.view.hs + '-' + e.view.as);
  tv.EKA.data.setChannels(['TRT 1', 'beIN SPORTS 2', 'beIN SPORTS 1', 'beIN SPORTS 1 HD'].map((name, i) => tv.EKA.channels.normalize({ name, major: i + 1, minor: 0 })));
  return tv;
}
const tick = (tv, visible, says) => () => tv.EKA.matches.update(visible, () => says && says.push(1));

test('maç: takım sorulmadıysa ya da "yok" ise hiçbir istek gitmez', () => {
  for (const team of ['', 'yok', 'silinmistakim']) {
    const tv = matchTv({ team });
    tv.run(team === 'silinmistakim' ? 20000 : 5 * H, tick(tv, true));
    if (team !== 'silinmistakim') { same([tv.hits.length, tv.EKA.matches.main(), tv.EKA.matches.list(), tv.EKA.matches.note()], [0, null, [], '']); }
    assert.ok(!tv.hits.some((u) => u.includes('undefined')));
  }
  const tv = matchTv({ team: 'hepsi' });
  tv.run(5 * MIN, tick(tv, true));
  assert.ok(tv.hits.length > 0 && !tv.hits.some((u) => u.endsWith('/teams/432')));
  same([tv.EKA.matches.main().mine, tv.EKA.matches.main().home.name], [false, 'Galatasaray']);
});

test('maç: seçici sırası', () => {
  const t = matchTv().EKA.matches.teams();
  same([t.length, t[0].key, t[1].name, t[5].name, t[20].key], [21, 'hepsi', 'Galatasaray', 'Türkiye', 'yok']);
});

test('maç: başlamadan önceki görünüm, kanallar, kalan süre', () => {
  const tv = matchTv({ team: 'gs' });
  const says = [];
  tv.run(20000, tick(tv, true, says));
  assert.match(tv.hits[0], /teams\/432$/, 'önce takımın maçı');
  const v = tv.EKA.matches.main();
  same([v.id, v.league, v.home.name, v.away.short, v.mine, v.state, v.live, v.hs, v.clock, v.status, v.when, v.until, v.stale, v.network, v.today, v.time === START],
    ['espn:7', 'Süper Lig', 'Galatasaray', 'FB', true, 'pre', false, null, '20:00', '', 'Bugün 20:00', '3 saat 12 dk sonra', '', 'beIN SPORTS', true, true]);
  same(v.channels.map((c) => c.name), ['beIN SPORTS 1 HD', 'beIN SPORTS 2']);
  assert.strictEqual(says.length, 1);
  tv.run(3 * H + 9 * MIN, tick(tv, true));
  assert.strictEqual(tv.EKA.matches.main().until, 'Birazdan');
});

test('maç akşamı canlı yayında: başlangıç, gol ve bitiş birer kez; az istek; dakika için dosyaya yazılmaz', () => {
  const tv = matchTv({ team: 'gs' });
  tv.run(5 * MIN, tick(tv, true));
  tv.hits.length = tv.writes.length = 0;
  tv.run(5 * H, () => {
    const min = Math.floor((tv.now - START) / MIN);
    tv.match = min < 1 ? {} : { state: min > 110 ? 'post' : 'in', min, half: min > 45 && min < 60, hs: min >= 30 ? 1 : 0, as: min >= 80 ? 1 : 0 };
    if (min === 50) { tv.match.hs = 0; }      // önbellekten gelen eski skor
    tv.EKA.matches.update(false, () => assert.fail('ekran kapalıyken çizim istenmez'));
  });
  same(tv.events, ['start 0-0', 'goal:home 1-0', 'goal:away 1-1', 'end 1-1']);
  assert.ok(tv.hits.length > 40 && tv.hits.length < 60, String(tv.hits.length));
  assert.ok(tv.hits.every((u) => /\/tur\.1\/scoreboard\/7$/.test(u)));
  assert.ok(tv.writes.length <= 10, String(tv.writes.length));
});

test('maç: ilk cevap, uzun aradan sonraki cevap, kapalı ayar ve başka takım haber üretmez', () => {
  const live = (tv, hs) => { tv.match = { state: 'in', min: 20, hs }; };
  let tv = matchTv({ team: 'gs' }, '2027-01-16T17:20:00Z');
  live(tv, 1);
  tv.run(5 * MIN, tick(tv, true));
  tv.EKA.matches.update(false);
  tv.now += 30 * MIN;
  live(tv, 3);
  tv.run(MIN, tick(tv, true));
  same([tv.events, tv.EKA.matches.main().hs], [[], 3]);
  live(tv, 4);
  tv.run(4 * MIN, tick(tv, true));
  same(tv.events, ['goal:home 4-0']);
  tv.restart();
  tv.EKA.matches.onEvent = (e) => tv.events.push(e);
  live(tv, 5);
  tv.run(4 * MIN, tick(tv, true));
  assert.strictEqual(tv.events.length, 1, 'uygulama yeniden açılınca eski gol haber olmaz');
  for (const s of [{ team: 'gs', goals: false }, { team: 'kon' }]) {
    tv = matchTv(s, '2027-01-16T17:20:00Z');
    live(tv, 0);
    tv.run(5 * MIN, tick(tv, true));
    live(tv, 1);
    tv.run(5 * MIN, tick(tv, true));
    same(tv.events, []);
    tv.hits.length = 0;
    tv.run(H, tick(tv, false));
    assert.strictEqual(tv.hits.length, 0);
  }
});

test('maç: uzatmaya giden maçta da müzik beklenir, bitince beklenmez', () => {
  const tv = matchTv({ team: 'gs' }, '2027-01-16T19:30:00Z');
  tv.match = { state: 'in', min: 118, hs: 1, as: 1 };
  tv.run(8 * MIN, tick(tv, true));
  assert.ok(tv.now - START > 150 * MIN && tv.EKA.matches.playing());
  tv.match = { state: 'post', min: 120, hs: 1, as: 1 };
  tv.run(4 * MIN, tick(tv, true));
  assert.ok(!tv.EKA.matches.playing());
});

test('maç: ağ kopunca skor canlı görünmez, geri gelince düzelir; HTTPS olmazsa HTTP ve bu hatırlanır', () => {
  const tv = matchTv({ team: 'gs' }, '2027-01-16T17:20:00Z');
  const real = tv.answer;
  tv.match = { state: 'in', min: 20, hs: 1 };
  tv.answer = (url) => (url.startsWith('https://site') ? null : real(url));
  tv.run(5 * MIN, tick(tv, true));
  same([tv.EKA.matches.main().live, tv.EKA.matches.main().status], [true, '20. dakika']);
  assert.strictEqual(tv.hits.filter((u) => u.startsWith('https://site')).length, 1);
  tv.answer = () => null;
  tv.hits.length = 0;
  tv.run(H, tick(tv, true));
  assert.ok(tv.hits.length < 60, String(tv.hits.length));
  const v = tv.EKA.matches.main();
  same([v.live, v.hs], [false, 1]);
  assert.match(v.stale, /^20:2\d itibarıyla$/);
  assert.match(tv.EKA.matches.note(), /^Lig maçları: bağlantı kurulamadı/);
  tv.answer = real;
  tv.run(H, tick(tv, true));
  same([tv.EKA.matches.main().live, tv.EKA.matches.note()], [true, '']);
});

test('maç: ertelenip günden düşen maç kaybolur; bozuk cevap eldekini silmez', () => {
  const tv = matchTv({ team: 'gs' });
  tv.run(5 * MIN, tick(tv, true));
  const real = tv.answer;
  tv.answer = () => ({ text: '<html>' });
  tv.run(H, tick(tv, true));
  assert.ok(tv.EKA.matches.main());
  tv.answer = real;
  tv.empty = true;
  tv.EKA.cache.set('matches', { ...tv.EKA.cache.get('matches'), tried: { 'next/gs': tv.now, 'next/tr': tv.now }, fails: {} });
  tv.restart();
  tv.run(5 * MIN, tick(tv, true));
  assert.strictEqual(tv.EKA.matches.main(), null);
});

test('maç: takım değişince hemen sorulur, eski takımın süren isteği karışmaz', () => {
  const tv = matchTv({ team: 'gs' });
  tv.hold = [];
  tick(tv, true)();
  tv.EKA.matches.choose('ts');
  tv.hold.shift()();
  same([tv.EKA.data.setting('team'), tv.EKA.matches.list()], ['ts', []]);
  tv.hold = null;
  tick(tv, true)();
  assert.match(tv.hits[1], /teams\/997$/);
  tv.EKA.matches.choose('yok');
  tv.hits.length = 0;
  tv.run(H, tick(tv, true));
  assert.strictEqual(tv.hits.length, 0);
});

test('maç: televizyonun saati şaşınca gün ve kalan süre doğru, hatırlatıcı zamanı televizyona göre', () => {
  for (const off of [H, -H, 24 * H, -24 * H]) {
    const tv = matchTv({ team: 'gs' }, undefined, off);
    tv.run(2 * MIN, tick(tv, true));
    const v = tv.EKA.matches.main();
    same([v.when, v.until, v.time - START], ['Bugün 20:00', '3 saat 10 dk sonra', off]);
    assert.ok(tv.hits.length < 12);
  }
});

/* ---------------------------------------------------------------- hava */

function weatherTv(iso, days) {
  const tv = open(iso, { city: 'Ankara' });
  const time = days.map((d) => d[0]);
  const daily = { time, weather_code: days.map((d) => d[1]), temperature_2m_max: days.map((d) => d[2]), temperature_2m_min: days.map((d) => d[3]), precipitation_probability_max: days.map((d) => d[4]) };
  tv.answer = () => ({ text: JSON.stringify({ current: { temperature_2m: 10.6, weather_code: 61 }, daily }) });
  return tv;
}
const DAYS = [['2026-12-30', 61, 11.7, 5.2, 70], ['2026-12-31', 71, 3.4, -2.6, null], ['2027-01-01', 3, 1, -4.4, 10]];

test('hava: il seçilmeden istek yok; bugün ve yarın', () => {
  const none = open('2026-12-30T10:00:00Z');
  none.EKA.weather.update(() => {});
  same([none.hits.length, none.EKA.weather.day()], [0, null]);
  const tv = weatherTv('2026-12-30T20:50:00Z', DAYS);
  tv.EKA.weather.update(() => {});
  assert.match(tv.hits[0], /^https:.*&daily=.*&forecast_days=3&latitude=39\.92&longitude=32\.85$/);
  assert.strictEqual(tv.EKA.weather.text(), '11° Yağmurlu');
  same(tv.EKA.weather.day(), { city: 'Ankara', now: '11°', sky: 'Yağmurlu', max: 12, min: 5, rain: 70, tomorrow: { max: 3, min: -3, sky: 'Karlı', rain: null } });
  tv.now += 20 * MIN;
  same([tv.EKA.weather.day().max, tv.EKA.weather.day().tomorrow.max], [3, 1], 'gece yarısından sonra dünün tahmini bugün diye gösterilmez');
  tv.now += H;
  same([tv.EKA.weather.text(), tv.EKA.weather.day()], ['', null], 'bir saatten eski sıcaklık şimdiki gibi gösterilmez');
});

test('hava: günlük bölüm yoksa anlık değer yine yazılır; HTTP yolu açılışlar arasında hatırlanır', () => {
  const tv = weatherTv('2026-12-20T10:00:00Z', DAYS);
  tv.EKA.weather.update(() => {});
  assert.strictEqual(tv.EKA.weather.day(), null);
  assert.strictEqual(tv.EKA.weather.text(), '11° Yağmurlu');
  tv.answer = (url) => (url.startsWith('https') ? null : { text: '{"current":{"temperature_2m":-0.4,"weather_code":null}}' });
  tv.run(4 * H, () => tv.EKA.weather.update(() => {}));
  assert.strictEqual(tv.EKA.weather.text(), '', 'eksik cevap değer sayılmaz');
  tv.answer = (url) => (url.startsWith('https') ? null : { text: '{"current":{"temperature_2m":-0.4,"weather_code":0}}' });
  tv.run(H, () => tv.EKA.weather.update(() => {}));
  assert.strictEqual(tv.EKA.weather.text(), '0° Açık');
  tv.restart();
  tv.hits.length = 0;
  tv.run(H, () => tv.EKA.weather.update(() => {}));
  assert.ok(tv.hits.length && tv.hits.every((u) => u.startsWith('http:')));
});
