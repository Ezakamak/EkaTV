/* Yaşam döngüsü, kalıcı depolama, cihaz bilgisi, yerel ağ denetimi. */
EKA.orsay.system = (function () {
  var P = EKA.orsay.plugins;
  var widget = null;
  var plugin = null;

  function widgetAPI() {
    if (!widget) { widget = new window.Common.API.Widget(); }
    return widget;
  }
  function pluginAPI() {
    if (!plugin) { plugin = new window.Common.API.Plugin(); }
    return plugin;
  }

  /*
   * Tuş kaydı onShow'dan sonra yapılmalıdır. onShow hiç gelmezse 2 sn sonra yine
   * başlarız; böylece uygulama siyah ekranda beklemez. Sonraki her onShow'da
   * onReshow çağrılır: erken yapılan veya gizlenince düşen tuş kaydı tazelenir.
   */
  function start(cb, onReshow) {
    var started = false;
    function go(via) {
      if (started) { return; }
      started = true;
      cb(via);
    }
    window.onShow = function () {
      if (started) { if (onReshow) { EKA.util.attempt(onReshow); } return; }
      go('onShow');
    };
    window.onshow = window.onShow;
    var r = EKA.util.attempt(function () { widgetAPI().sendReadyEvent(); });
    if (!r.ok) {
      r = EKA.util.attempt(function () { window.curWidget.setPreference('ready', 'true'); });
    }
    if (!r.ok) { EKA.log.add('Hazır olayı gönderilemedi: ' + r.error); }
    setTimeout(function () { go('zaman aşımı'); }, 2000);
    return r.ok;
  }

  /* 1 = yalnızca ses göstergesi. Ses tuşları kayıtlı olmadığından televizyon işler. */
  function volumeBanner() {
    EKA.util.attempt(function () { pluginAPI().SetBannerState(1); });
    return EKA.util.attempt(function () { return P.exec('NNavi', 'SetBannerState', 1); });
  }
  /* Varsayılan ayarda televizyon, tuşa basılmayan uygulamayı kendisi kapatır. */
  function keepAwake() {
    return EKA.util.attempt(function () { pluginAPI().setOffIdleEvent(); });
  }
  function volume() {
    var r = EKA.util.attempt(function () { return P.exec('Audio', 'GetVolume'); });
    return r.ok && r.value !== -1 ? r.value : null;
  }

  function blockKey(event) {
    var r = EKA.util.attempt(function () { widgetAPI().blockNavigation(event); });
    if (!r.ok && event.preventDefault) { event.preventDefault(); }
  }

  /* Kurulu başka bir uygulamayı açar. Hata vermemesi açıldığı anlamına gelmez. */
  function launch(id) { return EKA.util.attempt(function () { return widgetAPI().runSearchWidget(id, ''); }); }

  function leave(toTv) {
    EKA.util.attempt(function () {
      if (toTv) { widgetAPI().sendExitEvent(); } else { widgetAPI().sendReturnEvent(); }
    });
    setTimeout(function () {
      EKA.util.attempt(function () { window.curWidget.setPreference(toTv ? 'exit' : 'return', 'true'); });
    }, 500);
  }

  /*
   * Öncelik: belgelenmiş FileSystem → localStorage → bellek. name: dosyanın adı; her kayıt dosyayı baştan yazdığı için
   * büyük ve yeniden indirilebilir veri ayrı dosyada durur. Yazarken elektrik kesilirse açılıştaki yedek kullanılır.
   */
  function openStore(name) {
    name = name || 'ekatv';
    var data = {};
    var kind = 'bellek';
    var save = function () {};
    var id = EKA.util.attempt(function () { return window.curWidget.id; });
    var fsr = EKA.util.attempt(function () {
      var fs = new window.FileSystem();
      var dir = id.value;
      if (!dir) { throw new Error('widget kimliği yok'); }
      if (fs.isValidCommonPath(dir) !== 1 && !fs.createCommonDir(dir)) { throw new Error('klasör açılamadı'); }
      var path = dir + '/' + name + '.json';
      var read = function (file) {
        var f = fs.openCommonFile(file, 'r');
        if (!f) { return null; }
        var text = f.readAll();
        fs.closeCommonFile(f);
        return EKA.util.attempt(function () { return JSON.parse(text); }).value || null;
      };
      var write = function (file) {
        var w = fs.openCommonFile(file, 'w');
        if (w) { w.writeAll(JSON.stringify(data)); fs.closeCommonFile(w); }
      };
      data = read(path) || read(path + '.yedek') || {};
      save = function () { write(path); };
      write(path + '.yedek');
      data.probe = String(new Date().getTime());
      save();
      var back = fs.openCommonFile(path, 'r');
      var ok = back && back.readAll().indexOf(data.probe) >= 0;
      if (back) { fs.closeCommonFile(back); }
      if (!ok) { throw new Error('yazılan veri geri okunamadı'); }
      kind = 'FileSystem';
    });
    var lsr = EKA.util.attempt(function () {
      window.localStorage.setItem('ekatv.probe', '1');
      if (window.localStorage.getItem('ekatv.probe') !== '1') { throw new Error('geri okunamadı'); }
    });
    if (!fsr.ok && lsr.ok) {
      kind = 'localStorage';
      var saved = EKA.util.attempt(function () { return JSON.parse(window.localStorage.getItem(name) || '{}'); });
      data = saved.ok && saved.value ? saved.value : {};
      save = function () { window.localStorage.setItem(name, JSON.stringify(data)); };
    }
    return {
      kind: kind, fileSystem: fsr.ok ? 'var' : fsr.error, localStorage: lsr.ok ? 'var' : lsr.error,
      get: function (k) { return data[k] === undefined ? null : data[k]; },
      set: function (k, v) { data[k] = v; EKA.util.attempt(save); }
    };
  }

  /* Cihaz kimliği (DUID) ve MAC adresi bilerek okunmaz. */
  function info() {
    var out = [];
    function add(id, label, fn) {
      var r = EKA.util.attempt(fn);
      var empty = r.ok && (r.value === undefined || r.value === null || r.value === '');
      out.push({ id: id, label: label, ok: r.ok && !empty, value: r.ok ? (empty ? 'boş döndü' : r.value) : r.error });
    }
    add('model', 'Model', function () { return P.webapi('tv.info').getModel(); });
    add('firmware', 'Firmware', function () { return P.webapi('tv.info').getFirmware(); });
    add('product', 'Ürün kodu', function () { return P.legacy('TV').GetProductCode(0); });
    add('webapis', 'webapis sürümü', function () { return P.webapi('').ver; });
    add('ua', 'User agent', function () { return navigator.userAgent; });
    add('viewport', 'Viewport', function () { return window.innerWidth + 'x' + window.innerHeight; });
    add('screen', 'Ekran', function () { return screen.width + 'x' + screen.height; });
    add('widget', 'Widget boyutu', function () { return window.curWidget.width + 'x' + window.curWidget.height; });
    add('common', 'Common API', function () { return typeof window.Common.API.Widget === 'function' ? 'var' : null; });
    add('sefwin', 'SEF Window', function () { P.sef('Window'); return 'açıldı'; });
    add('seftv', 'SEF TV', function () { P.sef('TV'); return 'açıldı'; });
    add('sefapp', 'SEF AppCommon', function () { P.sef('AppCommon'); return 'açıldı'; });
    add('legwin', 'Eski Window', function () { return P.legacy('WINDOW').GetSource() + ' (GetSource)'; });
    add('js', 'JavaScript', capabilities);
    return out;
  }
  function capabilities() {
    var v = document.createElement('video');
    var tests = [
      ['JSON', !!window.JSON], ['bind', !!Function.prototype.bind], ['classList', !!document.documentElement.classList],
      ['Promise', !!window['Promise']], ['fetch', !!window['fetch']], ['WebSocket', !!window.WebSocket],
      ['canvas', !!document.createElement('canvas').getContext], ['video', !!v.canPlayType],
      ['transition', v.style.webkitTransition !== undefined], ['flex', v.style.webkitFlex !== undefined || v.style.flex !== undefined]
    ];
    var yes = [];
    var no = [];
    for (var i = 0; i < tests.length; i += 1) { (tests[i][1] ? yes : no).push(tests[i][0]); }
    return 'var: ' + yes.join(' ') + ' / yok: ' + no.join(' ');
  }

  /* Televizyonun kendi ağ denetimi. type: 0 kablosuz, 1 kablolu. Her çağrı arayüzü bekletebilir. */
  function network(method, type) {
    return type === undefined ? P.exec('Network', method) : P.exec('Network', method, type);
  }

  return {
    widgetAPI: widgetAPI, pluginAPI: pluginAPI, start: start, volumeBanner: volumeBanner, keepAwake: keepAwake, volume: volume, blockKey: blockKey,
    launch: launch, leave: leave, openStore: openStore, info: info, network: network
  };
}());
