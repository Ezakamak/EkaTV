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
    @ObservationIgnored private var host = ""
    @ObservationIgnored private var player: TelevisionPlayer?
    @ObservationIgnored private var server: MediaServer?
    @ObservationIgnored private var port: UInt16 = 0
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
    /// Çevrilmiş video baştan çevrilmesin diye başa sarılır.
    func previous() { if position > 5, file?.kind != .photo { seek(to: 0) } else { go(to: max(0, index - 1)) } }
    /// Oynatıcı da sunucu da yeniden kurulur; telefon uyuduysa eski kapı ölmüştür.
    func again() {
        server?.stop()
        server = nil
        player = nil
        go(to: index)
    }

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
        guard state == .playing || state == .paused else { return }
        position = seconds
        if let player { Task { await player.ask(.seek(seconds)) } }
    }

    func stop() {
        let opening = state == .opening ? work : nil
        work?.cancel()
        work = nil
        if let player, state != .empty {
            work = Task {
                await player.ask(.stop, timeout: 3)
                // Yoldaki açtırma televizyona durdurmadan sonra varmış olabilir.
                if let opening { await opening.value; await player.ask(.stop, timeout: 3) }
            }
        }
        server?.stop()
        server = nil
        state = .empty
        file = nil
        sources = []
        MediaFile.clean()
    }

    private func go(to index: Int) {
        guard sources.indices.contains(index) else { return }
        let source = sources[index]
        work?.cancel()
        let before = work
        self.index = index
        position = 0
        file = nil
        state = .preparing(0)
        work = Task {
            await before?.value
            if !Task.isCancelled { await run(source) }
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
        if server?.isOpen != true {
            server?.stop()
            server = try? MediaServer(host: host) { [weak self] text in Task { @MainActor in self?.note(text) } }
            port = await server?.start() ?? 0
            guard !Task.isCancelled else { return }
        }
        guard let server, port > 0 else { state = .failed(.lost); return }
        let path = server.offer(file.url, file.form, size: file.size)
        MediaFile.clean(keeping: file.url)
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
            // İzin penceresi açıkken reddeder ya da hiç yanıt vermez.
            guard opened?.status == 200 else { note("aç: \(opened?.status ?? 0) \(opened.flatMap { Renderer.value("errorDescription", in: $0.body) ?? Renderer.value("errorCode", in: $0.body) } ?? "")"); await wait(2); continue }
            await wait(0.3)
            if Task.isCancelled { return false }
            let played = await player.ask(.play, timeout: 10)
            note("aç: 200, oynat: \(played?.status ?? 0)")
            let since = Date()
            var repeated = false
            while !Task.isCancelled, Date().timeIntervalSince(since) < 20 {
                let state = await player.state()
                if state == "PLAYING", server.wasAsked(path) { return true }
                // Resmi gösterip hemen durdu diyen modeller var; istediyse gösteriyordur.
                if file.kind == .photo, server.wasAsked(path), Date().timeIntervalSince(since) > 3 { return true }
                // Samsung, biten dosyanın hemen ardından gelen "oynat"a tamam deyip yutabiliyor.
                if state == "STOPPED", !repeated, Date().timeIntervalSince(since) > 3 { repeated = true; await player.ask(.play, timeout: 10) }
                if server.wasAsked(path), state == "STOPPED", Date().timeIntervalSince(since) > 8 { note("televizyon dosyayı açmadı"); return false }
                await wait(0.4)
            }
        }
        return false
    }

    private func follow(_ file: MediaFile, _ player: TelevisionPlayer) async {
        var alive = Date(), shown = 0.0, last = Date(), tells = false
        while !Task.isCancelled {
            await wait(1)
            if Task.isCancelled { return }
            // Uzun ara, telefonun uygulamayı uyuttuğu süredir; oynatma sayılmaz.
            var step = Date().timeIntervalSince(last)
            if step > 10 { step = 0; alive = Date() }
            if state == .playing { shown += step }
            last = Date()
            if file.kind == .photo {
                if shown > Self.pause, index + 1 < count { return next() }
                continue
            }
            // Samsung son saniyelerde yer sorulunca on saniye susuyor; orada yer sorulmaz, sayılır.
            let nearEnd = file.duration > 0 && position > file.duration - 4 && position < file.duration + 3
            let now = await player.state(), at = nearEnd ? nil : await player.position()
            if Task.isCancelled { return }
            if nearEnd, state == .playing { position += step }
            if let at, at > 0 { tells = true }
            if now != nil || at != nil { alive = Date() }
            if let at, at > 0 || shown < 3 { position = at }
            if now == "STOPPED" || now == "NO_MEDIA_PRESENT" {
                // Bittiyse sıradaki; ortada durduysa televizyondan kapatılmıştır.
                if file.duration - position < 5 || !tells && shown > file.duration - 5 {
                    // Biter bitmez gelen açtırmayı yutmasın.
                    if index + 1 < count { await wait(1) }
                    if Task.isCancelled { return }
                    return next()
                }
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
