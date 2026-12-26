/// Televizyonu ararken denenecek adresler.
public enum Subnet {
    public static func parse(_ text: String) -> UInt32? {
        let parts = text.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 4 else { return nil }
        var value: UInt32 = 0
        for part in parts {
            guard part.count <= 3, part.allSatisfy({ $0.isASCII && $0.isNumber }), let byte = UInt8(part) else { return nil }
            value = value << 8 | UInt32(byte)
        }
        return value
    }

    public static func text(_ value: UInt32) -> String {
        [24, 16, 8, 0].map { String(value >> UInt32($0) & 0xFF) }.joined(separator: ".")
    }

    /// Yalnızca ev ağı adresleri: uygulama internetteki bir adrese hiç bağlanmaz.
    public static func isPrivate(_ value: UInt32) -> Bool {
        value >> 24 == 10 || value >> 20 == 0xAC1 || value >> 16 == 0xC0A8
    }

    /// Aynı ağdaki öbür adresler. /24'ten geniş ağlarda yalnızca kendi /24'ü taranır.
    public static func neighbours(of address: String, mask: String) -> [String] {
        guard let own = parse(address), let given = parse(mask), isPrivate(own) else { return [] }
        let mask = given | 0xFFFF_FF00
        let network = own & mask, broadcast = network | ~mask
        guard broadcast - network > 1 else { return [] }
        return ((network + 1)..<broadcast).filter { $0 != own }.map(text)
    }
}
