import Foundation

/// Akışın saati. Hızı 1'in altına inince televizyona saniyede bir saniyeden az görüntü gider; televizyon kendi hızında oynattığı için
/// biriktirdiği fazlalık erir ve görüntü telefona yaklaşır.
public struct StreamClock {
    public private(set) var rate = 1.0
    private var wall: Double, media = 0.0

    public init(start: Double) { wall = start }

    public func time(at now: Double) -> Double { media + (now - wall) * rate }

    public mutating func change(rate new: Double, at now: Double) {
        media = time(at: now)
        wall = now
        rate = new
    }
}

/// Televizyonun kaç saniye geriden oynattığını ölçer ve akış saatinin hızını seçer.
public struct LatencyControl {
    static let slow = 0.85, limit = 3.0

    public private(set) var delay: Double?
    public private(set) var rate = 1.0
    /// Görüntü bu kadar saniyedir ilerlemiyor.
    public private(set) var frozen = 0.0
    public private(set) var target: Double
    private var gaveUp = false
    private var samples: [Double] = []
    private var last: (position: Double, seen: Double)?
    private var moved = 0.0
    private var precise = false

    /// target: televizyonun takılmadan dayandığı bilinen gecikme.
    public init(target: Double = 1.9) { self.target = target }

    /// position: televizyonun söylediği yer. first: televizyona giden ilk karenin akış zamanı. clock: sorunun ortasındaki saat.
    public mutating func add(position: Double, first: Double, now: Double, clock: StreamClock) {
        defer { if last?.position != position { moved = now; last = (position, now) } else { last?.seen = now } }
        if position != position.rounded() { precise = true }
        guard let previous = last else { moved = now; return }
        if position == previous.position {
            // Oynatıcı takıldı: tampon bu kadar küçülmeye dayanmıyor.
            if frozen <= 2.5, now - moved > 2.5 { samples = []; raise(0.4) }
            frozen = now - moved
            return
        }
        frozen = 0
        guard position > previous.position, position - previous.position < 3 else { samples = []; return }
        // Tam saniye söyleyen televizyonda saniye iki sorunun arasında değişmiştir.
        let sample = clock.time(at: precise ? now : (previous.seen + now) / 2) - first - position
        if let delay, samples.count >= 3, sample > delay + (precise ? 0.4 : 0.7) { samples = []; raise(0.3) }
        // Tam saniye söyleyen televizyonda örnek seyrek gelir; çok beklenirse hedefin altına kaçılır.
        samples = (samples + [sample]).suffix(precise ? 5 : 3)
        let middle = samples.sorted()[samples.count / 2]
        delay = middle
        guard samples.count >= 3, !gaveUp else { return }
        if middle > target + 0.5 { rate = Self.slow } else if middle < target + 0.2 { rate = 1 }
    }

    /// Televizyon kısa süre yüklemeye geçti: yedeği az geliyor. Beklerken gecikme kendiliğinden büyür, yeniden küçültülmez.
    public mutating func stalled() { samples = []; raise(0.3) }

    private mutating func raise(_ step: Double) {
        rate = 1
        target += step
        if target > Self.limit { gaveUp = true }
    }
}
