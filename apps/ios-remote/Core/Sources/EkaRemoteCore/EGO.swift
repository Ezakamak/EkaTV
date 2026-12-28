import Foundation

/// EGO'nun otobüs servisinin adresleri ve cevapları. Servis belgesizdir, anahtar istemez; uygulama kendini kendi adıyla tanıtır.
public enum EGO {
    public enum Problem: Error, Equatable, Sendable { case unreadable, refused(String) }

    static let host = "https://egocptsrvand.ego.gov.tr/"
    static let zone = TimeZone(identifier: "Europe/Istanbul")!

    // MARK: Adresler

    /// Duraktan geçen hatların tümü; her hattan bir satır.
    public static func stop(_ code: String) -> URL { url("mblSrv14/service.asp", ["FNC": "Otobusler", "VER": "3.1.0", "LAN": "tr", "DURAK": code]) }
    /// Bir hattaki bütün araçlar, varışları bu durağa göre.
    public static func line(_ line: String, at stop: String) -> URL { url("mblSrv14/service.asp", ["FNC": "Otobus", "VER": "3.1.0", "LAN": "tr", "HAT": line, "DURAK": stop]) }
    /// Durak adı ya da numarasıyla arama.
    public static func search(stops query: String) -> URL { url("hibrit/action.asp", ["FNC": "Duraklar", "QUERY": query]) }
    public static func nearby(latitude: Double, longitude: Double, meters: Int) -> URL {
        url("hibrit/action.asp", ["FNC": "YakinDuraklar", "LAT": String(format: "%.5f", latitude), "LNG": String(format: "%.5f", longitude), "MSF": String(meters)])
    }
    public static func lines(through stop: String) -> URL { url("hibrit/action.asp", ["FNC": "DuraktanGecenHatlar", "KOD": stop]) }
    /// Hattın durakları, sırayla ve konumlarıyla.
    public static func route(_ line: String) -> URL { url("hibrit/act.asp", ["FNC": "HatBilgileri", "YOL": "TRUE", "KOD": line]) }
    /// Hattın bu duraktan tarifedeki geçişleri; yalnız bugünün türü (hafta içi, cumartesi, pazar).
    public static func timetable(_ line: String, at stop: String) -> URL { url("hibrit/action.asp", ["FNC": "DuraktanGecisSaatleri", "HAT": line, "DURAK": stop]) }

    private static func url(_ path: String, _ items: [String: String]) -> URL {
        var parts = URLComponents(string: host + path)!
        parts.queryItems = items.sorted { ($0.key == "FNC" ? "" : $0.key) < ($1.key == "FNC" ? "" : $1.key) }.map { URLQueryItem(name: $0.key, value: $0.value) }
        return parts.url!
    }

    // MARK: Cevaplar

    /// now: cevabın geldiği an.
    public static func board(_ data: Data, now: Date) throws -> BusBoard {
        var buses: [Bus] = [], departures: [Departure] = []
        for row in try table(data) {
            let line = text(row["hat_kod"]) ?? text(row["hat_no"]) ?? "", name = title(text(row["hat_ad"]) ?? "")
            guard !line.isEmpty else { continue }
            let vehicle = text(row["arac_no"]).flatMap { $0 == "-" ? nil : $0 }, plate = text(row["plaka_no"])
            if let id = plate ?? vehicle { buses.append(bus(row, line, name, id, plate, vehicle, now)) } else {
                let note = (text(row["sure"]) ?? "").replacingOccurrences(of: "\n", with: " ")
                departures.append(Departure(line: line, lineName: name, time: clock(note, after: now), note: note))
            }
        }
        return BusBoard(buses: buses, departures: departures, fetchedAt: now)
    }

