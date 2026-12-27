'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');

const F = load('', 'apps/ekatv/app.json').EKA.football;
const MIN = 60000;
const H = 60 * MIN;
const at = (s) => Date.parse(s);
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
const plan = (o, now) => F.plan({ visible: true, goals: false, team: '', matches: [], tried: {}, fails: {}, calendar: null, ...o }, now);
const keys = (o, now) => JSON.parse(JSON.stringify(plan(o, now).map((r) => r.key)));
const req = (key, now, o) => plan(o || {}, now).filter((r) => r.key.startsWith(key))[0];

/* ESPN biçiminde elle yazılmış maç; no: 432 Galatasaray, 436 Fenerbahçe, 7648 Konyaspor, 465 Türkiye */
const espn = (o) => {
  o = { id: '1', home: 432, away: 7648, date: '2027-01-16T17:00Z', name: 'STATUS_SCHEDULED', state: 'pre', score: ['0', '0'], ...o };
  const side = (homeAway, id, i) => ({ homeAway, score: o.score[i], shootoutScore: o.pens && o.pens[i], team: { id: String(id), displayName: 'Takım ' + id, abbreviation: 'T' + id } });
  return { id: o.id, uid: 's:600~l:' + (o.l || 3946) + '~e:' + o.id, date: o.date, competitions: [{ date: o.date, timeValid: o.timeValid,
    status: { displayClock: o.clock, type: { name: o.name, state: o.state, completed: o.state === 'post' } }, details: o.details, competitors: [side('away', o.away, 1), side('home', o.home, 0)] }] };
};
const NOW = at('2027-01-16T10:00:00Z');
const day = (...list) => req('tur.1', NOW).parse(JSON.stringify({ events: list.map(espn) }));
const goal = (team, minute, o) => ({ scoringPlay: true, team: { id: String(team) }, clock: { displayValue: minute }, athletesInvolved: [{ shortName: 'A. Deneme' }], ...o });

test('adresler: gün Türkiye saatine göre, kupa turu bütün olarak', () => {
  assert.strictEqual(req('tur.1', at('2027-01-15T22:00:00Z')).url, 'https://site.api.espn.com/apis/site/v2/sports/soccer/tur.1/scoreboard?dates=20270116');
  assert.match(req('cup', at('2027-01-13T10:00:00Z')).url, /from=2027-01-12T00:00:00Z&to=2027-01-14T23:59:59Z/);
});

test('başlamamış maç: kaynağın "0" değeri skor sayılmaz; ad ve renk Türkçe tablodan', () => {
  const m = day({})[0];
  same([m.home.name, m.away.key, m.home.colors, m.state, m.hs, m.label, F.when(m, NOW)], ['Galatasaray', 'kon', ['#A90432', '#FDB912'], 'pre', null, '', 'Bugün 20:00']);
  const x = day({ away: 999999 })[0];
  same(x.away, { key: 'e999999', name: 'Takım 999999', short: 'T999', colors: null });
});

test('canlı, devre arası, biten, uzatma, penaltı, ertelenen, iptal', () => {
  const r = day({ name: 'STATUS_FIRST_HALF', state: 'in', clock: "45'+2'", score: ['1', '0'] }, { name: 'STATUS_HALFTIME', state: 'in' }, { name: 'STATUS_FULL_TIME', state: 'post', score: ['2', '1'] },
    { name: 'STATUS_FINAL_AET', state: 'post' }, { name: 'STATUS_FINAL_PEN', state: 'post', pens: [4, 3] }, { name: 'STATUS_POSTPONED', state: 'post' }, { name: 'STATUS_CANCELED', state: 'post' }, { name: 'STATUS_IN_PROGRESS', state: 'in' });
  same(r.map((m) => [m.state, m.label, m.hs]), [['live', '45+2. dakika', 1], ['half', 'Devre arası', 0], ['done', 'Bitti', 2], ['done', 'Uzatmada bitti', 0], ['done', 'Penaltılarla bitti', 0], ['off', 'Ertelendi', null], ['off', 'İptal', null], ['live', 'Canlı', 0]]);
  same(r[4].pens, [4, 3]);
});

