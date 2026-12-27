import XCTest
@testable import EkaRemoteCore

final class MirrorTests: XCTestCase {
    /// Akışı paketlerine ayırıp bir kanalın yükünü ve sayaçlarını okur.
    private func payload(_ stream: [UInt8], of id: Int) -> (bytes: [UInt8], starts: Int, clocks: [UInt64]) {
        var bytes: [UInt8] = [], starts = 0, clocks: [UInt64] = [], next: UInt8?
        XCTAssertEqual(stream.count % 188, 0)
        for at in stride(from: 0, to: stream.count, by: 188) {
            let packet = Array(stream[at..<(at + 188)])
            XCTAssertEqual(packet[0], 0x47)
            guard Int(packet[1] & 0x1F) << 8 | Int(packet[2]) == id else { continue }
            XCTAssertTrue(next == nil || next == packet[3] & 0x0F, "sayaç atladı")
            next = (packet[3] & 0x0F + 1) & 0x0F
            if packet[1] & 0x40 != 0 { starts += 1 }
            var from = 4
            if packet[3] & 0x20 != 0 {
                from += 1 + Int(packet[4])
                if packet[4] > 0, packet[5] & 0x10 != 0 {
                    clocks.append(UInt64(packet[6]) << 25 | UInt64(packet[7]) << 17 | UInt64(packet[8]) << 9 | UInt64(packet[9]) << 1 | UInt64(packet[10]) >> 7)
                }
            }
            bytes += packet[from...]
        }
        return (bytes, starts, clocks)
    }

    func testEverySizeSurvivesPackets() {
        var stream = TransportStream(sound: .mp2)
        for size in Array(1...600) + [65_000, 200_001] {
            let unit = (0..<size).map { UInt8(truncatingIfNeeded: $0 * 7) }
            let got = payload(stream.picture(unit, time: 8_589_934_591, clock: 4_294_967_297, isKey: size % 2 == 0), of: 0x100)
            XCTAssertEqual(got.starts, 1)
            XCTAssertEqual(got.clocks, [4_294_967_297])
            XCTAssertEqual(Array(got.bytes.prefix(14)), [0, 0, 1, 0xE0, 0, 0, 0x80, 0x80, 5, 0x2F, 0xFF, 0xFF, 0xFF, 0xFF])
            XCTAssertEqual(Array(got.bytes.dropFirst(14)), unit, "\(size)")
        }
        let sound = payload(stream.sound([UInt8](repeating: 9, count: 700), time: 90_000), of: 0x101).bytes
        XCTAssertEqual(Array(sound.prefix(6)), [0, 0, 1, 0xC0, 0x02, 0xC4])
        XCTAssertEqual(sound.count, 714)
        XCTAssertEqual(TransportStream.padding(3).count, 564)
    }

    func testStartCodesAndFrameRate() {
        // 1920x1080 High, zamanlama bilgisi olmayan SPS; beklenen ffmpeg'in "h264_metadata=tick_rate=60" çıktısıyla aynı alanlar.
        let sps: [UInt8] = [0x67, 0x64, 0x00, 0x28, 0xAC, 0xB4, 0x03, 0xC0, 0x11, 0x3F, 0x2A]
        guard let timed = H264.adding(fps: 30, to: sps) else { return XCTFail("SPS okunamadı") }
        XCTAssertEqual(Array(timed.prefix(4)), Array(sps.prefix(4)))
        XCTAssertGreaterThan(timed.count, sps.count + 7)
        XCTAssertNil(H264.adding(fps: 30, to: timed), "ikinci kez yazılmaz")
        XCTAssertNil(H264.adding(fps: 30, to: [0x67, 0x64]))
        let unit = H264.stream([0, 0, 0, 2, 0x67, 1, 0, 0, 0, 3, 0x65, 2, 3, 0, 0, 0, 9, 1], sps: [0x67, 9], pps: [0x68], isKey: true)
        XCTAssertEqual(unit, [0, 0, 0, 1, 9, 0xF0, 0, 0, 0, 1, 0x67, 9, 0, 0, 0, 1, 0x68, 0, 0, 0, 1, 0x65, 2, 3])
        XCTAssertEqual(ADTS.framed([1, 2, 3], rate: 44100, channels: 2), [0xFF, 0xF1, 0x50, 0x80, 0x01, 0x5F, 0xFC, 1, 2, 3])
    }

