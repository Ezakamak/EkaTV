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
    private let host: String, screen: ScreenEncoder
    private var sound: SoundEncoder?
    private let note: (String) -> Void, onEnd: (End) -> Void
    /// Televizyon oynatmaya başladı.
    var onPlaying: (() -> Void)?
    /// Denenecek gecikme; televizyon takılınca yükselir ve bildirilir.
    var target = 1.9, onTarget: ((Double) -> Void)?
    /// Önce denenecek yolun sırası.
    var way = 0, onWay: ((Int) -> Void)?
    private var player: TelevisionPlayer?
    private var server: StreamServer?
    private var stream: TransportStream
    private var clock = StreamClock(start: MirrorStream.now())
    private var next: Int64 = -1, wantsKey = true, tables = 0.0
    private var frames: DispatchSourceTimer?, silence: DispatchSourceTimer?
    private var talk: Task<Void, Never>?
    private var ended = false
    private let wantedSound: () -> SoundKind
    private var stretch: TimeStretch?
    /// Yalnız ReplayKit'in ses kuyruğu kullanır.
    private var resampler = Resampler(to: SoundEncoder.rate), isMute = false
    /// Günlük için: gelen ses parçası, en yüksek düzey ve en büyük gecikme.
    private var parts = 0, peak = 0, late = 0.0

    /// Örnek zamanlarıyla aynı saat.
    static func now() -> Double { CMClockGetTime(CMClockGetHostTimeClock()).seconds }

    /// wantedSound: kullanıcının seçtiği ses biçimi; yansıtma sürerken de sorulur.
    init(host: String, player: TelevisionPlayer?, sound wantedSound: @escaping () -> SoundKind = { .mp2 }, note: @escaping (String) -> Void, onEnd: @escaping (End) -> Void) throws {
        self.host = host
        self.player = player
        self.wantedSound = wantedSound
        self.note = note
        self.onEnd = onEnd
        screen = try ScreenEncoder()
        stream = TransportStream(sound: nil)
        screen.onUnit = { [weak self] unit in self?.queue.async { self?.send(unit) } }
        use(wantedSound())
    }

    /// Ses biçimini değiştirir; televizyonun görmesi için akış yeniden açılmalıdır.
    private func use(_ kind: SoundKind) {
        sound = SoundEncoder(kind)
        sound?.onPacket = { [weak self] packet, place in self?.send(packet, at: place) }
        stream = TransportStream(sound: sound?.kind)
        note("ses biçimi: \(sound?.kind.rawValue ?? "yok")")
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
        do {
            let sound = try SampleSound.stereo(sample)
            take(resampler.convert(sound.samples, from: sound.rate), at: at)
        } catch {
            if !isMute { isMute = true; note("ses okunamadı: \(error)") }
        }
    }
    func take(_ samples: [Int16], at given: Double) {
        // Saati bizimkine uymayan ses şimdi gelmiş sayılır.
        let now = Self.now(), time = abs(now - given) < 2 ? given : now - Double(samples.count / 2) / Double(SoundEncoder.rate)
        queue.async { [self] in
            guard server?.hasViewer == true, let sound else { return }
            let rate = Double(SoundEncoder.rate), place = clock.time(at: time) * rate
            parts += 1
            peak = max(peak, samples.map { Int(abs(Int32($0))) }.max() ?? 0)
            late = max(late, Self.now() - time)
            if clock.rate == 1, stretch == nil {
                sound.add(samples, at: Int64(place), now: Self.now())
                return
            }
            // Saat yavaşken televizyon her şeyi hızlı alır; ses tizleşmeden aynı oranda kısaltılır.
            if stretch == nil { stretch = TimeStretch() }
            let behind = Double(stretch?.waiting ?? 0) * clock.rate
            var short = stretch?.add(samples, rate: clock.rate) ?? []
            if clock.rate == 1 { short += stretch?.finish() ?? []; stretch = nil }
            if !short.isEmpty { sound.add(short, at: Int64(place - behind), now: Self.now()) }
        }
    }

    /// Televizyondaki oynatıcıyı kapatır ve her şeyi bırakır. En çok bir buçuk saniye bekler.
    func stop() {
        let player = queue.sync { () -> TelevisionPlayer? in
            guard !ended else { return nil }
            ended = true
            return self.player
        }
        talk?.cancel()
        let done = DispatchSemaphore(value: 0)
        Task { await player?.ask(.stop, timeout: 1.5); done.signal() }
        _ = done.wait(timeout: .now() + 1.6)
        release()
    }

    private func end(_ reason: End) {
        queue.async { [self] in
            guard !ended else { return }
            ended = true
            if case .failed = reason, let player { Task { await player.ask(.stop, timeout: 1.5) } }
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
        // Geçen sefer açılan yol önce denenir; televizyonun beğenmediği her yol yedi saniye yer.
        for index in [way] + Renderer.Form.all.indices.filter({ $0 != way }) where Renderer.Form.all.indices.contains(index) {
            let form = Renderer.Form.all[index]
            queue.sync { server?.form = form }
            while await open(form, on: player, port: port) {
                note("oynuyor, yol \(index + 1)")
                onPlaying?()
                onWay?(index)
                guard await follow(player) else { return }
                // Donan ya da çok geride kalan oynatıcı kendini toplamıyor; akış baştan açılınca birkaç saniyede düzelir.
                queue.sync { server?.restart(); clock.change(rate: 1, at: Self.now()) }
            }
            if Task.isCancelled { return }
            await player.ask(.stop, timeout: 2)
            // Akışı bir kez bile istemediyse sorun biçimde değil, izindedir.
            if queue.sync(execute: { server?.wasAsked != true }) { break }
        }
        end(.refused)
    }

    /// Akışı açtırır. Televizyon izin sorabilir; kabul etmezse bir süre yeniden denenir.
    private func open(_ form: Renderer.Form, on player: TelevisionPlayer, port: UInt16) async -> Bool {
        await player.ask(.stop, timeout: 2)
        let begun = Self.now()
        var opened: Double?, played = false, playing: Double?
        while !Task.isCancelled {
            guard let since = opened else {
                guard Self.now() - begun < 60 else { return false }
                let path = queue.sync { server?.path ?? "" }
                guard let me = await player.ask(.state)?.localAddress, !me.isEmpty else { note("televizyon yanıt vermiyor"); await pause(1); continue }
                if Task.isCancelled { return false }
                let answer = await player.ask(.open(url: "http://\(me):\(port)\(path)", title: "iPhone", form: form), timeout: 10)
                note("aç: \(Self.summary(answer))")
                if answer?.status == 200 { opened = Self.now(); played = false; await pause(0.3) } else { await pause(2) }
                continue
            }
            if !played {
                let play = await player.ask(.play, timeout: 10)
                note("oynat: \(Self.summary(play))")
                played = play?.status == 200
            }
            let state = await player.state(), position = await player.position(), waited = Self.now() - since
            let (asked, first) = queue.sync { (server?.wasAsked == true, server?.firstTime) }
            // Konum önceki yayından kalmış olabilir; ancak televizyon bizden kare aldıysa ve geçen süreden büyük değilse sayılır.
            if first != nil, let position, position > 0, position < waited + 1 { return true }
            // Canlı yayında konum söylemeyen televizyon: üç saniye PLAYING yeter.
            playing = first != nil && state == "PLAYING" ? playing ?? waited : nil
            if let playing, waited - playing > 3 { return true }
            if state == "PLAYING" || state == "TRANSITIONING" { played = true }
            // Akışı hiç istemediyse izin penceresi açıktır ya da oynatıcı daha açılıyordur: aynı yol baştan denenir.
            if !asked { if waited > 20 { opened = nil } }
            else if waited > 30 || waited > 6 && (state == "STOPPED" || state == "NO_MEDIA_PRESENT") { note("durum: \(state ?? "?")"); return false }
            await pause(played ? 0.4 : 2)
        }
        return false
    }

    /// Yansıtma sürdükçe izler. true: akış yeniden açılmalı.
    private func follow(_ player: TelevisionPlayer) async -> Bool {
        var control = LatencyControl(target: target), alive = Self.now(), stateAt = 0.0, seen = "PLAYING", reported = 0.0, memoryAt = 0.0
        while !Task.isCancelled {
            let asked = Self.now(), position = await player.position(), heard = Self.now()
            if let position {
                alive = heard
                queue.sync {
                    guard let first = server?.firstTime else { return }
                    control.add(position: position, first: first, now: (asked + heard) / 2, clock: clock)
                    if control.rate != clock.rate { clock.change(rate: control.rate, at: Self.now()) }
                }
                if control.target != target { target = control.target; onTarget?(target) }
                if control.frozen > 5 || (control.delay ?? 0) > control.target + 4 {
                    note(String(format: "televizyon takıldı (%.0f sn donuk, %.1f sn geride), akış yeniden açılıyor", control.frozen, control.delay ?? 0))
                    return true
                }
                if let delay = control.delay, heard - reported > 5 { reported = heard; note(String(format: "gecikme %.1f sn, hız %.2f, hedef %.2f, donuk %.0f", delay, control.rate, control.target, control.frozen)) }
            }
            if heard - memoryAt > 10 { memoryAt = heard; note("boş bellek \(os_proc_available_memory() >> 20) MB, " + queue.sync {
                defer { parts = 0; peak = 0; late = 0 }
                return "ses \(parts) parça, düzey \(peak), \(Int(late * 1000)) ms geç, bekleyen en çok \((server?.takeBacklog() ?? 0) >> 10) KB"
            }) }
            if heard - stateAt > 1 {
                stateAt = heard
                let wanted = wantedSound()
                if queue.sync(execute: { sound?.kind != wanted }) {
                    queue.sync { use(wanted) }
                    return true
                }
                if let state = await player.state() {
                    alive = heard
                    if state != seen {
                        seen = state
                        note("durum: \(state)")
                        if state == "TRANSITIONING", control.delay != nil { control.stalled() }
                    }
                    if state == "STOPPED" || state == "NO_MEDIA_PRESENT" { note("televizyon durdurdu"); end(.closedByTV); return false }
                }
            }
            if heard - alive > 15 { note("televizyonla bağlantı koptu"); end(.failed("televizyonla bağlantı koptu")); return false }
            await pause(control.rate == 1 && control.delay != nil ? 0.5 : 0.2)
        }
        return false
    }

    private func pause(_ seconds: Double) async { try? await Task.sleep(nanoseconds: UInt64(seconds * 1e9)) }

    private static func summary(_ answer: LocalHTTP.Answer?) -> String {
        guard let answer else { return "yanıt yok" }
        let fault = Renderer.value("errorDescription", in: answer.body) ?? Renderer.value("errorCode", in: answer.body)
        return "\(answer.status)" + (fault.map { " \($0)" } ?? "")
    }
}