    private static func bus(_ row: [String: Any], _ line: String, _ name: String, _ id: String, _ plate: String?, _ vehicle: String?, _ now: Date) -> Bus {
        let seconds = number(row["saniye"]), own = number(row["durak_sira_no"]), mine = number(row["secili_durak_sira_no"])
        let away = own.flatMap { own in mine.map { Int($0 - own) } }
        let passed = text(row["durum"]) == "gecti" || seconds.map { $0 >= 999_999 } == true || away.map { $0 < 0 } == true
        let arrival = passed ? nil : seconds.flatMap { $0 >= 0 && $0 < 6 * 3600 ? now.addingTimeInterval($0) : nil }
        // Ankara'nın dışına düşen konum (0,0 gibi) cihaz arızasıdır.
        let latitude = number(row["lat"]).flatMap { (38.5...41).contains($0) ? $0 : nil }, longitude = number(row["lng"]).flatMap { (30.5...34.5).contains($0) ? $0 : nil }
        let located = latitude != nil && longitude != nil
        return Bus(line: line, lineName: name, id: id, plate: plate, vehicle: vehicle, latitude: located ? latitude : nil, longitude: located ? longitude : nil, heading: number(row["aci"]),
                   speed: number(row["hiz"]).map { Int($0) }, arrival: arrival, stopsAway: passed ? nil : away, hasPassed: passed, crowd: crowd(row["doluluk"]),
                   features: (text(row["detay"]) ?? "").split(whereSeparator: { ",‚".contains($0) }).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty },
                   locatedAt: text(row["konum_tarihi"]).flatMap(stamp))
    }

    /// Durak listesi. key: hat bilgisinde duraklar ayrı tablodadır.
    public static func stops(_ data: Data, key: String = "table") throws -> [BusStop] {
        try table(data, key).compactMap { row in
            // Raylı sistem durakları harfle başlar (M1); otobüs sorgusunda karşılıkları yoktur.
            guard let code = text(row["kod"]), code.allSatisfy(\.isNumber), let name = text(row["ad"]) else { return nil }
            return BusStop(code: code, name: title(name), place: text(row["konum"]) ?? "", latitude: number(row["lat"]), longitude: number(row["lng"]), meters: number(row["msf"]).map { Int($0) },
                           lines: (text(row["hatlar"]) ?? "").split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty })
        }
    }

    public static func route(_ data: Data) throws -> [BusStop] { try stops(data, key: "table_durak") }

    public static func lines(_ data: Data) throws -> [BusLine] {
        try table(data).compactMap { row in
            guard let code = text(row["kod"]) else { return nil }
            return BusLine(code: code, name: title(text(row["ad"]) ?? ""))
        }
    }

    /// Bugünün geçiş saatleri, sabahtan geceye. Gece yarısını geçen seferler (00:10) günün sonuna sayılır.
    public static func timetable(_ data: Data, now: Date) throws -> [Date] {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let day = calendar.startOfDay(for: calendar.component(.hour, from: now) < 3 ? now.addingTimeInterval(-86_400) : now)
        return try table(data).compactMap { row in
            guard let hour = number(row["saat"]), let minute = number(row["dakika"]), (0..<24).contains(hour), (0..<60).contains(minute) else { return nil }
            return calendar.date(byAdding: .minute, value: Int((hour < 3 ? hour + 24 : hour) * 60 + minute), to: day)
        }.sorted()
    }

    // MARK: Okuma

    private static func table(_ data: Data, _ key: String = "table") throws -> [[String: Any]] {
        guard !data.isEmpty, let all = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let rows = all[key] as? [[String: Any]] else { throw Problem.unreadable }
        if rows.isEmpty, text(all["status"])?.uppercased() == "FALSE" { throw Problem.refused(text(all["message"]) ?? "") }
        return rows
    }
    /// Alanlar kimi zaman yazı kimi zaman sayı gelir.
    private static func text(_ value: Any?) -> String? {
        guard let raw = (value as? String) ?? (value as? NSNumber)?.stringValue else { return nil }
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : text
    }
    private static func number(_ value: Any?) -> Double? {
        text(value).flatMap { Double($0.replacingOccurrences(of: ",", with: ".")) }.flatMap { $0.isFinite ? $0 : nil }
    }

    private static func crowd(_ value: Any?) -> Crowd? {
        let raw = text((value as? [String: Any])?["densityLevel"]) ?? text(value)
        switch raw?.lowercased(with: Locale(identifier: "tr_TR")) {
        case "boş", "az yoğun": return .low
        case "orta", "normal": return .medium
        case "dolu", "yoğun", "çok yoğun": return .high
        default: return nil
        }
    }

    /// "Sonraki Hareket Saati İlk Duraktan 23:05 / 4 dk Sonra" yazısındaki saat; geçmişse yarınki.
    private static func clock(_ note: String, after now: Date) -> Date? {
        guard let match = note.firstMatch(of: #/(\d{1,2}):(\d{2})/#), let hour = Int(match.1), let minute = Int(match.2), hour < 24, minute < 60 else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        guard let today = calendar.date(byAdding: .minute, value: hour * 60 + minute, to: calendar.startOfDay(for: now)) else { return nil }
        return today < now.addingTimeInterval(-300) ? calendar.date(byAdding: .day, value: 1, to: today) : today
    }

    private static func stamp(_ text: String) -> Date? {
        guard let match = text.firstMatch(of: #/(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2}):(\d{2})/#) else { return nil }
        let parts = DateComponents(timeZone: zone, year: Int(match.3), month: Int(match.2), day: Int(match.1), hour: Int(match.4), minute: Int(match.5), second: Int(match.6))
        return Calendar(identifier: .gregorian).date(from: parts)
    }

    /// EGO adları büyük harfle verir: "BATIKENT METRO-ÇEŞME" -> "Batıkent Metro-Çeşme".
    static func title(_ name: String) -> String {
        let turkish = Locale(identifier: "tr_TR")
        var out = "", isStart = true
        for letter in name.lowercased(with: turkish) {
            out += isStart ? String(letter).uppercased(with: turkish) : String(letter)
            isStart = !(letter.isLetter || letter.isNumber || letter == "'" || letter == "’")
        }
        return out
    }
}
