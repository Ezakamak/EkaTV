/*
 * Hava durumu (Open-Meteo, CC BY 4.0, anahtarsız). Varsayılan kapalıdır; il seçilince yalnızca o ilin
 * koordinatı gönderilir. Cevap gelmezse ana ekranda hiçbir şey yazılmaz, eski değer yeni gibi gösterilmez.
 */
EKA.weather = (function () {
  /* 7 gün: bir haftadan uzak tahmine güvenilmez, 31 Aralık gecesi de bu aralığa girince görünür. */
  var PATH = '://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=Europe%2FIstanbul&forecast_days=7&latitude=';
  var FRESH = 30 * 60000;
  var KEEP = 3 * 3600000;
  var RETRY = 10 * 60000;
  var last = null;           // { city, time, t, code, http, daily }; http: HTTPS bu motorda kurulamadı, giden ve gelen veri gizli değildir
  var tried = 0;
  var busy = false;
  var note = '';

  function sky(code) {
    if (typeof code !== 'number') { return ''; }
    if (code === 0) { return 'Açık'; }
    if (code <= 2) { return 'Az bulutlu'; }
    if (code === 3) { return 'Bulutlu'; }
    if (code === 45 || code === 48) { return 'Sisli'; }
    if (code >= 51 && code <= 57) { return 'Çiseleme'; }
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) { return 'Yağmurlu'; }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) { return 'Karlı'; }
    return code >= 95 ? 'Fırtınalı' : '';
  }
  function age() { return last ? EKA.net.now() - last.time : -1; }
  function city() { return EKA.cities.find(EKA.data.setting('city')); }
  function valid() { return !!city() && !!last && last.city === EKA.data.setting('city') && age() >= 0 && age() <= KEEP; }
  function text() {
    if (!valid()) { return ''; }
    var s = sky(last.code);
    return Math.round(last.t) + '°' + (s ? ' ' + s : '');
  }
  /* Tahminin bir günü; gün cevapta yoksa null. Sıraya değil tarihe bakılır: gece yarısından sonra ilk satır dündür. */
  function row(date) {
    var d = last.daily;
    var i = d && d.time ? d.time.indexOf(date) : -1;
    var r = i < 0 ? null : EKA.util.attempt(function () {
      return { max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], sky: sky(d.weather_code[i]), rain: (d.precipitation_probability_max || [])[i] };
    }).value;
    if (!r || typeof r.max !== 'number' || typeof r.min !== 'number') { return null; }
    return { max: Math.round(r.max), min: Math.round(r.min), sky: r.sky, rain: typeof r.rain === 'number' ? Math.round(r.rain) : null };
  }
  /* { city, now, sky, max, min, rain, tomorrow, eve } ya da null. eve: 31 Aralık gecesi; en soğuk an 1 Ocak sabahına düşer. */
  function day() {
    if (!valid()) { return null; }
    var here = new Date(EKA.net.now() + 3 * 3600000);      // Türkiye saati, televizyonun dilim ayarına bakmadan
    var date = here.toISOString().substring(0, 10);
    var today = row(date);
    var year = here.getUTCFullYear();
    var eve = row(year + '-12-31');
    var after = row((year + 1) + '-01-01');
    if (!today) { return null; }
    return {
      city: last.city, now: Math.round(last.t) + '°', sky: sky(last.code), max: today.max, min: today.min, rain: today.rain,
      tomorrow: row(new Date(here.getTime() + 24 * 3600000).toISOString().substring(0, 10)), eve: eve && after ? { min: after.min, sky: eve.sky } : null
    };
  }
  function parse(body) {
    var d = EKA.util.attempt(function () { return JSON.parse(body); }).value;
    var c = d && d.current;
    return c && typeof c.temperature_2m === 'number' && typeof c.weather_code === 'number' ? d : null;
  }
  function update(cb) {
    var where = city();
    var now = EKA.net.now();
    if (!where || busy) { return; }
    if (last && last.city === where.name && age() >= 0 && age() < FRESH) { return; }
    if (now - tried < RETRY && now >= tried) { return; }
    var url = PATH + where.lat + '&longitude=' + where.lon;
    tried = now;
    busy = true;
    EKA.net.first([{ url: 'https' + url, timeout: 9000 }, { url: 'http' + url, timeout: 9000 }], last && last.http ? 1 : 0, parse, function (r) { return r.kind !== 'http'; }, function (r, d, way) {
      busy = false;
      tried = EKA.net.now();
      note = d ? '' : EKA.net.describe(r);
      if (d) {
        last = { city: where.name, time: tried, t: d.current.temperature_2m, code: d.current.weather_code, http: way === 1, daily: d.daily };
        EKA.store.set('weather', last);
      }
      /* İstek sürerken il değiştiyse yenisini hemen iste. */
      if (EKA.data.setting('city') !== where.name) { tried = 0; update(cb); return; }
      cb();
    });
  }
  return {
    init: function () { last = EKA.store.get('weather'); },
    text: text, day: day, update: update, sky: sky,
    /* İl değişince bekleme süresi sıfırlanır. */
    choose: function (name) { EKA.data.setSetting('city', name); tried = 0; },
    note: function () { return note; }
  };
}());
