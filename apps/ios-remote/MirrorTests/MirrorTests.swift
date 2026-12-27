import CoreGraphics
import CoreVideo
import XCTest

/// Yansıtma zincirini sahte oynatıcıya karşı baştan sona çalıştırır: kodlama, akış, sunucu, televizyona açtırma, gecikmeyi indirme.
/// iOS'un ekran yayını benzeticide yoktur; kareleri ve sesi sınama üretir.
final class MirrorTests: XCTestCase {
    private let notes = NSLock()
    private var log: [String] = []

    func testScreenReachesTelevision() throws {
        var ended: MirrorStream.End?
        let stream = try MirrorStream(host: "127.0.0.1", player: nil, note: { [weak self] text in
            guard let self else { return }
            self.notes.withLock { self.log.append(text) }
            print("yansıt:", text)
        }) { ended = $0 }
        try stream.start()
        let begun = MirrorStream.now()
        var frame = 0, sample = 0
        while MirrorStream.now() - begun < 42, ended == nil {
            // Ekran saniyede 20 kez değişir, 20-24. saniyeler arasında hiç değişmez.
            let second = MirrorStream.now() - begun
            if second < 20 || second > 24 { stream.take(picture(frame)) }
            let count = SoundEncoder.rate / 20
            stream.take((0..<count).flatMap { index -> [Int16] in
                let value = Int16(8000 * sin(Double(sample + index) * 440 * 2 * .pi / Double(SoundEncoder.rate)))
                return [value, value]
            }, at: begun + Double(sample) / Double(SoundEncoder.rate))
            frame += 1
            sample += count
            Thread.sleep(forTimeInterval: max(0, begun + Double(frame) / 20 - MirrorStream.now()))
        }
        stream.stop()
        let text = notes.withLock { log.joined(separator: "\n") }
        XCTAssertNil(ended, text)
        XCTAssertTrue(text.contains("oynuyor, yol 1"), text)
        let delays = text.matches(of: #/gecikme (\d+\.\d)/#).compactMap { Double($0.1) }
        XCTAssertLessThan(delays.last ?? 99, 2.2, text)
    }

    /// Ses, akışla aynı kuyrukta kodlanır; işlemcinin küçük bir payını almalı.
    func testSoundEncodingLeavesRoom() throws {
        let sound = try XCTUnwrap(SoundEncoder(.mp2)), begun = MirrorStream.now()
        var packets = 0
        sound.onPacket = { _, _ in packets += 1 }
        for piece in 0..<200 {
            sound.add((0..<2400).flatMap { index -> [Int16] in
                let value = Int16(8000 * sin(Double(piece * 2400 + index) * 0.0576))
                return [value, value]
            }, at: Int64(piece * 2400), now: begun)
        }
        let spent = MirrorStream.now() - begun
        print(String(format: "yansıt: 10 sn ses %.2f sn'de kodlandı, %d paket", spent, packets))
        XCTAssertGreaterThan(packets, 400)
        XCTAssertLessThan(spent, 2)
    }

    @MainActor
    func testSystemBroadcastButtonIsFound() throws {
        let button = try XCTUnwrap(BroadcastPicker.button(in: BroadcastPicker.shared.view), "iOS'un yayın düğmesi bulunamadı")
        let actions = button.allTargets.flatMap { button.actions(forTarget: $0, forControlEvent: .touchUpInside) ?? [] }
        print("yansıt: düğme \(type(of: button)) \(button.frame) \(button.allControlEvents) \(actions)")
        XCTAssertFalse(button.allControlEvents.isEmpty)
    }

    func testLandscapeFillsTheScreen() throws {
        let encoder = try ScreenEncoder()
        let guarded = NSLock()
        var units: [ScreenEncoder.Unit] = []
        encoder.onUnit = { unit in guarded.withLock { units.append(unit) } }
        for index in 0..<10 {
            encoder.take(picture(index), orientation: .left)
            encoder.encode(Int64(index), key: index == 0)
        }
        encoder.stop()
        XCTAssertEqual(units.map(\.index), Array(0..<10))
        XCTAssertEqual(units.first?.isKey, true)
        let file = XCTAttachment(data: Data(units.flatMap(\.bytes)), uniformTypeIdentifier: "public.data")
        file.name = "yan-ekran"
        file.lifetime = .keepAlways
        add(file)
    }

    /// Dik telefon ekranı: renkli zemin, kayan kare, kare numarası kadar uzayan çubuk.
    private func picture(_ number: Int) -> CVPixelBuffer {
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, 886, 1920, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [String: Any]()] as CFDictionary, &made)
        let buffer = made!
        CVPixelBufferLockBaseAddress(buffer, [])
        let context = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: 886, height: 1920, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        context.setFillColor(red: 0.09, green: 0.2, blue: 0.32, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 886, height: 1920))
        context.setFillColor(red: 0.95, green: 0.72, blue: 0.29, alpha: 1)
        context.fill(CGRect(x: number * 13 % 700, y: 900, width: 180, height: 180))
        context.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
        context.fill(CGRect(x: 20, y: 1840, width: number % 846, height: 40))
        CVPixelBufferUnlockBaseAddress(buffer, [])
        return buffer
    }
}
