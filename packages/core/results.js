/*
 * Test sonuçları. Bir sonuç neye dayandığını da taşır:
 *   by = 'api'  : cihazın geri okunan değeri
 *   by = 'user' : ekrana bakan kullanıcının cevabı
 */
EKA.STATUS = { PASS: 'GECTI', FAIL: 'KALDI', WARN: 'UYARI', SKIP: 'ATLANDI', INFO: 'BILGI', NONE: 'BEKLIYOR', CRASH: 'COKTU' };

EKA.Results = function () {
  this.items = {};
  this.order = [];
  this.onChange = null;
};
EKA.Results.prototype.set = function (id, label, status, detail, by) {
  if (!this.items[id]) { this.order.push(id); }
  this.items[id] = { id: id, seq: this.items[id] ? this.items[id].seq : this.order.length, label: label, status: status, detail: detail === undefined ? '' : String(detail), by: by || 'api' };
  EKA.log.add(id + ' ' + status + ' ' + this.items[id].detail);
  if (this.onChange) { this.onChange(this.items[id]); }
};
/* Günlüğe yazmadan ilerleme gösterir. */
EKA.Results.prototype.progress = function (id, text) {
  if (!this.items[id]) { return; }
  this.items[id].detail = text;
  if (this.onChange) { this.onChange(this.items[id]); }
};
EKA.Results.prototype.get = function (id) { return this.items[id] || null; };
EKA.Results.prototype.list = function (prefix) {
  var out = [];
  for (var i = 0; i < this.order.length; i += 1) {
    if (!prefix || this.order[i].indexOf(prefix) === 0) { out.push(this.items[this.order[i]]); }
  }
  return out;
};
/* Bölümün en kötü durumu; menüdeki durum yazısı bundan üretilir. */
EKA.Results.prototype.summary = function (prefix) {
  var rank = [EKA.STATUS.CRASH, EKA.STATUS.FAIL, EKA.STATUS.WARN, EKA.STATUS.PASS];
  var list = this.list(prefix);
  for (var r = 0; r < rank.length; r += 1) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].status === rank[r]) { return rank[r]; }
    }
  }
  return list.length ? EKA.STATUS.INFO : EKA.STATUS.NONE;
};

/*
 * Kara kutu. Riskli yerel çağrıdan önce kalıcı iz bırakılır, dönünce silinir.
 * Çağrı televizyonu dondurursa sonraki açılışta hangi adımda kalındığı bellidir
 * ve o adım kendiliğinden tekrar denenmez.
 */
EKA.Journal = function (store) {
  this.store = store;
  this.crashed = {};
  var old = store.get('journal');
  var list = store.get('crashed');
  var i;
  list = list ? list.split(',') : [];
  for (i = 0; i < list.length; i += 1) { this.crashed[list[i]] = true; }
  if (old && !this.crashed[old]) { list.push(old); this.crashed[old] = true; }
  if (list.length) { store.set('crashed', list.join(',')); }
  store.set('journal', '');
};
EKA.Journal.prototype.begin = function (id) { this.store.set('journal', id); };
EKA.Journal.prototype.end = function () { this.store.set('journal', ''); };
EKA.Journal.prototype.hasCrashed = function (id) { return this.crashed[id] === true; };
EKA.Journal.prototype.list = function () {
  var out = [];
  for (var k in this.crashed) { if (this.crashed.hasOwnProperty(k)) { out.push(k); } }
  return out;
};
EKA.Journal.prototype.clear = function () { this.crashed = {}; this.store.set('crashed', ''); this.store.set('journal', ''); };
/* Senkron riskli çağrı. */
EKA.Journal.prototype.guard = function (id, fn) {
  this.begin(id);
  var r = EKA.util.attempt(fn);
  this.end();
  return r;
};
