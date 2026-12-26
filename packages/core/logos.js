/*
 * Kanal adı -> logo kimliği. Uydu yayını logo taşımaz. Eşleşme tamdır: tanınmayan ada
 * benzer kanalın logosu verilmez. Yalnız sondaki "TV" sözcüğünün olup olmaması önemsizdir.
 * Logolar kanalların markası olduğu için depoda yoktur; paket --logolar ile kurulduysa FILES dolar.
 */
EKA.logos = (function () {
  var FILES = {};/*LOGOLAR*/
  var SAME = {
    trt1: 'trt1', trt2: 'trt2', trthaber: 'trthaber', trtcocuk: 'trtcocuk', trtbelgesel: 'trtbelgesel', trtmuzik: 'trtmuzik', trtavaz: 'trtavaz',
    atv: 'atv', ahaber: 'ahaber', aspor: 'aspor', kanald: 'kanald', show: 'showtv', showtv: 'showtv', now: 'now', nowtv: 'now', tv8: 'tv8',
    ntv: 'ntv', cnnturk: 'cnnturk', haberturk: 'haberturk', haberturktv: 'haberturk', teve2: 'teve2', tv2: 'teve2', beyaztv: 'beyaztv', beyaz: 'beyaztv',
    kanal7: 'kanal7', tele1: 'tele1', szctv: 'szctv', szc: 'szctv', sozcutv: 'szctv', tvnet: 'tvnet', ulketv: 'ulketv', ulke: 'ulketv',
    dmax: 'dmax', tlc: 'tlc', bloomberght: 'bloomberght', tgrthaber: 'tgrthaber', kralmuzik: 'kral', ekoturk: 'ekoturk',
    '24': 'kanal24', '24tv': 'kanal24', kanal24: 'kanal24', tv24: 'kanal24', '360': 'tv360', '360tv': 'tv360', tv360: 'tv360',
    eurosport: 'eurosport', eurosport1: 'eurosport',
    tv8int: 'tv8int', showturk: 'showturk', eurod: 'eurod', eurostar: 'eurostar', atvavrupa: 'atvavrupa', kanal7avrupa: 'kanal7avrupa', kanalavrupa: 'kanalavrupa',
    trtturk: 'trtturk', trtkurdi: 'trtkurdi', trtdiyanetcocuk: 'trtdiyanetcocuk', trtdiyanet: 'diyanet', diyanet: 'diyanet', apara: 'apara', anews: 'anews', vav: 'vavtv', vavtv: 'vavtv',
    minikago: 'minikago', minikacocuk: 'minikacocuk', akit: 'akittv', akittv: 'akittv', benguturk: 'benguturk', ciftci: 'ciftcitv', ciftcitv: 'ciftcitv',
    dreamturk: 'dreamturk', dreamtv: 'dreamtv', ekol: 'ekoltv', ekoltv: 'ekoltv', kanalb: 'kanalb', meltem: 'meltemtv', number1: 'number1', numberone: 'number1',
    nr1: 'number1', nr1tv: 'number1', on4: 'on4', on4tv: 'on4', semerkand: 'semerkand', dosttv: 'dosttv', sinematv: 'sinematv', tbmm: 'tbmmtv', tbmmtv: 'tbmmtv',
    tgrtbelgesel: 'tgrtbelgesel', tv5: 'tv5', tv41: 'tv41', yaban: 'yabantv', zarok: 'zaroktv',
    aljazeera: 'aljazeera', aljazeeraenglish: 'aljazeera', euronews: 'euronews', cgtn: 'cgtn', dw: 'dw', dwenglish: 'dw', beinsports: 'beinsports',
    aksutv: 'aksutv', edessa: 'edessatv', guneydogu: 'guneydogutv', kanal3: 'kanal3', kanal33: 'kanal33', kanal58: 'kanal58', kanalfirat: 'kanalfirat', kanalv: 'kanalv',
    kanalt: 'kanalt', kontv: 'kontv', konyatv: 'konyatv', lifetv: 'lifetv', rudaw: 'rudaw', tv52: 'tv52', tvkayseri: 'tvkayseri', aztv: 'aztv', htspor: 'htspor',
    star: 'startv', startv: 'startv', tv85: 'tv85', tv8bucuk: 'tv85', haberglobal: 'haberglobal', halk: 'halktv', halktv: 'halktv', krt: 'krt', krttv: 'krt',
    cnbce: 'cnbce', trtspor: 'trtspor', trtsporyildiz: 'trtsporyildiz', trt3spor: 'trt3spor', showmax: 'showmax', taytv: 'taytv', liderhaber: 'liderhaber',
    rumeli: 'rumelitv', rumelitv: 'rumelitv', thturkhaber: 'thturkhaber', turkhaber: 'thturkhaber', ulusal1: 'ulusal1', tivi6: 'tivi6', ilke: 'ilketv',
    ilketv: 'ilketv', tvden: 'tvden', tv42: 'tv42', egemax: 'egemax', sunrtv: 'sunrtv', mercan: 'mercantv', mercantv: 'mercantv', sat7turk: 'sat7turk',
    van65: 'van65', ikra: 'ikratv', ikratv: 'ikratv', tv3: 'tv3', agro: 'agrotv', agrotv: 'agrotv', hrttv: 'hrt', pati: 'patitv', patitv: 'patitv',
    altas: 'altastv', ordualtas: 'altastv', kanal23: 'kanal23', kanal26: 'kanal26', kanalurfa: 'kanalurfa', kardelen: 'kardelentv', kkardelen: 'kardelentv',
    lalegul: 'lalegul', lalegulfm: 'lalegul', brt1: 'brt1', brt2: 'brt2', tv2020: 'tv2020', genc: 'kibrisgenctv', genctv: 'kibrisgenctv',
    kibrisgenc: 'kibrisgenctv', powerturk: 'powerturk', powerturkfm: 'powerturk', nr1turk: 'number1turk', nr1turkfm: 'number1turk',
    number1turk: 'number1turk', turksattanitim: 'turksat', beinsports1: 'beinsports1', ticaribeinsports1: 'beinsports1', beinsports3: 'beinsports3',
    ticaribeinsports3: 'beinsports3', beinsportsmax1: 'beinsportsmax1', beinsportshaber: 'beinsportshaber', discoverychannel: 'discovery',
    viasathistory: 'viasathistory', filmscreen: 'filmscreen', filmscreeninternational: 'filmscreen', bbcworldnews: 'bbcnews', bbcnews: 'bbcnews',
    bbcearth: 'bbcearth', fashion: 'fashiontv', fashiontv: 'fashiontv', cosmoen: 'cosmoen', cosmosports: 'cosmosports', baby: 'babytv', babytv: 'babytv',
    id: 'investigationdiscovery', cartoonito: 'cartoonito', davinci: 'davinci', lovenature: 'lovenature', nhkworld: 'nhkworld', nhkworldjpn: 'nhkworld',
    nhkworldjapan: 'nhkworld', cartoonnetwork: 'cartoonnetwork', eurosport2: 'eurosport2', cnninternational: 'cnninternational', ronahi: 'ronahitv',
    ronahitv: 'ronahitv', sterk: 'sterktv', sterktv: 'sterktv', almalakootsatthekingdomsat: 'malakootsat', padrepio: 'padrepiotv', tvavicenza: 'tvavicenza',
    radioitalia: 'radioitalia', radioitalialive: 'radioitalia', rdssocial: 'rdssocialtv', videolina: 'videolina', trmh24: 'trm',
    radiokisskiss: 'radiokisskiss', anewz: 'anewz', skytg24: 'skytg24', cielo: 'cielo', dazn2: 'dazn2', skysport: 'skysport', skysportuno: 'skysportuno',
    skysport24: 'skysport24', skysportcalcio: 'skysportcalcio', skysporttennis: 'skysporttennis', skysportmax: 'skysportmax', skysportmix: 'skysportmix',
    powerfm: 'powerfm', metrofm: 'metrofm', superfm: 'superfm', joyturk: 'joyturk', joyturkfm: 'joyturk', joyfm: 'joyfm', joyfmturkiye: 'joyfm',
    virginradyo: 'virginradio', virginradio: 'virginradio', kralfm: 'kralfm', ntvradyo: 'ntvradyo', radyofenomen: 'radyofenomen', kafaradyo: 'kafaradyo',
    bestfm: 'bestfm', showradyo: 'showradyo', radyoviva: 'radyoviva', slowturk: 'slowturk', radyospor: 'radyospor', karadenizfm: 'karadenizfm',
    kibrisfm: 'kibrisfm', tgrtfm: 'tgrtfm', radyod: 'radyod', polisradyosu: 'polisradyosu', diyanetradyo: 'diyanetradyo', kupefm: 'kupefm',
    cnnturkradyo: 'cnnturkradyo', haberturkradyo: 'haberturkradyo', bloomberghtrd: 'bloomberghtradyo', bloomberghtradyo: 'bloomberghtradyo',
    htsporradyo: 'htsporradyo', nr1fm: 'number1', euronewsenglish: 'euronews', euronewsitalian: 'euronews'
  };
  function id(name) {
    if (!name) { return null; }
    var p = (' ' + EKA.text.fold(name).replace(/[^a-z0-9]+/g, ' ') + ' ').replace(/ (hd|fhd|uhd|sd|4k)(?= )/g, '').replace(/ /g, '');
    var bare = p.replace(/tv$/, '');
    if (!SAME.hasOwnProperty(p) && bare.length > 3) { p = bare; }
    return SAME.hasOwnProperty(p) ? SAME[p] : null;
  }
  /* Logosu olmayan kanalın kısa yazısı: "KANAL 58 HD" -> "K58", "MELODI" -> "MEL". Logo taklidi değildir. */
  function short(name) {
    var w = String(name || '').replace(/[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+/g, ' ').replace(/^ | $/g, '').split(' ');
    var out = '';
    var one = '';
    for (var i = 0; i < w.length; i += 1) {
      if (/^(hd|fhd|uhd|sd|4k|tv)$/i.test(w[i]) || !w[i]) { continue; }
      one = one || w[i];
      out += /^[0-9]+$/.test(w[i]) ? w[i] : w[i].charAt(0);
    }
    return (out.length > 1 ? out.substring(0, 4) : one.substring(0, 3)) || String(name || '').substring(0, 3);
  }
  return {
    id: id, short: short,
    /* Paketteki dosya yolu ya da null. */
    file: function (name) { var k = id(name); return k && FILES[k] === 1 ? 'logos/' + k + '.png' : null; }
  };
}());
