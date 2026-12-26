/*
 * Kanal adı -> logo kimliği. Uydu yayını logo taşımaz. Eşleşme tamdır: "TV8 INT" kanalına TV8 logosu verilmez.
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
    eurosport: 'eurosport', eurosport1: 'eurosport'
  };
  function id(name) {
    if (!name) { return null; }
    var p = (' ' + EKA.text.fold(name).replace(/[^a-z0-9]+/g, ' ') + ' ').replace(/ (hd|fhd|uhd|sd|4k)(?= )/g, '').replace(/ /g, '');
    return SAME.hasOwnProperty(p) ? SAME[p] : null;
  }
  return {
    id: id,
    /* Paketteki dosya yolu ya da null. */
    file: function (name) { var k = id(name); return k && FILES[k] === 1 ? 'logos/' + k + '.png' : null; }
  };
}());
