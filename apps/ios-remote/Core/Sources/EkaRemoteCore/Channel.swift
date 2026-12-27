import Foundation

/// Elle eklenen ya da televizyondan gelen kanal. Televizyondaki listeye dokunulmaz.
public struct Channel: Codable, Equatable, Identifiable, Sendable {
    public var number: Int
    public var name: String
    public var id: Int { number }

    public init?(number: Int, name: String) {
        let name = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(30))
        guard (1...9999).contains(number), !name.isEmpty else { return nil }
        self.number = number
        self.name = name
    }
}

public struct ChannelList: Codable, Equatable, Sendable {
    /// Kullanıcının sırası; ilk üçü ana ekrandaki hızlı kanallardır.
    public private(set) var channels: [Channel] = []
    public init() {}

    public var quick: [Channel] { Array(channels.prefix(3)) }

    /// Numara zaten varsa adı değişir, yeri değişmez.
    public mutating func add(_ channel: Channel) {
        if let index = channels.firstIndex(where: { $0.number == channel.number }) { channels[index] = channel }
        else { channels.append(channel) }
    }

    public mutating func remove(_ number: Int) { channels.removeAll { $0.number == number } }

    public mutating func moveToTop(_ number: Int) {
        guard let index = channels.firstIndex(where: { $0.number == number }) else { return }
        channels.insert(channels.remove(at: index), at: 0)
    }

    /// Televizyondan gelen liste geçerlidir. Kısayollar yerinde kalır; sırası değişmişse numarası addan bulunur.
    /// Televizyonun ad vermediği kanalda kullanıcının yazdığı ad korunur.
    public mutating func replace(with fresh: [Channel]) {
        let known = Set(fresh.map { Self.fold($0.name) })
        let report = fresh.map { item in
            guard item.name == ChannelReport.unnamed, let mine = channels.first(where: { $0.number == item.number }),
                  !known.contains(Self.fold(mine.name)) else { return item }
            return mine
        }
        let named = Dictionary(grouping: report.filter { $0.name != ChannelReport.unnamed }) { Self.fold($0.name) }
        let numbers = Set(report.map(\.number))
        var kept: [Channel] = []
        for old in quick {
            let same = named[Self.fold(old.name)] ?? []
            let new = same.count == 1 ? same[0] : (numbers.contains(old.number) ? old : nil)
            if let new, !kept.contains(where: { $0.number == new.number }) { kept.append(new) }
        }
        channels = kept + report.filter { item in !kept.contains { $0.number == item.number } }.sorted { $0.number < $1.number }
    }

    /// Uygulama bir kanalı saklanandan başka adla gösteriyorsa o adı verir; aranan, ekranda görünendir.
    public func matching(_ query: String, name: (Channel) -> String = { $0.name }) -> [Channel] {
        let query = Self.fold(query.trimmingCharacters(in: .whitespacesAndNewlines))
        return query.isEmpty ? channels : channels.filter { Self.fold("\($0.number) \(name($0))").contains(query) }
    }

    /// "İ/I/ı/i" ayrımı, aksan ve başka dilin rakamları aramayı bozmasın.
    static func fold(_ text: String) -> String {
        text.westernDigits.replacingOccurrences(of: "ı", with: "i")
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en_US"))
            .replacingOccurrences(of: "ı", with: "i")
    }
}
