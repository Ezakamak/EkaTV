import EkaRemoteCore
import Foundation
import Observation

/// Seçilenleri sırayla hazırlar, televizyonda oynatır ve nerede olduğunu izler.
@MainActor @Observable
final class PlayModel {
    enum State: Equatable { case empty, preparing(Double), opening, playing, paused, failed(Problem) }
    enum Problem: Equatable { case file, noPlayer, refused, lost }
    typealias Source = (@escaping @MainActor (Double) -> Void) async throws -> MediaFile

    private(set) var state = State.empty
    private(set) var file: MediaFile?
    private(set) var index = 0
    private(set) var position = 0.0
    var count: Int { sources.count }
    /// Her fotoğraf bu kadar durur.
    static let pause = 8.0

    @ObservationIgnored private var sources: [Source] = []
    @ObservationIgnored private var host = "", player: TelevisionPlayer?, server: MediaServer?, port: UInt16 = 0
    @ObservationIgnored private var work: Task<Void, Never>?
    /// Televizyon duraklatmayı hemen bildirmez; bu andan sonraki iki saniye onun sözüne bakılmaz.
    @ObservationIgnored private var toggled = Date.distantPast
    @ObservationIgnored private let note: (String) -> Void

    init(note: @escaping (String) -> Void = { _ in }) { self.note = note }

    func play(_ sources: [Source], on host: String) {
        guard !sources.isEmpty else { return }
        MediaFile.clean()
        self.sources = sources
        self.host = host
        go(to: 0)
    }

    func next() { index + 1 < count ? go(to: index + 1) : stop() }
    func previous() { go(to: position > 5 && file?.kind != .photo ? index : max(0, index - 1)) }
    func again() { go(to: index) }

    func toggle() {
        guard let player else { return }
        let resume = state == .paused
        guard resume || state == .playing else { return }
        state = resume ? .playing : .paused
        toggled = Date()
        // Fotoğrafta duran yalnız sıradakine geçiştir.
        if file?.kind != .photo { Task { await player.ask(resume ? .play : .pause) } }
    }

    func seek(to seconds: Double) {
        position = seconds
        if let player { Task { await player.ask(.seek(seconds)) } }
    }

    func stop() {
        work?.cancel()
        work = nil
        if let player, state != .empty { Task { await player.ask(.stop, timeout: 3) } }
        server?.stop()
        server = nil
        state = .empty
        file = nil
        sources = []
        MediaFile.clean()
    }

    private func go(to index: Int) {
        work?.cancel()
        let before = work
        self.index = index
        position = 0
        file = nil
        state = .preparing(0)
        work = Task {
            await before?.value
            await run(sources[index])
        }
    }

    private func run(_ source: Source) async {
        let file: MediaFile
        do {
            file = try await source { [weak self] part in if case .preparing = self?.state { self?.state = .preparing(part) } }
        } catch {
            if !Task.isCancelled { note("dosya hazırlanamadı: \(error)"); state = .failed(.file) }
            return
        }
        guard !Task.isCancelled else { return }
        self.file = file
        state = .opening
        if player?.host != host { player = await TelevisionPlayer.find(on: host) }
        guard !Task.isCancelled else { return }
        guard let player else { state = .failed(.noPlayer); return }
        if server == nil, let made = try? MediaServer(host: host) {
            port = await made.start() ?? 0
            server = made
        }
        guard let server, port > 0 else { state = .failed(.lost); return }
        let path = server.offer(file.url, file.form, size: file.size)
        note("dosya: \(file.mime), \(file.size >> 10) KB, \(Int(file.duration)) sn")
        guard await open(path, file, player, server) else {
            if !Task.isCancelled { state = .failed(server.wasAsked(path) ? .refused : .lost) }
            return
        }
        state = .playing
        await follow(file, player)
    }

    /// Televizyon izin sorabilir; dosyayı istemediği sürece bir dakika kadar yeniden denenir.
    private func open(_ path: String, _ file: MediaFile, _ player: TelevisionPlayer, _ server: MediaServer) async -> Bool {
        await player.ask(.stop, timeout: 2)
        let begun = Date()
        while !Task.isCancelled, Date().timeIntervalSince(begun) < 60 {
            guard let me = await player.ask(.state)?.localAddress, !me.isEmpty else { await wait(1); continue }
            let opened = await player.ask(.open(url: "http://\(me):\(port)\(path)", title: file.title, form: file.form), timeout: 10)
            await wait(0.3)
            let played = await player.ask(.play, timeout: 10)
            note("aç: \(opened?.status ?? 0), oynat: \(played?.status ?? 0)")
            let since = Date()
            while !Task.isCancelled, Date().timeIntervalSince(since) < 20 {
                let state = await player.state()
                if state == "PLAYING", server.wasAsked(path) { return true }
                // Resmi gösterip hemen durdu diyen modeller var; istediyse gösteriyordur.
                if file.kind == .photo, server.wasAsked(path), Date().timeIntervalSince(since) > 3 { return true }
                if server.wasAsked(path), state == "STOPPED", Date().timeIntervalSince(since) > 8 { note("televizyon dosyayı açmadı"); return false }
                await wait(0.4)
            }
        }
        return false
    }

    private func follow(_ file: MediaFile, _ player: TelevisionPlayer) async {
        var alive = Date(), shown = 0.0, last = Date()
        while !Task.isCancelled {
            await wait(1)
            if Task.isCancelled { return }
            if state == .playing { shown += Date().timeIntervalSince(last) }
            last = Date()
            if file.kind == .photo {
                if shown > Self.pause, index + 1 < count { return next() }
                continue
            }
            let now = await player.state(), at = await player.position()
            if Task.isCancelled { return }
            if now != nil || at != nil { alive = Date() }
            if let at, at > 0 || shown < 3 { position = at }
            if now == "STOPPED" || now == "NO_MEDIA_PRESENT" {
                // Bittiyse sıradaki; ortada durduysa televizyondan kapatılmıştır.
                if file.duration - position < 5 || shown > file.duration { return next() }
                note("televizyon durdurdu")
                return stop()
            }
            if Date().timeIntervalSince(toggled) > 2 {
                if now == "PAUSED_PLAYBACK", state == .playing { state = .paused }
                if now == "PLAYING", state == .paused { state = .playing }
            }
            if Date().timeIntervalSince(alive) > 15 { state = .failed(.lost); return }
        }
    }

    private func wait(_ seconds: Double) async { try? await Task.sleep(for: .seconds(seconds)) }
}
