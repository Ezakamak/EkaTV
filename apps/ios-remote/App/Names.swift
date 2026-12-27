import EkaRemoteCore
import Foundation

/// Çekirdekteki sabit adlar Türkçedir ve çeviri dosyasının anahtarıdır; ekranda uygulamanın dilinde görünür.
private func translated(_ name: String) -> String {
    Bundle.main.localizedString(forKey: name, value: nil, table: nil)
}

extension TVKey {
    var label: String { translated(title) }
}

extension Channel {
    /// Kullanıcının ya da televizyonun verdiği ad çevrilmez.
    var label: String { name == ChannelReport.unnamed ? translated(name) : name }
}

extension PracticeTV {
    /// Örnek kanallar, uygulamanın dilinde.
    static var samples: ChannelList {
        var list = channels
        for var channel in list.channels {
            channel.name = translated(channel.name)
            list.add(channel)
        }
        return list
    }
}
