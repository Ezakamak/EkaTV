import EkaRemoteCore
import Foundation

/// Televizyonun kendi oynatıcısına verilen komutlar.
struct TelevisionPlayer: Codable, Equatable, Sendable {
    let host: String, renderer: Renderer

    /// Bilinen yerlere bakar; ilk bulduğu oynatıcıyı verir.
    static func find(on host: String) async -> TelevisionPlayer? {
        await withTaskGroup(of: TelevisionPlayer?.self) { group in
            var places = Renderer.places.makeIterator()
            func next() {
                guard let place = places.next() else { return }
                group.addTask {
                    guard let answer = await LocalHTTP.send("GET", to: host, port: place.port, path: place.path, timeout: 4), answer.status == 200,
                          let renderer = Renderer(description: answer.body, port: place.port) else { return nil }
                    return TelevisionPlayer(host: host, renderer: renderer)
                }
            }
            // Televizyonun servisi istekleri sırayla yanıtlar; çok istek onu boğar.
            for _ in 0..<2 { next() }
            while let found = await group.next() {
                if let found { group.cancelAll(); return found }
                next()
            }
            return nil
        }
    }

    @discardableResult
    func ask(_ call: Renderer.Call, timeout: Double = 5) async -> LocalHTTP.Answer? {
        await LocalHTTP.send("POST", to: host, port: renderer.port, path: renderer.control, headers: renderer.headers(call), body: renderer.body(call), timeout: timeout)
    }

    /// Oynatıcının durumu: PLAYING, STOPPED, TRANSITIONING…
    func state() async -> String? {
        await ask(.state, timeout: 1.5).flatMap { Renderer.value("CurrentTransportState", in: $0.body) }
    }

    /// Oynattığı yer, saniye.
    func position() async -> Double? {
        await ask(.position, timeout: 1.5).flatMap { Renderer.value("RelTime", in: $0.body) }.flatMap(Renderer.seconds)
    }
}