test('goller: penaltı, kendi kalesine, seri penaltı sayılmaz, kırmızı kart', () => {
  const m = day({ state: 'in', details: [goal(432, "19'"), goal(7648, "45'+1'", { ownGoal: true }), goal(432, "80'", { penaltyKick: true }), goal(432, "120'", { shootout: true }), { redCard: true, team: { id: '7648' } }] })[0];
  same(m.goals.map((g) => [g.side, g.minute, g.name, g.type]), [['home', '19', 'A. Deneme', ''], ['away', '45+1', 'A. Deneme', 'kk'], ['home', '80', 'A. Deneme', 'p']]);
  same(m.reds, [{ side: 'away', minute: '', name: '' }]);
});

test('boş gün [] döner; bozuk, biçimi değişmiş, aşırı uzun cevap null', () => {
  const { parse } = req('tur.1', NOW);
  same(parse('{"events":[]}'), []);
  for (const x of ['<html>Access Denied', '', 'null', '{"code":400}', '{"events":[{"id":"1"}]}', '{"events":[]' + ' '.repeat(400001) + '}']) assert.strictEqual(parse(x), null, x.slice(0, 30));
  assert.strictEqual(req('cup', at('2027-01-13T10:00:00Z')).parse('Invalid parameter value', NOW), null);
});

test('takvim, sıradaki maç, lig adı uid numarasından', () => {
  same(F.calendar('{"leagues":[{"calendarType":"day","calendar":["2027-01-15T07:00Z","2027-01-16T07:00Z"]}]}'), ['20270115', '20270116']);
  assert.strictEqual(F.calendar('{"leagues":[{"calendarType":"list"}]}'), null);
  const r = req('next/gs', NOW, { team: 'gs' });
  assert.match(r.url, /all\/teams\/432$/);
  same(r.parse(JSON.stringify({ team: { nextEvent: [espn({ l: 775 })] } })).map((m) => m.league), ['uefa.champions']);
  same(r.parse('{"team":{"nextEvent":[]}}'), []);
});

/* FIFA biçiminde elle yazılmış maç */
const CUP = '7af85xa75vozt2l4hzi6ryts7';
const fifa = (o) => ({ IdCompetition: CUP, IdSeason: 's', IdStage: 't', IdMatch: 'm1', Date: '2027-01-12T00:00:00Z', TimeDefined: false, MatchStatus: 1, MatchTime: null,
  Home: { ShortClubName: 'GALATASARAY', Score: null, Abbreviation: 'GS' }, Away: { ShortClubName: 'Çaykur Rizespor', Score: null }, ...o });

test('Türkiye Kupası: belirsiz gün, canlı, devre arası, ertelenen, goller', () => {
  const now = at('2027-01-13T18:50:00Z');
  const { parse } = req('cup', now);
  const read = (...l) => parse(JSON.stringify({ Results: l.map(fifa) }), now);
  let m = read({})[0];
  same([m.home.key, m.away.key, m.timeKnown, F.when(m, now), F.sort([m], 'gs', now).length], ['gs', 'riz', false, '12-14 Ocak', 1]);
  assert.strictEqual(F.sort([m], 'gs', at('2027-01-15T10:00:00Z')).length, 0, 'tur bitti');
  const live = { MatchStatus: 3, TimeDefined: true, Date: '2027-01-13T18:00:00Z' };
  same(read({ ...live, MatchTime: "31'" }, { ...live, MatchTime: "0'" }, { MatchStatus: 7 }, { MatchStatus: 0, ResultType: 2, HomeTeamPenaltyScore: 5, AwayTeamPenaltyScore: 4 }).map((x) => x.label), ['31. dakika', 'Devre arası', 'Ertelendi', 'Penaltılarla bitti']);
  m = parse(JSON.stringify(fifa({ ...live, Home: undefined, Away: undefined, Period: 5, MatchTime: "70'", AwayTeam: { ShortClubName: 'Rize', Score: 0 },
    HomeTeam: { ShortClubName: 'Galatasaray', Score: 2, Players: [{ IdPlayer: '7', ShortName: [{ Description: 'A. Deneme' }] }], Goals: [{ IdPlayer: '7', Minute: "5'", Type: 1, Period: 3 }, { Minute: "9'", Type: 3, Period: 3 }, { Minute: '', Type: 1, Period: 11 }] } })), now)[0];
  same([m.hs, m.goals.map((g) => g.name + g.minute + g.type)], [2, ['A. Deneme5p', '9kk']]);
  assert.match(req('fifa:m1', now, { team: 'gs', matches: [m] }).url, /live\/football\/7af85xa75vozt2l4hzi6ryts7\/s\/t\/m1\?/);
});

