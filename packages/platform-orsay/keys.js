/* Tuş kodları: önce televizyonun kendi TVKeyValue tablosu, yoksa bu yedek değerler. */
EKA.orsay.keys = (function () {
  /* ad, yedek kod, TVKeyValue alanı, ekranda görünen ad */
  var TABLE = [
    ['UP', 29460, 'KEY_UP', 'Yukarı'], ['DOWN', 29461, 'KEY_DOWN', 'Aşağı'],
    ['LEFT', 4, 'KEY_LEFT', 'Sol'], ['RIGHT', 5, 'KEY_RIGHT', 'Sağ'],
    ['ENTER', 29443, 'KEY_ENTER', 'OK'], ['RETURN', 88, 'KEY_RETURN', 'Return'],
    ['EXIT', 45, 'KEY_EXIT', 'Exit'],
    ['CH_UP', 68, 'KEY_CH_UP', 'Kanal +'], ['CH_DOWN', 65, 'KEY_CH_DOWN', 'Kanal -'],
    ['VOL_UP', 7, 'KEY_VOL_UP', 'Ses +'], ['VOL_DOWN', 11, 'KEY_VOL_DOWN', 'Ses -'], ['MUTE', 27, 'KEY_MUTE', 'Mute'],
    ['0', 17, 'KEY_0', '0'], ['1', 101, 'KEY_1', '1'], ['2', 98, 'KEY_2', '2'], ['3', 6, 'KEY_3', '3'],
    ['4', 8, 'KEY_4', '4'], ['5', 9, 'KEY_5', '5'], ['6', 10, 'KEY_6', '6'], ['7', 12, 'KEY_7', '7'],
    ['8', 13, 'KEY_8', '8'], ['9', 14, 'KEY_9', '9'],
    ['INFO', 31, 'KEY_INFO', 'Info'], ['GUIDE', 651, 'KEY_GUIDE', 'Guide'], ['TOOLS', 75, 'KEY_TOOLS', 'Tools'],
    ['RED', 108, 'KEY_RED', 'Kırmızı'], ['GREEN', 20, 'KEY_GREEN', 'Yeşil'],
    ['YELLOW', 21, 'KEY_YELLOW', 'Sarı'], ['BLUE', 22, 'KEY_BLUE', 'Mavi'],
    ['PLAY', 71, 'KEY_PLAY', 'Play'], ['PAUSE', 74, 'KEY_PAUSE', 'Pause'], ['STOP', 70, 'KEY_STOP', 'Stop'],
    ['RW', 69, 'KEY_RW', 'Geri sar'], ['FF', 72, 'KEY_FF', 'İleri sar'],
    ['PRECH', 259, 'KEY_PRECH', 'Pre-Ch'], ['CHLIST', 84, 'KEY_CHLIST', 'Ch List'],
    ['MENU', 262, 'KEY_MENU', 'Menu'], ['SMARTHUB', 147, 'KEY_INFOLINK', 'Smart Hub'], ['SOURCE', 222, 'KEY_SOURCE', 'Source']
  ];
  /* Ses her zaman televizyonda kalır. Smart Hub/Source/Menu yalnızca kumanda testinde istenir. */
  var SYSTEM = ['VOL_UP', 'VOL_DOWN', 'MUTE'];
  var TEST_ONLY = ['MENU', 'SMARTHUB', 'SOURCE'];
  var byCode = {};
  var byName = {};

  function has(list, name) {
    for (var i = 0; i < list.length; i += 1) { if (list[i] === name) { return true; } }
    return false;
  }

  function init() {
    var r = EKA.util.attempt(function () { return new window.Common.API.TVKeyValue(); });
    var tv = r.ok ? r.value : {};
    byCode = {};
    byName = {};
    for (var i = 0; i < TABLE.length; i += 1) {
      var fromTv = typeof tv[TABLE[i][2]] === 'number';
      var code = fromTv ? tv[TABLE[i][2]] : TABLE[i][1];
      byName[TABLE[i][0]] = { name: TABLE[i][0], code: code, label: TABLE[i][3], fromTv: fromTv };
      byCode[code] = TABLE[i][0];
    }
    return r.ok;
  }

  /* both: ses tuşlarında iki yol da çağrılır; Common.API onları ayrı bir eklentide tutar. */
  function call(sefMethod, pluginMethod, code, both) {
    var r = EKA.util.attempt(function () { return EKA.orsay.plugins.exec('AppCommon', sefMethod, code); });
    if (!both && r.ok && Number(r.value) > 0) { return r; }
    return EKA.util.attempt(function () { return EKA.orsay.system.pluginAPI()[pluginMethod](code); });
  }
  function register(name) { return call('RegisterKey', 'registKey', byName[name].code); }
  function unregister(name) { return call('UnregisterKey', 'unregistKey', byName[name].code, has(SYSTEM, name)); }

  function registerDefault() {
    for (var i = 0; i < TABLE.length; i += 1) {
      var n = TABLE[i][0];
      if (has(SYSTEM, n) || has(TEST_ONLY, n)) { unregister(n); } else { register(n); }
    }
  }
  function testMode(on) {
    for (var i = 0; i < TEST_ONLY.length; i += 1) { if (on) { register(TEST_ONLY[i]); } else { unregister(TEST_ONLY[i]); } }
  }
  /* Televizyonun kendi cevabı: tuş ayrılmış mı, bize kayıtlı mı? */
  function state(name) {
    var code = byName[name].code;
    var a = EKA.util.attempt(function () { return EKA.orsay.plugins.exec('AppCommon', 'CheckReservedKey', code); });
    var b = EKA.util.attempt(function () { return EKA.orsay.plugins.exec('AppCommon', 'IsKeyRegister', code); });
    return { reserved: a.ok ? a.value : null, registered: b.ok ? b.value : null };
  }
  function names() {
    var out = [];
    for (var i = 0; i < TABLE.length; i += 1) { out.push(TABLE[i][0]); }
    return out;
  }
  return {
    init: init, registerDefault: registerDefault, testMode: testMode, state: state, names: names,
    isSystem: function (n) { return has(SYSTEM, n); },
    get: function (n) { return byName[n]; },
    codeToName: function (code) { return byCode[code] || null; }
  };
}());
