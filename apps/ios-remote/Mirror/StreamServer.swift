import EkaRemoteCore
import Foundation
import Network

/// Canlı akışı yalnız televizyonun adresine veren küçük HTTP sunucusu. Bütün çağrılar ve olaylar verilen kuyruktadır.
final class StreamServer {
    private final class Viewer {
        let connection: NWConnection
        var first: Double?, waitsKey = true, pending = 0
        init(_ connection: NWConnection) { self.connection = connection }
    }

    /// Adres her yayında değişir; bilmeyen açamaz.
    let path = "/ekran-\(UUID().uuidString.lowercased()).ts"
    var form = Renderer.Form.all[0]
    var note: ((String) -> Void)?
    /// Yeni izleyici geldi ya da biri geride kaldı: anahtar kare gerekir.
    var onNeedsKey: (() -> Void)?

    private let host: String, queue: DispatchQueue, listener: NWListener
    private var onReady: ((UInt16?) -> Void)?
    private var viewers: [ObjectIdentifier: Viewer] = [:]
    /// Televizyon veriyi topluca okur; bu kadarı gönderilmeyi bekleyebilir.
    private static let limit = 3_000_000

    init(host: String, queue: DispatchQueue, ready: @escaping (UInt16?) -> Void) throws {
        self.host = host
        self.queue = queue
        onReady = ready
        let tcp = NWProtocolTCP.Options()
        tcp.noDelay = true
        let parameters = NWParameters(tls: nil, tcp: tcp)
        // Wi-Fi görüntüyü öbür trafiğin önüne alsın.
        parameters.serviceClass = .interactiveVideo
        (parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
        listener = try NWListener(using: parameters)
        listener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready: self?.opened(self?.listener.port?.rawValue)
            case .failed, .cancelled: self?.opened(nil)
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] in self?.accept($0) }
        listener.start(queue: queue)
    }

    private func opened(_ port: UInt16?) {
        onReady?(port)
        onReady = nil
    }

    /// Televizyon akışı en az bir kez istedi.
    private(set) var wasAsked = false
    var hasViewer: Bool { !viewers.isEmpty }
    /// Son bağlanan televizyona giden ilk karenin akış zamanı.
    var firstTime: Double? { viewers.values.compactMap(\.first).max() }

    func send(picture bytes: [UInt8], isKey: Bool, time: Double) {
        var late = false
        let bytes = Data(bytes)
        for viewer in viewers.values {
            if viewer.pending > Self.limit { viewer.waitsKey = true; continue }
            if viewer.waitsKey {
                guard isKey else { late = true; continue }
                viewer.waitsKey = false
                if viewer.first == nil { viewer.first = time }
            }
            send(bytes, to: viewer)
        }
        if late { onNeedsKey?() }
    }

    func send(sound bytes: [UInt8]) {
        let bytes = Data(bytes)
        for viewer in viewers.values where !viewer.waitsKey && viewer.pending <= Self.limit { send(bytes, to: viewer) }
    }

    /// Gönderilmeyi bekleyen verinin son sorudan beri en büyüğü; ağın yetişip yetişmediğini gösterir.
    private var backlog = 0
    func takeBacklog() -> Int { defer { backlog = 0 }; return backlog }

    /// Televizyon akışı baştan açacak: eskiler bırakılır.
    func restart() {
        wasAsked = false
        viewers.values.forEach { $0.connection.stateUpdateHandler = nil; $0.connection.cancel() }
        viewers = [:]
    }

    func close() {
        listener.stateUpdateHandler = nil
        listener.newConnectionHandler = nil
        listener.cancel()
        viewers.values.forEach { $0.connection.cancel() }
        viewers = [:]
    }

    private func send(_ bytes: Data, to viewer: Viewer) {
        viewer.pending += bytes.count
        backlog = max(backlog, viewer.pending)
        viewer.connection.send(content: bytes, completion: .contentProcessed { [weak self, weak viewer] error in
            guard let viewer else { return }
            viewer.pending -= bytes.count
            if error != nil { self?.drop(viewer.connection) }
        })
    }

    private func drop(_ connection: NWConnection) {
        connection.stateUpdateHandler = nil
        connection.cancel()
        if viewers.removeValue(forKey: ObjectIdentifier(connection)) != nil { note?("televizyon akıştan ayrıldı") }
    }

    private func accept(_ connection: NWConnection) {
        guard case .hostPort(let from, _) = connection.endpoint, String("\(from)".prefix { $0 != "%" }) == host, viewers.count < 4 else { connection.cancel(); return }
        connection.stateUpdateHandler = { [weak self] state in
            if case .failed = state { self?.drop(connection) }
        }
        connection.start(queue: queue)
        read(connection, Data())
    }

    private func read(_ connection: NWConnection, _ before: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data, _, ended, error in
            guard let self else { return }
            let request = before + (data ?? Data())
            if self.viewers[ObjectIdentifier(connection)] != nil {
                // İzleyici bir şey yazmaz; okumak yalnız ayrıldığını anlamak içindir.
                if ended || error != nil { self.drop(connection) } else { self.read(connection, Data()) }
            } else if let end = request.range(of: Data("\r\n\r\n".utf8)) {
                self.answer(connection, String(decoding: request[..<end.lowerBound], as: UTF8.self))
            } else if ended || error != nil || request.count > 8192 {
                connection.cancel()
            } else {
                self.read(connection, request)
            }
        }
    }

    private func answer(_ connection: NWConnection, _ request: String) {
        let lines = request.components(separatedBy: "\r\n"), words = lines[0].split(separator: " ")
        note?("istek: " + lines.map { $0.replacingOccurrences(of: path, with: "/ekran") }.filter { !$0.lowercased().hasPrefix("user-agent") && !$0.lowercased().hasPrefix("host") }.joined(separator: " | "))
        guard words.count >= 2, words[0] == "GET" || words[0] == "HEAD", words[1].hasSuffix(path) else {
            connection.send(content: Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8), completion: .contentProcessed { _ in connection.cancel() })
            return
        }
        wasAsked = true
        let head = "\(form.http) 200 OK\r\nContent-Type: \(form.mime)\r\ncontentFeatures.dlna.org: \(form.features)\r\ntransferMode.dlna.org: Streaming\r\n"
            + (form.length.map { "Content-Length: \($0)\r\n" } ?? "")
            + "Cache-Control: no-cache\r\nConnection: close\r\nServer: iOS UPnP/1.0 EkaTV/1.0\r\n\r\n"
        if words[0] == "HEAD" {
            connection.send(content: Data(head.utf8), completion: .contentProcessed { _ in connection.cancel() })
            return
        }
        let viewer = Viewer(connection)
        viewers[ObjectIdentifier(connection)] = viewer
        send(Data(head.utf8), to: viewer)
        onNeedsKey?()
        read(connection, Data())
    }
}
