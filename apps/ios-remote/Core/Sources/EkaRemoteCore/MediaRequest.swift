import Foundation

/// Televizyonun dosya isteği. Video ve müzikte parça parça ister, ileri sarınca ortadan başlar.
public struct MediaRequest {
    public struct Answer { public let head: String, bytes: Range<Int> }

    public let path: String
    private let isHead: Bool, range: String?

    public init?(_ request: String) {
        let lines = request.components(separatedBy: "\r\n"), words = lines[0].split(separator: " ")
        guard words.count >= 2, words[0] == "GET" || words[0] == "HEAD" else { return nil }
        isHead = words[0] == "HEAD"
        path = words[1].hasPrefix("/") ? String(words[1]) : URLComponents(string: String(words[1]))?.path ?? "/"
        range = lines.first { $0.lowercased().hasPrefix("range:") }.map { $0.dropFirst(6).trimmingCharacters(in: .whitespaces).lowercased() }
    }

    public func answer(_ form: Renderer.Form, size: Int) -> Answer {
        var status = "200 OK", bytes = 0..<size, place = ""
        if let range, range.hasPrefix("bytes=") {
            let ends = range.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
            let from = ends.count == 2 ? ends[0] ?? size - min(size, ends[1] ?? 0) : size, to = ends.count == 2 && ends[0] != nil ? ends[1] ?? size - 1 : size - 1
            guard from < size, to >= from else {
                return Answer(head: "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */\(size)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", bytes: 0..<0)
            }
            bytes = from..<min(to, size - 1) + 1
            status = "206 Partial Content"
            place = "Content-Range: bytes \(bytes.lowerBound)-\(bytes.upperBound - 1)/\(size)\r\n"
        }
        let head = "HTTP/1.1 \(status)\r\nContent-Type: \(form.mime)\r\nContent-Length: \(bytes.count)\r\n\(place)Accept-Ranges: bytes\r\n"
            + "contentFeatures.dlna.org: \(form.features)\r\ntransferMode.dlna.org: \(form.kind == .photo ? "Interactive" : "Streaming")\r\nConnection: close\r\nServer: iOS UPnP/1.0 EkaTV/1.0\r\n\r\n"
        return Answer(head: head, bytes: isHead ? 0..<0 : bytes)
    }
}
