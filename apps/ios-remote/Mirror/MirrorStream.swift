import CoreMedia
import EkaRemoteCore
import Foundation
import ImageIO
import os

/// Ekranı ve sesi alır, canlı akışa çevirir, televizyona açtırır ve gecikmeyi bir saniyeye indirir.
final class MirrorStream {
    enum End { case noPlayer, refused, closedByTV, failed(String) }

    /// Televizyon tamponunu baytla ölçer: duran ekran birkaç KB tutar, tampon boş sanılır. Akış hep bu hızda gider, eksiği boş paketle dolar.
    private static let bytesPerFrame = 8_000_000 / 8 / ScreenEncoder.fps
    /// Televizyonun çözmesi ve sesin yetişmesi için görüntü ve ses, akış saatinden bu kadar sonrasına yazılır.
    private static let lead = 0.25

    private let queue = DispatchQueue(label: "ekatv.yansit", qos: .userInteractive)
    private let host: String, screen: ScreenEncoder, sound: SoundEncoder?
    private let note: (String) -> Void, onEnd: (End) -> Void
    /// Televizyon oynatmaya başladı.
    var onPlaying: (() -> Void)?
    private var player: TelevisionPlayer?
    private var server: StreamServer?
    private var stream: TransportStream
    private var clock = StreamClock(start: MirrorStream.now())
    private var next: Int64 = -1, wantsKey = true, tables = 0.0
    private var frames: DispatchSourceTimer?, silence: DispatchSourceTimer?
    private var talk: Task<Void, Never>?
    private var ended = false

    /// Örnek zamanlarıyla aynı saat.
    static func now() -> Double { CMClockGetTime(CMClockGetHostTimeClock()).seconds }

    init(host: String, player: TelevisionPlayer?, note: @escaping (String) -> Void, onEnd: @escaping (End) -> Void) throws {
        self.host = host
        self.player = player
        self.note = note
        self.onEnd = onEnd
        screen = try ScreenEncoder()
        sound = SoundEncoder()
        stream = TransportStream(hasSound: sound != nil)
        screen.onUnit = { [weak self] unit in self?.queue.async { self?.send(unit) } }
        sound?.onPacket = { [weak self] packet, place in self?.send(packet, at: place) }
    }

    func start() throws {
        let server = try StreamServer(host: host, queue: queue) { [weak self] port in
            guard let self else { return }
            guard let port else { self.end(.failed("yayın kapısı açılamadı")); return }
            self.talk = Task { await self.drive(port) }
        }
        server.note = note
        server.onNeedsKey = { [weak self] in self?.wantsKey = true }
        queue.sync { self.server = server }
        frames = timer(1.0 / Double(ScreenEncoder.fps)) { [weak self] in self?.tick() }
        silence = timer(0.02) { [weak self] in
            guard let self, let sound = self.sound else { return }
            let now = Self.now()
            sound.fill(to: Int64((self.clock.time(at: now) - 0.06) * Double(SoundEncoder.rate)), now: now)
        }
    }

    func take(_ sample: CMSampleBuffer, orientation: CGImagePropertyOrientation) { screen.take(sample, orientation: orientation) }
    func take(_ picture: CVPixelBuffer) { screen.take(picture) }

    func take(sound sample: CMSampleBuffer) {
        let at = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard let samples = stereo(sample) else { return }
        take(samples, at: at)
    }
    func take(_ samples: [Int16], at time: Double) {
        queue.async { [self] in
            // Saat yavaşken ses de incelirdi; o birkaç saniye sessiz geçilir.
            guard clock.rate == 1, server?.hasViewer == true else { return }
            sound?.add(samples, at: Int64(clock.time(at: time) * Double(SoundEncoder.rate)), now: Self.now())
        }
    }

    /// Televizyondaki oynatıcıyı kapatır ve her şeyi bırakır. En çok bir buçuk saniye bekler.
    func stop() {
        let player = queue.sync { () -> TelevisionPlayer? in
            guard !ended else { return nil }
            ended = true
            return self.player
        }
        let done = DispatchSemaphore(value: 0)
        Task { await player?.ask(.stop, timeout: 1.5); done.signal() }
        _ = done.wait(timeout: .now() + 1.6)
        release()
    }

    private func end(_ reason: End) {
        queue.async { [self] in
            guard !ended else { return }
            ended = true
            DispatchQueue.global().async { self.release(); self.onEnd(reason) }
        }
    }

    private func release() {
        talk?.cancel()
        frames?.cancel()
        silence?.cancel()
        queue.sync { server?.close(); server = nil }
        screen.stop()
    }

    private func timer(_ step: Double, _ action: @escaping () -> Void) -> DispatchSourceTimer {
        let timer = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
        timer.schedule(deadline: .now() + step / 2, repeating: step, leeway: .milliseconds(1))
        timer.setEventHandler(handler: action)
        timer.resume()
        return timer
    }

    // MARK: Akış

