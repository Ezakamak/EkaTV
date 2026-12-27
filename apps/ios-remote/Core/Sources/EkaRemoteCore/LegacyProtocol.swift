import Foundation

/// Samsung'un 2010–2013 modellerinde TCP 55000'de konuşulan kumanda protokolü.
///
/// Düzen ve yanıt anlamları için kaynaklar: docs/research/02-ticker-lifecycle.md §2.2.
public enum LegacyProtocol {
    public static let port: UInt16 = 55000

    /// Televizyona "ben kimim" diyen ilk paket. Televizyon kimliği tanımıyorsa ekranda onay ister.
    public static func handshake(address: String, identifier: String, name: String) -> Data {
        frame(Data([0x64, 0x00]) + encoded(address) + encoded(identifier) + encoded(name))
    }

    public static func press(_ key: TVKey) -> Data {
        frame(Data([0x00, 0x00, 0x00]) + encoded(key.rawValue))
    }

    /// 0x00, boş uygulama adı, uzunluğuyla yük.
    static func frame(_ payload: Data) -> Data { Data([0x00, 0x00, 0x00]) + sized(payload) }

    static func encoded(_ text: String) -> Data { sized(Data(text.utf8).base64EncodedData()) }

    static func sized(_ data: Data) -> Data {
        precondition(data.count <= 0xFFFF)
        return Data([UInt8(data.count & 0xFF), UInt8(data.count >> 8)]) + data
    }

    public enum Reply: Equatable, Sendable {
        case granted, denied, waitingForApproval, cancelled, keyAccepted
        case unknown(Data)

        public init(payload: Data) {
            let bytes = [UInt8](payload)
            if bytes == [0x64, 0x00, 0x01, 0x00] { self = .granted }
            else if bytes == [0x64, 0x00, 0x00, 0x00] { self = .denied }
            else if bytes == [0x00, 0x00, 0x00, 0x00] { self = .keyAccepted }
            else if bytes.first == 0x0A { self = .waitingForApproval }
            else if bytes.first == 0x65 { self = .cancelled }
            else { self = .unknown(payload) }
        }
    }

    /// TCP parçaları paket sınırına uymaz; baytları biriktirip tam paketleri verir.
    public struct Reader: Sendable {
        private var buffer: [UInt8] = []
        public init() {}

        public mutating func append(_ data: Data) -> [Reply] {
            buffer += data
            var replies: [Reply] = []
            while let (payload, used) = Self.packet(in: buffer) {
                buffer.removeFirst(used)
                replies.append(Reply(payload: payload))
            }
            return replies
        }

        /// tür (1), ad uzunluğu (2, küçük uç önde), ad, yük uzunluğu (2), yük
        private static func packet(in bytes: [UInt8]) -> (Data, Int)? {
            guard bytes.count >= 3 else { return nil }
            let body = 3 + Int(bytes[1]) + Int(bytes[2]) << 8
            guard bytes.count >= body + 2 else { return nil }
            let end = body + 2 + Int(bytes[body]) + Int(bytes[body + 1]) << 8
            guard bytes.count >= end else { return nil }
            return (Data(bytes[(body + 2)..<end]), end)
        }
    }
}
