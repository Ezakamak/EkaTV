/*
 * TARAYICI SİMÜLATÖRÜ — gerçek televizyon değildir ve ZIP'e girmez.
 * Gerçek platform-orsay kodu bu sahte Orsay katmanıyla konuşur. Burada geçen bir
 * test yalnızca kodun kendi içinde tutarlı olduğunu gösterir.
 *
 * &nameless=1: 8-40 arası adsız (gerçek raporda görülen durum); açılınca adını söyler.
 * window.EKA_SIM_NAMES = ['TRT 1', ...] sayfadan önce verilirse kanallar bu adları alır (önizleme ve testler).
 * &epg=none: gerçek cihazdaki gibi program bilgisi -1 döner.
 * Hata taklitleri: &current=minus &stale=1 &keys=fail
 * Adres seçenekleri: ?channels=1200 &satmode=4 &tune=sef|none &video=setsource|none &rect=sef960 &ver=1.2.14 &nosef=1
 */
(function (w) {
  var opt = {};
  (w.location && w.location.search || '').replace(/[?&]([^=&]+)=([^&]*)/g, function (m, k, v) { opt[k] = v; });
  var total = parseInt(opt.channels || '320', 10);
  var satMode = parseInt(opt.satmode || '4', 10);
  var calls = [];
  var state = { at: 4, source: opt.source ? parseInt(opt.source, 10) : 0, rect: [-1, 0, 0, 0], volume: 12, visible: opt.video === undefined, list: [], keys: {}, tvEvent: null, exited: null };
  var FAKE_CHANNELS = [];
  for (var i = 0; i < total; i += 1) {
    FAKE_CHANNELS.push({ major: i + 1, minor: 65534, name: opt.nameless && i >= 7 && i < 40 ? '' : 'Deneme Kanalı ' + (i + 1), type: 8, ptc: 100 + Math.floor(i / 8), sid: 1000 + i, tsid: 40 + Math.floor(i / 8), onid: 1070 });
  }
  for (i = 0; w.EKA_SIM_NAMES && i < w.EKA_SIM_NAMES.length && i < total; i += 1) { FAKE_CHANNELS[i].name = w.EKA_SIM_NAMES[i]; }
  function now() { return FAKE_CHANNELS[state.at]; }
  function fire(id) { setTimeout(function () { if (state.tvEvent && state.tvEvent.OnEvent) { state.tvEvent.OnEvent('0', String(id), ''); } }, 40); }
  function tuneTo(index) {
    if (index < 0 || index >= total) { return -1; }
    fire(102);
    setTimeout(function () { state.at = index; draw(); fire(113); fire(103); }, 350);
    return 1;
  }
  function byMajor(major) {
    for (var n = 0; n < total; n += 1) { if (FAKE_CHANNELS[n].major === parseInt(major, 10)) { return n; } }
    return -1;
  }
  var PROPS = { Major: 'major', Minor: 'minor', Name: 'name', ServiceName: 'name', Type: 'type', PTC: 'ptc', ProgramNumber: 'sid', TransportStreamID: 'tsid', OriginNetID: 'onid' };

  function windowPlugin(method, a, b, c, d) {
    var m;
    if (method === 'FindChannel') {
      if (opt.stale && b !== satMode) { return -1; }
      state.list = b === satMode ? FAKE_CHANNELS : [];
      return state.list.length ? 1 : 0;
    }
    if (method === 'GetChannel_Size') { return state.list.length; }
    m = /^GetChannel_(.+)$/.exec(method);
    if (m && PROPS[m[1]]) { return state.list[a] ? state.list[a][PROPS[m[1]]] : -1; }
    m = /^GetCurrentChannel_(.+)$/.exec(method);
    if (m && PROPS[m[1]]) { return now()[PROPS[m[1]]]; }
    if (method === 'SetChannel') { return opt.tune === 'none' ? 1 : tuneTo(byMajor(a)); }
    if (method === 'SetChannel_Seek') { return opt.tune === 'none' ? 1 : tuneTo((state.at + (a === 3 ? 1 : -1) + total) % total); }
    if (method === 'GetSource') { return state.source; }
    if (method === 'SetSource') { state.source = a; if (opt.video === 'setsource') { state.visible = a < 15; } draw(); fire(126); return 1; }
    if (method === 'SetPreviousSource') { return 1; }
    if (method === 'SetScreenRect') { state.rect = [a, b, c, d]; draw(); return 1; }
    if (method === 'GetScreenRect') { return state.rect.join('/'); }
    if (method === 'GetResolution') { return 5; }
    throw new Error('bilinmeyen yöntem ' + method);
  }
  /* Program bilgisi: saat başı değişen iki örnek program. */
  function epg(method, second) {
    var start = Math.floor(new Date().getTime() / 3600000) * 3600;
    if (opt.epg === 'none') { return method === 'GetProgramList_Size' ? 0 : -1; }
    if (method === 'GetProgramList') { return 1; }
    if (method === 'GetProgramList_Size') { return 2; }
    if (/Title$/.test(method)) { return second ? 'Örnek sonraki' : 'Örnek program'; }
    return /StartTime$/.test(method) ? start + (second ? 3600 : 0) : 3600;
  }
  function execute(name, node, method, a, b, c, d) {
    calls.push(name + '.' + method);
    if (name === 'Window') { return windowPlugin(method, a, b, c, d); }
    if (name === 'TV' && method === 'SetEvent') { state.tvEvent = node; return 1; }
    if (name === 'Time' && method === 'GetEpochTime') { return Math.floor(new Date().getTime() / 1000); }
    if (name === 'TV' && /^Get(Present)?Program/.test(method)) { return epg(method, a); }
    if (name === 'AppCommon') {
      if (opt.keys === 'fail') { return -1; }
      if (method === 'RegisterKey') { state.keys[a] = true; return 1; }
      if (method === 'UnregisterKey') { delete state.keys[a]; return 1; }
      if (method === 'IsKeyRegister') { return state.keys[a] ? 1 : 0; }
      if (method === 'CheckReservedKey') { return a === 147 ? 1 : 0; }
    }
    if (name === 'NNavi') { return 1; }
    if (name === 'Audio' && method === 'GetVolume') { return state.volume; }
    if (name === 'Network') { return method === 'GetActiveType' ? 0 : 1; }
    if (name === 'Player') {
      /* Oynatma saati on kat hızlı akar; parça 60 saniyedir, bitince 8 gelir. */
      clearInterval(state.playing);
      if (method === 'StartPlayback') {
        state.played = 0;
        state.playing = setInterval(function () {
          state.played += 1000;
          if (state.played > 60000) { clearInterval(state.playing); state.playing = null; }
          if (node.OnEvent) { if (state.played === 1000) { node.OnEvent(7); } node.OnEvent(state.playing ? 14 : 8, state.played); }
        }, 100);
      } else { state.playing = null; }
      if (method === 'InitPlayer') { state.file = a; }
      return 1;
    }
    throw new Error('bilinmeyen yöntem ' + name + '.' + method);
  }
  function plugin(classid) {
    if (classid === 'SAMSUNG-INFOLINK-WINDOW') {
      return { GetSource: function () { return state.source; }, SetChannel: function (a, b) { return windowPlugin('SetChannel', a, b); } };
    }
    if (classid !== 'SAMSUNG-INFOLINK-SEF' || opt.nosef) { return {}; }
    var node = {};
    var name = null;
    node.Open = function (n) { name = n; return 1; };
    node.Close = function () { return 1; };
    node.Execute = function (m, a, b, c, d) { return execute(name, node, m, a, b, c, d); };
    return node;
  }

  function info(c) {
    return { ptc: c.ptc, major: c.major, minor: c.minor, lcn: null, sourceID: null, programNumber: c.sid, transportStreamID: c.tsid,
      originalNetworkID: c.onid, serviceName: c.name, channelName: c.name };
  }
  w.webapis = {
    ver: opt.ver || 'SIM',
    tv: {
      info: { getModel: function () { return 'SIMULATOR'; }, getFirmware: function () { return 'SIMULATOR'; }, getEpochTime: function () { return Math.floor(new Date().getTime() / 1000); } },
      channel: {
        getCurrentChannel: function () {
          if (opt.current !== 'minus') {
            var c = info(now());
            if (!c.channelName) { c.channelName = c.serviceName = 'Öğrenilen ' + c.major; }
            return c;
          }
          return { ptc: -1, major: -1, minor: -1, programNumber: -1, transportStreamID: -1, originalNetworkID: -1, channelName: '-1', serviceName: '-1' };
        },
        /* Gerçek dosyadaki davranış: bitiş indeksi verilmezse boş liste. */
        getChannelList: function (ok, err, mode, start, end) {
          setTimeout(function () { ok(mode === satMode ? FAKE_CHANNELS.slice(start || 0, end || 0).map(info) : []); }, 30);
        },
        tune: function (o, ok, err) {
          calls.push('webapis.tune');
          if (opt.tune === undefined) { tuneTo(byMajor(o.major)); }
          setTimeout(function () { ok(); }, 0);
        },
        getCurrentProgram: function () { return opt.epg === 'none' ? { title: '-1', startTime: -4, duration: -1 } : { title: 'Örnek program', startTime: 0, duration: 3600 }; },
        getProgramList: function (c, t, ok) { setTimeout(function () { ok([{ title: 'Örnek sonraki', startTime: t + 1800, duration: 1800 }]); }, 50); }
      },
      window: {
        setRect: function (r) {
          w.onHide = function () { calls.push('webapis.onHide'); };
          if (opt.rect === 'sef960') { throw new Error('NOT_SUPPORTED_ERR'); }
          return windowPlugin('SetScreenRect', r.left * 0.75, r.top * 0.75, r.width * 0.75, r.height * 0.75);
        },
        setSource: function (s) { windowPlugin('SetSource', s.type); }
      }
    }
  };
  function Widget() {}
  Widget.prototype = {
    sendReadyEvent: function () { setTimeout(function () { if (w.onShow) { w.onShow(); } }, 20); },
    sendReturnEvent: function () { state.exited = 'return'; }, sendExitEvent: function () { state.exited = 'exit'; }, runSearchWidget: function (id) { calls.push('run ' + id); },
    blockNavigation: function (e) { if (e.preventDefault) { e.preventDefault(); } }
  };
  function Plugin() {}
  Plugin.prototype = { registKey: function (c) { calls.push('registKey ' + c); }, unregistKey: function (c) { calls.push('unregistKey ' + c); }, setOffIdleEvent: function () { calls.push('setOffIdleEvent'); }, SetBannerState: function () {} };
  w.Common = { API: { Widget: Widget, Plugin: Plugin, TVKeyValue: function () { this.KEY_UP = 29460; } } };
  w.curWidget = { id: 'SIMULATOR', width: 1280, height: 720, setPreference: function () {} };
  w.EKA_SIM = { state: state, calls: calls, channels: FAKE_CHANNELS, plugin: plugin, options: opt };

  /* ---- Yalnızca tarayıcı ---- */
  var screenNode = null;
  function draw() {
    if (!screenNode) { return; }
    var r = state.rect;
    var full = r[0] < 0;
    screenNode.style.left = (full ? 0 : r[0] / 0.75) + 'px';
    screenNode.style.top = (full ? 0 : r[1] / 0.75) + 'px';
    screenNode.style.width = (full ? 1280 : r[2] / 0.75) + 'px';
    screenNode.style.height = (full ? 720 : r[3] / 0.75) + 'px';
    screenNode.style.display = state.visible ? 'block' : 'none';
    screenNode.innerHTML = '<div style="position:absolute;top:45%;width:100%;text-align:center;font-size:30px">' + now().name + '</div>';
  }
  if (!w.document || !w.addEventListener) { return; }
  /* Klavye → kumanda. PgUp/PgDn kanal, +/- ses, Backspace Return, End Exit, r g y b renkler. */
  var KEYS = { 38: 29460, 40: 29461, 37: 4, 39: 5, 13: 29443, 8: 88, 27: 88, 35: 45, 33: 68, 34: 65, 82: 108, 71: 20, 89: 21, 66: 22, 73: 31, 84: 75, 77: 262, 83: 222, 72: 147, 80: 71 };
  var DIGITS = [17, 101, 98, 6, 8, 9, 10, 12, 13, 14];
  function forward(e, type) {
    var code = e.keyCode >= 48 && e.keyCode <= 57 ? DIGITS[e.keyCode - 48] : KEYS[e.keyCode];
    if (e.keyCode === 187 || e.keyCode === 189) { if (type === 'onkeydown') { state.volume += e.keyCode === 187 ? 1 : -1; } e.stopPropagation(); return; }
    e.stopPropagation();
    if (code === undefined) { return; }
    e.preventDefault();
    if (w.document[type]) { w.document[type]({ keyCode: code, preventDefault: function () {} }); }
  }
  w.addEventListener('keydown', function (e) { forward(e, 'onkeydown'); }, true);
  w.addEventListener('keyup', function (e) { forward(e, 'onkeyup'); }, true);
  w.addEventListener('load', function () {
    var d = w.document;
    w.EKA.orsay.plugins.createObject = plugin;
    d.documentElement.style.background = '#000';
    screenNode = d.createElement('div');
    screenNode.style.cssText = 'position:absolute;overflow:hidden;background:#27506b;background:-webkit-linear-gradient(315deg,#1f5a7a,#3f7a4c 45%,#8a5a2e);background:linear-gradient(135deg,#1f5a7a,#3f7a4c 45%,#8a5a2e)';
    d.body.insertBefore(screenNode, d.body.firstChild);
    var badge = d.createElement('div');
    badge.id = 'simbadge';
    badge.style.cssText = 'position:absolute;right:0;bottom:0;padding:2px 14px;background:#d0342c;color:#fff;font:bold 18px Arial;z-index:99';
    badge.appendChild(d.createTextNode('SIMULATOR'));
    d.body.appendChild(badge);
    draw();
  });
}(window));
