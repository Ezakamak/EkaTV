'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');

const F = load('', 'apps/ekatv/app.json').EKA.feed;
const H = 3600000;
const NOW = Date.UTC(2026, 11, 27, 14, 15);
const DATE = 'Sun, 27 Dec 2026 12:00:00 GMT';
const rss = (items) => '<?xml version="1.0"?><rss><channel><title>Kanal</title><link>https://k.example/</link>' + items + '</channel></rss>';
const item = (title, more, date) => '<item><title>' + title + '</title>' + (more || '') + '<pubDate>' + (date || DATE) + '</pubDate></item>';
const parse = (items, o) => F.parse(rss(items), { now: NOW, source: 'Deneme', ...o });
const one = (x, o) => parse(x, o)[0];
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);

test('haber: alanlar, sıra, bağlantı yoksa guid', () => {
  same(parse(item('Eski', '<link>https://a.example/1</link><description>Özet bir.</description>', 'Sun, 27 Dec 2026 10:00:00 GMT') + item('Yeni', '<guid>https://a.example/2</guid>')), [
    { title: 'Yeni', summary: '', link: 'https://a.example/2', time: Date.UTC(2026, 11, 27, 12), source: 'Deneme' },
    { title: 'Eski', summary: 'Özet bir.', link: 'https://a.example/1', time: Date.UTC(2026, 11, 27, 10), source: 'Deneme' }
  ]);
});

test('kesik belge: her uzunlukta hata yok, yarım haber yok', () => {
  const x = rss(item('Bir &amp; iki', '<description><![CDATA[<p>Uzun özet</p>]]></description>') + item('<![CDATA[Üç]]>') + item('Dört', '<link>https://a.example/4</link>'));
  const full = F.parse(x, { now: NOW }).map((h) => JSON.stringify(h));
  assert.strictEqual(full.length, 3);
  for (let i = 0; i <= x.length; i += 1) F.parse(x.slice(0, i), { now: NOW }).forEach((h) => assert.ok(full.includes(JSON.stringify(h)), String(i)));
});

test('XML olmayan cevap boş liste', () => {
  for (const x of ['', '<html><body>Just a moment...</body></html>', 'Error', '{"a":1}']) same(F.parse(x, { now: NOW }), []);
});

test('kaçışlar: sayısal, iki kat, bilinmeyen', () => {
  assert.strictEqual(one(item('Suriye&#039;ye &amp;amp; Irak&amp;#8217;a &#x130;stanbul &quot;A&quot; &foo;')).title, "Suriye'ye & Irak’a İstanbul \"A\" &foo;");
  assert.strictEqual(one(item('&#x1F384; Y&#305;lba&#351;&#305;&#0;&#xD800;')).title, '🎄 Yılbaşı');
  assert.strictEqual(F.clean('5 &lt; 6 ve 7 > 3'), '5 < 6 ve 7 > 3');
});

test('HTML ve betik atılır, CDATA içindeki etiketler taramayı bozmaz', () => {
  const h = one(item('B', '<description>&lt;p&gt;Bir&lt;/p&gt;&lt;p&gt;iki&lt;br/&gt;üç &lt;b&gt;kalın&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;/p&gt;</description>'));
  assert.strictEqual(h.summary, 'Bir iki üç kalın');
  assert.strictEqual(F.clean('&amp;lt;img src=x onerror=alert(1)&amp;gt;Merhaba'), 'Merhaba');
  same(parse('<item><description><![CDATA[a </item><title>sahte</title>]]></description><title><![CDATA[Gerçek]]> haber</title><pubDate>' + DATE + '</pubDate></item>').map((x) => x.title), ['Gerçek haber']);
});