const T = (key) => ({ key, name: key, short: key, colors: null });
const mk = (o) => { o = { home: 'kas', away: 'kon', state: 'pre', time: 0, ...o }; return { id: 'espn:1', league: 'tur.1', timeKnown: true, label: '', hs: null, as: null, pens: null, goals: [], reds: [], ref: null, got: 0, ...o, home: T(o.home), away: T(o.away) }; };

test('karttaki maç: takımın bugünü, başka canlı, başkasının bugünü, takımın sıradakisi', () => {
  const now = at('2027-01-17T14:00:00Z');
  const live = { state: 'live', time: now - H, got: now - MIN };
  const other = mk({ id: 'a', ...live });
  const foreign = mk({ id: 'd', league: 'uefa.champions', home: 'e86', away: 'e83', ...live });
  const mine = mk({ id: 'b', home: 'goz', away: 'bjk', time: now + 2 * H });
  const today = mk({ id: 't', time: now + H });
  const next = mk({ id: 'c', home: 'cor', away: 'gs', time: now + 150 * H });
  const pick = (list, key) => { const m = F.choose(list, key, now); return m && m.id; };
  assert.strictEqual(pick([other, mine, next, foreign], 'bjk'), 'b', 'akşam oynayacak takımın maçı kartta kalır');
  assert.strictEqual(pick([other, { ...mine, state: 'done', time: now - 2 * H }], 'bjk'), 'a', 'takımın maçı bitince süren maç gelir');
  assert.strictEqual(pick([{ ...mine, state: 'done', time: now - 2 * H }, today], 'bjk'), 'b', 'süren yoksa sonuç kalır');
  assert.strictEqual(pick([other, foreign, next], 'gs'), 'a');
  assert.strictEqual(pick([other, foreign, mk({ id: 'x', home: 'bjk', ...live })], 'bjk'), 'x');
  assert.strictEqual(pick([{ ...other, got: now - 7 * MIN }, today, mine], 'bjk'), 'b', 'eskimiş canlı skor öne geçmez');
  assert.strictEqual(pick([next, today], 'gs'), 't');
  assert.strictEqual(pick([next], 'gs'), 'c');
  assert.strictEqual(pick([next], ''), 'c', 'takım seçilmediyse en yakın maç');
  assert.strictEqual(pick([next], 'fb'), null, 'takip edilen takımın yerine başkasınınki konmaz');
  assert.strictEqual(pick([foreign, other], ''), 'a', 'Türk takımı önce');
  assert.strictEqual(pick([], 'gs'), null);
  same(F.sort([next, today, other, mine], 'bjk', now).map((m) => m.id), ['b', 'a', 't', 'c'], 'listede takımın maçı en üstte');
  assert.strictEqual(pick([mk({ state: 'done', home: 'gs', time: now - 30 * H })], 'gs'), null, 'dünkü maç');
  assert.strictEqual(pick([mk({ home: 'gs', time: now - H, got: now - 3 * H }), next], 'gs'), 'espn:1', 'başladı ama haber gelmedi: maç kaybolmaz');
  assert.strictEqual(pick([mk({ home: 'gs', time: now - 3 * H, got: now - 5 * H })], 'gs'), null, 'bitmiş olması gereken maçtan haber yok');
  assert.strictEqual(pick([mk({ home: 'gs', state: 'live', time: now - 6 * H, got: now - 5 * H })], 'gs'), null, 'saatlerdir "sürüyor"');
});

test('ara verilen maç bitmiş sayılmaz, yeniden sorulur', () => {
  const now = at('2027-01-17T14:00:00Z');
  const event = { id: 1, uid: 's:600~l:3946', date: '2027-01-17T13:00:00Z', competitions: [{ status: { type: { name: 'STATUS_SUSPENDED', state: 'in' } }, competitors: [
    { homeAway: 'home', score: '1', team: { id: 432 } }, { homeAway: 'away', score: '0', team: { id: 7648 } }] }] };
  const parse = F.plan({ visible: true, team: 'gs', matches: [], tried: {}, fails: {}, calendar: null }, now)[0].parse;
  const m = parse(JSON.stringify({ events: [event] }))[0];
  same([m.state, m.label, m.hs, m.as], ['half', 'Durduruldu', 1, 0]);
  m.got = now - 4 * MIN;
  assert.ok(F.plan({ visible: true, team: 'gs', matches: [m], tried: { [m.id]: now - 4 * MIN }, fails: {}, calendar: null }, now).some((q) => q.key === m.id));
});

