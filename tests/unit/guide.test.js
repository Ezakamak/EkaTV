'use strict';
/*
 * Program bilgisi: sanal saatli sahte televizyon.
 * Örnek veriler belgedeki yapıdan ELLE kuruldu, televizyondan alınmadı. Geçen test televizyonda çalıştığını göstermez.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const T0 = new Date(2026, 11, 27, 20, 30, 0).getTime();

/* Sanal saatli sahte televizyon. */
function tv(o) {
  o = Object.assign({ epg: () => null, list: () => [], upnp: null, ip: '172.20.10.2', type: 0, tvClock: 0 }, o);
  const c = { now: T0, timers: [], id: 0 };
  class D extends Date { constructor(...a) { if (a.length) { super(...a); } else { super(c.now); } } }
  const w = { JSON, Math, parseInt, isNaN, Number, String, Boolean, Error, RegExp, Date: D, posts: [], native: [], at: { major: 5, minor: 65534, program: 1004, tsid: 40, onid: 1070 } };
  w.window = w;
  w.setTimeout = (f, d) => { c.id += 1; c.timers.push({ id: c.id, t: c.now + (d || 0), f }); return c.id; };
  w.clearTimeout = (id) => { c.timers = c.timers.filter((x) => x.id !== id); };
  w.XMLHttpRequest = function () {
    const x = this; x.readyState = 0; x.status = 0; x.responseText = ''; x.h = {};
    x.open = (m, u) => { x.m = m; x.u = u; };
    x.setRequestHeader = (k, v) => { x.h[k] = v; };
    x.abort = () => { x.aborted = true; };
    x.send = (b) => {
      w.posts.push({ m: x.m, u: x.u, b, h: x.h });
      const r = o.upnp && o.upnp(x.m, x.u, b);
      if (!r) { return; }                     // cevap yok: süre dolmalı
      w.setTimeout(() => {
        if (x.aborted) { return; }
        x.status = r.status || 200; x.responseText = r.text; x.readyState = r.hangs ? 3 : 4;
        if (x.onreadystatechange) { x.onreadystatechange(); }
      }, 50);
    };
  };
  vm.createContext(w);
  for (const f of ['core/base.js', 'core/net.js', 'core/channels.js', 'platform-orsay/plugins.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', f), 'utf8'), w);
  w.EKA.orsay.channel = { current: () => ({ ok: true, channel: w.at }) };
  w.EKA.orsay.plugins.createObject = () => {
    let name;
    return {
      Open: (n) => { name = n; return 1; }, Close: () => 1,
      Execute: (m, a, b) => {
        w.native.push(m);
        if (name === 'Network') { return m === 'GetActiveType' ? o.type : m === 'GetIP' && a === o.type ? o.ip : -1; }
        if (m === 'GetEpochTime') { return Math.floor(c.now / 1000) + o.tvClock; }
        const e = o.epg(c.now - T0); const l = o.list(c.now - T0);
        if (m === 'GetPresentProgram_Title') { return e ? e.t : -1; }
        if (m === 'GetPresentProgram_StartTime') { return e ? e.s : -1; }
        if (m === 'GetPresentProgram_Duration') { return e ? e.d : -1; }
        if (m === 'GetProgramList') { assert.ok(a > 1e9 && b === 21600); return 1; }
        if (m === 'GetProgramList_Size') { return l.length; }
        if (m === 'GetProgram_Title') { return l[a].t; }
        if (m === 'GetProgram_StartTime') { return l[a].s; }
        if (m === 'GetProgram_Duration') { return l[a].d; }
        throw new Error('izinsiz çağrı ' + name + '.' + m);
      }
    };
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages/platform-orsay/guide.js'), 'utf8'), w);
  w.G = w.EKA.orsay.guide;
  w.run = (ms) => {
    const end = c.now + ms;
    for (;;) {
      const n = c.timers.filter((x) => x.t <= end).sort((a, b) => a.t - b.t || a.id - b.id)[0];
      if (!n) { break; }
      c.timers = c.timers.filter((x) => x !== n); c.now = Math.max(c.now, n.t); n.f();
    }
    c.now = end;
  };
  w.pending = () => c.timers.length;
  return w;
}
const S = Math.floor(T0 / 1000);
const plain = (v) => JSON.parse(JSON.stringify(v));
const CH = { major: 5, minor: 65534, program: 1004, tsid: 40, onid: 1070 };
const OTHER = { major: 7, minor: 65534, program: 1006, tsid: 40, onid: 1070 };
const NOW = { t: 'Ana Haber', s: S - 1800, d: 3600 };
const NEXT = { t: 'Dizi', s: S + 1800, d: 7200 };
const soap = (action, inner) => '<?xml version="1.0" encoding="utf-8"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">\n<s:Body>\n<u:' +
  action + 'Response xmlns:u="urn:samsung.com:service:MainTVAgent2:1">' + inner + '</u:' + action + 'Response>\n</s:Body>\n</s:Envelope>';