test('tarih biçimleri; okunamayan tarih ve bilinmeyen dilim tahmin edilmez', () => {
  const u = Date.UTC(2026, 11, 27, 12);
  for (const s of [DATE, 'Sun, 27 Dec 2026 15:00:00 +0300', '27 Dec 2026 12:00 Z', 'Sun, 27 Dec 2026 13:00:00 +01:00', 'Sunday, 27 December 2026 07:30:00 -0430']) assert.strictEqual(F.time(s), u, s);
  for (const s of ['dün', '', 'Sun, 27 Dec 2026 12:00:00', 'Sun, 27 Dec 2026 12:00:00 XYZ', 'Sun, 27 Abc 2026 12:00:00 GMT']) assert.strictEqual(F.time(s), 0, s);
});

test('tarihsiz, eski, ileri tarihli, başlıksız, atlanan başlık listeye girmez; shift saati düzeltir', () => {
  same(parse('<item><title>Tarihsiz</title></item>' + item('Eski', '', 'Fri, 25 Dec 2026 12:00:00 GMT') + item('Gelecek', '', 'Sun, 27 Dec 2026 18:00:00 GMT') + item('') + item(' &nbsp; ') + item('Maç ne zaman?')
    , { skip: /ne zaman/ }), []);
  assert.strictEqual(one(item('Yerel saat', '', 'Sun, 27 Dec 2026 17:00:00 GMT'), { shift: -3 * H }).time, Date.UTC(2026, 11, 27, 14));
});

test('kopyalar: büyük/küçük harf, noktalama, izleme parametresi; özet başlıkla aynıysa boş', () => {
  const r = parse(item('İstanbul’da kar!') + item("ISTANBUL'DA KAR") + item('Başka', '<link>https://a.example/1?x=1</link>') + item('Bambaşka', '<link>https://a.example/1?x=2</link>') + item('Aynı şey', '<description>Aynı şey.</description>'));
  same(r.map((h) => h.title + '|' + h.summary), ['İstanbul’da kar!|', 'Başka|', 'Aynı şey|']);
});

test('kesme: cümle, kelime, kısaltma; sınır verilmezse kesilmez', () => {
  const s = 'Birinci cümle burada bitiyor. İkinci cümle ise çok daha uzun olduğu için sınırı aşıyor ve kesilmesi gerekiyor.';
  assert.strictEqual(F.cut(s, 60), 'Birinci cümle burada bitiyor.');
  assert.strictEqual(F.cut('Toplantıya katılan Prof. Dr. Deneme Kişi açıklama yaptı ve ayrıntıları uzun uzun anlattı', 40), 'Toplantıya katılan Prof. Dr. Deneme…');
  assert.strictEqual(one(item('A', '<description>' + s + '</description>')).summary, s);
  for (let i = 10; i < 110; i += 1) assert.ok(F.cut(s, i).length <= i, String(i));
});

test('yalnız http(s) bağlantısı geçer', () => {
  assert.strictEqual(one(item('A', '<link>javascript:alert(1)</link>')).link, '');
  assert.strictEqual(one(item('A', '<link>https://a.example/k?a=1&amp;b=2</link>')).link, 'https://a.example/k?a=1&b=2');
});

test('merge sırayla karıştırır, kopyayı atar; ago takvime bakar', () => {
  const k = (...a) => a.map((title) => ({ title, link: '' }));
  same(F.merge([k('1', '2', '3'), k('x', '1'), []], 4).map((h) => h.title), ['1', 'x', '2', '3']);
  same([-30, 1, 7, 60, 200, 1500, 2500].map((m) => F.ago(NOW - m * 60000, NOW)), ['az önce', 'az önce', '7 dk önce', '1 saat önce', '3 saat önce', 'dün', '2 gün önce']);
});

test('kötü niyetli girdi kilitlemez', () => {
  const big = 60000;
  const t = Date.now();
  for (const x of ['<item '.repeat(big / 6), '<item><title>' + '<'.repeat(big), rss(item('A'.repeat(big))), rss(item('&'.repeat(big))), '<![CDATA['.repeat(big / 9),
    ...['a. ', '&lt;img ', '&lt;!--', '&lt;script'].map((s) => rss(item('x', '<description>' + s.repeat(big / 10) + '</description>')))]) F.parse(x, { now: NOW, summary: 400 });
  assert.ok(Date.now() - t < 1500);
});
