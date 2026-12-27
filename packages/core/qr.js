/*
 * Karekod üretici (ISO 18004): bayt kipi, sürüm 1-10, hata düzeltme L. Haberi telefonda açmak için
 * kullanılır; bağlantı televizyondan başka yere gitmez. Sığmayan metinde null döner.
 */
EKA.qr = (function () {
  /* Sürüm başına: blok başına düzeltme baytı, [blok sayısı, veri baytı] çiftleri. */
  var L = [null, [7, 1, 19], [10, 1, 34], [15, 1, 55], [20, 1, 80], [26, 1, 108], [18, 2, 68], [20, 2, 78], [24, 2, 97], [30, 2, 116], [18, 2, 68, 2, 69]];
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  var EXP = [];
  var LOG = [];
  var x = 1;
  for (var n = 0; n < 255; n += 1) { EXP[n] = x; LOG[x] = n; x = x * 2; if (x > 255) { x = x ^ 285; } }
  for (n = 255; n < 512; n += 1) { EXP[n] = EXP[n - 255]; }

  function bytes(text) {
    var s = encodeURIComponent(text);
    var out = [];
    for (var i = 0; i < s.length; i += 1) {
      if (s.charAt(i) === '%') { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else { out.push(s.charCodeAt(i)); }
    }
    return out;
  }
  function capacity(v) {
    var t = 0;
    for (var i = 1; i < L[v].length; i += 2) { t += L[v][i] * L[v][i + 1]; }
    return t;
  }
  function pack(data, v) {
    var bits = [];
    var size = capacity(v);
    var out = [];
    function put(value, len) { for (var b = len - 1; b >= 0; b -= 1) { bits.push((value >> b) & 1); } }
    put(4, 4);
    put(data.length, v < 10 ? 8 : 16);
    for (var i = 0; i < data.length; i += 1) { put(data[i], 8); }
    for (i = 0; i < 4 && bits.length < size * 8; i += 1) { bits.push(0); }
    while (bits.length % 8) { bits.push(0); }
    for (i = 0; i < bits.length; i += 8) {
      var v8 = 0;
      for (var k = 0; k < 8; k += 1) { v8 = v8 * 2 + bits[i + k]; }
      out.push(v8);
    }
    for (var pad = 236; out.length < size; pad = pad === 236 ? 17 : 236) { out.push(pad); }
    return out;
  }
  /* Reed-Solomon: üreteç çokterimlisine bölümden kalan. */
  function remainder(data, len) {
    var gen = [1];
    var i, j;
    for (i = 0; i < len; i += 1) {
      gen.push(0);
      for (j = gen.length - 1; j > 0; j -= 1) { gen[j] = gen[j] ^ (gen[j - 1] ? EXP[LOG[gen[j - 1]] + i] : 0); }
    }
    var rem = data.slice(0);
    for (i = 0; i < len; i += 1) { rem.push(0); }
    for (i = 0; i < data.length; i += 1) {
      if (!rem[i]) { continue; }
      var f = LOG[rem[i]];
      for (j = 1; j <= len; j += 1) { rem[i + j] = rem[i + j] ^ (gen[j] ? EXP[LOG[gen[j]] + f] : 0); }
    }
    return rem.slice(data.length);
  }
  function interleave(all, v) {
    var blocks = [];
    var out = [];
    var at = 0;
    var i, j;
    for (i = 1; i < L[v].length; i += 2) {
      for (j = 0; j < L[v][i]; j += 1) { blocks.push(all.slice(at, at + L[v][i + 1])); at += L[v][i + 1]; }
    }
    var longest = blocks[blocks.length - 1].length;
    for (i = 0; i < longest; i += 1) { for (j = 0; j < blocks.length; j += 1) { if (i < blocks[j].length) { out.push(blocks[j][i]); } } }
    var ecc = [];
    for (j = 0; j < blocks.length; j += 1) { ecc.push(remainder(blocks[j], L[v][0])); }
    for (i = 0; i < L[v][0]; i += 1) { for (j = 0; j < ecc.length; j += 1) { out.push(ecc[j][i]); } }
    return out;
  }
  function masked(m, r, c) {
    switch (m) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return (r * c) % 2 + (r * c) % 3 === 0;
    case 6: return ((r * c) % 2 + (r * c) % 3) % 2 === 0;
    default: return ((r * c) % 3 + (r + c) % 2) % 2 === 0;
    }
  }
  function bch(value, poly, len) {
    var d = value << len;
    for (var b = 20; b >= len; b -= 1) { if (d & (1 << b)) { d = d ^ (poly << (b - len)); } }
    return (value << len) | d;
  }
  function grid(size) {
    var g = [];
    for (var r = 0; r < size; r += 1) { g.push([]); for (var c = 0; c < size; c += 1) { g[r].push(null); } }
    return g;
  }
  /* Sabit desenler. null kalan hücreler veriye aittir. */
  function frame(v) {
    var size = v * 4 + 17;
    var g = grid(size);
    var i, j;
    function finder(top, left) {
      for (var r = -1; r < 8; r += 1) {
        for (var c = -1; c < 8; c += 1) {
          if (top + r < 0 || left + c < 0 || top + r >= size || left + c >= size) { continue; }
          var edge = Math.max(Math.abs(r - 3), Math.abs(c - 3));
          g[top + r][left + c] = edge === 3 || edge < 2 ? 1 : 0;
        }
      }
    }
    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);
    for (i = 8; i < size - 8; i += 1) { g[6][i] = g[i][6] = i % 2 ? 0 : 1; }
    var p = ALIGN[v];
    for (i = 0; i < p.length; i += 1) {
      for (j = 0; j < p.length; j += 1) {
        if (g[p[i]][p[j]] !== null && p[i] !== 6 && p[j] !== 6) { continue; }
        if ((i === 0 && j === 0) || (i === 0 && j === p.length - 1) || (i === p.length - 1 && j === 0)) { continue; }
        for (var r = -2; r < 3; r += 1) { for (var c = -2; c < 3; c += 1) { g[p[i] + r][p[j] + c] = Math.max(Math.abs(r), Math.abs(c)) === 1 ? 0 : 1; } }
      }
    }
    for (i = 0; i < 9; i += 1) {
      if (g[8][i] === null) { g[8][i] = 0; }
      if (g[i][8] === null) { g[i][8] = 0; }
      if (i < 8) { g[8][size - 1 - i] = 0; g[size - 1 - i][8] = 0; }
    }
    g[size - 8][8] = 1;
    if (v > 6) {
      var info = bch(v, 7973, 12);
      for (i = 0; i < 18; i += 1) {
        g[Math.floor(i / 3)][size - 11 + i % 3] = (info >> i) & 1;
        g[size - 11 + i % 3][Math.floor(i / 3)] = (info >> i) & 1;
      }
    }
    return g;
  }
  function format(g, m) {
    var size = g.length;
    var f = bch(8 | m, 1335, 10) ^ 21522;       // 8: düzeltme düzeyi L
    for (var i = 0; i < 15; i += 1) {
      var b = (f >> i) & 1;
      if (i < 6) { g[i][8] = b; } else if (i < 8) { g[i + 1][8] = b; } else { g[size - 15 + i][8] = b; }
      if (i < 8) { g[8][size - 1 - i] = b; } else if (i === 8) { g[8][7] = b; } else { g[8][14 - i] = b; }
    }
  }
  function fill(v, code, m) {
    var g = frame(v);
    var size = g.length;
    var at = 0;
    var up = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) { col = 5; }
      for (var k = 0; k < size; k += 1) {
        var r = up ? size - 1 - k : k;
        for (var s = 0; s < 2; s += 1) {
          if (g[r][col - s] !== null) { continue; }
          var bit = at < code.length * 8 ? (code[at >> 3] >> (7 - at % 8)) & 1 : 0;
          at += 1;
          g[r][col - s] = masked(m, r, col - s) ? 1 - bit : bit;
        }
      }
      up = !up;
    }
    format(g, m);
    return g;
  }
  /* Okunabilirlik cezası: uzun şerit, 2x2 blok, sahte köşe deseni, siyah oranı. */
  function penalty(g) {
    var size = g.length;
    var total = 0;
    var dark = 0;
    function line(get) {
      var run = 0;
      var text = '';
      for (var i = 0; i < size; i += 1) {
        var v = get(i);
        run = i && v === get(i - 1) ? run + 1 : 1;
        if (run === 5) { total += 3; } else if (run > 5) { total += 1; }
        text += v;
      }
      for (var p = 0; p < size - 10; p += 1) { var t = text.substr(p, 11); if (t === '10111010000' || t === '00001011101') { total += 40; } }
    }
    function row(r) { line(function (i) { return g[r][i]; }); }
    function column(c) { line(function (i) { return g[i][c]; }); }
    for (var r = 0; r < size; r += 1) {
      row(r);
      column(r);
      for (var c = 0; c < size; c += 1) {
        dark += g[r][c];
        if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) { total += 3; }
      }
    }
    return total + Math.floor(Math.abs(dark * 20 / (size * size) - 10)) * 10;
  }
  /* 0/1 satırlarından oluşan kare; kenar boşluğu dahil değildir. */
  function make(text) {
    var data = bytes(text);
    var v = 1;
    while (v < L.length && data.length + (v < 10 ? 2 : 3) > capacity(v)) { v += 1; }
    if (v >= L.length) { return null; }
    var code = interleave(pack(data, v), v);
    var best = null;
    var low = 0;
    for (var m = 0; m < 8; m += 1) {
      var g = fill(v, code, m);
      var p = penalty(g);
      if (!best || p < low) { best = g; low = p; }
    }
    return best;
  }
  return { make: make };
}());