const URL_OK = soap('GetCurrentProgramInformationURL', '<Result>OK</Result><CurrentProgInfoURL>http://172.20.10.2:9090/BinaryBlob/2/CurrentProgInfo.dat</CurrentProgInfoURL>');
/* Kesin bilinen kısım yalnız MajorCh + Title; diğer alanlar varsayım. */
const KNOWN = '<?xml version="1.0" encoding="UTF-8"?><List><P><MajorCh>5</MajorCh><Title>Spor &amp; Müzik</Title></P><P><MajorCh>7</MajorCh><Title><![CDATA[Çocuk & Şarkı]]></Title></P></List>';
const upnp = (xml, hangs) => (m) => (m === 'POST' ? { text: URL_OK, hangs } : { text: xml, hangs });

test('EIT geç gelir: yeniden denenir, şimdi ve sonraki bulunur, sonra durur', () => {
  const w = tv({ epg: (t) => (t > 2000 ? NOW : null), list: (t) => (t > 2000 ? [NOW, NEXT] : []) });
  const got = [];
  w.G.tuned(CH);
  w.G.watch(CH, (v, done) => got.push([plain(v), done]));
  w.run(2500);
  assert.equal(got.length, 0);
  w.run(1000);
  assert.deepEqual(got, [[{ now: { title: 'Ana Haber', start: T0 - 1800e3, end: T0 + 1800e3 }, next: { title: 'Dizi', start: T0 + 1800e3, end: T0 + 9000e3 }, source: 'tv' }, true]]);
  assert.equal(w.pending(), 0);
  assert.equal(w.posts.length, 0, 'eklenti cevap verince ağa çıkılmaz');
  w.run(1800e3);
  assert.equal(w.G.peek(CH).now.title, 'Dizi', 'program bitince sıradaki öne geçer');
});

test('ilk saniyede okunan bilgi önceki kanala ait olabilir; doğrulama okuması düzeltir', () => {
  const w = tv({ epg: (t) => (t < 2000 ? { t: 'Eski kanal', s: S - 60, d: 3600 } : NOW), list: () => [NOW, NEXT] });
  const got = [];
  w.G.tuned(CH);
  w.G.watch(CH, (v, done) => got.push([v.now.title, done]));
  w.run(60000);
  assert.deepEqual(got, [['Eski kanal', false], ['Ana Haber', true]]);
});

test('hiç bilgi yoksa null; deneme sayısı sınırlı, 5 dakika boyunca yeniden sorulmaz', () => {
  const w = tv({});
  let n = 0; let last = 1;
  w.G.tuned(CH);
  w.G.get(CH, (v) => { n += 1; last = v; });
  w.run(120000);
  assert.equal(n, 1); assert.equal(last, null); assert.equal(w.pending(), 0);
  const tries = w.native.filter((m) => m === 'GetPresentProgram_Title').length;
  assert.equal(tries, 5);
  w.G.get(CH, () => { n += 1; });
  w.run(1000);
  assert.equal(n, 2);
  assert.equal(w.native.filter((m) => m === 'GetPresentProgram_Title').length, tries);
});

