'use strict';
/* Haber ve maç verisi, simülatörde. Akış ve skor adreslerini deneme kendisi yanıtlar; saat ileri sarılır. */
const assert = require('assert');

module.exports = ({ openMain }) => {
  const HEAD = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  const SOURCES = /bbci\.co\.uk|euronews\.com|cnnturk\.com/;
  const SCORES = /site\.api\.espn\.com|api\.fifa\.com/;
  /* Ayarlarla baştan açar; o andan sonraki istekler page.hits'te toplanır. */
  async function start(settings, answers) {
    const page = await openMain();
    page.hits = [];
    await page.route((u) => SOURCES.test(u.hostname) || SCORES.test(u.hostname), (r) => {
      const url = r.request().url();
      page.hits.push(url);
      return r.fulfill({ status: 200, headers: HEAD, body: answers(url) });
    });
    await page.evaluate((s) => { for (const k of Object.keys(s)) window.EKA.data.setSetting(k, s[k]); window.EKA.main.unload = function () {}; }, settings);
    await page.clock.install();
    await page.reload();
    await page.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
    await page.evaluate(() => {
      const send = window.XMLHttpRequest.prototype.send;
      window.waiting = 0;
      window.XMLHttpRequest.prototype.send = function (body) {
        window.waiting += 1;
        this.addEventListener('loadend', () => { window.waiting -= 1; });
        return send.call(this, body);
      };
      window.EKA.news.init();
      window.EKA.matches.init();
    });
    page.hits.length = 0;
    return page;
  }
  /* Ana ekranın 20 saniyelik turu. Saat, süren istek zaman aşımına uğramasın diye beşer saniye ilerler. */
  async function turns(page, n, visible) {
    for (let i = 0; i < n; i += 1) {
      await page.evaluate((v) => { if (v) { window.EKA.news.update(function () {}); } window.EKA.matches.update(v, function () {}); }, visible);
      for (let k = 0; k < 4; k += 1) {
        await page.waitForFunction(() => !window.waiting);
        await page.clock.runFor(5000);
      }
      await page.waitForFunction(() => !window.waiting);
    }
  }
  const home = (page) => page.evaluate(() => window.EKA.app.go('home'));
  const live = (page) => page.evaluate(() => { window.EKA.app.go('live'); window.EKA.news.stop(); window.EKA.matches.update(false, function () {}); });
  const feed = (name) => '<rss><channel>' + [1, 2, 3].map((i) => '<item><title>' + name + ' ' + i + '</title><description>Deneme özeti.</description><link>https://a.example/' + name + i +
    '</link><pubDate>' + new Date(Date.now() - i * 3600000).toUTCString() + '</pubDate></item>').join('') + '</channel></rss>';
  const news = (url) => (SOURCES.test(url) ? feed(new URL(url).hostname.split('.').slice(-2)[0]) : '{}');
  const match = (state, home0, away0, begin) => ({ id: '7', uid: 's:600~l:3946~e:7', date: new Date(begin).toISOString(), competitions: [{ timeValid: true,
    status: { displayClock: "30'", type: { name: 'X', state, completed: state === 'post' } },
    competitors: [{ homeAway: 'home', score: String(home0), team: { id: '432' } }, { homeAway: 'away', score: String(away0), team: { id: '7648' } }] }] });

  return {
    async 'ana: haberler kapalıyken istek yok, açılınca liste dolar, ana ekran kapanınca istek kesilir'() {
      const off = await start({ news: false, team: '' }, news);
      await home(off);
      await turns(off, 4, true);
      assert.deepStrictEqual(off.hits, []);

      const page = await start({ news: true, team: '' }, news);
      await home(page);
      await turns(page, 6, true);
      const list = await page.evaluate(() => window.EKA.news.list());
      assert.strictEqual(list.length, 9);
      assert.ok(list[0].source === 'BBC News Türkçe' && list[0].title === 'co 1' && /saat önce$/.test(list[0].ago), JSON.stringify(list[0]));
      assert.ok(!page.hits.some((u) => SCORES.test(u)), 'takım sorulmadan maç isteği gitmez');
      const before = page.hits.length;
      await live(page);
      await page.clock.fastForward(2 * 3600000);
      await turns(page, 6, false);
      assert.strictEqual(page.hits.length, before);
      assert.deepStrictEqual(page.errors, []);
    },
    async 'ana: canlı yayında atılan gol bir kez haber verilir, takım seçilmeden maç isteği gitmez'() {
      const none = await start({ news: false, team: '' }, news);
      await home(none);
      await turns(none, 4, true);
      assert.deepStrictEqual(none.hits, []);

      const begin = Date.now() - 30 * 60000;
      let now = match('in', 0, 0, begin);
      const page = await start({ news: false, team: 'gs' }, (url) => {
        if (url.includes('fifa')) return '{"Results":[]}';
        if (url.includes('/teams/')) return '{"team":{"nextEvent":[]}}';
        return JSON.stringify(/scoreboard\/7$/.test(url) ? now : { leagues: [{ calendarType: 'day', calendar: [] }], events: [now] });
      });
      await page.evaluate(() => { window.said = []; window.EKA.matches.onEvent = (e) => { window.said.push(e.type + ':' + e.side + ' ' + e.view.home.name + ' ' + e.view.hs + '-' + e.view.as); }; });
      await home(page);
      await turns(page, 8, true);
      assert.strictEqual(await page.evaluate(() => window.EKA.matches.main().status), '30. dakika');
      await live(page);
      page.hits.length = 0;
      now = match('in', 1, 0, begin);
      await turns(page, 15, false);
      assert.deepStrictEqual(await page.evaluate(() => window.said), ['goal:home Galatasaray 1-0']);
      assert.ok(page.hits.length >= 2 && page.hits.length <= 4 && page.hits.every((u) => /scoreboard\/7$/.test(u)), page.hits.join());
      assert.deepStrictEqual(page.errors, []);
    }
  };
};
