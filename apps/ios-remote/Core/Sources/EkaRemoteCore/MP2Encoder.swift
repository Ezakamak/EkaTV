import Foundation

/// MPEG-1 Layer II ses (MP2): uydu yayınlarının biçimi. AAC'yi açmayan televizyon için; iPhone'da hazır kodlayıcısı yoktur.
/// 48 kHz, çift kanal, 256 kbit/s. Tablolar ISO/IEC 11172-3'ten.
public final class MP2Encoder {
    public static let samples = 1152
    /// Süzgecin geciktirdiği örnek; paketin zamanı bu kadar geriye yazılır.
    public static let lead = 481
    private static let bytes = 768, bands = 27

    private var history = [[Float]](repeating: [Float](repeating: 0, count: 512), count: 2)

    public init() {}

    /// 1152 çift örnekten bir paket.
    public func encode(_ pcm: [Int16]) -> [UInt8] {
        var bands = [[[Float]]](repeating: [], count: 2)
        for side in 0..<2 {
            for slot in 0..<36 { bands[side].append(analyse(side, pcm, from: slot * 32)) }
        }
        // Her alt bandın üç bölümü (12'şer örnek) için ölçek çarpanı.
        var scales = [[[Int]]](repeating: [[Int]](repeating: [0, 0, 0], count: Self.bands), count: 2)
        for side in 0..<2 {
            for band in 0..<Self.bands {
                for part in 0..<3 {
                    let peak = (0..<12).map { abs(bands[side][part * 12 + $0][band]) }.max()!
                    scales[side][band][part] = Self.scales.lastIndex { $0 >= peak } ?? 0
                }
            }
        }
        let levels = allocate(scales)
        var out = BitWriter(count: Self.bytes)
        out.write(0xFFFD, 16)                            // eşitleme, MPEG-1, Layer II, CRC yok
        out.write(0xC4, 8)                               // 256 kbit/s, 48 kHz
        out.write(0x04, 8)                               // çift kanal
        for band in 0..<Self.bands { for side in 0..<2 { out.write(levels[side][band], Self.rows[band].bits) } }
        for band in 0..<Self.bands { for side in 0..<2 where levels[side][band] > 0 { out.write(0, 2) } }
        for band in 0..<Self.bands { for side in 0..<2 where levels[side][band] > 0 { for part in 0..<3 { out.write(scales[side][band][part], 6) } } }
        for group in 0..<12 {
            for band in 0..<Self.bands {
                for side in 0..<2 where levels[side][band] > 0 {
                    let step = Self.steps[Self.rows[band].kinds[levels[side][band]]], scale = Self.scales[scales[side][band][group / 4]]
                    let codes = (0..<3).map { index -> Int in
                        let value = bands[side][group * 3 + index][band] / scale
                        return min(step.count - 1, max(0, Int((value + 1) * Float(step.count) / 2)))
                    }
                    if step.grouped { out.write(codes[0] + step.count * (codes[1] + step.count * codes[2]), step.bits) } else { codes.forEach { out.write($0, step.bits) } }
                }
            }
        }
        return out.bytes
    }

    /// 32 örneği 32 alt banda ayırır.
    private func analyse(_ side: Int, _ pcm: [Int16], from: Int) -> [Float] {
        history[side].removeLast(32)
        history[side].insert(contentsOf: (0..<32).map { Float(pcm[(from + 31 - $0) * 2 + side]) / 32768 }, at: 0)
        var folded = [Float](repeating: 0, count: 64), out = [Float](repeating: 0, count: 32)
        history[side].withUnsafeBufferPointer { past in
            Self.window.withUnsafeBufferPointer { window in
                for i in 0..<64 { for j in 0..<8 { folded[i] += past[i + j * 64] * window[i + j * 64] } }
            }
        }
        Self.cosines.withUnsafeBufferPointer { cosines in
            for band in 0..<32 {
                var sum: Float = 0
                for i in 0..<64 { sum += cosines[band * 64 + i] * folded[i] }
                out[band] = sum
            }
        }
        return out
    }

    /// Bitleri, gürültüsü en çok duyulacak alt banttan başlayarak dağıtır.
    private func allocate(_ scales: [[[Int]]]) -> [[Int]] {
        var levels = [[Int]](repeating: [Int](repeating: 0, count: Self.bands), count: 2)
        var left = Self.bytes * 8 - 32 - Self.rows.reduce(0) { $0 + $1.bits * 2 }
        var need = (0..<2).map { side in
            (0..<Self.bands).map { band -> Float in
                let loud = -2 * Float(scales[side][band].min()!)            // dB, tam güce göre
                return loud < -90 ? -.infinity : Self.masking[band] + 0.4 * max(-60, loud)
            }
        }
        while true {
            var side = 0, band = 0, most = -Float.infinity
            for s in 0..<2 { for b in 0..<Self.bands where need[s][b] > most { (side, band, most) = (s, b, need[s][b]) } }
            guard most > -.infinity else { return levels }
            let row = Self.rows[band], level = levels[side][band]
            guard level + 1 < row.kinds.count else { need[side][band] = -.infinity; continue }
            func cost(_ level: Int) -> Int { let step = Self.steps[row.kinds[level]]; return 12 * (step.grouped ? step.bits : step.bits * 3) }
            let price = cost(level + 1) - (level == 0 ? -20 : cost(level))
            guard price <= left else { need[side][band] = -.infinity; continue }
            left -= price
            levels[side][band] += 1
            need[side][band] -= Self.steps[row.kinds[level + 1]].gain - (level == 0 ? 0 : Self.steps[row.kinds[level]].gain)
        }
    }

