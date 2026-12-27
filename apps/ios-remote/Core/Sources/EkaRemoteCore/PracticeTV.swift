/// Televizyonsuz deneme: tuşların ne yapacağını gösteren sanal televizyon. Ağa hiçbir şey göndermez.
public struct PracticeTV: Equatable, Sendable {
    public private(set) var isOn = true
    public private(set) var channel = 1
    public private(set) var volume = 12
    public private(set) var isMuted = false
    /// Etkisi kanal ya da ses olmayan son tuş; sanal ekranda yazar.
    public private(set) var lastKey: TVKey?
    private var typed = ""

    public init() {}

    /// Gerçek kanal adı kullanılmaz. Adlar çeviri dosyasının anahtarıdır.
    public static let channels: ChannelList = {
        var list = ChannelList()
        for (index, name) in ["Haber", "Spor", "Belgesel", "Müzik", "Sinema", "Çocuk", "Yemek", "Doğa"].enumerated() {
            if let channel = Channel(number: index + 1, name: name) { list.add(channel) }
        }
        return list
    }()

    /// Kapalıyken tuşlar bir şey yapmaz; gerçek televizyon da kapalıyken yanıt vermez.
    @discardableResult
    public mutating func press(_ key: TVKey) -> Bool {
        guard isOn else { return false }
        lastKey = nil
        if let digit = key.digit {
            typed = String((typed + String(digit)).suffix(4))
            return true
        }
        let number = Int(typed) ?? 0
        typed = ""
        switch key {
        case .ok where number > 0: channel = number
        case .volumeUp: volume = min(100, volume + 1); isMuted = false
        case .volumeDown: volume = max(0, volume - 1); isMuted = false
        case .mute: isMuted.toggle()
        case .channelUp: step(1)
        case .channelDown: step(-1)
        case .powerOff: isOn = false
        default: lastKey = key
        }
        return true
    }

    private mutating func step(_ way: Int) {
        let numbers = Self.channels.channels.map(\.number)
        let index = numbers.firstIndex(of: channel) ?? (way > 0 ? -1 : 0)
        channel = numbers[(index + way + numbers.count) % numbers.count]
    }
}
