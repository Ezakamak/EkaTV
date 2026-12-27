/*
 * Futbol: günün maçları, seçilen takımın maçı, canlı skor. Ağ isteği yapmaz; adres üretir, cevabı çözer ve
 * "şimdi ne istenmeli" sorusunu yanıtlar. İstekleri EKA.matches atar.
 * Kaynaklar belgesizdir (ESPN: lig, Avrupa, milli takım; FIFA: Türkiye Kupası ve Süper Kupa) ve bir gün kapanabilir:
 * parse() çözemediği cevapta null döner. null "maç yok" demek değildir; ekranda hiçbir şey yazılmaz.
 */
EKA.football = (function () {
  var MIN = 60000;
  var HOUR = 60 * MIN;
  var DAY = 24 * HOUR;
  var LONGEST = 400000;      // en kalabalık gün 220 KB; fazlası beklenen cevap değildir
  var ESPN = '://site.api.espn.com/apis/site/v2/sports/soccer/';
  var FIFA = 'https://api.fifa.com/api/v3/';
  /* FIFA yarışma no ve maç günleri (TFF 2026-27 takvimi). Günler bitince sorulmaz; liste her sezon elle yenilenir. */
  var CUPS = {
    supercup: ['76zmom26b12lbgotigwc9yijg', [['20270104', '20270105'], ['20270109', '20270109']]],
    cup: ['7af85xa75vozt2l4hzi6ryts7', [['20270112', '20270114'], ['20270202', '20270204'], ['20270302', '20270304'], ['20270420', '20270422'], ['20270529', '20270529']]]
  };

  /* ------------------------------------------------------------------ takımlar */

  /*
   * anahtar: [ad, kısa ad, renk 1, renk 2, ESPN no, FIFA/diğer yazılışlar]; ayarlardaki sırayla.
   * Arma kullanılmaz: kulüp armaları markadır.
   */
  var CLUBS = {
    gs: ['Galatasaray', 'GS', '#A90432', '#FDB912', 432, 'galatasaray'],
    fb: ['Fenerbahçe', 'FB', '#0B2265', '#FFED00', 436, 'fenerbahce'],
    bjk: ['Beşiktaş', 'BJK', '#111111', '#FFFFFF', 1895, 'besiktas'],
    ts: ['Trabzonspor', 'TS', '#7B1E3B', '#54A7DC', 997, 'trabzonspor'],
    ala: ['Alanyaspor', 'ALA', '#F57C00', '#00853F', 9078, 'alanyaspor|aytemiz alanyaspor|corendon alanyaspor'],
    amd: ['Amedspor', 'AMD', '#D5121D', '#00843D', 132335, 'amed|amed sfk|amed sk|amed sportif faaliyetler|amedspor'],
    ibfk: ['Başakşehir', 'İBFK', '#F26522', '#14284B', 7914, 'basaksehir|istanbul basaksehir'],
    riz: ['Ç. Rizespor', 'RİZ', '#00843D', '#1D5FAE', 7656, 'rize|rizespor|caykur rizespor'],
    cor: ['Çorum FK', 'ÇOR', '#D5121D', '#111111', 132334, 'corum|corum fk|arca corum fk'],
    erz: ['Erzurumspor', 'ERZ', '#1457A8', '#FFFFFF', 19267, 'erzurumspor|erzurum bb|bb erzurumspor|erzurumspor fk'],
    eyp: ['Eyüpspor', 'EYP', '#65539D', '#E5D100', 20729, 'eyup|eyupspor'],
    gfk: ['Gaziantep FK', 'GFK', '#C8102E', '#111111', 20070, 'gaziantep|gaziantep fk'],
    gen: ['Gençlerbirliği', 'GEN', '#D5121D', '#111111', 996, 'genclerbirligi'],
    goz: ['Göztepe', 'GÖZ', '#D8121B', '#FFD400', 789, 'goztepe'],
    kas: ['Kasımpaşa', 'KAS', '#12266B', '#FFFFFF', 6870, 'kasimpasa'],
    koc: ['Kocaelispor', 'KOC', '#00843D', '#111111', 995, 'kocaelispor'],
    kon: ['Konyaspor', 'KON', '#008250', '#FFFFFF', 7648, 'konyaspor|atiker konyaspor|tumosan konyaspor'],
    sam: ['Samsunspor', 'SAM', '#C70A0C', '#FFFFFF', 11429, 'samsunspor']
  };

  /* ESPN no: Türkçe ad. Burada olmayan takım kaynağın verdiği adla yazılır. */
  var NATIONS = {
    585: 'Arnavutluk|ARN', 587: 'Andorra|AND', 579: 'Ermenistan|ERM', 474: 'Avusturya|AVU', 581: 'Azerbaycan|AZE',
    583: 'Belarus|BLR', 459: 'Belçika|BEL', 452: 'Bosna-Hersek|BIH', 462: 'Bulgaristan|BUL', 477: 'Hırvatistan|HIR', 445: 'GKRY|GKR',
    450: 'Çekya|ÇEK', 479: 'Danimarka|DAN', 448: 'İngiltere|İNG', 444: 'Estonya|EST', 447: 'Faroe Adaları|FAR', 458: 'Finlandiya|FİN',
    478: 'Fransa|FRA', 584: 'Gürcistan|GÜR', 481: 'Almanya|ALM', 16721: 'Cebelitarık|CEB', 455: 'Yunanistan|YUN', 480: 'Macaristan|MAC',
    470: 'İzlanda|İZL', 461: 'İsrail|İSR', 162: 'İtalya|İTA', 2619: 'Kazakistan|KAZ', 18272: 'Kosova|KOS', 456: 'Letonya|LET',
    589: 'Lihtenştayn|LİH', 460: 'Litvanya|LİT', 582: 'Lüksemburg|LÜK', 453: 'Malta|MLT', 483: 'Moldova|MOL', 6775: 'Karadağ|KRD',
    449: 'Hollanda|HOL', 463: 'Kuzey Makedonya|KMK', 586: 'Kuzey İrlanda|KİR', 464: 'Norveç|NOR', 471: 'Polonya|POL', 482: 'Portekiz|POR',
    476: 'İrlanda|İRL', 473: 'Romanya|ROM', 588: 'San Marino|SMR', 580: 'İskoçya|İSK', 6757: 'Sırbistan|SIR', 468: 'Slovakya|SVK',
    472: 'Slovenya|SVN', 164: 'İspanya|İSP', 466: 'İsveç|İSV', 475: 'İsviçre|İSÇ', 457: 'Ukrayna|UKR', 578: 'Galler|GAL'
  };
  var EUROPE = {
    83: 'Barcelona|BAR', 86: 'Real Madrid|RMA', 1068: 'Atlético Madrid|ATM', 89: 'Real Sociedad|RSO', 93: 'Athletic Bilbao|ATH', 102: 'Villarreal|VIL',
    243: 'Sevilla|SEV', 244: 'Real Betis|BET', 94: 'Valencia|VAL', 85: 'Celta Vigo|CEL',
    359: 'Arsenal|ARS', 360: 'Manchester United|MUN', 382: 'Manchester City|MCI', 363: 'Chelsea|CHE', 364: 'Liverpool|LIV', 367: 'Tottenham|TOT',
    361: 'Newcastle|NEW', 362: 'Aston Villa|AVL', 384: 'Crystal Palace|CRY', 393: 'Nottingham Forest|NFO', 331: 'Brighton|BHA', 349: 'Bournemouth|BOU',
    357: 'Leeds|LEE', 366: 'Sunderland|SUN', 373: 'Ipswich|IPS', 306: 'Hull City|HUL', 388: 'Coventry|COV',
    103: 'Milan|MIL', 104: 'Roma|ROM', 105: 'Atalanta|ATA', 107: 'Bologna|BOL', 109: 'Fiorentina|FİO', 110: 'Inter|İNT', 111: 'Juventus|JUV', 112: 'Lazio|LAZ',
    114: 'Napoli|NAP', 2572: 'Como|COM',
    132: 'Bayern Münih|BAY', 124: 'Borussia Dortmund|BVB', 131: 'Leverkusen|LEV', 11420: 'Leipzig|LEİ', 134: 'Stuttgart|STU', 125: 'Eintracht Frankfurt|SGE',
    126: 'Freiburg|FRE', 122: 'Köln|KÖL', 268: "Mönchengladbach|BMG", 7911: 'Hoffenheim|HOF', 598: 'Union Berlin|UNB', 3841: 'Augsburg|AUG', 137: 'Werder Bremen|BRE',
    127: 'Hamburg|HSV', 133: 'Schalke 04|S04', 2950: 'Mainz|MAİ',
    160: 'Paris Saint-Germain|PSG', 176: 'Marsilya|MAR', 167: 'Lyon|LYO', 166: 'Lille|LİL', 174: 'Monaco|MON', 175: 'Lens|LEN', 169: 'Rennes|REN', 2502: 'Nice|NİC',
    139: 'Ajax|AJX', 142: 'Feyenoord|FEY', 148: 'PSV|PSV', 140: 'AZ Alkmaar|AZ', 152: 'Twente|TWE', 147: 'NEC Nijmegen|NEC',
    1929: 'Benfica|BEN', 437: 'Porto|POR', 2250: 'Sporting|SPO', 2994: 'Braga|BRA', 570: 'Club Brugge|BRU', 441: 'Anderlecht|AND', 5807: 'Union SG|USG', 3611: 'Gent|GNT',
    256: 'Celtic|CEL', 262: 'Hearts|HEA', 435: 'Olympiakos|OLY', 887: 'AEK|AEK', 443: 'Panathinaikos|PAO', 1010: 'OFI|OFI', 433: 'Sparta Prag|SPA', 494: 'Slavia Prag|SLA',
    493: 'Şahtar Donetsk|ŞAH', 597: 'Dinamo Zagreb|DZG', 2290: 'Kızılyıldız|KZY', 2790: 'Salzburg|SAL', 4411: 'LASK|LAS', 3746: 'Sturm Graz|STG', 622: 'Ferencváros|FER',
    521: 'Slovan Bratislava|SLB', 11706: 'Viktoria Plzeň|PLZ', 2980: 'Bodø/Glimt|BOD', 510: 'Viking|VİK', 987: 'Lillestrøm|LİL', 909: 'Kopenhag|KOP', 572: 'Midtjylland|MİD',
    617: 'Omonia|OMO', 13083: "Hapoel Be'er Şeva|HBS", 490: 'Levski Sofya|LEV', 10834: 'CSKA Sofya|CSK', 2990: 'Lech Poznań|LEC', 11505: 'Jagiellonia|JAG',
    21922: 'Sabah|SAB', 20024: 'Ararat-Armenia|ARA', 3362: 'Celje|CEL', 21615: 'Torreense|TOR'
  };

  var byEspn = {};
  var byName = {};
  (function () {
    for (var k in CLUBS) {
      if (CLUBS.hasOwnProperty(k)) {
        byEspn[CLUBS[k][4]] = k;
        var names = CLUBS[k][5].split('|');
        for (var i = 0; i < names.length; i += 1) { byName[names[i]] = k; }
      }
    }
  }());

  function plain(s) { return EKA.text.fold(s).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, ''); }

  function club(k) { return { key: k, name: CLUBS[k][0], short: CLUBS[k][1], colors: [CLUBS[k][2], CLUBS[k][3]] }; }
  function national() { return { key: 'tr', name: 'Türkiye', short: 'TÜR', colors: ['#E30A17', '#FFFFFF'] }; }
  /* { key, name, short, colors }. key: 'gs', 'tr' (milli takım) ya da 'e432' gibi; renk yalnız bilinen kulüpte. */
  function team(espnId, name, abbr) {
    var k = espnId ? byEspn[espnId] : byName[plain(name)];
    if (k) { return club(k); }
    if (String(espnId) === '465') { return national(); }
    var t = NATIONS[espnId] || EUROPE[espnId];
    if (t) { t = t.split('|'); return { key: 'e' + espnId, name: t[0], short: t[1], colors: null }; }
    return { key: espnId ? 'e' + espnId : 'n' + plain(name), name: String(name || ''), short: String(abbr || name || '').substring(0, 4), colors: null };
  }
  /* Ayar ekranı için: dört büyükler, Türkiye, ötekiler alfabetik. */
  function teams() {
    var out = [];
    for (var k in CLUBS) { if (CLUBS.hasOwnProperty(k)) { out.push(club(k)); } }
    out.splice(4, 0, national());
    return out;
  }

  /* ------------------------------------------------------------------ zaman */

  /* Türkiye 2016'dan beri hep UTC+3. Televizyonun saat dilimi ayarına güvenilmez, hesap elle yapılır. */
  function tr(ms) { return new Date(ms + 3 * HOUR); }
  function dayOf(ms) { return tr(ms).toISOString().substring(0, 10).replace(/-/g, ''); }
  function clock(ms) { return tr(ms).toISOString().substring(11, 16); }
  /* '20261227' -> o gün Türkiye'de 00:00 */
  function dayStart(day) { return Date.UTC(+day.substring(0, 4), +day.substring(4, 6) - 1, +day.substring(6, 8)) - 3 * HOUR; }
  /* Eski motorda Date.parse saniyesiz ISO metnini ("2026-12-27T14:00Z") okuyamayabilir. */
  function iso(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(String(s));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : NaN;
  }
  function dash(day) { return day.substring(0, 4) + '-' + day.substring(4, 6) + '-' + day.substring(6, 8); }

  /* ------------------------------------------------------------------ çözücüler */

  var LEAGUES = {
    'tur.1': 'Süper Lig', cup: 'Türkiye Kupası', supercup: 'Süper Kupa', 'uefa.champions': 'Şampiyonlar Ligi', 'uefa.europa': 'Avrupa Ligi',
    'uefa.europa.conf': 'Konferans Ligi', 'uefa.super_cup': 'UEFA Süper Kupa', 'uefa.nations': 'Uluslar Ligi', 'uefa.euroq': 'EURO 2028 Elemeleri',
    'fifa.friendly': 'Hazırlık maçı', 'club.friendly': 'Hazırlık maçı', 'fifa.world': 'Dünya Kupası'
  };
  /* ESPN lig no -> kısa ad: tek maç cevabında lig adı yok, yalnız uid içinde "l:3946" var. */
  var LEAGUE_IDS = { 3946: 'tur.1', 775: 'uefa.champions', 776: 'uefa.europa', 20296: 'uefa.europa.conf', 2395: 'uefa.nations', 3947: 'uefa.euroq',
    3922: 'fifa.friendly', 19834: 'club.friendly' };

  function json(text) { return text.length > LONGEST ? null : EKA.util.attempt(function () { return JSON.parse(text); }).value || null; }
  function num(v) { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v); }
  function minuteText(s) {
    var m = /(\d+)'?(?:\s*\+\s*(\d+))?/.exec(String(s || ''));
    return m && +m[1] > 0 ? m[1] + (m[2] && +m[2] > 0 ? '+' + m[2] : '') : '';
  }
  function status(state, label) { return { state: state, label: label }; }
  function playing(minute) { return status('live', minute ? minute + '. dakika' : 'Canlı'); }

  function espnState(st) {
    var t = (st && st.type) || {};
    var n = String(t.name || '');
    if (/POSTPONED/.test(n)) { return status('off', 'Ertelendi'); }
    if (/CANCELL?ED/.test(n)) { return status('off', 'İptal'); }
    if (/ABANDONED/.test(n)) { return status('off', 'Yarıda kaldı'); }
    if (/SUSPENDED|INTERRUPTED/.test(n)) { return status('half', 'Durduruldu'); }
    if (/FORFEIT|WALKOVER/.test(n)) { return status('off', 'Hükmen'); }
    if (t.state === 'pre') { return status('pre', /DELAYED/.test(n) ? 'Gecikti' : ''); }
    if (t.state === 'in' && /HALFTIME|END_OF|END_PERIOD/.test(n)) { return status('half', n === 'STATUS_HALFTIME' ? 'Devre arası' : 'Ara'); }
    if (t.state === 'in') { return /SHOOTOUT|PENALT/.test(n) ? status('live', 'Penaltılar') : playing(minuteText(st.displayClock)); }
    if (t.state === 'post' && t.completed) { return status('done', /PEN/.test(n) ? 'Penaltılarla bitti' : (/AET/.test(n) ? 'Uzatmada bitti' : 'Bitti')); }
    return null;
  }

  function base(id, league, home, away, time, known, st) {
    return { id: id, league: league, home: home, away: away, hs: null, as: null, pens: null, state: st.state, label: st.label,
      time: time, timeKnown: known, goals: [], reds: [], ref: null, got: 0 };
  }
  function espnEvent(e, league) {
    var c = e && e.competitions && e.competitions[0];
    if (!c || !c.competitors || c.competitors.length !== 2) { return null; }
    var st = espnState(c.status || e.status);
    var time = iso(c.date || e.date);
    var side = {};
    for (var i = 0; i < 2; i += 1) { side[c.competitors[i].homeAway] = c.competitors[i]; }
    var H = side.home;
    var A = side.away;
    if (!st || isNaN(time) || !H || !A || !H.team || !A.team) { return null; }
    if (!league) {
      var m = /~l:(\d+)/.exec(String(e.uid || c.uid || ''));
      league = (e.league && e.league.slug) || (m && LEAGUE_IDS[m[1]]) || '';
    }
    var known = c.timeValid !== undefined ? c.timeValid : e.timeValid;
    var out = base('espn:' + (e.id || c.id), league, team(H.team.id, H.team.displayName, H.team.abbreviation), team(A.team.id, A.team.displayName, A.team.abbreviation), time, known !== false, st);
    /* Başlamamış ve ertelenmiş maçta kaynak "0" yazar; bu skor değildir. */
    if (st.state !== 'pre' && st.state !== 'off') { out.hs = num(H.score); out.as = num(A.score); }
    if (num(H.shootoutScore) !== null && num(A.shootoutScore) !== null) { out.pens = [num(H.shootoutScore), num(A.shootoutScore)]; }
    var d = c.details || [];
    for (i = 0; i < d.length; i += 1) {
      var who = d[i].athletesInvolved && d[i].athletesInvolved[0];
      var ev = { side: d[i].team && String(d[i].team.id) === String(H.team.id) ? 'home' : 'away', minute: minuteText(d[i].clock && d[i].clock.displayValue), name: who ? String(who.shortName || who.displayName || '') : '' };
      /* Kendi kalesine golde kaynak golü yiyen değil, kazanan takıma yazar (kendi kalesine gol olan 120 maçta denendi). */
      if (d[i].scoringPlay && !d[i].shootout) { ev.type = d[i].ownGoal ? 'kk' : (d[i].penaltyKick ? 'p' : ''); out.goals.push(ev); }
      if (d[i].redCard) { out.reds.push(ev); }
    }
    return out;
  }
  /* Hiçbiri çözülemediyse biçim değişmiştir: null. Boş liste "maç yok" demektir. */
  function each(list, read) {
    var out = [];
    if (!list || typeof list.length !== 'number') { return null; }
    for (var i = 0; i < list.length; i += 1) {
      var m = read(list[i]);
      if (m) { out.push(m); }
    }
    return list.length && !out.length ? null : out;
  }
  function espnParse(league) {
    return function (text) {
      var d = json(text);
      return each(d && (d.events || (d.competitions ? [d] : (d.team && d.team.nextEvent))), function (e) { return espnEvent(e, league); });
    };
  }
  /* Lig cevabındaki maç günleri: ['20270115', ...]. Avrupa kupalarında yok (null). */
  function calendar(text) {
    var d = json(text);
    var l = d && d.leagues && d.leagues[0];
    if (!l || l.calendarType !== 'day' || !l.calendar) { return null; }
    var out = [];
    for (var i = 0; i < l.calendar.length; i += 1) { out.push(String(l.calendar[i]).substring(0, 10).replace(/-/g, '')); }
    return out;
  }

  function word(list) { return list && list[0] ? String(list[0].Description || '') : ''; }
  /*
   * FIFA MatchStatus: 0 bitti, 1 oynanacak, 3 oynanıyor (canlı görüldü); 7 ertelendi, 8 iptal, 9 hükmen, 11 yarıda kaldı
   * (örneklerden çıkarıldı, belgesi yok). Period: 3 ilk yarı, 4 devre arası, 5 ikinci yarı, 10 bitti.
   * Takvim cevabında Period yoktur; devre arasında dakika "0'" gelir.
   */
  function fifaState(r, now) {
    var s = r.MatchStatus;
    var m = minuteText(r.MatchTime);
    var off = { 7: 'Ertelendi', 8: 'İptal', 9: 'Hükmen', 11: 'Yarıda kaldı' }[s];
    if (off) { return status('off', off); }
    if (s === 1 || s === 12) { return status('pre', ''); }
    if (s === 0) { return status('done', r.ResultType === 2 ? 'Penaltılarla bitti' : (r.ResultType === 3 ? 'Uzatmada bitti' : 'Bitti')); }
    if (s !== 3) { return null; }
    return r.Period === 4 || (r.Period === undefined && !m && now - iso(r.Date) > 40 * MIN) ? status('half', 'Devre arası') : playing(m);
  }
  function cupOf(id) { for (var k in CUPS) { if (CUPS[k][0] === id) { return k; } } return ''; }
  function fifaMatch(r, now) {
    var H = r.HomeTeam || r.Home;
    var A = r.AwayTeam || r.Away;
    var st = fifaState(r, now);
    var time = iso(r.Date);
    if (!H || !A || !st || isNaN(time)) { return null; }
    var out = base('fifa:' + r.IdMatch, cupOf(r.IdCompetition), team(null, H.ShortClubName || word(H.TeamName), H.Abbreviation), team(null, A.ShortClubName || word(A.TeamName), A.Abbreviation), time, r.TimeDefined === true, st);
    if (st.state !== 'pre' && st.state !== 'off') { out.hs = num(H.Score); out.as = num(A.Score); }
    if (r.ResultType === 2 && num(r.HomeTeamPenaltyScore) !== null) { out.pens = [num(r.HomeTeamPenaltyScore), num(r.AwayTeamPenaltyScore)]; }
    out.ref = [r.IdCompetition, r.IdSeason, r.IdStage, r.IdMatch].join('/');
    var names = {};
    var P = (H.Players || []).concat(A.Players || []);
    for (var i = 0; i < P.length; i += 1) { names[P[i].IdPlayer] = word(P[i].ShortName); }
    function take(T, side) {
      var g = T.Goals || [];
      for (var j = 0; j < g.length; j += 1) {
        if (g[j].Period !== 11) { out.goals.push({ side: side, minute: minuteText(g[j].Minute), name: names[g[j].IdPlayer] || '', type: g[j].Type === 1 ? 'p' : (g[j].Type === 3 ? 'kk' : '') }); }
      }
      var b = T.Bookings || [];
      for (j = 0; j < b.length; j += 1) { if (b[j].Card === 2 || b[j].Card === 3) { out.reds.push({ side: side, minute: minuteText(b[j].Minute), name: names[b[j].IdPlayer] || '' }); } }
    }
    take(H, 'home');
    take(A, 'away');
    return out;
  }
  function fifaParse(text, now) {
    var d = json(text);
    return each(d && (d.Results || (d.IdMatch ? [d] : null)), function (r) { return fifaMatch(r, now); });
  }

  /* ------------------------------------------------------------------ adresler: { url, parse } */

  function espn(path, league) { return { url: 'https' + ESPN + path, parse: espnParse(league) }; }
  /* İçinde bulunulan ya da 10 gün içinde başlayacak kupa turu: ['20270112', '20270114'] ya da null */
  function round(cup, ms) {
    var r = CUPS[cup] ? CUPS[cup][1] : [];
    for (var i = 0; i < r.length; i += 1) { if (ms >= dayStart(r[i][0]) - 10 * DAY && ms < dayStart(r[i][1]) + DAY) { return r[i]; } }
    return null;
  }
  /* Bir ligin günü; kupada günün içinde olduğu tur. */
  function daily(league, now) {
    var day = dayOf(now);
    var r = CUPS[league] ? round(league, now) || [day, day] : null;
    var out = r ? { url: FIFA + 'calendar/matches?idCompetition=' + CUPS[league][0] + '&from=' + dash(r[0]) + 'T00:00:00Z&to=' + dash(r[1]) + 'T23:59:59Z&language=en&count=20', parse: fifaParse } :
      espn(league + '/scoreboard?dates=' + day, league);
    out.league = league;
    out.day = day;
    return out;
  }
  /* Tek maç: gün listesinden çok daha küçüktür. */
  function single(m) {
    if (m.ref) { return { url: FIFA + 'live/football/' + m.ref + '?language=en', parse: fifaParse }; }
    return m.league ? espn(m.league + '/scoreboard/' + m.id.split(':')[1], m.league) : null;
  }
  /* Takımın sıradaki lig, Avrupa veya milli maçı. Maç başlayınca kaynak bir sonrakine geçer: eldeki maç saklanmalıdır. */
  function next(key) {
    var out = espn('all/teams/' + (key === 'tr' ? 465 : CLUBS[key][4]), null);
    out.team = key;
    return out;
  }

  /* ------------------------------------------------------------------ seçim */

  function involves(m, key) { return m.home.key === key || m.away.key === key; }
  function turkish(m) { return !!(CLUBS[m.home.key] || CLUBS[m.away.key]) || involves(m, 'tr'); }
  function on(m) { return m.state === 'live' || m.state === 'half'; }
  function recent(m, now) { return now >= m.got && now - m.got <= 6 * MIN; }
  /* Canlı skor eskidiyse canlı gibi gösterilmez. */
  function stale(m, now) { return on(m) && !recent(m, now); }
  /* Günü kesinleşmemiş kupa maçının oynanabileceği son gün */
  function lastDay(m) { var r = round(m.league, m.time); return r ? r[1] : dayOf(m.time); }
  function isToday(m, now) {
    return on(m) || (m.timeKnown && dayOf(m.time) === dayOf(now)) || (m.state === 'done' && now - m.time < 5 * HOUR);
  }
  /* Sonu öğrenilememiş maç: başlama saati geçmiş ama yeni haber yok, ya da saatlerdir "sürüyor". */
  function lost(m, now) {
    if (!m.timeKnown) { return lastDay(m) < dayOf(now); }
    return m.state === 'pre' ? now - m.time > 150 * MIN && !recent(m, now) : on(m) && now - m.time > 5 * HOUR;
  }
  /* 6 takımın bugünkü maçı, 5 süren maç, 4 bugünkü, 2 takımın sıradaki maçı, 1 bilinen başka maç, 0 gösterme */
  function rank(m, key, now) {
    var mine = involves(m, key);
    if (lost(m, now)) { return 0; }
    if (!isToday(m, now)) { return m.state === 'pre' ? (mine ? 2 : 1) : 0; }
    if (mine) { return 6; }
    return m.state === 'off' ? 1 : (on(m) && !stale(m, now) ? 5 : 4);
  }
  function weight(m, key) {
    var big = 0;
    for (var k in { gs: 1, fb: 1, bjk: 1, ts: 1 }) { if (involves(m, k)) { big += 1; } }
    return (involves(m, key) ? 500 : 0) + (turkish(m) ? 50 : 0) + (involves(m, 'tr') ? 40 : 0) + big * 5 - (m.state === 'done' ? 200 : 0);
  }
  function sort(matches, key, now) {
    var list = [];
    var out = [];
    for (var i = 0; i < matches.length; i += 1) {
      var r = rank(matches[i], key, now);
      if (r) { list.push({ m: matches[i], r: r * 1000 + (r > 3 ? weight(matches[i], key) : 0) }); }
    }
    list.sort(function (a, b) { return b.r - a.r || a.m.time - b.m.time || (a.m.id < b.m.id ? -1 : 1); });
    for (i = 0; i < list.length; i += 1) { out.push(list[i].m); }
    return out;
  }
  /* Karttaki maç: takımının bugünkü maçı bitene kadar odur; sonra o an süren, o da yoksa sıradaki. */
  function choose(matches, key, now) {
    var list = sort(matches, key, now);
    if (list.length && list[0].state !== 'done' && rank(list[0], key, now) === 6) { return list[0]; }
    for (var i = 0; i < list.length; i += 1) { if (on(list[i]) && !stale(list[i], now)) { return list[i]; } }
    /* Takım seçilmediyse en yakın bilinen maç da olur; takip edilen takımın yerine başkasınınki konmaz. */
    return list.length && (!key || rank(list[0], key, now) > 1) ? list[0] : null;
  }
  /*
   * Yeni cevabı eskisinin üstüne yazar; r: cevabı getiren istek (plan). Listede artık olmayan, yani başka güne alınmış maç
   * silinir. Liste cevapları tek maçınkinden geride kalabildiği için süren maçın taze skorunu bozamaz.
   */
  function merge(old, fresh, now, r) {
    var at = {};
    var out = [];
    var i;
    for (i = 0; i < fresh.length; i += 1) { fresh[i].got = now; at[fresh[i].id] = fresh[i]; }
    for (i = 0; i < old.length; i += 1) {
      var m = old[i];
      if (m.timeKnown ? now - m.time > 12 * HOUR : lost(m, now)) { continue; }
      if (at[m.id]) {
        if (m.state !== 'pre' && (r.team || (r.day && now >= m.got && now - m.got < 2 * MIN))) { at[m.id] = null; out.push(m); }
      } else if (m.state !== 'pre' || !(r.day ? m.league === r.league && dayOf(m.time) === r.day :
        r.team && fresh.length && !m.ref && involves(m, r.team) && m.time > now && m.time < fresh[0].time)) { out.push(m); }
    }
    for (i = 0; i < fresh.length; i += 1) { if (at[fresh[i].id] === fresh[i]) { out.push(fresh[i]); } }
    return out;
  }

  /* '20270115' -> '15 Ocak Cuma' */
  function dayText(day) { return EKA.text.date(new Date(+day.substring(0, 4), +day.substring(4, 6) - 1, +day.substring(6), 12)); }
  /* "Bugün 20:00", "Yarın 20:30", "15 Ocak Cuma 20:00", kesinleşmemişse "12-14 Ocak" ya da "Tarihi kesinleşmedi" */
  function when(m, now) {
    var day = dayOf(m.time);
    if (!m.timeKnown) {
      var r = round(m.league, m.time);
      if (!r || r[0].substring(4, 6) !== r[1].substring(4, 6)) { return 'Tarihi kesinleşmedi'; }
      return (r[0] === r[1] ? '' : +r[0].substring(6) + '-') + dayText(r[1]).split(' ').slice(0, 2).join(' ');
    }
    return (day === dayOf(now) ? 'Bugün' : (day === dayOf(now + DAY) ? 'Yarın' : (day === dayOf(now - DAY) ? 'Dün' : dayText(day)))) + ' ' + clock(m.time);
  }

  /* ------------------------------------------------------------------ istek düzeni */

  /* Tek maç kaç ms'de bir sorulmalı; 0 = sorma. Başlamadan 3 dakika önceki soru, "başladı" haberinin öncesini gösterir. */
  function every(m, now) {
    var late = now - m.time;
    if (on(m)) { return late > 5 * HOUR ? 0 : (m.state === 'half' ? 3 * MIN : 75000); }
    if (m.state !== 'pre' || !m.timeKnown || late < -3 * MIN || late > 3 * HOUR) { return 0; }
    return late < 0 || late > 15 * MIN ? 5 * MIN : 75000;
  }
  /*
   * Şimdi yapılacak istekler, önemlisi önce; çoğu zaman boş döner: [{ key, url, parse, league, day, team }].
   * ctx: { visible: ekranda mı, goals: ekranda değilken takımın süren maçı izlensin mi, team: 'gs' | '',
   *        matches: [], tried: { anahtar: ms }, fails: { anahtar: n }, calendar: ['20270115', ...] ya da null (calendar(metin)) }
   * Çağıran, istek yapılınca tried[key] = şimdi yazar; hata olursa fails[key] artar. Tarihli anahtar ertesi gün kendiliğinden yenilenir.
   */
  function plan(ctx, now) {
    var out = [];
    var list = ctx.matches;
    var today = dayOf(now);
    var star = null;
    var busy = {};
    var i;
    function add(key, wait, r) {
      var t = ctx.tried[key];
      if (ctx.fails[key]) { wait = Math.min(60, Math.pow(2, ctx.fails[key])) * MIN; }
      if (r && (!t || now < t || now - t >= wait)) { r.key = key; out.push(r); }
    }
    /* Gün listesi günde birkaç kez; başka maçlar da oynanıyorsa 5 dakikada bir. */
    function day(league, wait) { add(league + '/' + today, busy[league] ? 5 * MIN : wait || 6 * HOUR, daily(league, now)); }

    for (i = 0; i < list.length; i += 1) {
      if (every(list[i], now) && (ctx.visible || involves(list[i], ctx.team)) && (!star || weight(list[i], ctx.team) > weight(star, ctx.team))) { star = list[i]; }
    }
    if (star && (ctx.visible || ctx.goals)) { add(star.id, Math.max(every(star, now), ctx.visible ? 0 : 2 * MIN), single(star)); }
    if (!ctx.visible) { return out; }
    if (ctx.team) { add('next/' + ctx.team, 12 * HOUR, next(ctx.team)); }

    for (i = 0; i < list.length; i += 1) {
      var m = list[i];
      if (m === star || !every(m, now)) { continue; }
      /* Avrupa gün listesi 100-220 KB: canlıyken yalnız Türk takımlarının maçları, tek tek sorulur. */
      if (m.league === 'tur.1' || CUPS[m.league]) { busy[m.league] = true; } else if (turkish(m)) { add(m.id, 5 * MIN, single(m)); }
    }
    var cal = ctx.calendar || [];
    if (cal.indexOf(today) >= 0) { day('tur.1'); } else { add('tur.1/week', !cal.length || cal[cal.length - 1] < today ? DAY : 7 * DAY, daily('tur.1', now)); }
    for (var k in CUPS) {
      var r = CUPS.hasOwnProperty(k) && round(k, now);
      if (r) { day(k, today < r[0] ? 12 * HOUR : 0); }
    }
    var month = +today.substring(4, 6);
    var europe = month < 6 || month > 8 ? { 2: ['uefa.champions'], 3: ['uefa.champions'], 4: ['uefa.europa', 'uefa.europa.conf'] }[tr(now).getUTCDay()] || [] : [];
    for (i = 0; i < europe.length; i += 1) { day(europe[i]); }
    if (ctx.team !== 'tr') { add('next/tr', 3 * DAY, next('tr')); }
    return out;
  }

  /* ------------------------------------------------------------------ kanal */

  /*
   * 2026-27 Türkiye yayın hakları (basında yayımlanan listeler). Hak hangi kanal GRUBUNDA belli, hangi NUMARADA belli
   * değil: ekranda "beIN SPORTS kanallarından biri" denmeli. [tanıyan, en olası kanal]
   */
  var RIGHTS_FROM = Date.UTC(2026, 6, 1);
  var RIGHTS_TO = Date.UTC(2027, 6, 1);
  var NET = {
    'beIN SPORTS': [/ bein ?sports?( max)? ?\d /, / bein ?sports? ?1 /],
    TRT: [/ trt ?(1|spor|spor yildiz|3 spor|3) /, / trt ?1 /],
    'ATV / A Spor': [/ (atv|a ?spor) /, / atv /]
  };
  var RIGHTS = { 'tur.1': 'beIN SPORTS', 'uefa.champions': 'TRT', 'uefa.europa': 'TRT', 'uefa.europa.conf': 'TRT', 'uefa.super_cup': 'TRT',
    cup: 'ATV / A Spor', supercup: 'ATV / A Spor', 'uefa.nations': 'ATV / A Spor' };
  function network(m) {
    if (m.time < RIGHTS_FROM || m.time >= RIGHTS_TO) { return ''; }
    return m.league === 'uefa.euroq' && involves(m, 'tr') ? 'ATV / A Spor' : RIGHTS[m.league] || '';
  }
  /* names: kanal adları. Dönen: sıra numaraları, en olası kanal başta, en çok 6. Aynı kanalın HD olanı varsa ötekiler atlanır. */
  function channels(net, names) {
    var found = [];
    var at = {};
    for (var i = 0; net && i < names.length; i += 1) {
      var p = ' ' + plain(names[i] || '') + ' ';
      if (!NET[net][0].test(p) || / (haber|ticari|avrupa|europe|radyo|int) /.test(p)) { continue; }
      var bare = p.replace(/ (hd|fhd|uhd|4k|sd)(?= )/g, '');
      var c = { i: i, hd: / (hd|fhd) /.test(p), best: NET[net][1].test(p) ? 1 : 0 };
      if (at[bare] === undefined) { at[bare] = found.length; found.push(c); } else if (c.hd && !found[at[bare]].hd) { found[at[bare]] = c; }
    }
    found.sort(function (a, b) { return b.best - a.best || a.i - b.i; });
    var out = [];
    for (i = 0; i < found.length && i < 6; i += 1) { out.push(found[i].i); }
    return out;
  }

  return { teams: teams, team: team, plan: plan, calendar: calendar, merge: merge, sort: sort, choose: choose, on: on, stale: stale, isToday: isToday, involves: involves,
    when: when, clock: clock, day: dayOf, network: network, channels: channels, leagues: LEAGUES };
}());
