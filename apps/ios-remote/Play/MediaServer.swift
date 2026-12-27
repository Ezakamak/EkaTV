import EkaRemoteCore
import Foundation
import Network

/// Seçilen dosyaları yalnız televizyonun adresine veren HTTP sunucusu. Bütün işler kendi kuyruğundadır.
final class MediaServer: @unchecked Sendable {
    struct Item { let file: URL, form: Renderer.Form, size: Int }

    private let queue = DispatchQueue(label: "ekatv.dosya"), host: String, listener: NWListener
    private var items: [String: Item] = [:]
    private var onReady: ((UInt16?) -> Void)?, opened = false
    private var connections: [ObjectIdentifier: NWConnection] = [:]
    private var asked: Set<String> = []

    /// Kayda her dosyanın yalnız ilk istekleri yazılır.
    private let note: @Sendable (String) -> Void
    private var noted = 0

    init(host: String, note: @escaping @Sendable (String) -> Void = { _ in }) throws {
        self.host = host
        self.note = note
        let parameters = NWParameters.tcp
        parameters.serviceClass = .interactiveVideo
        (parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
        listener = try NWListener(using: parameters)
        listener.newConnectionHandler = { [weak self] in self?.accept($0) }
    }

    /// Kapı numarası; açılamadıysa nil.
    func start() async -> UInt16? {
        await withCheckedContinuation { continuation in
            queue.async { [self] in
                onReady = { continuation.resume(returning: $0) }
                listener.stateUpdateHandler = { [weak self] state in
                    guard let self else { return }
                    switch state {
                    case .ready: self.opened = true; self.onReady?(self.listener.port?.rawValue); self.onReady = nil
                    case .failed, .cancelled: self.opened = false; self.onReady?(nil); self.onReady = nil
                    default: break
                    }
                }
                listener.start(queue: queue)
                queue.asyncAfter(deadline: .now() + 5) { [weak self] in self?.onReady?(nil); self?.onReady = nil }
            }
        }
    }

    /// Telefon uygulamayı uyutunca kapı ölür.
    var isOpen: Bool { queue.sync { opened } }

    /// Dosyayı tahmin edilemeyen bir adresle sunar; önceki dosyalar kapanır.
    func offer(_ file: URL, _ form: Renderer.Form, size: Int) -> String {
        let path = "/\(UUID().uuidString.lowercased()).\(file.pathExtension)"
        queue.sync { items = [path: Item(file: file, form: form, size: size)]; noted = 0 }
        return path
    }

    /// Televizyon bu dosyayı en az bir kez istedi mi?
    func wasAsked(_ path: String) -> Bool { queue.sync { asked.contains(path) } }

    func stop() {
        queue.async { [self] in
            items = [:]
            opened = false
            listener.cancel()
            connections.values.forEach { $0.cancel() }
            connections = [:]
        }
    }

    private func accept(_ connection: NWConnection) {
        guard case .hostPort(let from, _) = connection.endpoint, String("\(from)".prefix { $0 != "%" }) == host else { connection.cancel(); return }
        connections[ObjectIdentifier(connection)] = connection
        connection.stateUpdateHandler = { [weak self, weak connection] state in
            guard let connection else { return }
            if case .failed = state { connection.cancel() }
            if case .cancelled = state { self?.connections[ObjectIdentifier(connection)] = nil }
        }
        connection.start(queue: queue)
        read(connection, Data())
    }

    private func read(_ connection: NWConnection, _ before: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data, _, ended, error in
            let all = before + (data ?? Data())
            if let end = all.range(of: Data("\r\n\r\n".utf8)) { self?.answer(connection, String(decoding: all[..<end.lowerBound], as: UTF8.self)) }
            else if ended || error != nil || all.count > 8192 || self == nil { connection.cancel() }
            else { self?.read(connection, all) }
        }
    }

    private func answer(_ connection: NWConnection, _ text: String) {
        noted += 1
        if noted <= 6 { note("istek: " + text.components(separatedBy: "\r\n").enumerated().filter { $0 == 0 || $1.lowercased().hasPrefix("range") || $1.lowercased().contains("dlna") }.map { $1.replacingOccurrences(of: "[0-9a-f-]{36}", with: "…", options: .regularExpression) }.joined(separator: " | ")) }
        guard let request = MediaRequest(text), let item = items[request.path], let source = try? FileHandle(forReadingFrom: item.file) else {
            connection.send(content: Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8), completion: .contentProcessed { _ in connection.cancel() })
            return
        }
        asked.insert(request.path)
        let answer = request.answer(item.form, size: item.size)
        try? source.seek(toOffset: UInt64(answer.bytes.lowerBound))
        send(connection, Data(answer.head.utf8), source, left: answer.bytes.count)
    }

    /// Sıradaki parça ancak önceki gidince okunur; büyük video belleğe alınmaz.
    private func send(_ connection: NWConnection, _ part: Data, _ source: FileHandle, left: Int) {
        connection.send(content: part, completion: .contentProcessed { [weak self] error in
            guard let self, error == nil, left > 0, let next = try? source.read(upToCount: min(left, 262_144)), !next.isEmpty else {
                try? source.close()
                connection.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in connection.cancel() })
                return
            }
            self.send(connection, next, source, left: left - next.count)
        })
    }
}
