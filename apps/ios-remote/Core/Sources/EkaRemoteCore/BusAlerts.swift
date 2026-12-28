import Foundation

/// "240 — 5 dakika kaldı" haberi.
public struct BusAlert: Equatable, Sendable {
    public let watch: BusWatch, bus: Bus
    /// Seçilen eşik: 15, 10, 5 ya da 3 dakika.
    public let minutes: Int
    /// Eşiğin geçildiği ya da geçileceği an.
    public let date: Date
    /// Aynı araç, aynı sefer ve aynı eşik için değişmez.
    public let id: String
    /// Ondan sonraki araç.
    public let next: Date?
}

/// Her araç için her eşik bir kez haber verilir. Aynı araç bir sonraki turunda yeniden sayılır.
public struct BusAlerts: Codable, Sendable {
    private struct Told: Codable { var trip: Int, minutes: Set<Int>, arrival: Date, seen: Date }
    private var told: [String: Told] = [:]
    private static let newTrip = 25 * 60.0, forget = 6 * 3600.0

    public init() {}

    /// Yeni cevaptan çıkan haberler. now: önceki haberler zamanında verilmişse, eşiği geçilmiş olanların yalnız en yakını döner.
    public mutating func due(_ watch: BusWatch, _ board: BusBoard, now: Date) -> [BusAlert] {
        told = told.filter { now.timeIntervalSince($0.value.seen) < Self.forget }
        // Eski cevapla haber verilmez.
        guard Freshness(fetchedAt: board.fetchedAt, now: now) != .old else { return [] }
        let coming = board.coming(watch.line.code, at: now)
        return coming.enumerated().compactMap { index, bus in
            let key = watch.id + "/" + bus.id, arrival = bus.arrival!
            var known = told[key] ?? Told(trip: 0, minutes: [], arrival: arrival, seen: now)
            if arrival.timeIntervalSince(known.arrival) > Self.newTrip { known.trip += 1; known.minutes = [] }
            (known.arrival, known.seen) = (arrival, now)
            defer { told[key] = known }
            let passed = watch.minutes.filter { arrival.timeIntervalSince(now) <= Double($0) * 60 }
            guard let closest = passed.min(), !known.minutes.contains(closest) else { return nil }
            known.minutes.formUnion(passed)
            return BusAlert(watch: watch, bus: bus, minutes: closest, date: now, id: "\(key)/\(known.trip)/\(closest)", next: Self.next(coming, index))
        }
    }

    /// Uygulama uyurken verilecek haberler: bilinen varışlara göre, daha gelmemiş eşikler. Verilmişler yinelenmez.
    public func ahead(_ watch: BusWatch, _ board: BusBoard, now: Date) -> [BusAlert] {
        let coming = board.coming(watch.line.code, at: now)
        return coming.enumerated().flatMap { index, bus -> [BusAlert] in
            let key = watch.id + "/" + bus.id, known = told[key]
            return watch.minutes.compactMap { minutes in
                let date = bus.arrival!.addingTimeInterval(-Double(minutes) * 60)
                guard date > now.addingTimeInterval(5), known?.minutes.contains(minutes) != true else { return nil }
                return BusAlert(watch: watch, bus: bus, minutes: minutes, date: date, id: "\(key)/\(known?.trip ?? 0)/\(minutes)", next: Self.next(coming, index))
            }
        }.sorted { $0.date < $1.date }
    }

    private static func next(_ coming: [Bus], _ index: Int) -> Date? { index + 1 < coming.count ? coming[index + 1].arrival : nil }
}

/// Ne sıklıkla sorulacağı. Yaklaşan araç yoksa seyrek, hata olunca giderek seyrek.
public enum BusPace {
    public static func wait(nearest arrival: Date?, now: Date, failures: Int) -> Double {
        if failures > 0 { return min(300, 20 * pow(2, Double(min(failures, 5) - 1))) }
        guard let minutes = arrival.map({ $0.timeIntervalSince(now) / 60 }) else { return 90 }
        return minutes < 6 ? 20 : minutes < 16 ? 30 : 60
    }
}
