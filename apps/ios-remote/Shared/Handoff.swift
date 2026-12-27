import EkaRemoteCore
import Foundation
import Security

/// Uygulama ile ekran yayını eklentisi ayrı çalışır; ortak anahtarlıktan haberleşirler. Televizyonun adresi eklentiye, eklentinin günlüğü uygulamaya geçer.
enum Handoff {
    struct Target: Codable, Equatable { let host: String; var player: TelevisionPlayer? }

    static var target: Target? {
        get { read("televizyon").flatMap { try? JSONDecoder().decode(Target.self, from: $0) } }
        set { write("televizyon", newValue.flatMap { try? JSONEncoder().encode($0) }) }
    }
    /// Yansıtmanın durumu; "oynuyor" yalnızca televizyon oynattığını söyleyince yazılır.
    enum Phase: String { case off, opening, playing }
    static var phase: Phase {
        get { read("durum").flatMap { Phase(rawValue: String(decoding: $0, as: UTF8.self)) } ?? .off }
        set { write("durum", Data(newValue.rawValue.utf8)) }
    }
    /// Televizyonun takılmadan dayandığı gecikme, saniye. Takıldıkça büyür, sonraki yansıtma oradan başlar.
    static var delay: Double {
        get { read("gecikme").flatMap { Double(String(decoding: $0, as: UTF8.self)) } ?? 1.9 }
        set { write("gecikme", Data(String(newValue).utf8)) }
    }
    /// Televizyonun akışı en son açtığı yol.
    static var way: Int {
        get { read("yol").flatMap { Int(String(decoding: $0, as: UTF8.self)) } ?? 0 }
        set { write("yol", Data(String(newValue).utf8)) }
    }
    static var sound: SoundKind {
        get { read("ses").flatMap { SoundKind(rawValue: String(decoding: $0, as: UTF8.self)) } ?? .mp2 }
        set { write("ses", Data(newValue.rawValue.utf8)) }
    }
    static var log: String {
        get { read("gunluk").map { String(decoding: $0, as: UTF8.self) } ?? "" }
        set { write("gunluk", Data(newValue.utf8)) }
    }

    private static func query(_ name: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "ekatv.yansit", kSecAttrAccount: name]
    }

    private static func read(_ name: String) -> Data? {
        var found: CFTypeRef?
        SecItemCopyMatching(query(name).merging([kSecReturnData: true]) { $1 } as CFDictionary, &found)
        return found as? Data
    }

    private static func write(_ name: String, _ data: Data?) {
        guard let data else { SecItemDelete(query(name) as CFDictionary); return }
        let value: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(query(name) as CFDictionary, value as CFDictionary) == errSecItemNotFound {
            SecItemAdd(query(name).merging(value) { $1 } as CFDictionary, nil)
        }
    }
}
