/*
 * Kanal türleri. Televizyon tür bilgisi vermiyor (bütün kayıtlar aynı tipte); tür yalnızca kanal
 * adından çıkarılır, yani tahmindir. Kurallar sırayla denenir, ilk uyan kazanır.
 */
EKA.groups = (function () {
  /* Ad katlanır, noktalama boşluğa çevrilir, iki ucuna boşluk eklenir: " trt 3 spor ". */
  var RULES = [
    ['radyo', / (radyo|radio|fm) /],
    ['cocuk', / (cocuk|minika\w*|cartoon|disney|nick\w*|kids|junior|baby\w*|zarok|bebek) /],
    ['alisveris', / (alisveris|shop\w*|market|satis) /],
    ['spor', / (spor\w*|sport\w*|eurosport\w*|futbol|fb tv|gs tv|bjk tv|tjk\w*|tivibuspor\w*) /],
    ['haber', /^ 24 | (haber\w*|news\w*|cnn\w*|ntv|euronews|bloomberg\w*|trt world|a para|tele ?1|halk tv|sozcu\w*|szc|krt|tvnet|tv ?100|ulke|ulusal kanal|kanal ?24|tbmm\w*|bbc|al jazeera|benguturk|ekol) /],
    ['muzik', / (muzik\w*|music|power\w*|kral\w*|dream|number ?(1|one)|nr ?1|mtv|vh1|turku\w*) /],
    ['belgesel', / (belgesel\w*|discovery|nat ?geo\w*|national geographic|history|animal|dmax|tlc|yaban|da vinci|viasat|tarih) /],
    ['dini', / (diyanet|semerkand|lalegul|dost|hilal|kuran|quran|mekke|makkah|islam\w*|rehber|vav|berat) /],
    ['sinema', / (sinema\w*|cinema|movie\w*|film\w*|yesilcam|dizi\w*) /],
    ['ulusal', /^ 360 | (trt ?(1|2|4k|avaz|turk|kurdi|arabi)|atv|kanal d|euro d|show\w*|star|euro ?star|now|fox|tv ?8|kanal 7|teve ?2|beyaz|a2|tv 360) /]
  ];
  var ORDER = [['ulusal', 'Ulusal'], ['haber', 'Haber'], ['spor', 'Spor'], ['cocuk', 'Çocuk'], ['muzik', 'Müzik'], ['belgesel', 'Belgesel'],
    ['sinema', 'Sinema ve dizi'], ['dini', 'Dini'], ['alisveris', 'Alışveriş'], ['radyo', 'Radyo'], ['hd', 'HD ve 4K'], ['diger', 'Diğer']];

  function plain(name) { return ' ' + EKA.text.fold(name).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '') + ' '; }
  function of(name) {
    var p = plain(name);
    for (var i = 0; i < RULES.length; i += 1) { if (RULES[i][1].test(p)) { return RULES[i][0]; } }
    return 'diger';
  }
  /* [{ id, title, items }], boş türler atlanır. HD listesi ektir; kanal kendi türünde de kalır. */
  function build(list, nameOf) {
    var by = {};
    var out = [];
    function put(id, c) { (by[id] = by[id] || []).push(c); }
    for (var i = 0; i < list.length; i += 1) {
      var n = nameOf(list[i]);
      if (!n) { continue; }
      put(of(n), list[i]);
      if (/ (hd|uhd|4k) /.test(plain(n))) { put('hd', list[i]); }
    }
    for (i = 0; i < ORDER.length; i += 1) { if (by[ORDER[i][0]]) { out.push({ id: ORDER[i][0], title: ORDER[i][1], items: by[ORDER[i][0]] }); } }
    return out;
  }
  return { of: of, build: build };
}());