    private static let scales: [Float] = (0..<63).map { (index: Int) -> Float in
        let power: Double = 1 - Double(index) / 3
        return Float(pow(2.0, power))
    }
    private static let cosines: [Float] = {
        var out: [Float] = []
        for band in 0..<32 {
            for index in 0..<64 {
                let turn = Double((2 * band + 1) * (index - 16)) * Double.pi / 64
                out.append(Float(cos(turn)))
            }
        }
        return out
    }()

    private struct Step { let count: Int, bits: Int, grouped: Bool, gain: Float }
    private static let steps: [Step] = {
        let counts = [3, 5, 7, 9, 15, 31, 63, 127, 255, 511, 1023, 2047, 4095, 8191, 16383, 32767, 65535]
        let bits = [5, 7, 3, 10, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
        let gains: [Float] = [7, 11, 16, 20.8, 25.3, 31.6, 37.8, 43.9, 49.9, 55.9, 62, 68, 74, 80, 86.1, 92, 98]
        return counts.indices.map { Step(count: counts[$0], bits: bits[$0], grouped: [0, 1, 3].contains($0), gain: gains[$0]) }
    }()

    /// Alt bandın kaç bitle seçildiği ve seçeneklerin basamak sırası. İlk seçenek "yok"tur.
    private static let rows: [(bits: Int, kinds: [Int])] = (0..<bands).map { band in
        switch band {
        case 0..<3: return (4, [0, 0, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
        case 3..<11: return (4, [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16])
        case 11..<23: return (3, [0, 0, 1, 2, 3, 4, 5, 16])
        default: return (2, [0, 0, 1, 16])
        }
    }
    private static let masking: [Float] = [30, 22, 20, 17, 14, 14, 13, 12, 12, 11, 11, 10, 10, 9, 9, 8, 6, 4, 1, -2, -6, -10, -14, -18, -22, -26, -30]

    private static let window: [Float] = {
        var out = [Float](repeating: 0, count: 512)
        for (index, value) in half.enumerated() {
            let value = Float(value) / 65536 / 32
            out[index] = value
            if index > 0 { out[512 - index] = index % 64 == 0 ? value : -value }
        }
        return out
    }()
    private static let half: [Int32] = [
        0, -1, -1, -1, -1, -1, -1, -2, -2, -2, -2, -3, -3, -4, -4, -5,
        -5, -6, -7, -7, -8, -9, -10, -11, -13, -14, -16, -17, -19, -21, -24, -26,
        -29, -31, -35, -38, -41, -45, -49, -53, -58, -63, -68, -73, -79, -85, -91, -97,
        -104, -111, -117, -125, -132, -139, -147, -154, -161, -169, -176, -183, -190, -196, -202, -208,
        213, 218, 222, 225, 227, 228, 228, 227, 224, 221, 215, 208, 200, 189, 177, 163,
        146, 127, 106, 83, 57, 29, -2, -36, -72, -111, -153, -197, -244, -294, -347, -401,
        -459, -519, -581, -645, -711, -779, -848, -919, -991, -1064, -1137, -1210, -1283, -1356, -1428, -1498,
        -1567, -1634, -1698, -1759, -1817, -1870, -1919, -1962, -2001, -2032, -2057, -2075, -2085, -2087, -2080, -2063,
        2037, 2000, 1952, 1893, 1822, 1739, 1644, 1535, 1414, 1280, 1131, 970, 794, 605, 402, 185,
        -45, -288, -545, -814, -1095, -1388, -1692, -2006, -2330, -2663, -3004, -3351, -3705, -4063, -4425, -4788,
        -5153, -5517, -5879, -6237, -6589, -6935, -7271, -7597, -7910, -8209, -8491, -8755, -8998, -9219, -9416, -9585,
        -9727, -9838, -9916, -9959, -9966, -9935, -9863, -9750, -9592, -9389, -9139, -8840, -8492, -8092, -7640, -7134,
        6574, 5959, 5288, 4561, 3776, 2935, 2037, 1082, 70, -998, -2122, -3300, -4533, -5818, -7154, -8540,
        -9975, -11455, -12980, -14548, -16155, -17799, -19478, -21189, -22929, -24694, -26482, -28289, -30112, -31947, -33791, -35640,
        -37489, -39336, -41176, -43006, -44821, -46617, -48390, -50137, -51853, -53534, -55178, -56778, -58333, -59838, -61289, -62684,
        -64019, -65290, -66494, -67629, -68692, -69679, -70590, -71420, -72169, -72835, -73415, -73908, -74313, -74630, -74856, -74992,
        75038
    ]

    private struct BitWriter {
        private(set) var bytes: [UInt8], at = 0
        init(count: Int) { bytes = [UInt8](repeating: 0, count: count) }
        mutating func write(_ value: Int, _ count: Int) {
            for shift in stride(from: count - 1, through: 0, by: -1) {
                if value >> shift & 1 == 1 { bytes[at >> 3] |= 0x80 >> UInt8(at & 7) }
                at += 1
            }
        }
    }
}
