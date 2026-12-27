import EkaRemoteCore
import Foundation
import Network

/// Televizyonla tek TCP bağlantısı. Bütün çağrılar ve olaylar ana kuyruktadır.
@MainActor
final class TVLink {
    enum Event { case opened(localAddress: String), reply(LegacyProtocol.Reply), closed(String.LocalizationValue, permissionDenied: Bool) }

    private let connection: NWConnection
    private var reader = LegacyProtocol.Reader()
    private var onEvent: ((Event) -> Void)?
    private var opened = false

    init(address: String, port: UInt16, onEvent: @escaping (Event) -> Void) {
        let tcp = NWProtocolTCP.Options()
        tcp.noDelay = true
        connection = NWConnection(host: NWEndpoint.Host(address), port: NWEndpoint.Port(rawValue: port)!, using: NWParameters(tls: nil, tcp: tcp))
        self.onEvent = onEvent
        connection.stateUpdateHandler = { [weak self] state in MainActor.assumeIsolated { self?.changed(state) } }
        connection.start(queue: .main)
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            MainActor.assumeIsolated { if self?.opened == false { self?.finish("süre doldu") } }
        }
    }

    func send(_ data: Data) {
        connection.send(content: data, completion: .contentProcessed { [weak self] error in
            guard let error else { return }
            MainActor.assumeIsolated { self?.finish("gönderilemedi: \(String(describing: error))") }
        })
    }

    /// Olay üretmeden kapatır.
    func close() {
        onEvent = nil
        connection.stateUpdateHandler = nil
        connection.cancel()
    }

    private func changed(_ state: NWConnection.State) {
        switch state {
        case .ready:
            opened = true
            var local = "0.0.0.0"
            if case .hostPort(let host, _)? = connection.currentPath?.localEndpoint {
                local = String("\(host)".prefix { $0 != "%" })
            }
            onEvent?(.opened(localAddress: local))
            receive()
        case .waiting(let error):
            // "Bekliyor" burada ulaşılamıyor demektir: ağ düzelince kullanıcı ya da uygulama yeniden dener.
            finish("ulaşılamadı: \(String(describing: error))")
        case .failed(let error):
            finish("koptu: \(String(describing: error))")
        default:
            break
        }
    }

    private func receive() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, done, error in
            MainActor.assumeIsolated {
                guard let self, self.onEvent != nil else { return }
                if let data {
                    for reply in self.reader.append(data) { self.onEvent?(.reply(reply)) }
                }
                if let error { self.finish("okunamadı: \(String(describing: error))") }
                else if done { self.finish("televizyon bağlantıyı kapattı") }
                else { self.receive() }
            }
        }
    }

    private func finish(_ reason: String.LocalizationValue) {
        guard let onEvent else { return }
        let denied = connection.currentPath?.unsatisfiedReason == .localNetworkDenied
        close()
        onEvent(.closed(reason, permissionDenied: denied))
    }
}

/// Aynı ağda 55000 numaralı kapısı açık aygıtı arar.
enum TVFinder {
    static func localAddresses() -> [(name: String, address: String, mask: String)] {
        var first: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&first) == 0 else { return [] }
        defer { freeifaddrs(first) }
        var found: [(String, String, String)] = []
        var next = first
        while let item = next?.pointee {
            next = item.ifa_next
            guard let address = item.ifa_addr, let mask = item.ifa_netmask, address.pointee.sa_family == UInt8(AF_INET),
                  item.ifa_flags & UInt32(IFF_UP) != 0, item.ifa_flags & UInt32(IFF_LOOPBACK) == 0 else { continue }
            let name = String(cString: item.ifa_name)
            // pdp_ip hücresel, utun VPN: televizyon oralarda olamaz.
            guard name.hasPrefix("en") || name.hasPrefix("bridge") || name.hasPrefix("ap") else { continue }
            found.append((name, text(address), text(mask)))
        }
        return found
    }

    private static func text(_ address: UnsafeMutablePointer<sockaddr>) -> String {
        address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { Subnet.text(UInt32(bigEndian: $0.pointee.sin_addr.s_addr)) }
    }

    static func find(in hosts: [String], port: UInt16) async -> String? {
        await withTaskGroup(of: String?.self) { group in
            var waiting = hosts.makeIterator()
            for _ in 0..<48 {
                guard let host = waiting.next() else { break }
                group.addTask { await answers(host, port: port) ? host : nil }
            }
            while let result = await group.next() {
                if let result {
                    group.cancelAll()
                    return result
                }
                if !Task.isCancelled, let host = waiting.next() {
                    group.addTask { await answers(host, port: port) ? host : nil }
                }
            }
            return nil
        }
    }

    private static func answers(_ host: String, port: UInt16) async -> Bool {
        let connection = NWConnection(host: NWEndpoint.Host(host), port: NWEndpoint.Port(rawValue: port)!, using: .tcp)
        let queue = DispatchQueue(label: "ekatv.ara")
        let once = Once()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                let end: @Sendable (Bool) -> Void = { found in
                    guard once.take() else { return }
                    connection.cancel()
                    continuation.resume(returning: found)
                }
                connection.stateUpdateHandler = { state in
                    switch state {
                    case .ready: end(true)
                    case .failed, .cancelled: end(false)
                    default: break
                    }
                }
                connection.start(queue: queue)
                queue.asyncAfter(deadline: .now() + 1.5) { end(false) }
            }
        } onCancel: {
            connection.cancel()
        }
    }

    private final class Once: @unchecked Sendable {
        private let lock = NSLock()
        private var used = false
        func take() -> Bool {
            lock.lock()
            defer { lock.unlock() }
            if used { return false }
            used = true
            return true
        }
    }
}
