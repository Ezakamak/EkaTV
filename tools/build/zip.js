'use strict';
/* Bağımlılıksız, tekrarlanabilir (aynı girdi = aynı bayt) ZIP yazıcı/okuyucu. */
const zlib = require('zlib');

const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // sabit tarih: 2026-01-01

function writeZip(files) {
  const names = Object.keys(files).sort();
  const locals = [];
  const central = [];
  let offset = 0;
  for (const name of names) {
    const data = files[name];
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const store = deflated.length >= data.length;
    const body = store ? data : deflated;
    const crc = zlib.crc32(data) >>> 0;

    // Ortak 26 bayt: sürüm, bayrak, yöntem, saat, tarih, crc, boyutlar, ad uzunluğu, ek alan
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0, 2);
    common.writeUInt16LE(store ? 0 : 8, 4);
    common.writeUInt16LE(0, 6);
    common.writeUInt16LE(DOS_DATE, 8);
    common.writeUInt32LE(crc, 10);
    common.writeUInt32LE(body.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBuf.length, 22);
    common.writeUInt16LE(0, 24);

    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common, nameBuf, body]);
    locals.push(local);

    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(0, 6);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), common, tail, nameBuf]));
    offset += local.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function readZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from('504b0506', 'hex'));
  if (eocd < 0) throw new Error('ZIP sonu bulunamadı');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP dizini bozuk');
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const skip = buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    if ((zlib.crc32(data) >>> 0) !== crc) throw new Error('CRC hatası: ' + name);
    out[name] = data;
    p += 46 + nlen + skip;
  }
  return out;
}

module.exports = { writeZip, readZip };
