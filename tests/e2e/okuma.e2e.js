'use strict';
/* Haberler ve Maçlar ekranı. Veri modülleri örnek işlevlerle değiştirilir; başlıklar ve skorlar uydurmadır. */
const assert = require('assert');

const HOUR = 3600000;
const news = (n) => Array.from({ length: n }, (x, i) => ({
  title: 'Örnek başlık ' + (i + 1) + ': kuzey illerinde yağış akşama kadar sürüyor', summary: 'Örnek özet ' + (i + 1) + '. Yağışın gece yarısından sonra zayıflaması bekleniyor.',
  link: 'https://example.com/haber/' + (i + 1), time: 0, source: 'Örnek Kaynak', ago: (i + 2) + ' dk önce', short: 'Örnek Kaynak · ' + (i + 2) + ' dk'
}));
const TEAMS = {
  gs: ['Galatasaray', 'GS', ['#A90432', '#FDB912']], kon: ['Konyaspor', 'KON', ['#008250', '#FFFFFF']], fb: ['Fenerbahçe', 'FB', ['#0B2265', '#FFED00']],
  sam: ['Samsunspor', 'SAM', ['#C70A0C', '#FFFFFF']], bmg: ['Borussia Mönchengladbach', 'BMG', null], kar: ['Fatih Karagümrük', 'KAR', ['#D5121D', '#111111']]
};
const team = (k) => ({ key: k, name: TEAMS[k][0], short: TEAMS[k][1], colors: TEAMS[k][2] });
const match = (id, home, away, more) => Object.assign({
  id, league: 'Süper Lig', home: team(home), away: team(away), mine: home === 'gs' || away === 'gs', state: 'pre', live: false, hs: null, as: null, pens: null, clock: '20:00',
  status: '', when: 'Bugün 20:00', until: '3 saat 12 dk sonra', stale: '', network: 'beIN SPORTS', channels: [], goals: [], reds: [], time: Date.now() + 3 * HOUR, timeKnown: true, today: true
}, more);
const LIVE = { state: 'live', live: true, hs: 2, as: 1, status: '67. dakika', until: '', time: Date.now() - HOUR,
  goals: [{ side: 'home', minute: '18', name: 'Yılmaz', type: '' }, { side: 'away', minute: '41', name: 'Demir', type: 'kk' }, { side: 'home', minute: '63', name: 'Yılmaz', type: 'p' }] };
const DONE = { state: 'done', hs: 0, as: 3, status: 'Bitti', until: '', time: Date.now() - 5 * HOUR };

/* numbers: maçı verebilecek kanalların numaraları. */
const give = (page, items, games) => page.evaluate(([n, m]) => {
  const E = window.EKA;
  const views = m.map((v) => Object.assign({}, v, { channels: v.channels.map((no) => E.data.byNumber(no)) }));
  E.news.list = () => n;
  E.matches.list = () => views;
  E.matches.team = () => 'gs';
}, [items, games]);
const go = (page, arg) => page.evaluate((a) => window.EKA.app.go('reader', a), arg);
const change = async (page, items, games) => { await give(page, items, games); await page.evaluate(() => window.EKA.readerScreen.refresh()); };

