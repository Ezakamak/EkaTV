import Foundation
import Network

/// Televizyona kısa HTTP istekleri. Yerel adrese düz HTTP için URLSession ayrıca izin ister; burada bağlantı doğrudan kurulur.
enum LocalHTTP {
    struct Answer: Sendable { let status: Int, body: String, localAddress: String }

    static func send(_ method: String, to host: String, port: UInt16, path: String, headers: [(String, String)] = [], body: String = "", timeout: Double = 3) async -> Answer? {
        let head = ["\(method) \(path) HTTP/1.1", "HOST: \(host):\(port)", "CONNECTION: close", "CONTENT-LENGTH: \(body.utf8.count)"] + headers.map { "\($0.0): \($0.1)" }
        let exchange = Exchange(host: host, port: port, request: Data((head.joined(separator: "\r\n") + "\r\n\r\n" + body).utf8), timeout: timeout)
        return await exchange.run()
    }

    private final class Exchange: @unchecked Sendable {
        private let queue = DispatchQueue(label: "ekatv.http")
        private let connection: NWConnection
        private let request: Data, timeout: Double
        private var received = Data(), local = ""
        private var done: CheckedContinuation<Answer?, Never>?

        init(host: String, port: UInt16, request: Data, timeout: Double) {
            connection = NWConnection(host: NWEndpoint.Host(host), port: NWEndpoint.Port(rawValue: port)!, using: .tcp)
            self.request = request
            self.timeout = timeout
        }

        func run() async -> Answer? {
            await withCheckedContinuation { continuation in
                queue.async {
                    self.done = continuation
                    self.connection.stateUpdateHandler = { self.changed($0) }
                    self.connection.start(queue: self.queue)
                    self.queue.asyncAfter(deadline: .now() + self.timeout) { self.finish() }
                }
            }
        }

        private func changed(_ state: NWConnection.State) {
            switch state {
            case .ready:
                if case .hostPort(let host, _)? = connection.currentPath?.localEndpoint { local = String("\(host)".prefix { $0 != "%" }) }
                connection.send(content: request, completion: .contentProcessed { _ in })
                read()
            case .waiting, .failed, .cancelled: finish()
            default: break
            }
        }

        private func read() {
            connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { data, _, ended, error in
                if let data { self.received.append(data) }
                if ended || error != nil || self.isWhole || self.received.count > 1 << 20 { self.finish() } else { self.read() }
            }
        }

        /// Televizyon Content-Length'i bir fazla yazabiliyor; belgenin kapanışı da yeter.
        private var isWhole: Bool {
            guard let answer = parsed else { return false }
            let text = answer.body.trimmingCharacters(in: .whitespacesAndNewlines)
            return text.hasSuffix("</root>") || text.hasSuffix("</scpd>") || text.hasSuffix(":Envelope>") || answer.length.map { answer.body.utf8.count >= $0 } == true
        }

        private var parsed: (status: Int, body: String, length: Int?)? {
            guard let end = received.range(of: Data("\r\n\r\n".utf8)) else { return nil }
            let lines = String(decoding: received[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
            guard let status = lines[0].split(separator: " ").dropFirst().first.flatMap({ Int($0) }) else { return nil }
            let length = lines.first { $0.lowercased().hasPrefix("content-length:") }.flatMap { Int($0.dropFirst(15).trimmingCharacters(in: .whitespaces)) }
            return (status, String(decoding: received[end.upperBound...], as: UTF8.self), length)
        }

        private func finish() {
            guard let done else { return }
            self.done = nil
            connection.stateUpdateHandler = nil
            connection.cancel()
            done.resume(returning: parsed.map { Answer(status: $0.status, body: $0.body, localAddress: local) })
        }
    }
}
