'use strict';
/* Ana ekranın yılbaşı katmanı, müziği ve Bugün satırı. Sayfanın saati elle verilir; sonuç denemenin yapıldığı güne bağlı değildir. */
const assert = require('assert');

module.exports = ({ openMain, press, shown, text, shot, tunedTo, toRow, REAL }) => {
  const DAY = '2026-12-27T17:24:00+03:00';
  const festive = (page) => page.evaluate(() => / festive /.test(' ' + document.body.className + ' '));
  const flakes = (page) => page.evaluate(() => document.querySelectorAll('.snowbox img').length);
  const source = (page) => page.evaluate(() => window.EKA_SIM.state.source);
  const playing = (page) => page.waitForFunction(() => window.EKA.orsay.music.playing(), null, { timeout: 8000 });
  const favs = (page, ...list) => page.evaluate((l) => l.forEach((i) => window.EKA.data.toggleFav(window.EKA.data.all()[i])), list);
  const home = async (time, ...list) => {
    const page = await openMain(REAL, time);
    if (list.length) await favs(page, ...list);
    await press(page, 'Backspace');
    /* Odak izlenen kanaldadır; denemeler ilk karttan başlar. */
    for (let i = 0; list.length && i < 12; i += 1) await press(page, 'ArrowLeft');
    return page;
  };
  const news = (page, n) => page.evaluate((count) => {
    window.EKA.news.list = () => Array.from({ length: count }, (_, i) => ({ title: 'Örnek başlık ' + (i + 1), summary: '', link: 'https://example.com/' + i, time: 1, source: 'Örnek', ago: 'az önce', short: 'Örnek · az önce' }));
    window.EKA.app.changed();
  }, n);

  return {
    async 'yılbaşı: süs yalnız döneminde ve ayar açıkken'() {
      const page = await home(DAY, 0, 1);
      assert.ok(await festive(page));
      assert.strictEqual(await text(page, '#hleft'), 'Yeni yıla 5 gün');
      await page.waitForFunction(() => document.querySelectorAll('.snowbox img').length > 0, null, { timeout: 9000 });
      await press(page, 'Backspace');
      assert.strictEqual(await flakes(page), 0, 'ekran kapanınca kar durur');
      await press(page, 't');
      await toRow(page, 'Yılbaşı süsleri');
      await press(page, 'Enter');
      assert.ok(!(await festive(page)));
      await press(page, 'Backspace', 'Backspace');
      assert.strictEqual(await flakes(page), 0);
      assert.ok(!(await text(page, '#hhint')).includes('Müzik'));
      const later = await home('2027-01-09T17:24:00+03:00', 0);
      assert.ok(!(await festive(later)));
      assert.strictEqual(await text(later, '#hleft'), '');
      const wrong = await home('2013-12-27T17:24:00+03:00', 0);
      assert.ok(!(await festive(wrong)), 'saati ayarsız televizyonda süs yok');
      assert.deepStrictEqual(page.errors.concat(later.errors, wrong.errors), []);
    },
    async 'yılbaşı: geri sayım gece yarısı kutlamaya döner, ekran kapanınca durur'() {
      const noon = await home('2026-12-31T10:00:00+03:00', 0);
      assert.strictEqual(await text(noon, '#hleft'), 'Yeni yıla 14 saat');
      assert.ok(!(await shown(noon, 'hcount')));
      const page = await home('2026-12-31T23:59:40+03:00', 0);
      assert.ok(await shown(page, 'hcount'));
      assert.ok(/^0:[0-3]\d$/.test(await text(page, '#hcvalue')), await text(page, '#hcvalue'));
      assert.ok((await text(page, '#hdate')).startsWith('23:59'));
      await page.clock.runFor(30000);
      assert.strictEqual(await text(page, '#hclabel') + await text(page, '#hcvalue'), 'Mutlu yıllar2027');
      await page.clock.runFor(4 * 3600 * 1000);
      await press(page, 'Backspace');
      if (!(await shown(page, 'home'))) await press(page, 'Backspace');
      assert.strictEqual(await text(page, '#hleft'), 'Mutlu yıllar');
      assert.deepStrictEqual(page.errors, []);
    },
    async 'müzik: yayın durur, kanal seçince önce kaynak döner sonra kanal açılır'() {
      const page = await home(DAY, 6, 7);
      assert.ok((await text(page, '#hhint')).includes('Müzik kapalı'));
      await press(page, 'b');
      await playing(page);
      assert.strictEqual(await source(page), 43);
      assert.ok(/ playing /.test(' ' + (await page.evaluate(() => document.getElementById('home').className)) + ' '));
      assert.ok((await text(page, '#hhint')).includes('Müzik açık'));
      assert.ok(!(await text(page, '#hname')).includes('Deneme'));
      assert.ok(/\/assets\/muzik-\d\.mp3$/.test(await page.evaluate(() => window.EKA_SIM.state.file)));
      await shot(page, '34-muzik');
      await page.evaluate(() => { window.EKA_SIM.calls.length = 0; });
      await press(page, 'Enter');
      await tunedTo(page, 7);
      const calls = await page.evaluate(() => window.EKA_SIM.calls.filter((c) => /Player.Stop|SetSource|tune/.test(c)));
      assert.deepStrictEqual(calls.slice(0, 3), ['Player.Stop', 'Window.SetSource', 'webapis.tune']);
      assert.strictEqual(await source(page), 0);
      assert.ok(!(await page.evaluate(() => window.EKA.orsay.music.active())));
      /* Kanaldan dönenin yayını kesilmez; mavi tuş yine açar ve kapatır. */
      await press(page, 'Backspace');
      await page.clock.runFor(9000);
      assert.strictEqual(await source(page), 0);
      await press(page, 'b');
      await playing(page);
      await press(page, 'b');
      await page.waitForFunction(() => window.EKA_SIM.state.source === 0);
      assert.strictEqual(await text(page, '#hname'), 'Deneme Kanalı 7');
      await press(page, 'Backspace', 'Backspace');
      await page.clock.runFor(4000);
      assert.strictEqual(await source(page), 0);
      assert.deepStrictEqual(page.errors, []);
    },
    async 'müzik: Exit, dosya çalmaması ve kaynağın elle değişmesi'() {
      const page = await home(DAY, 6);
      await press(page, 'b');
      await playing(page);
      await press(page, 'End');
      assert.strictEqual(await source(page), 0);
      assert.strictEqual(await page.evaluate(() => window.EKA_SIM.state.exited), 'exit');
      const hdmi = await home(DAY, 6);
      await press(hdmi, 'b');
      await playing(hdmi);
      await hdmi.evaluate(() => { window.EKA_SIM.state.source = 31; });
      await hdmi.waitForFunction(() => !window.EKA.orsay.music.active(), null, { timeout: 6000 });
      assert.strictEqual(await source(hdmi), 31, 'izleyenin seçtiği kaynağa dokunulmaz');
      const dead = await home(DAY, 6);
      await dead.evaluate(() => { const p = window.EKA.orsay.plugins.sef('Player'); const run = p.Execute; p.Execute = (m, a) => (m === 'StartPlayback' ? 1 : run(m, a)); });
      await press(dead, 'b');
      await dead.clock.runFor(13000);
      assert.strictEqual(await source(dead), 0);
      assert.ok((await text(dead, '#hhint')).includes('Müzik kapalı'));
      assert.ok((await text(dead, '#toast')).includes('Müzik başlatılamadı'));
      assert.deepStrictEqual(page.errors.concat(hdmi.errors, dead.errors), []);
    },
    async 'müzik: açık bırakılırsa EkaTV açılınca oyalanınca başlar; Exit, 0 tuşu ve gizlenme yayını geri getirir'() {
      const first = async (match) => {
        const p = await openMain(REAL, DAY);
        await p.evaluate(() => window.EKA.data.setSetting('music', true));
        await p.reload();
        await p.waitForFunction(() => window.EKA.app && !window.EKA.app.loading());
        await p.evaluate((m) => { if (m) { window.EKA.matches.playing = () => true; } }, match);
        return p;
      };
      const night = (p) => p.evaluate(() => document.getElementById('hscene').offsetWidth > 0);
      const page = await first();
      await page.clock.runFor(4000);
      await press(page, 'ArrowRight');
      await page.clock.runFor(4000);
      assert.strictEqual(await source(page), 0, 'gezinirken başlamaz');
      await page.clock.runFor(3000);
      await playing(page);
      assert.ok(await night(page));
      await press(page, '9', 'Enter');
      await page.clock.runFor(3000);
      await press(page, 'Backspace');
      await page.clock.runFor(9000);
      assert.strictEqual(await source(page), 0, 'kanaldan dönenin yayını kesilmez');
      await press(page, 'b');
      assert.ok(await night(page), 'ses gelene kadar siyah ekran görünmez');
      await playing(page);
      await press(page, '0');
      await page.clock.runFor(4000);
      assert.strictEqual(await source(page), 0);
      assert.ok(!(await shown(page, 'home')), '0 önceki kanalı açar ve yayına döner');
      await press(page, 'Backspace');
      assert.ok(!(await night(page)));
      await press(page, 'b');
      await playing(page);
      await page.evaluate(() => window.onHide());
      assert.strictEqual(await source(page), 0);
      assert.ok(!(await night(page)) && (await text(page, '#hhint')).includes('Müzik kapalı'));

      const quit = await first();
      await quit.clock.runFor(5800);
      await press(quit, 'End');
      await quit.clock.runFor(5000);
      assert.strictEqual(await source(quit), 0, 'çıkıştan sonra müzik başlamaz');

      const game = await first(true);
      await game.clock.runFor(20000);
      assert.strictEqual(await source(game), 0, 'takımın maçı oynanırken yayın kesilmez');
      assert.deepStrictEqual(page.errors.concat(quit.errors, game.errors), []);
    },
    async 'müzik: yayın dönerken yeniden istenirse başlar'() {
      const page = await home(DAY, 6);
      await press(page, 'b');
      await playing(page);
      await page.evaluate(() => { const V = window.EKA.orsay.video; const real = V.source; let n = 0; V.source = () => { n += 1; return n < 8 ? 43 : real(); }; });
      await press(page, 'b', 'b');
      assert.ok((await text(page, '#hhint')).includes('Müzik başlıyor'));
      await page.clock.runFor(4000);
      await playing(page);
      assert.ok((await text(page, '#hhint')).includes('Müzik açık'));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'yılbaşı: altı lamba; ölçüm yarıda kalsa da kar yağar; son dakikalarda ekran bırakılmaz'() {
      const page = await home(DAY, 0);
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#hfront .lamp').length), 6);
      /* Kar kendi hızını ölçer; elle ilerletilen saatte kare sayısı anlamsızdır, büyük atlama da donma sayılır. */
      await page.evaluate(() => { window.webkitRequestAnimationFrame = undefined; });
      const step = async (n) => { for (let i = 0; i < n; i += 1) await page.clock.runFor(50); };
      await step(36);
      await press(page, 'Backspace', 'Backspace');
      await step(140);
      assert.ok(await flakes(page) > 6, String(await flakes(page)));
      const eve = await home('2026-12-31T23:55:00+03:00', 0);
      await eve.clock.runFor(310000);
      assert.ok(await shown(eve, 'home'));
      assert.strictEqual(await text(eve, '#hcvalue'), '2027');
      assert.ok(await eve.evaluate(() => / rest /.test(' ' + document.getElementById('home').className + ' ')), 'sayaç yayının üstünde tek başına');
      await eve.clock.runFor(14 * 60000);
      assert.ok(!(await shown(eve, 'home')), 'kutlamadan sonra yayına dönülür');
      assert.deepStrictEqual(page.errors.concat(eve.errors), []);
    },
    async 'müzik: boşta yalnız manzara kalır, ilk tuş ekranı geri getirir'() {
      const page = await home(DAY, 6);
      await press(page, 'b');
      await playing(page);
      await page.clock.runFor(62000);
      assert.ok(await shown(page, 'home'), 'müzik çalarken yayına dönülmez');
      assert.ok(!(await page.evaluate(() => document.getElementById('hbox').offsetWidth)));
      await shot(page, '35-dinlenme');
      await press(page, 'ArrowRight');
      assert.ok(await page.evaluate(() => document.getElementById('hbox').offsetWidth));
      await press(page, 'b');
      await page.clock.runFor(182000);
      assert.ok(!(await shown(page, 'home')), 'müzik yokken yayına dönülür');
      assert.deepStrictEqual(page.errors, []);
    },
    async 'bugün: takım ve il bir kez sorulur, seçince ana ekrana dönülür'() {
      const page = await home(DAY, 0);
      await press(page, 'ArrowDown');
      assert.ok((await text(page, '#home .tile.focus')).startsWith('Takımını seç'));
      await press(page, 'Enter');
      assert.strictEqual(await text(page, '#settitle'), 'Takımım');
      await press(page, 'Backspace');
      assert.ok((await text(page, '#home .tile.focus')).startsWith('Takımını seç'), 'vazgeçince odak kartta');
      await press(page, 'Enter', 'ArrowDown', 'Enter');
      assert.ok(await shown(page, 'home'));
      assert.strictEqual(await page.evaluate(() => window.EKA.data.setting('team')), 'gs');
      assert.ok(!(await text(page, '#hrows')).includes('Takımını seç'));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'bugün: öne gelen maç görünür, satır kısalınca boşluk kalmaz'() {
      const page = await home(DAY, 0, 1, 2, 3, 4, 5, 6, 40, 41);
      const row = (n) => page.evaluate((i) => [...document.querySelectorAll('.hrow')[i].querySelectorAll('.tile')].sort((a, b) => a.offsetLeft - b.offsetLeft).map((t) => t.textContent.slice(0, 14)), n);
      await news(page, 6);
      await page.waitForTimeout(700);
      await page.evaluate(() => { const v = { id: 'm', mine: true, live: false, state: 'pre', hs: null, as: null, home: { name: 'Ev' }, away: { name: 'Konuk' }, league: 'Lig', status: '', stale: '', today: true, network: '', clock: '20:00', when: 'Bugün 20:00' }; window.EKA.matches.main = () => v; window.EKA.app.changed(); });
      assert.ok((await row(1))[0].startsWith('Lig'), JSON.stringify(await row(1)));
      await press(page, 'ArrowDown');
      for (let i = 0; i < 7; i += 1) await press(page, 'ArrowRight');
      await news(page, 1);
      await page.waitForTimeout(700);
      assert.ok((await row(1)).length >= 2 && (await row(1))[0].startsWith('Lig'), JSON.stringify(await row(1)));
      assert.deepStrictEqual(page.errors, []);
    },
    async 'kanallar: az favori bilinenlerle dolar, C ekler ve geri alır, kartlar yerinden oynamaz'() {
      const page = await home(DAY, 2);
      const row = () => page.evaluate(() => [...document.querySelectorAll('.hrow.shown')[0].querySelectorAll('.tile')].sort((a, b) => a.offsetLeft - b.offsetLeft).map((t) => t.textContent + (/ fav /.test(' ' + t.className + ' ') ? '*' : '')));
      const was = await row();
      assert.ok(was[0].endsWith('*') && was.length > 5, JSON.stringify(was));
      await press(page, 'ArrowRight');
      assert.ok((await text(page, '#hhint')).includes('Favoriye ekle'));
      await press(page, 'y');
      assert.ok((await text(page, '#hhint')).includes('Favoriden çıkar'));
      assert.strictEqual((await row()).filter((t) => t.endsWith('*')).length, 2);
      await press(page, 'y');
      assert.deepStrictEqual(await row(), was);
      assert.deepStrictEqual(page.errors, []);
    },
    async 'bugün: sonradan gelen haber odağı ve satırları oynatmaz'() {
      const page = await home(DAY, 0, 1, 2);
      await page.evaluate(() => {
        const D = window.EKA.data;
        [10, 11, 12].forEach((i) => D.watched(D.all()[i + 40]));
        D.setSetting('team', 'yok'); D.setSetting('city', 'Ankara'); window.EKA.weather.day = () => null;
        window.EKA.app.go('live'); window.EKA.app.go('home');
      });
      await press(page, 'ArrowDown', 'ArrowRight');
      const was = await text(page, '#home .tile.focus');
      const box = () => page.evaluate(() => { const b = document.querySelector('#home .tile.focus').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)].join(); });
      await page.waitForTimeout(250);
      const place = await box();
      await news(page, 5);
      await page.waitForTimeout(700);
      assert.strictEqual(await text(page, '#home .tile.focus'), was);
      assert.strictEqual(await box(), place);
      /* Tuşlara basılırken gelen veri bekler, son tuştan az sonra çizilir. */
      assert.ok(!(await page.evaluate(() => { window.EKA.homeScreen.onKey({ name: 'UP' }); window.EKA.app.changed(); return document.getElementById('hrows').textContent.includes('Örnek başlık'); })));
      await page.waitForFunction(() => document.getElementById('hrows').textContent.includes('Örnek başlık'), null, { timeout: 3000 });
      await press(page, 'ArrowDown');
      assert.ok((await text(page, '#home .tile.focus')).startsWith('Örnek başlık 1'));
      await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight');
      assert.ok((await text(page, '#home .tile.focus')).startsWith('Örnek başlık 4'));
      const right = await page.evaluate(() => document.querySelector('#home .tile.focus').getBoundingClientRect().right);
      assert.ok(right < 1226, 'odaktaki kart bütünüyle görünür');
      await news(page, 2);
      await page.waitForTimeout(700);
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#home .focus').length), 1, 'liste kısalınca odak kaybolmaz');
      assert.deepStrictEqual(page.errors, []);
    }
  };
};