    private func tick() {
        guard server?.hasViewer == true, screen.hasPicture else { return }
        let due = Int64((clock.time(at: Self.now()) * Double(ScreenEncoder.fps)).rounded(.down))
        if next < 0 || due - next > 3 { next = due }
        while next <= due {
            screen.encode(next, key: wantsKey)
            wantsKey = false
            next += 1
        }
    }

    private func send(_ unit: ScreenEncoder.Unit) {
        let time = Double(unit.index) / Double(ScreenEncoder.fps), ticks = UInt64(unit.index) * 90_000 / UInt64(ScreenEncoder.fps)
        var out: [UInt8] = []
        if unit.isKey || time - tables > 0.5 { out = stream.tables(); tables = time }
        out += stream.picture(unit.bytes, time: ticks + UInt64(Self.lead * 90_000), clock: ticks, isKey: unit.isKey)
        out += TransportStream.padding((Self.bytesPerFrame - out.count) / TransportStream.packetSize)
        server?.send(picture: out, isKey: unit.isKey, time: time)
    }

    private func send(_ packet: [UInt8], at place: Int64) {
        server?.send(sound: stream.sound(packet, time: UInt64(place) * 90_000 / UInt64(SoundEncoder.rate) + UInt64(Self.lead * 90_000)))
    }

    // MARK: Televizyonla konuşma

    private func drive(_ port: UInt16) async {
        if player == nil { player = await TelevisionPlayer.find(on: host) }
        guard let player else { note("televizyonda oynatıcı bulunamadı"); return end(.noPlayer) }
        note("oynatıcı: kapı \(player.renderer.port) \(player.renderer.control)")
        for (index, form) in Renderer.Form.all.enumerated() {
            queue.sync { server?.form = form }
            if await open(form, on: player, port: port) {
                note("oynuyor, yol \(index + 1)")
                onPlaying?()
                return await follow(player)
            }
            if Task.isCancelled { return }
            await player.ask(.stop, timeout: 2)
        }
        end(.refused)
    }

    /// Akışı açtırır. Televizyon izin sorabilir; kabul etmezse bir süre yeniden denenir.
    private func open(_ form: Renderer.Form, on player: TelevisionPlayer, port: UInt16) async -> Bool {
        await player.ask(.stop, timeout: 2)
        let begun = Self.now()
        var opened = false
        while !Task.isCancelled, Self.now() - begun < 25 {
            if !opened {
                let path = queue.sync { server?.path ?? "" }
                guard let me = await player.ask(.state)?.localAddress, !me.isEmpty else { note("televizyon yanıt vermiyor"); await pause(1); continue }
                let answer = await player.ask(.open(url: "http://\(me):\(port)\(path)", title: "iPhone", form: form), timeout: 10)
                await pause(0.3)
                let play = await player.ask(.play, timeout: 10)
                note("aç: \(Self.summary(answer)), oynat: \(Self.summary(play))")
                // Bazı modeller Play'e hata deyip yine de oynatır; karar durumdan verilir.
                opened = answer?.status == 200
                if !opened || play?.status != 200 { await pause(2) }
                if !opened { continue }
            }
            let state = await player.state(), position = await player.position()
            if let position, position > 0 { return true }
            if state == "STOPPED" || state == "NO_MEDIA_PRESENT", Self.now() - begun > 6 { note("durum: \(state ?? "?")"); return false }
            await pause(0.2)
        }
        return false
    }

    private func follow(_ player: TelevisionPlayer) async {
        var control = LatencyControl(), silent = 0, reported = 0.0
        while !Task.isCancelled {
            let asked = Self.now(), position = await player.position(), heard = Self.now()
            if let position {
                silent = 0
                queue.sync {
                    guard let first = server?.firstTime else { return }
                    control.add(position: position, first: first, now: (asked + heard) / 2, clock: clock)
                    if control.rate != clock.rate { clock.change(rate: control.rate, at: Self.now()) }
                }
                if let delay = control.delay, heard - reported > 5 { reported = heard; note(String(format: "gecikme %.1f sn, hız %.2f, hedef %.2f, boş bellek %d MB", delay, control.rate, control.target, os_proc_available_memory() >> 20)) }
            } else { silent += 1 }
            if silent > 20 { note("televizyonla bağlantı koptu"); return end(.failed("televizyonla bağlantı koptu")) }
            if let state = await player.state(), state == "STOPPED" || state == "NO_MEDIA_PRESENT" { note("televizyon durdurdu"); return end(.closedByTV) }
            await pause(control.rate == 1 && control.delay != nil ? 0.5 : 0.08)
        }
    }

    private func pause(_ seconds: Double) async { try? await Task.sleep(nanoseconds: UInt64(seconds * 1e9)) }

    private static func summary(_ answer: LocalHTTP.Answer?) -> String {
        guard let answer else { return "yanıt yok" }
        let fault = Renderer.value("errorDescription", in: answer.body) ?? Renderer.value("errorCode", in: answer.body)
        return "\(answer.status)" + (fault.map { " \($0)" } ?? "")
    }
}
