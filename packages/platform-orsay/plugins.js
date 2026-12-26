/*
 * Orsay yerel eklentilerine erişim. Kaynak: docs/research/01-channel-window-api.md
 * Hiçbir fonksiyon eklentinin var olduğunu varsaymaz.
 */
EKA.orsay = {};

EKA.orsay.plugins = (function () {
  var sefCache = {};
  var legacyCache = {};

  /* Simülatör ve testler bu fonksiyonu değiştirir; televizyonda gerçek <object> üretilir. */
  function createObject(classid) {
    var holder = document.getElementById('plugins') || document.body;
    var box = document.createElement('div');
    /* 2012+ modellerde display:none eklentiyi yüklemez; sıfır boyut kullanılır. */
    box.innerHTML = '<object classid="clsid:' + classid + '" style="position:absolute;width:0px;height:0px;"></object>';
    var node = box.firstChild;
    box.removeChild(node);
    holder.appendChild(node);
    return node;
  }

  /* SEF eklentisi. Açılamazsa istisna atar; çağıran attempt/guard ile sarar. */
  function sef(name) {
    if (sefCache[name]) { return sefCache[name]; }
    var node = api.createObject('SAMSUNG-INFOLINK-SEF');
    if (typeof node.Open === 'undefined') { throw new Error('SEF nesnesi yok'); }
    var opened = node.Open(name, '1.000', name);
    if (parseInt(opened, 10) !== 1) { throw new Error('SEF ' + name + ' açılamadı: ' + opened); }
    sefCache[name] = node;
    return node;
  }

  /* SEF.Execute değişken sayıda argüman alır; yerel nesnede apply çalışmayabileceği için açık yazılır. */
  function exec(name, method, a, b, c, d) {
    var p = sef(name);
    switch (arguments.length) {
    case 2: return p.Execute(method);
    case 3: return p.Execute(method, a);
    case 4: return p.Execute(method, a, b);
    case 5: return p.Execute(method, a, b, c);
    default: return p.Execute(method, a, b, c, d);
    }
  }

  function legacy(name) {
    if (!legacyCache[name]) { legacyCache[name] = api.createObject('SAMSUNG-INFOLINK-' + name); }
    return legacyCache[name];
  }

  function webapi(path) {
    var node = window.webapis;
    var parts = path ? path.split('.') : [];
    for (var i = 0; node && i < parts.length; i += 1) { node = node[parts[i]]; }
    if (!node) { throw new Error('webapis' + (path ? '.' + path : '') + ' yok'); }
    return node;
  }

  function closeAll() {
    for (var k in sefCache) {
      if (sefCache.hasOwnProperty(k)) { closeOne(sefCache[k]); }
    }
    sefCache = {};
    legacyCache = {};
  }
  function closeOne(p) { EKA.util.attempt(function () { p.OnEvent = null; p.Close(); }); }

  var api = { createObject: createObject, sef: sef, exec: exec, legacy: legacy, webapi: webapi, closeAll: closeAll };
  return api;
}());