test('tarih yazısı, gece yarısı', () => {
  const m = mk({ time: at('2027-01-16T20:30:00Z') });
  same(['2027-01-15T10:00:00Z', '2027-01-16T10:00:00Z', '2027-01-16T21:30:00Z', '2027-01-10T10:00:00Z'].map((s) => F.when(m, at(s))), ['Yarın 23:30', 'Bugün 23:30', 'Dün 23:30', '16 Ocak Cumartesi 23:30']);
  assert.strictEqual(F.when(mk({ timeKnown: false, time: at('2027-03-07T20:00:00Z') }), NOW), 'Tarihi kesinleşmedi');
  assert.strictEqual(F.isToday({ ...m, state: 'done' }, at('2027-01-16T22:30:00Z')), true, 'gece biten maçın sonucu kaybolmaz');
});

test('birleştirme: başka güne alınan maç silinir, taze skor korunur, çok eski atılır', () => {
  const now = at('2027-01-17T14:00:00Z');
  const ids = (l) => l.map((m) => m.id).sort().join();
  const list = { league: 'tur.1', day: '20270117' };
  const pre = mk({ id: 'p', time: now + 3 * H });
  const live = mk({ id: 'l', state: 'live', hs: 1, time: now - H, got: now - MIN });
  assert.strictEqual(ids(F.merge([pre, live, mk({ id: 'z', time: now - 13 * H, state: 'done' })], [], now, list)), 'l');
  assert.strictEqual(ids(F.merge([pre], [], now, { key: 'espn:9' })), 'p');
  assert.strictEqual(F.merge([live], [{ ...live, hs: 0 }], now, list)[0].hs, 1);
  assert.strictEqual(F.merge([{ ...live, got: now - 5 * MIN }], [{ ...live, hs: 2 }], now, list)[0].hs, 2);
  assert.strictEqual(F.merge([live], [{ ...live, hs: 2 }], now, {})[0].hs, 2);
  const soon = mk({ id: 's', home: 'gs', time: now + 24 * H });
  const later = mk({ id: 'n', home: 'gs', time: now + 72 * H });
  assert.strictEqual(ids(F.merge([soon], [later], now, { team: 'gs' })), 'n');
  assert.strictEqual(ids(F.merge([{ ...soon, ref: 'x' }], [later], now, { team: 'gs' })), 'n,s', 'kupa maçını o kaynak bilmez');
});

test('istek düzeni: maç yokken seyrek, hatadan sonra beklenir, ekranda değilken yalnız takımın süren maçı', () => {
  const calendar = ['20270115', '20270116', '20270530'];
  let now = at('2026-12-28T17:00:00Z');
  same(keys({ visible: false, goals: true, team: 'gs', calendar }, now), []);
  same(keys({ team: 'gs', calendar }, now), ['next/gs', 'tur.1/week', 'supercup/20261228', 'next/tr']);
  const tried = { 'tur.1/week': now, 'supercup/20261228': now, 'next/gs': now, 'next/tr': now };
  same(keys({ team: 'gs', calendar, tried }, now + 3 * H), []);
  same(keys({ team: 'gs', calendar, tried, fails: { 'next/gs': 1 } }, now + 2 * MIN), ['next/gs'], 'başarısız istek altı saat beklemez');

  now = at('2027-01-15T17:30:00Z');
  const m = mk({ id: 'espn:7', home: 'gfk', away: 'gs', state: 'live', time: now - 30 * MIN, got: now });
  const ctx = { team: 'gs', calendar, matches: [m], tried: { 'tur.1/20270115': now, 'cup/20270115': now, 'next/gs': now, 'next/tr': now, 'espn:7': now } };
  same(keys(ctx, now + 60000), []);
  same(keys(ctx, now + 76000), ['espn:7']);
  same(keys({ ...ctx, fails: { 'espn:7': 3 } }, now + 76000), []);
  same(keys({ ...ctx, visible: false }, now + H), []);
  same(keys({ ...ctx, visible: false, goals: true }, now + 76000), []);
  same(keys({ ...ctx, visible: false, goals: true }, now + H), ['espn:7']);
  same(keys({ ...ctx, visible: false, goals: true, team: 'fb' }, now + H), []);
  same(keys({ ...ctx, visible: false, goals: true, matches: [{ ...m, state: 'done' }] }, now + H), []);
  same(keys({ team: 'tr', calendar }, at('2027-01-19T12:00:00Z')).filter((k) => /uefa|tr/.test(k)), ['next/tr', 'uefa.champions/20270119']);
});