test('-1, tutarsız saat ve televizyon saati kayması', () => {
  const late = tv({ epg: () => ({ t: 'Film', s: S - 90000, d: 3600 }) });
  late.G.get(CH, (v) => { late.v = plain(v); });
  late.run(1000);
  assert.deepEqual(late.v.now, { title: 'Film', start: null, end: null });
  const zone = tv({ tvClock: 10800, epg: () => ({ t: 'Film', s: S + 10800 - 600, d: 3600 }) });
  zone.G.get(CH, (v) => { zone.v = plain(v); });
  zone.run(1000);
  assert.deepEqual(zone.v.now, { title: 'Film', start: T0 - 600e3, end: T0 + 3000e3 });
});

test('kanal değişince eski iş bırakılır', () => {
  const w = tv({ epg: () => null });
  let last;
  w.G.tuned(CH); w.G.watch(CH, (v, done) => { last = [v, done]; });
  w.run(1500);
  w.at = OTHER; w.G.tuned(OTHER);
  assert.deepEqual(last, [null, true]);
  assert.equal(w.pending(), 0);
});

test('202 olayı beklemeden okutur; iş yokken yenileme ister', () => {
  const w = tv({ epg: (t) => (t > 4000 ? NOW : null), list: (t) => (t > 4000 ? [NOW, NEXT] : []) });
  let v = null;
  w.G.tuned(CH); w.G.get(CH, (x) => { v = x; });
  w.run(4500); assert.equal(v, null);
  assert.equal(w.G.event(202), false); w.run(10);
  assert.equal(v.now.title, 'Ana Haber');
  assert.equal(w.G.event(103), false);
  assert.equal(w.G.event(204), true);
});

test('UPnP: eklenti boşsa ve diğer kanallar için; istek ve ayrıştırma', () => {
  const w = tv({ upnp: upnp(KNOWN) });
  let a; let b;
  w.G.tuned(CH); w.G.get(CH, (v) => { a = plain(v); });
  w.run(60000);
  assert.deepEqual(a, { now: { title: 'Spor & Müzik', start: null, end: null }, next: null, source: 'upnp' });
  w.G.get(OTHER, (v) => { b = plain(v); });
  w.run(100);
  assert.equal(b.now.title, 'Çocuk & Şarkı');
  assert.equal(w.posts.length, 2, 'harita bir kez indirilir');
  assert.equal(w.posts[0].u, 'http://172.20.10.2:7676/smp_4_');
  assert.equal(w.posts[0].h.SOAPACTION, '"urn:samsung.com:service:MainTVAgent2:1#GetCurrentProgramInformationURL"');
  assert.equal(w.posts[1].u, 'http://172.20.10.2:9090/BinaryBlob/2/CurrentProgInfo.dat');
});

test('UPnP: fazla Content-Length yüzünden bitmeyen cevap yine okunur', () => {
  const w = tv({ upnp: upnp(KNOWN, true) });
  let b;
  w.G.get(OTHER, (v) => { b = v; });
  w.run(20000);
  assert.equal(b.now.title, 'Çocuk & Şarkı');
});

test('UPnP: yarım gelen dosya bir kez daha istenir', () => {
  let n = 0;
  const w = tv({ upnp: (m) => { if (m === 'POST') { return { text: URL_OK }; } n += 1; return { text: n === 1 ? KNOWN.slice(0, 110) : KNOWN }; } });
  let b;
  w.G.get(OTHER, (v) => { b = v; });
  w.run(1000);
  assert.equal(b.now.title, 'Çocuk & Şarkı');
  assert.equal(n, 2);
});

test('UPnP: hata ve yabancı adres; sonsuz deneme yok', () => {
  for (const f of [() => null, () => ({ status: 500, text: '' }), () => ({ text: soap('X', '<Result>NOTOK</Result>') }),
    () => ({ text: URL_OK.replace('172.20.10.2:9090', 'example.com') })]) {
    const w = tv({ upnp: f });
    for (let i = 0; i < 50; i += 1) { w.G.get(OTHER, (v) => assert.equal(v, null)); w.run(3600e3); }
    assert.equal(w.posts.length, 4);
    assert.equal(w.G.state().closed, true);
    assert.equal(w.pending(), 0);
  }
  const off = tv({ type: -1, upnp: upnp(KNOWN) });
  off.G.get(OTHER, (v) => assert.equal(v, null)); off.run(1000);
  assert.equal(off.posts.length, 0);
});

