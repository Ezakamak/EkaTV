import Foundation

/// Kullanıcının elle eklediği kanal. Televizyondaki listeye dokunulmaz.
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

    public func matching(_ query: String) -> [Channel] {
        let query = Self.fold(query.trimmingCharacters(in: .whitespacesAndNewlines))
        return query.isEmpty ? channels : channels.filter { Self.fold("\($0.number) \($0.name)").contains(query) }
    }

    /// "İ/I/ı/i" ayrımı ve aksan aramayı bozmasın.
    static func fold(_ text: String) -> String {
        text.replacingOccurrences(of: "ı", with: "i")
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en_US"))
            .replacingOccurrences(of: "ı", with: "i")
    }
}
