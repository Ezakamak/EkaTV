import Foundation

/// EkaTV'nin "Kanal adlarını gönder" ile yolladığı metin: numara, ad, yayın kimliği, logo; sekmeyle ayrılır.
public enum ChannelReport {
    /// Listede bu adla saklanır; ekranda uygulamanın dilinde görünür.
    public static let unnamed = "Adsız kanal"

    public static func parse(_ text: String) -> [Channel]? {
        let lines = text.split(whereSeparator: \.isNewline)
        guard let title = lines.first, title.hasPrefix("EkaTV kanal adları") else { return nil }
        var seen = Set<Int>()
        let channels = lines.dropFirst().prefix(5000).compactMap { line -> Channel? in
            let fields = line.split(separator: "\t", omittingEmptySubsequences: false)
            guard fields.count >= 2, let number = Int(fields[0]), !seen.contains(number) else { return nil }
            let name = fields[1] == "(ad yok)" ? unnamed : String(fields[1].filter { character in
                !character.unicodeScalars.contains { $0.properties.generalCategory == .control }
            })
            guard let channel = Channel(number: number, name: name) else { return nil }
            seen.insert(number)
            return channel
        }
        return channels.isEmpty ? nil : channels
    }
}

/// Tek istek okuyan küçük HTTP çözücü. Yalnız EkaTV'nin gönderdiği isteği kabul eder.
public struct ReportRequest {
    public enum Result: Equatable { case more, preflight, body(String), refuse(Int) }
    public static let limit = 256 * 1024

    private var data = Data()
    public init() {}

    public mutating func append(_ part: Data) -> Result {
        data.append(part)
        guard let end = data.range(of: Data("\r\n\r\n".utf8)) else { return data.count > 16 * 1024 ? .refuse(431) : .more }
        let lines = String(decoding: data[data.startIndex..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let first = lines[0].split(separator: " ")
        guard first.count == 3, first[1] == "/ekatv/report" else { return .refuse(404) }
        if first[0] == "OPTIONS" { return .preflight }
        guard first[0] == "POST" else { return .refuse(405) }
        let length = lines.dropFirst().first { $0.lowercased().hasPrefix("content-length:") }
            .flatMap { Int($0.dropFirst("content-length:".count).trimmingCharacters(in: .whitespaces)) }
        guard let length, length > 0 else { return .refuse(411) }
        guard length <= Self.limit else { return .refuse(413) }
        let body = data[end.upperBound...]
        return body.count < length ? .more : .body(String(decoding: body.prefix(length), as: UTF8.self))
    }

    /// Televizyondaki uygulama yanıtı okuyabilsin diye CORS başlığı gerekir.
    public static func response(_ code: Int) -> Data {
        let body = code == 200 ? "{\"ok\":true}" : "{\"ok\":false}"
        return Data(("HTTP/1.0 \(code) \(code == 200 ? "OK" : "Error")\r\nContent-Type: application/json\r\nContent-Length: \(body.utf8.count)\r\n"
            + "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\n"
            + "Connection: close\r\n\r\n\(body)").utf8)
    }
}
