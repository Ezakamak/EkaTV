/* Türkçe metin yardımcıları. Motorun toLowerCase'i İ/ı harflerinde güvenilmez; eşleme elle yapılır. */
EKA.text = (function () {
  var FROM = 'çğıöşüâîûÇĞİÖŞÜÂÎÛ';
  var TO = 'cgiosuaiucgiosuaiu';
  var MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  function fold(s) {
    var out = '';
    s = String(s);
    for (var i = 0; i < s.length; i += 1) {
      var at = FROM.indexOf(s.charAt(i));
      out += at >= 0 ? TO.charAt(at) : s.charAt(i).toLowerCase();
    }
    return out;
  }
  function date(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + DAYS[d.getDay()]; }
  return { fold: fold, date: date };
}());