test('bir maç akşamının istek sayısı', () => {
  const start = at('2027-01-15T17:00:00Z');
  const ctx = { team: 'gs', calendar: ['20270115', '20270530'], matches: [mk({ id: 'espn:7', home: 'gfk', away: 'gs', time: start })], tried: {} };
  const count = (visible) => {
    let n = 0;
    ctx.tried = {};
    for (let t = start - H; t < start + 3 * H; t += 20000) {
      ctx.matches[0].state = t < start ? 'pre' : t < start + 47 * MIN ? 'live' : t < start + 62 * MIN ? 'half' : t < start + 112 * MIN ? 'live' : 'done';
      const r = plan({ ...ctx, visible, goals: true }, t)[0];
      if (r) { ctx.tried[r.key] = t; n += 1; }
    }
    return n;
  };
  const [shown, hidden] = [count(true), count(false)];
  assert.ok(shown > 60 && shown < 90, String(shown));
  assert.ok(hidden > 35 && hidden < 60, String(hidden));
});

test('kanal: grup bellidir, HD olan ve en olası kanal önce, en çok altı', () => {
  const names = ['A SPOR HD', 'TRT SPOR HD', 'TRT 1', 'TRT SPOR YILDIZ', 'ATV HD', 'TRT 1 HD', 'beIN SPORTS HABER', 'ATV AVRUPA', 'TRT 1 RADYO', null];
  const t = at('2027-01-15T17:00:00Z');
  const net = (o) => F.network(mk({ time: t, ...o }));
  same([net({}), net({ league: 'cup' }), net({ league: 'uefa.europa' }), net({ league: 'fifa.friendly' }), net({ time: at('2027-09-01T17:00:00Z') })], ['beIN SPORTS', 'ATV / A Spor', 'TRT', '', ''], 'haklar sezon sonunda biter');
  same([net({ league: 'uefa.euroq', home: 'tr' }), net({ league: 'uefa.euroq' })], ['ATV / A Spor', '']);
  same(F.channels('TRT', names), [5, 1, 3]);
  same(F.channels('ATV / A Spor', names), [4, 0]);
  same(F.channels('beIN SPORTS', names), [], 'beIN Haber maç vermez');
  same(F.channels('beIN SPORTS', ['TİCARİ beIN SPORTS 1', 'beIN SPORTS MAX 1', ...[5, 4, 3, 2, 1].map((n) => 'beIN SPORTS ' + n), 'beIN SPORTS MAX 2 HD']), [6, 1, 2, 3, 4, 5]);
  same(F.channels('', names), []);
});

test('takımlar: sıra, renkler, farklı yazılışlar', () => {
  const t = F.teams();
  assert.strictEqual(t.length, 19);
  same(t.slice(0, 5).map((x) => x.key), ['gs', 'fb', 'bjk', 'ts', 'tr']);
  const rest = t.slice(5).map((x) => x.name);
  same(rest, [...rest].sort((a, b) => a.localeCompare(b, 'tr')));
  for (const x of t) assert.ok(/^#[0-9A-F]{6}$/.test(x.colors[0]) && /^#[0-9A-F]{6}$/.test(x.colors[1]) && x.colors[0] !== x.colors[1], x.name);
  same(['Fenerbahce', 'FENERBAHÇE', 'BB Erzurumspor', 'Çaykur Rizespor', 'KASIMPAŞA'].map((n) => F.team(null, n).key), ['fb', 'fb', 'erz', 'riz', 'kas']);
});
