/*
 * Hava durumu (Open-Meteo, CC BY 4.0, anahtarsız). Varsayılan kapalıdır; il seçilince yalnızca o ilin
 * koordinatı gönderilir. Cevap gelmezse ana ekranda hiçbir şey yazılmaz, eski değer yeni gibi gösterilmez.
 */
EKA.weather = (function () {
  var PATH = '://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code&latitude=';
  var FRESH = 30 * 60000;
  var KEEP = 3 * 3600000;
  var RETRY = 10 * 60000;
  var last = null;           // { city, time, t, code }
  var tried = 0;
  var busy = false;
  var secure = true;         // HTTPS bu motorda kurulamazsa HTTP; giden ve gelen veri gizli değildir
  var note = '';

  function sky(code) {
    if (code === 0) { return 'Açık'; }
    if (code <= 2) { return 'Az bulutlu'; }
    if (code === 3) { return 'Bulutlu'; }
    if (code === 45 || code === 48) { return 'Sisli'; }
    if (code >= 51 && code <= 57) { return 'Çiseleme'; }
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) { return 'Yağmurlu'; }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) { return 'Karlı'; }
    return code >= 95 ? 'Fırtınalı' : '';
  }
  function age() { return last ? new Date().getTime() - last.time : -1; }
  function city() { return EKA.cities.find(EKA.data.setting('city')); }
  function text() {
    if (!city() || !last || last.city !== EKA.data.setting('city') || age() < 0 || age() > KEEP) { return ''; }
    var s = sky(last.code);
    return Math.round(last.t) + '°' + (s ? ' ' + s : '');
  }
  function parse(body) {
    var r = EKA.util.attempt(function () { return JSON.parse(body).current; });
    var c = r.ok ? r.value : null;
    return c && typeof c.temperature_2m === 'number' && typeof c.weather_code === 'number' ? c : null;
  }
  function update(cb) {
    var where = city();
    var now = new Date().getTime();
    if (!where || busy) { return; }
    if (last && last.city === where.name && age() >= 0 && age() < FRESH) { return; }
    if (now - tried < RETRY && now >= tried) { return; }
    tried = now;
    busy = true;
    (function ask(https) {
      EKA.net.request({ url: (https ? 'https' : 'http') + PATH + where.lat + '&longitude=' + where.lon, timeout: 9000 }, function (r) {
        var c = r.kind === 'ok' ? parse(r.text) : null;
        if (!c && https && r.kind !== 'http') { ask(false); return; }
        busy = false;
        note = c ? '' : EKA.net.describe(r);
        if (c) {
          secure = https;
          last = { city: where.name, time: new Date().getTime(), t: c.temperature_2m, code: c.weather_code };
          EKA.store.set('weather', last);
        }
        /* İstek sürerken il değiştiyse yenisini hemen iste. */
        if (EKA.data.setting('city') !== where.name) { tried = 0; update(cb); return; }
        cb();
      });
    }(secure));
  }
  return {
    init: function () { last = EKA.store.get('weather'); },
    text: text, update: update, sky: sky,
    /* İl değişince bekleme süresi sıfırlanır. */
    choose: function (name) { EKA.data.setSetting('city', name); tried = 0; },
    note: function () { return note; }
  };
}());