test('aynı numara iki yayında: servis numarası tutmazsa bilgi verilmez', () => {
  const xml = '<L><I><Channel><ChType>DTV</ChType><MajorCh>7</MajorCh><ProgNum>55</ProgNum></Channel><Title>Karasal</Title></I></L>';
  const w = tv({ upnp: upnp(xml) });
  let v = 1;
  w.G.get(OTHER, (x) => { v = x; }); w.run(1000);
  assert.equal(v, null);
});

function parse(xml) { const w = tv({}); let r; w.G.parse(xml, (l, n) => { r = { list: plain(l), n }; }); w.run(100000); return r; }

test('ayrıştırıcı: düz, iç içe, çok programlı ve bozuk dosya', () => {
  assert.equal(parse('<R><MajorCh>1</MajorCh><Title>A</Title><MajorCh>2</MajorCh><Title>B</Title></R>').list.c2[0].programs[0].title, 'B');
  assert.equal(parse('<R><Channel><MajorCh>1</MajorCh></Channel><Title>Tek</Title></R>').list.c1[0].programs[0].title, 'Tek');
  const many = parse('<R><C><MajorCh>1</MajorCh><ProgNum>9</ProgNum><E><Title>A</Title><StartTime>' + (S - 60) + '</StartTime><Duration>3600</Duration></E>' +
    '<E><Title>B</Title><StartTime>2026-12-27T21:30:00</StartTime><EndTime>2026-12-27T22:00:00</EndTime></E></C></R>').list.c1[0];
  assert.equal(many.program, '9');
  assert.deepEqual(many.programs.map((p) => [p.title, p.start, p.end]), [['A', T0 - 60e3, T0 + 3540e3], ['B', T0 + 3600e3, T0 + 5400e3]]);
  assert.equal(parse('<R><C><MajorCh>1</MajorCh><Title>A</Title></C><C><MajorCh>2</MajorCh><Tit').list.c1[0].programs[0].title, 'A');
  assert.equal(parse('<R><C><MajorCh>1</MajorCh><Title>A</Title><StartTime>bilinmeyen</StartTime></C></R>').n, 0, 'saati anlaşılamayan program gösterilmez');
  assert.equal(parse('<R><C><MajorCh>1</MajorCh><Title>A</Title><StartTime>' + (S - 600) + '</StartTime></C></R>').list.c1[0].programs[0].start, null);
  assert.equal(parse('\x01\x02\x00ikili veri').n, 0);
  const clock = parse('<R><C><MajorCh>1</MajorCh><Title>Gece</Title><StartTime>11:30 PM</StartTime><EndTime>01:00 AM</EndTime></C></R>').list.c1[0].programs[0];
  assert.deepEqual([clock.start, clock.end], [T0 + 3 * 3600e3, T0 + 4.5 * 3600e3]);
});

test('süresi geçmiş önbellek kaydı şimdi diye gösterilmez', () => {
  const w = tv({ upnp: upnp('<R><C><MajorCh>7</MajorCh><Title>Dün</Title><StartTime>' + (S - 9000) + '</StartTime><EndTime>' + (S - 3600) + '</EndTime></C></R>') });
  let v = 1;
  w.G.get(OTHER, (x) => { v = x; }); w.run(1000);
  assert.equal(v, null);
});

test('kaynak: ES5, yasak API yok, yazan ya da görüntü aktaran UPnP eylemi yok', () => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/platform-orsay/guide.js'), 'utf8');
  require(ROOT + '/node_modules/acorn').parse(src, { ecmaVersion: 5 });
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /new (Promise|Map|Set)\b|\bfetch\(|Symbol|Object\.assign|Array\.from|\.(includes|startsWith|endsWith|padStart|repeat|closest)\(|requestAnimationFrame/);
  assert.doesNotMatch(code, /CloneView|Schedule|EnforceAKE|Record|DeleteChannel|Modify|SetMain|SetAntenna|SetIP|SetDNS/);
});
