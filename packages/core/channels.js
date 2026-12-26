/* Ham Orsay kanal nesnesini ortak modele çevirir. Olmayan alan null kalır; tahmin edilmez. */
EKA.channels = (function () {
  function pick(raw, names) {
    for (var i = 0; i < names.length; i += 1) {
      var v = raw[names[i]];
      /* Samsung kodu okuyamadığı alanı -1 ile doldurur; bu bir değer değildir. */
      if (v !== undefined && v !== null && v !== '' && !(Number(v) < 0)) { return v; }
    }
    return null;
  }
  function normalize(raw) {
    return {
      name: pick(raw, ['channelName', 'name', 'serviceName']),
      number: pick(raw, ['lcn', 'channelNumber', 'number']),
      major: pick(raw, ['major']),
      minor: pick(raw, ['minor']),
      ptc: pick(raw, ['ptc']),
      program: pick(raw, ['programNumber', 'serviceId']),
      sourceId: pick(raw, ['sourceID', 'sourceId']),
      onid: pick(raw, ['originalNetworkID', 'originalNetworkId']),
      tsid: pick(raw, ['transportStreamID', 'transportStreamId']),
      type: pick(raw, ['channelType', 'serviceType', 'type']),
      scrambled: pick(raw, ['isScrambled', 'scrambled']),
      favorite: pick(raw, ['isFavorite', 'favorite']),
      raw: raw
    };
  }
  /* Aynı servis mi? Kanal numarası farklıysa hayır; sonra DVB üçlüsü, yoksa major/minor. null = karar verilemez. */
  function same(a, b) {
    if (!a || !b) { return null; }
    if (a.major !== null && b.major !== null && String(a.major) !== String(b.major)) { return false; }
    if (a.program !== null && b.program !== null && a.tsid !== null && b.tsid !== null) {
      return String(a.program) === String(b.program) && String(a.tsid) === String(b.tsid) &&
        (a.onid === null || b.onid === null || String(a.onid) === String(b.onid));
    }
    if (a.major !== null && b.major !== null) {
      return String(a.major) === String(b.major) && String(a.minor) === String(b.minor);
    }
    if (a.name !== null && b.name !== null) { return a.name === b.name; }
    return null;
  }
  function label(c) {
    if (!c) { return '—'; }
    var no = c.number !== null ? c.number : c.major;
    return (no !== null ? no + '  ' : '') + (c.name !== null ? c.name : '(ad yok)');
  }
  /* Listede bulunan ham alan adlarının birleşimi: gerçek cihazın şemasını raporlar. */
  function fields(rawList) {
    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length && i < 50; i += 1) {
      for (var k in rawList[i]) {
        if (!seen[k] && typeof rawList[i][k] !== 'function') { seen[k] = true; out.push(k); }
      }
    }
    return out;
  }
  return { normalize: normalize, same: same, label: label, fields: fields };
}());
