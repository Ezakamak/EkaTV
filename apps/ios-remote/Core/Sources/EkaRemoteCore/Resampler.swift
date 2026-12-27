import Foundation

/// Çift kanal sesi başka örnekleme hızına getirir. Parça sınırında kaldığı yeri taşır; yoksa her parçada yarım örnek yitip ses kayardı.
public struct Resampler {
    private let target: Double
    private var last: (Int16, Int16) = (0, 0), place = 1.0

    public init(to target: Int) { self.target = Double(target) }

    public mutating func convert(_ samples: [Int16], from source: Double) -> [Int16] {
        guard source != target else { return samples }
        let step = source / target, count = samples.count / 2
        var out: [Int16] = []
        out.reserveCapacity(Int(Double(count) / step + 2) * 2)
        // 0. sıra önceki parçanın son örneğidir.
        while place < Double(count) {
            let at = Int(place), part = place - Double(at)
            let a = at == 0 ? last : (samples[at * 2 - 2], samples[at * 2 - 1]), b = (samples[at * 2], samples[at * 2 + 1])
            out.append(Int16(Double(a.0) * (1 - part) + Double(b.0) * part))
            out.append(Int16(Double(a.1) * (1 - part) + Double(b.1) * part))
            place += step
        }
        place -= Double(count)
        if count > 0 { last = (samples[count * 2 - 2], samples[count * 2 - 1]) }
        return out
    }
}
