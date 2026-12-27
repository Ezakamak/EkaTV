/// Eski Samsung kumanda protokolünün tuş adları (2010–2013, TCP 55000).
public enum TVKey: String, CaseIterable, Sendable {
    case up = "KEY_UP", down = "KEY_DOWN", left = "KEY_LEFT", right = "KEY_RIGHT", ok = "KEY_ENTER"
    case back = "KEY_RETURN", exit = "KEY_EXIT", smartHub = "KEY_CONTENTS", powerOff = "KEY_POWEROFF"
    case volumeUp = "KEY_VOLUP", volumeDown = "KEY_VOLDOWN", mute = "KEY_MUTE"
    case channelUp = "KEY_CHUP", channelDown = "KEY_CHDOWN", channelList = "KEY_CH_LIST"
    case guide = "KEY_GUIDE", info = "KEY_INFO", source = "KEY_SOURCE", tools = "KEY_TOOLS"
    case red = "KEY_RED", green = "KEY_GREEN", yellow = "KEY_YELLOW", blue = "KEY_CYAN"
    case digit0 = "KEY_0", digit1 = "KEY_1", digit2 = "KEY_2", digit3 = "KEY_3", digit4 = "KEY_4"
    case digit5 = "KEY_5", digit6 = "KEY_6", digit7 = "KEY_7", digit8 = "KEY_8", digit9 = "KEY_9"

    /// Türkçe adı; uygulamadaki çeviri dosyasının da anahtarıdır.
    public var title: String {
        switch self {
        case .up: return "Yukarı"
        case .down: return "Aşağı"
        case .left: return "Sol"
        case .right: return "Sağ"
        case .ok: return "Tamam"
        case .back: return "Geri"
        case .exit: return "Çık"
        case .smartHub: return "Smart Hub"
        case .powerOff: return "Kapat"
        case .volumeUp: return "Ses +"
        case .volumeDown: return "Ses −"
        case .mute: return "Sessiz"
        case .channelUp: return "Kanal +"
        case .channelDown: return "Kanal −"
        case .channelList: return "Liste"
        case .guide: return "Rehber"
        case .info: return "Bilgi"
        case .source: return "Kaynak"
        case .tools: return "Araçlar"
        case .red: return "Kırmızı"
        case .green: return "Yeşil"
        case .yellow: return "Sarı"
        case .blue: return "Mavi"
        default: return String(rawValue.dropFirst(4))
        }
    }

    public var digit: Int? { Int(rawValue.dropFirst(4)) }

    /// Kanal numarasının tuş dizisi; sondaki Tamam, televizyonun beklemeden geçmesi içindir.
    public static func channel(_ number: Int) -> [TVKey] {
        guard (1...9999).contains(number) else { return [] }
        return String(number).compactMap { TVKey(rawValue: "KEY_\($0)") } + [.ok]
    }
}
