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
    kanalt: 'kanalt', kontv: 'kontv', konyatv: 'konyatv', lifetv: 'lifetv', rudaw: 'rudaw', tv52: 'tv52', tvkayseri: 'tvkayseri', aztv: 'aztv', htspor: 'htspor'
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
