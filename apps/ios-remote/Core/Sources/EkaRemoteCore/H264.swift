import Foundation

/// iPhone'un kodlayıcısından çıkan H.264'ü televizyonun beklediği biçime getirir.
public enum H264 {
    private static let start: [UInt8] = [0, 0, 0, 1]

    /// Uzunluk önekli birimleri başlangıç kodlu yapar; önce sınır birimi (AUD), anahtar karede SPS ve PPS eklenir.
    public static func stream(_ sample: [UInt8], sps: [UInt8], pps: [UInt8], isKey: Bool) -> [UInt8] {
        var out = start + [0x09, 0xF0]
        out.reserveCapacity(sample.count + sps.count + pps.count + 32)
        if isKey { out += start + sps + start + pps }
        var at = 0
        while at + 4 < sample.count {
            let size = Int(sample[at]) << 24 | Int(sample[at + 1]) << 16 | Int(sample[at + 2]) << 8 | Int(sample[at + 3])
            at += 4
            guard size > 0, at + size <= sample.count else { break }
            let kind = sample[at] & 0x1F
            // Kare içinde gelen eski AUD ve parametreler atılır; başa yazılanlar geçerlidir.
            if kind != 9 && !(isKey && (kind == 7 || kind == 8)) {
                out += start
                out += sample[at..<(at + size)]
            }
            at += size
        }
        return out
    }

    /// SPS'e kare hızını yazar. Kodlayıcı yazmaz; bazı televizyonlar bulamayınca yanlış hızda oynatır. Tanınmayan düzende nil.
    public static func adding(fps: Int, to sps: [UInt8]) -> [UInt8]? {
        guard sps.count > 4, sps[0] & 0x1F == 7 else { return nil }
        var bits = Bits(removingEscapes(sps.dropFirst()))
        var out = Bits([])
        func copy(_ count: Int) throws -> UInt64 { let value = try bits.read(count); out.write(value, count); return value }
        func golomb() throws -> UInt64 { let value = try bits.readGolomb(); out.writeGolomb(value); return value }
        do {
            let profile = try copy(8)
            _ = try copy(16)
            _ = try golomb()
            if [100, 110, 122, 244, 44, 83, 86, 118, 128].contains(profile) {
                if try golomb() == 3 { _ = try copy(1) }
                _ = try golomb(); _ = try golomb(); _ = try copy(1)
                guard try copy(1) == 0 else { return nil }
            }
            _ = try golomb()
            switch try golomb() {
            case 0: _ = try golomb()
            case 2: break
            default: return nil
            }
            _ = try golomb(); _ = try copy(1); _ = try golomb(); _ = try golomb()
            if try copy(1) == 0 { _ = try copy(1) }
            _ = try copy(1)
            if try copy(1) == 1 { for _ in 0..<4 { _ = try golomb() } }
            let hasInfo = try bits.read(1) == 1
            out.write(1, 1)
            if hasInfo {
                if try copy(1) == 1, try copy(8) == 255 { _ = try copy(32) }
                if try copy(1) == 1 { _ = try copy(1) }
                if try copy(1) == 1 { _ = try copy(4); if try copy(1) == 1 { _ = try copy(24) } }
                if try copy(1) == 1 { _ = try golomb(); _ = try golomb() }
                guard try bits.read(1) == 0 else { return nil }
            } else {
                out.write(0, 4)
            }
            out.write(1, 1); out.write(1, 32); out.write(UInt64(fps * 2), 32); out.write(1, 1)
            if hasInfo {
                guard let end = bits.lastOne else { return nil }
                while bits.position < end { _ = try copy(1) }
            } else {
                out.write(0, 4)
            }
        } catch { return nil }
        out.write(1, 1)
        return [sps[0]] + addingEscapes(out.bytes)
    }

    private static func removingEscapes(_ data: ArraySlice<UInt8>) -> [UInt8] {
        var out: [UInt8] = [], zeros = 0
        for byte in data {
            if zeros >= 2 && byte == 3 { zeros = 0; continue }
            out.append(byte)
            zeros = byte == 0 ? zeros + 1 : 0
        }
        return out
    }

    private static func addingEscapes(_ data: [UInt8]) -> [UInt8] {
        var out: [UInt8] = [], zeros = 0
        for byte in data {
            if zeros >= 2 && byte <= 3 { out.append(3); zeros = 0 }
            out.append(byte)
            zeros = byte == 0 ? zeros + 1 : 0
        }
        return out
    }

    private struct Bits {
        struct End: Error {}
        private(set) var bytes: [UInt8]
        private(set) var position = 0
        private var written = 0

        init(_ bytes: [UInt8]) { self.bytes = bytes }

        mutating func read(_ count: Int) throws -> UInt64 {
            guard position + count <= bytes.count * 8 else { throw End() }
            var value: UInt64 = 0
            for _ in 0..<count {
                value = value << 1 | UInt64(bytes[position / 8] >> UInt8(7 - position % 8) & 1)
                position += 1
            }
            return value
        }
        mutating func readGolomb() throws -> UInt64 {
            var zeros = 0
            while try read(1) == 0 { zeros += 1; if zeros > 31 { throw End() } }
            return try (1 << UInt64(zeros)) - 1 + read(zeros)
        }
        /// Son 1 bitinin yeri: verinin bittiği yer.
        var lastOne: Int? {
            guard let last = bytes.lastIndex(where: { $0 != 0 }) else { return nil }
            return last * 8 + 7 - bytes[last].trailingZeroBitCount
        }
        mutating func write(_ value: UInt64, _ count: Int) {
            for shift in stride(from: count - 1, through: 0, by: -1) {
                if written % 8 == 0 { bytes.append(0) }
                if value >> UInt64(shift) & 1 == 1 { bytes[bytes.count - 1] |= 1 << UInt8(7 - written % 8) }
                written += 1
            }
        }
        mutating func writeGolomb(_ value: UInt64) {
            let size = 64 - (value + 1).leadingZeroBitCount
            write(0, size - 1)
            write(value + 1, size)
        }
    }
}