    func testRendererDescription() {
        func service(_ kind: String, _ path: String) -> String {
            "<service>\n<serviceType>urn:schemas-upnp-org:service:\(kind):1</serviceType><controlURL>\(path)</controlURL></service>"
        }
        let text = "<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><serviceList>"
            + service("RenderingControl", "/smp_17_") + service("AVTransport", " /smp_23_ ") + "</serviceList></device></root>"
        XCTAssertEqual(Renderer(description: text, port: 7676)?.control, "/smp_23_")
        XCTAssertEqual(Renderer(description: service("AVTransport", "http://1.2.3.4:9197/upnp/control/AVTransport1"), port: 9197)?.control, "/upnp/control/AVTransport1")
        XCTAssertNil(Renderer(description: "<service><serviceType>urn:samsung.com:service:MainTVAgent2:1</serviceType><controlURL>/smp_4_</controlURL></service>", port: 7676))
        let body = Renderer(description: text, port: 7676)!.body(.open(url: "http://a/x?b=1&c=2", title: "iPhone ekranı", form: Renderer.Form.all[0]))
        XCTAssertTrue(body.contains("<u:SetAVTransportURI") && body.contains("<CurrentURI>http://a/x?b=1&amp;c=2</CurrentURI>") && body.contains("&lt;dc:title&gt;iPhone ekranı"))
        XCTAssertEqual(Renderer.value("CurrentTransportState", in: "<u:X><CurrentTransportState>PLAYING</CurrentTransportState></u:X>"), "PLAYING")
        XCTAssertEqual(Renderer.value("RelTime", in: "<RelTime>0:01:02.500</RelTime>").flatMap(Renderer.seconds), 62.5)
        XCTAssertNil(Renderer.seconds("NOT_IMPLEMENTED"))
        XCTAssertFalse(body.contains("&quot;"), "bazı televizyonlar tırnağın kaçışını kabul etmez")
    }

    func testSoundShortensWithoutRisingPitch() {
        var stretch = TimeStretch(), out: [Int16] = []
        let count = 48_000 * 4
        var index = 0
        while index < count {
            out += stretch.add((0..<1024).flatMap { i -> [Int16] in
                let value = Int16(9000 * sin(Double(index + i) * 440 * 2 * .pi / 48_000))
                return [value, value]
            }, rate: 0.85)
            index += 1024
        }
        XCTAssertEqual(Double(out.count / 2), Double(count) * 0.85, accuracy: 3000)
        let left = stride(from: 0, to: out.count, by: 2).map { out[$0] }
        let crossings = zip(left, left.dropFirst()).filter { $0 < 0 && $1 >= 0 }.count
        XCTAssertEqual(Double(crossings) / (Double(left.count) / 48_000), 440, accuracy: 6)
        XCTAssertLessThan(zip(left, left.dropFirst()).map { abs(Int($0) - Int($1)) }.max()!, 900, "çıtırtı")
        XCTAssertGreaterThan(left.dropFirst(2000).prefix(20_000).max()!, 8000)
        XCTAssertLessThan(stretch.waiting, 6000)
        let joined = (out.suffix(2) + stretch.finish()).enumerated().filter { $0.offset % 2 == 0 }.map { Int($0.element) }
        XCTAssertGreaterThan(joined.count, 700)
        XCTAssertLessThan(zip(joined, joined.dropFirst()).map { abs($0 - $1) }.max()!, 900, "bitişte çıt")
        XCTAssertEqual(stretch.waiting, 0)
    }

    func testResamplingLosesNothingBetweenPieces() {
        var resampler = Resampler(to: 48_000), out: [Int16] = []
        for piece in 0..<430 {
            out += resampler.convert((0..<1024).flatMap { i -> [Int16] in
                let value = Int16(9000 * sin(Double(piece * 1024 + i) * 440 * 2 * .pi / 44_100))
                return [value, 0]
            }, from: 44_100)
        }
        XCTAssertEqual(Double(out.count / 2), Double(430 * 1024) * 48_000 / 44_100, accuracy: 3)
        let left = stride(from: 0, to: out.count, by: 2).map { Int(out[$0]) }
        XCTAssertLessThan(zip(left, left.dropFirst()).map { abs($0 - $1) }.max()!, 530, "parça sınırında sıçrama")
        XCTAssertEqual(resampler.convert([1, 2, 3, 4], from: 48_000), [1, 2, 3, 4])
    }

