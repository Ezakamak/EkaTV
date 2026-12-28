import Foundation

public struct BusStop: Codable, Hashable, Identifiable, Sendable {
    public let code: String, name: String, place: String
    public let latitude: Double?, longitude: Double?
    public var id: String { code }
    /// Yakın durak aramasında uzaklık (metre) ve geçen hatlar.
    public var meters: Int?, lines: [String]

    public init(code: String, name: String, place: String = "", latitude: Double? = nil, longitude: Double? = nil, meters: Int? = nil, lines: [String] = []) {
        (self.code, self.name, self.place, self.latitude, self.longitude, self.meters, self.lines) = (code, name, place, latitude, longitude, meters, lines)
    }
}

public struct BusLine: Codable, Hashable, Identifiable, Sendable {
    public let code: String, name: String
    public var id: String { code }
    public init(code: String, name: String) { (self.code, self.name) = (code, name) }
}

public enum Crowd: String, Codable, Sendable { case low, medium, high }

/// Yolda olan, konumu bilinen araç.
public struct Bus: Codable, Hashable, Identifiable, Sendable {
    public let line: String, lineName: String
    /// Plaka; yoksa araç numarası.
    public let id: String
    public let plate: String?, vehicle: String?
    public let latitude: Double?, longitude: Double?, heading: Double?, speed: Int?
    /// Durağa tahmini varış. Geçtiyse ya da bilinmiyorsa nil.
    public let arrival: Date?
    /// Durağa kaç durak kaldı.
    public let stopsAway: Int?
    public let hasPassed: Bool
    public let crowd: Crowd?
    public let features: [String]
    /// Aracın konumunu en son bildirdiği an.
    public let locatedAt: Date?

    public init(line: String, lineName: String = "", id: String, plate: String? = nil, vehicle: String? = nil, latitude: Double? = nil, longitude: Double? = nil, heading: Double? = nil, speed: Int? = nil,
                arrival: Date? = nil, stopsAway: Int? = nil, hasPassed: Bool = false, crowd: Crowd? = nil, features: [String] = [], locatedAt: Date? = nil) {
        (self.line, self.lineName, self.id, self.plate, self.vehicle, self.latitude, self.longitude) = (line, lineName, id, plate, vehicle, latitude, longitude)
        (self.heading, self.speed, self.arrival, self.stopsAway, self.hasPassed, self.crowd, self.features, self.locatedAt) = (heading, speed, arrival, stopsAway, hasPassed, crowd, features, locatedAt)
    }
}

/// Tarifedeki kalkış: hattın ilk durağından. Canlı bilgi değildir.
public struct Departure: Codable, Hashable, Sendable {
    public let line: String, lineName: String
    public let time: Date?
    /// EGO'nun yazısı; saat okunamazsa olduğu gibi gösterilir.
    public let note: String
    public init(line: String, lineName: String, time: Date?, note: String) { (self.line, self.lineName, self.time, self.note) = (line, lineName, time, note) }
}

/// Bir durağın ya da duraktaki bir hattın cevabı.
public struct BusBoard: Codable, Hashable, Sendable {
    public var buses: [Bus], departures: [Departure]
    public let fetchedAt: Date

    public init(buses: [Bus], departures: [Departure], fetchedAt: Date) { (self.buses, self.departures, self.fetchedAt) = (buses, departures, fetchedAt) }

    /// Durağa yaklaşanlar, yakından uzağa. line verilmezse bütün hatlar.
    public func coming(_ line: String? = nil, at now: Date) -> [Bus] {
        buses.filter { bus in (line == nil || bus.line == line) && !bus.hasPassed && bus.arrival.map { $0 > now.addingTimeInterval(-60) } == true }
            .sorted { $0.arrival! < $1.arrival! }
    }
    public func departure(_ line: String) -> Departure? { departures.first { $0.line == line } }
}

/// Verinin ne kadar taze olduğu. Eski bilgi canlı gibi gösterilmez.
public enum Freshness: Equatable, Sendable {
    case live, aging, old
    public static let agingAfter = 75.0, oldAfter = 180.0

    public init(fetchedAt: Date, now: Date) {
        let age = now.timeIntervalSince(fetchedAt)
        self = age < Self.agingAfter ? .live : age < Self.oldAfter ? .aging : .old
    }
}

/// Kaydedilen durak ve hat.
public struct BusWatch: Codable, Hashable, Identifiable, Sendable {
    public var stop: BusStop
    public var line: BusLine
    /// Kaç dakika kala haber verilsin; boşsa bildirim yok.
    public var minutes: Set<Int>
    /// Televizyona da gönderilsin.
    public var onTelevision: Bool
    public var id: String { stop.code + "/" + line.code }
    public static let choices = [15, 10, 5, 3]

    public init(stop: BusStop, line: BusLine, minutes: Set<Int> = [10, 5], onTelevision: Bool = true) {
        (self.stop, self.line, self.minutes, self.onTelevision) = (stop, line, minutes, onTelevision)
    }
}
