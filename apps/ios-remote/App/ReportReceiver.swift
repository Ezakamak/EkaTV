import EkaRemoteCore
import Foundation
import Network

/// EkaTV'nin gönderdiği kanal listesini bekler. Yalnız kullanıcı isteyince açılır, liste gelince kapanır;
/// yalnız bilinen televizyonun adresinden gelen bağlantı kabul edilir.
@MainActor
final class ReportReceiver {
    enum Event { case ready, received([Channel]), rejected(String.LocalizationValue), failed(String) }

    private let listener: NWListener
    private let television: String
    private var connections: [ObjectIdentifier: NWConnection] = [:]
    private var onEvent: ((Event) -> Void)?

    init(port: UInt16, television: String, onEvent: @escaping (Event) -> Void) throws {
        let parameters = NWParameters.tcp
        parameters.allowLocalEndpointReuse = true
        (parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
        listener = try NWListener(using: parameters, on: NWEndpoint.Port(rawValue: port)!)
        self.television = television
        self.onEvent = onEvent
        listener.stateUpdateHandler = { [weak self] state in MainActor.assumeIsolated { self?.changed(state) } }
        listener.newConnectionHandler = { [weak self] connection in MainActor.assumeIsolated { self?.accept(connection) } }
        listener.start(queue: .main)
    }

    /// Olay üretmeden kapatır.
    func close() {
        onEvent = nil
        listener.stateUpdateHandler = nil
        listener.newConnectionHandler = nil
        listener.cancel()
        connections.values.forEach { $0.cancel() }
        connections.removeAll()
    }

    private func changed(_ state: NWListener.State) {
        switch state {
        case .ready: onEvent?(.ready)
        case .failed(let error), .waiting(let error):
            let onEvent = onEvent
            close()
            onEvent?(.failed("\(error)"))
        default: break
        }
    }

    private func accept(_ connection: NWConnection) {
        var address = ""
        if case .hostPort(let host, _) = connection.endpoint { address = String("\(host)".prefix { $0 != "%" }) }
        guard address == television, connections.count < 4 else {
            connection.cancel()
            onEvent?(.rejected("kabul edilmedi: \(address)"))
            return
        }
        let id = ObjectIdentifier(connection)
        connections[id] = connection
        connection.start(queue: .main)
        read(connection, ReportRequest())
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
            MainActor.assumeIsolated { self?.end(connection) }
        }
    }

    private func end(_ connection: NWConnection) {
        guard connections.removeValue(forKey: ObjectIdentifier(connection)) != nil else { return }
        connection.cancel()
    }

    private func read(_ connection: NWConnection, _ request: ReportRequest) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, done, error in
            MainActor.assumeIsolated {
                guard let self, self.connections[ObjectIdentifier(connection)] != nil else { return }
                var request = request
                switch data.map({ request.append($0) }) ?? .more {
                case .more:
                    if done || error != nil { self.end(connection) } else { self.read(connection, request) }
                case .preflight:
                    self.answer(connection, 200)
                case .refuse(let code):
                    self.answer(connection, code) { self.onEvent?(.rejected("istek reddedildi: \(String(code))")) }
                case .body(let text):
                    guard let channels = ChannelReport.parse(text) else {
                        self.answer(connection, 400) { self.onEvent?(.rejected("kanal listesi okunamadı")) }
                        return
                    }
                    // Önce televizyona yanıt gitsin; kapı ondan sonra kapanır.
                    self.answer(connection, 200) { self.onEvent?(.received(channels)) }
                }
            }
        }
    }

    private func answer(_ connection: NWConnection, _ code: Int, then: @escaping () -> Void = {}) {
        connection.send(content: ReportRequest.response(code), contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { [weak self] _ in
            MainActor.assumeIsolated { then() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { MainActor.assumeIsolated { self?.end(connection) } }
        })
    }
}