    func testLayerTwoFrames() {
        let encoder = MP2Encoder()
        for frame in 0..<20 {
            let packet = encoder.encode((0..<MP2Encoder.samples).flatMap { i -> [Int16] in
                let value = Int16(9000 * sin(Double(frame * MP2Encoder.samples + i) * 440 * 2 * .pi / 48_000))
                return [value, value]
            })
            XCTAssertEqual(packet.count, 768)
            XCTAssertEqual(Array(packet.prefix(4)), [0xFF, 0xFD, 0xC4, 0x04])
        }
        XCTAssertEqual(MP2Encoder().encode([Int16](repeating: 0, count: 2304)).count, 768)
    }

    func testStallsKeepAWiderMargin() {
        var control = LatencyControl(target: 1.9)
        control.stalled()
        XCTAssertEqual(control.target, 2.2, accuracy: 0.001)
        XCTAssertEqual(control.rate, 1)
    }

    func testFilesAndRanges() {
        let form = Renderer.Form.file(.photo, mime: "image/jpeg", size: 1000)
        XCTAssertEqual(form.features.components(separatedBy: "FLAGS=")[1].count, 32)
        let body = Renderer(description: "<service><serviceType>AVTransport</serviceType><controlURL>a</controlURL></service>", port: 1)!.body(.open(url: "http://a/1.jpg", title: "Fotoğraf", form: form))
        XCTAssertTrue(body.contains("object.item.imageItem") && body.contains(" size=\"1000\""), body)
        XCTAssertEqual(Renderer.clock(3725.9), "1:02:05")
        func answer(_ range: String, _ method: String = "GET") -> MediaRequest.Answer? {
            MediaRequest("\(method) /x.jpg HTTP/1.1\r\nHost: a\r\n\(range)")?.answer(form, size: 1000)
        }
        XCTAssertEqual(MediaRequest("GET http://1.2.3.4:80/x.jpg HTTP/1.1")?.path, "/x.jpg")
        XCTAssertNil(MediaRequest("POST /x HTTP/1.1"))
        XCTAssertEqual(answer("")?.bytes, 0..<1000)
        XCTAssertTrue(answer("")!.head.hasPrefix("HTTP/1.1 200 OK\r\n"))
        XCTAssertEqual(answer("Range: bytes=200-")?.bytes, 200..<1000)
        XCTAssertTrue(answer("range: bytes=200-299")!.head.contains("Content-Range: bytes 200-299/1000\r\n"))
        XCTAssertEqual(answer("Range: bytes=200-5000")?.bytes, 200..<1000)
        XCTAssertEqual(answer("Range: bytes=200-9223372036854775807")?.bytes, 200..<1000)
        XCTAssertEqual(answer("Range: bytes=-100")?.bytes, 900..<1000)
        XCTAssertTrue(answer("Range: bytes=1000-")!.head.hasPrefix("HTTP/1.1 416"))
        XCTAssertEqual(answer("", "HEAD")?.bytes, 0..<0)
        XCTAssertTrue(answer("", "HEAD")!.head.contains("Content-Length: 1000\r\n"))
    }

    /// Dört saniye biriktirip başlayan, kendi hızında oynatan televizyon. step: söylediği yerin adımı (0: kesintisiz, 1: tam saniye).
    private func settle(step: Double, hold: Double = 4, breaks: Double = 0.2) -> (delay: Double, stalls: Int, target: Double) {
        var clock = StreamClock(start: 0), control = LatencyControl(), position = 0.0, playing = false, stalls = 0, now = 0.0
        while now < 120 {
            now += 0.1
            let got = clock.time(at: now)
            if !playing, got - position > hold { playing = true }
            if playing { position += 0.1 }
            if playing, got - position < breaks { playing = false; stalls += 1 }
            guard playing else { continue }
            control.add(position: step == 0 ? position + 0.000_1 : (position / step).rounded(.down) * step, first: 0, now: now, clock: clock)
            if control.rate != clock.rate { clock.change(rate: control.rate, at: now) }
        }
        return (clock.time(at: now) - position, stalls, control.target)
    }

    func testDelayMeltsToTheTarget() {
        for step in [0.0, 1.0] {
            let end = settle(step: step)
            XCTAssertLessThan(end.delay, 2.3, "adım \(step)")
            XCTAssertGreaterThan(end.delay, 1.35, "adım \(step)")
            XCTAssertEqual(end.stalls, 0)
        }
        // Hedefe dayanamayan televizyonda hedef yükselir, takılma sürüp gitmez.
        let weak = settle(step: 0, breaks: 1.8)
        XCTAssertLessThan(weak.stalls, 6)
        XCTAssertGreaterThan(weak.target, 1.6)
    }
}
