import Foundation

/// Sesi tizleştirmeden kısaltır. Görüntü hızlanıp televizyona yetişirken ses de aynı hızla akar.
/// Üst üste binen parçalar, dalgaları birbirine en iyi uyan yerden eklenir (WSOLA). Çift kanal, sıralı örnekler.
public struct TimeStretch {
    private static let step = 720, reach = 360
    private var input: [Int16] = [], place = 0.0
    /// Son parçanın, sıradakiyle kaynaşacak ikinci yarısı.
    private var tail: [Int16] = []
    /// Kuyruğun girişte bittiği yer.
    private var end = 0
    private static let fade = (0..<step).map { Float($0) / Float(step) }

    public init() {}

    /// Girişte bekleyen örnek (kare) sayısı; çıkan sesin yeri bu kadar geridedir.
    public var waiting: Int { input.count / 2 + tail.count / 2 }

    /// rate: çıkan sürenin girene oranı; 0,85 sesi yüzde 15 kısaltır.
    public mutating func add(_ samples: [Int16], rate: Double) -> [Int16] {
        input += samples
        var out: [Int16] = []
        while true {
            let at = Int(place), need = at + Self.reach + 2 * Self.step
            guard input.count / 2 >= need else { break }
            let start = tail.isEmpty ? at : best(around: at)
            if tail.isEmpty { out += input[(start * 2)..<((start + Self.step) * 2)] } else {
                for i in 0..<Self.step {
                    let k = Self.fade[i]
                    for side in 0..<2 { out.append(Int16(Float(tail[i * 2 + side]) * (1 - k) + Float(input[(start + i) * 2 + side]) * k)) }
                }
            }
            tail = Array(input[((start + Self.step) * 2)..<((start + 2 * Self.step) * 2)])
            end = start + 2 * Self.step
            place += Double(Self.step) / rate
            let used = max(0, Int(place) - Self.reach)
            input.removeFirst(min(used * 2, input.count))
            place -= Double(used)
            end -= used
        }
        return out
    }

    /// Kısaltma bitti: bekleyen ses olduğu gibi, kopmadan verilir.
    public mutating func finish() -> [Int16] {
        defer { self = TimeStretch() }
        return tail + input.dropFirst(end * 2)
    }

    private func best(around at: Int) -> Int {
        var best = at, score = -Float.infinity
        for start in stride(from: max(0, at - Self.reach), through: at + Self.reach, by: 4) {
            var same: Float = 0, power: Float = 1
            for i in stride(from: 0, to: Self.step, by: 6) {
                let a = Float(tail[i * 2]) + Float(tail[i * 2 + 1]), b = Float(input[(start + i) * 2]) + Float(input[(start + i) * 2 + 1])
                same += a * b
                power += b * b
            }
            let value = same / power.squareRoot()
            if value > score { score = value; best = start }
        }
        return best
    }
}