module.exports = ({ openMain, press, shown, text, shot, tunedTo }) => {
  const focused = (page) => page.evaluate(() => { const n = [...document.querySelectorAll('#reader .row.focus')].find((r) => r.offsetWidth); return n ? n.textContent : ''; });
  const tab = (page) => text(page, '#reader .rtab.on');
  const visible = (page, sel) => page.evaluate((s) => { const n = document.querySelector('#reader ' + s); return n.offsetWidth > 0 && window.getComputedStyle(n).visibility === 'visible'; }, sel);
  const start = async (items, games, arg) => {
    const page = await openMain();
    await give(page, items, games);
    await go(page, arg);
    return page;
  };
  /* Tuvaldeki siyah/beyaz düzeni üretecin verdiği kodla karşılaştırır. */
  const codeIs = (page, link) => page.waitForFunction((l) => {
    const c = document.querySelector('#reader canvas');
    const rows = window.EKA.qr.make(l);
    const unit = c.width / rows.length;
    if (!c.offsetWidth || unit !== Math.floor(unit)) { return false; }
    const g = c.getContext('2d');
    return rows.every((r, y) => r.every((v, x) => (g.getImageData(x * unit, y * unit, 1, 1).data[0] === 0) === (v === 1)));
  }, link);

  return {
    async 'okuma: haber gezilir, kod doğru haberindir, OK büyütür'() {
      const page = await start(news(12), [], { page: 'news', id: 'https://example.com/haber/2' });
      assert.ok(!(await shown(page, 'home')) && await shown(page, 'reader'));
      assert.ok((await focused(page)).startsWith('Örnek başlık 2:'));
      assert.strictEqual(await text(page, '#reader .rdetail .rsource'), 'Örnek Kaynak  ·  3 dk önce');
      assert.ok(await page.evaluate(() => { window.EKA.app.go('home'); window.EKA.app.go('reader', { page: 'news', id: 'https://example.com/haber/2' }); return !document.querySelector('#reader .rcode').offsetWidth; }), 'kod hazır olmadan kutusu görünmez');
      await codeIs(page, 'https://example.com/haber/2');
      assert.ok(await page.evaluate(() => { window.EKA.readerScreen.onKey({ name: 'DOWN' }); return !document.querySelector('#reader .rcode').offsetWidth; }), 'yeni haberde eski kod kalmaz');
      assert.ok((await text(page, '#reader .rhead')).startsWith('Örnek başlık 3:') && (await text(page, '#reader .rsum')).startsWith('Örnek özet 3.'));
      await press(page, 'Enter');
      await codeIs(page, 'https://example.com/haber/3');
      assert.ok(await page.evaluate(() => document.querySelector('#reader .rcode').offsetWidth) > 400);
      assert.ok(!(await visible(page, '.rtext')));
      assert.strictEqual(await text(page, '#reader .rphone .rhint'), 'OKHabere dön');
      await press(page, 'Backspace');
      assert.ok(await shown(page, 'reader') && await visible(page, '.rtext'), 'Return önce büyük kodu kapatır');
      await press(page, 'Enter', 'ArrowDown');
      assert.ok(await visible(page, '.rtext') && (await text(page, '#reader .rhead')).startsWith('Örnek başlık 4:'));
      await press(page, 'ArrowLeft', 'ArrowRight');
      assert.ok(await shown(page, 'reader') && await tab(page) === 'Haberler', 'tek sayfa varken sağ/sol bir şey yapmaz');
      assert.ok(!(await visible(page, '.rtab:not(.on)')), 'içeriği olmayan sayfanın başlığı yok');
      for (let i = 0; i < 12; i += 1) { await press(page, 'ArrowDown'); }
      assert.ok((await focused(page)).startsWith('Örnek başlık 12:'));
      await press(page, 'Backspace');
      assert.ok(await shown(page, 'home') && !(await shown(page, 'reader')));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'okuma: tuş yalnız iki satırı değiştirir, satır düğümleri kalır'() {
      const page = await start(news(12), []);
      await page.evaluate(() => {
        window.rowsBefore = [...document.querySelectorAll('#reader .rnews')];
        window.changed = [];
        new window.MutationObserver((l) => l.forEach((m) => { const r = m.target.closest('.row'); if (r && !window.changed.includes(r)) { window.changed.push(r); } }))
          .observe(document.querySelector('#reader .rlist'), { childList: true, subtree: true, characterData: true, attributes: true });
      });
      await press(page, 'ArrowDown');
      assert.strictEqual(await page.evaluate(() => window.changed.length), 2);
      for (let i = 0; i < 8; i += 1) { await press(page, 'ArrowDown'); }
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('#reader .rnews')].every((n) => window.rowsBefore.includes(n))));
      await page.waitForFunction(() => document.querySelector('#reader canvas').offsetWidth);
      await page.evaluate(() => { window.changed = []; window.EKA.readerScreen.refresh(); });
      assert.strictEqual(await page.evaluate(() => window.changed.length), 0, 'değişmeyen veri çizilmez');
    },
    async 'okuma: uzun başlık ve özet sözcükten kesilir, taşmaz; özet ve kod yoksa boş yer yok'() {
      const long = 'Uluslararası karşılaştırmalı değerlendirmelerin sonuçlarına göre büyükşehirlerde sürdürülebilir ulaşım yatırımları önümüzdeki dönemde beklenenden hızlı ilerleyecek';
      const items = news(3);
      Object.assign(items[0], { title: long, summary: Array(12).fill(long).join(' ') });
      Object.assign(items[1], { summary: '', link: '' });
      items[2].link = 'https://example.com/' + 'a'.repeat(400);
      const page = await start(items, []);
      const cut = await text(page, '#reader .rtitle');
      assert.ok(cut.endsWith('…') && long.startsWith(cut.slice(0, -1) + ' '), cut);
      const sum = await text(page, '#reader .rsum');
      assert.ok(sum.endsWith('…') && items[0].summary.startsWith(sum.slice(0, -1) + ' '));
      const fits = () => page.evaluate(() => {
        const t = document.querySelector('#reader .rtext').getBoundingClientRect();
        return t.bottom <= document.querySelector('#reader .rdetail').getBoundingClientRect().bottom - 180 && [...document.querySelectorAll('#reader .rnews')].every((n) => n.offsetHeight <= 88);
      });
      assert.ok(await fits());
      for (let i = 0; i < 2; i += 1) {
        await press(page, 'ArrowDown', 'Enter');
        await page.waitForTimeout(300);
        assert.ok(!(await visible(page, '.rcode')) && !(await visible(page, '.rphone')) && await visible(page, '.rtext'));
      }
      assert.deepStrictEqual(page.errors, []);
    },
    async 'okuma: yenilenince odak aynı haberde kalır, düşen haber okunurken silinmez'() {
      const page = await start(news(8), []);
      await press(page, 'ArrowDown', 'ArrowDown');
      const at = () => page.evaluate(() => [...document.querySelectorAll('#reader .row.focus')].find((r) => r.offsetWidth).getBoundingClientRect().top);
      await press(page, 'Enter');
      const fresh = news(10).slice(8).concat(news(8));
      const before = await at();
      await change(page, fresh, []);
      assert.ok((await focused(page)).startsWith('Örnek başlık 3:') && await at() === before);
      assert.ok(!(await visible(page, '.rtext')), 'büyük kod açık kalır');
      await change(page, news(2), []);
      assert.ok((await focused(page)).startsWith('Örnek başlık 3:') && (await text(page, '#reader .rhead')).startsWith('Örnek başlık 3:'));
      await press(page, 'ArrowUp');
      await change(page, news(2), []);
      await press(page, 'ArrowDown', 'ArrowDown');
      assert.ok((await focused(page)).startsWith('Örnek başlık 2:'));
      await change(page, [], [match('a', 'gs', 'kon')]);
      assert.strictEqual(await tab(page), 'Maçlar');
      await change(page, [], []);
      assert.ok(await shown(page, 'home') && !(await shown(page, 'reader')), 'gösterecek bir şey kalmadı');
      await go(page, { page: 'matches' });
      assert.ok(await shown(page, 'home'), 'boş ekran açılmaz');
      assert.deepStrictEqual(page.errors, []);
    },
    async 'okuma: canlı maç, goller takımların altında, OK kanalı açar'() {
      const page = await start(news(3), [match('a', 'gs', 'kon', Object.assign({ channels: [7, 8] }, LIVE)), match('b', 'fb', 'sam', DONE)], { page: 'matches', id: 'a' });
      assert.strictEqual(await tab(page), 'Maçlar');
      assert.ok(/^67'/.test(await focused(page)));
      assert.strictEqual(await text(page, '#reader .rhome .rgoals'), 'Yılmaz 18\', 63\' (pen.)');
      assert.strictEqual(await text(page, '#reader .raway .rgoals'), 'Demir 41\' (k.k.)');
      assert.strictEqual(await text(page, '#reader .rcname'), 'beIN SPORTS kanallarından biri');
      assert.strictEqual(await text(page, '#reader .rchannel .rhint'), 'OKKanalı aç');
      assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reader .raccent')].map((n) => n.textContent)), ['Galatasaray', 'Galatasaray']);
      await press(page, 'ArrowDown');
      assert.ok(!(await visible(page, '.rchannel')) && await text(page, '#reader .rgoals') === '', 'biten maçta kanal, golsüz maçta gol satırı yok');
      await press(page, 'Enter');
      assert.ok(await shown(page, 'reader'), 'biten maçta OK bir şey yapmaz');
      await press(page, 'ArrowLeft');
      assert.strictEqual(await tab(page), 'Haberler');
      await press(page, 'ArrowLeft', 'ArrowRight');
      assert.ok(/^Bitti/.test(await focused(page)), 'öbür sayfada bırakılan maça dönülür');
      await press(page, 'ArrowUp', 'Enter');
      await tunedTo(page, 7);
      assert.ok(!(await shown(page, 'reader')));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'okuma: başlamamış maçta OK hatırlatma kurar ve kaldırır; saati belirsizse kurmaz'() {
      const later = match('a', 'gs', 'kon', { channels: [7] });
      const page = await start([], [later, match('b', 'gs', 'fb', { channels: [7], when: '12-14 Ocak', clock: '', until: '', timeKnown: false, today: false }),
        match('c', 'kon', 'sam', { channels: [], when: '4 Ocak Pazartesi 20:30', clock: '20:30', until: '', today: false }),
        match('d', 'bmg', 'kar', { channels: [7], time: Date.now() - 60000, until: '' })], { page: 'news' });
      assert.strictEqual(await tab(page), 'Maçlar', 'haber yoksa maçlar açılır');
      const hint = () => text(page, '#reader .rchannel .rhint');
      const time = () => page.evaluate(() => { const n = window.EKA.reminders.next(); return n && n.t; });
      assert.strictEqual(await text(page, '#reader .rcname'), 'beIN SPORTS kanallarından biri');
      assert.strictEqual(await hint(), 'OKBaşlarken hatırlat');
      await press(page, 'Enter');
      assert.strictEqual(await time(), later.time);
      assert.strictEqual(await hint(), 'OKHatırlatmayı kaldır');
      await press(page, 'Enter');
      assert.strictEqual(await time(), null);
      await press(page, 'ArrowDown', 'Enter');
      assert.strictEqual(await time(), null);
      assert.ok(!(await visible(page, '.rchannel .rhint')));
      assert.strictEqual(await text(page, '#reader .rlarge'), '12-14 Ocak');
      await press(page, 'ArrowDown');
      assert.ok((await focused(page)).startsWith('4 Ocak\n20:30'));
      assert.ok(!(await visible(page, '.rchannel .rhint')));
      await press(page, 'ArrowDown');
      assert.strictEqual(await hint(), 'OKKanalı aç', 'saati geçmiş maça hatırlatma önerilmez');
      const over = await page.evaluate(() => [...document.querySelectorAll('#reader .rteam')].filter((n) => n.offsetWidth && n.scrollWidth > n.offsetWidth && window.getComputedStyle(n).textOverflow !== 'ellipsis').length);
      assert.strictEqual(over, 0, 'uzun ad taşmaz');
      await page.evaluate(() => { window.EKA.app.go = (n, a) => { window.went = [n, a]; }; });
      await press(page, 'y');
      assert.deepStrictEqual(await page.evaluate(() => window.went), ['settings', 'team']);
      assert.deepStrictEqual(page.errors, []);
    },
    async 'okuma: eski skor canlı gibi görünmez; kapanınca zamanlayıcı kalmaz, on dakikada yayına döner'() {
      const page = await openMain();
      await give(page, news(3), [match('a', 'gs', 'kon', Object.assign({}, LIVE, { live: false, stale: '21:40 itibarıyla' }))]);
      await page.evaluate(() => {
        window.timers = {};
        const set = window.setTimeout;
        const clear = window.clearTimeout;
        window.setTimeout = (fn, ms) => { const id = set(() => { delete window.timers[id]; fn(); }, ms); window.timers[id] = { ms, fn }; return id; };
        window.clearTimeout = (id) => { delete window.timers[id]; clear(id); };
      });
      const waits = (ms) => page.evaluate((m) => Object.values(window.timers).filter((t) => t.ms === m).length, ms);
      await go(page, { page: 'matches' });
      assert.ok((await focused(page)).startsWith('21:40 itibarıyla'));
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#reader .rlive').length), 0);
      assert.strictEqual(await text(page, '#reader .rextra'), '21:40 itibarıyla');
      await press(page, 'ArrowLeft', 'ArrowDown');
      assert.strictEqual(await waits(600000), 1);
      await press(page, 'l', 'Backspace');
      assert.strictEqual(await waits(600000) + await waits(250), 0);
      await page.evaluate(() => window.EKA.readerScreen.refresh());
      assert.ok(await shown(page, 'home'));
      await go(page, {});
      await page.evaluate(() => Object.values(window.timers).find((t) => t.ms === 600000).fn());
      assert.ok(!(await shown(page, 'reader')) && !(await shown(page, 'home')));
      await shot(page, '60-okuma-sonrasi');
      assert.deepStrictEqual(page.errors, []);
    }
  };
};
