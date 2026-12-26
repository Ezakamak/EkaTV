/*
 * Kumanda yönlendirici. Platform tuş kodunu ada çevirir; yönlendirici
 * tekrar eden basışı ve uzun basmayı ayırır, olayı en üstteki ekrana verir.
 */
EKA.KeyRouter = function (codeToName) {
  this.codeToName = codeToName;
  this.stack = [];
  this.monitor = null;
  this.sawUp = false;   // keyup geliyorsa bırakılana kadar her basış tekrardır
  this.last = { code: null, time: 0, start: 0, count: 0 };
};
EKA.KeyRouter.REPEAT_GAP = 350;  // keyup gelmeyen motorlarda tekrar aralığı (ms)
EKA.KeyRouter.LONG_PRESS = 900;
EKA.KeyRouter.prototype.push = function (handler) { this.stack.push(handler); };
EKA.KeyRouter.prototype.remove = function (handler) {
  for (var i = this.stack.length - 1; i >= 0; i -= 1) {
    if (this.stack[i] === handler) { this.stack.splice(i, 1); return; }
  }
};
EKA.KeyRouter.prototype.up = function (code) {
  this.sawUp = true;
  if (this.last.code === code) { this.last.code = null; }
};
/* true dönerse tuşun varsayılan sistem davranışı engellenmelidir. */
EKA.KeyRouter.prototype.down = function (code, now) {
  var last = this.last;
  var repeat = last.code === code && (now - last.time < EKA.KeyRouter.REPEAT_GAP || (this.sawUp && now - last.time < 1500));
  if (repeat) { last.count += 1; } else { last.start = now; last.count = 0; }
  last.code = code;
  last.time = now;
  var ev = {
    code: code, name: this.codeToName(code), repeat: repeat, count: last.count,
    held: now - last.start, isLong: repeat && now - last.start >= EKA.KeyRouter.LONG_PRESS
  };
  if (this.monitor) { this.monitor(ev); }
  var top = this.stack[this.stack.length - 1];
  return top ? top.onKey(ev) !== false : false;
};
