import AVFoundation
import UIKit
import XCTest

/// Fotoğraf, video ve müziği hazırlayıp sahte oynatıcıda sırayla oynatır.
final class PlayTests: XCTestCase {
    @MainActor
    func testPhotoVideoAndMusicPlayInOrder() async throws {
        let movie = try await movie(), song = try song()
        var log: [String] = []
        let player = PlayModel { log.append($0); print("oynat:", $0) }
        let picture = try MediaFile.photo(jpeg())
        XCTAssertLessThanOrEqual(max(picture.picture?.width ?? 9999, picture.picture?.height ?? 9999), 1920)
        let photo = try jpeg()
        player.play([
            { _ in try MediaFile.photo(photo) },
            { try await MediaFile.video(movie, title: "Deneme", progress: $0) },
            { try await MediaFile.music(song, title: "Ses", progress: $0) }
        ], on: "127.0.0.1")
        var seen: [String] = []
        let begun = Date()
        while Date().timeIntervalSince(begun) < 120, player.state != .empty {
            if case .failed(let why) = player.state { return XCTFail("\(why)\n" + log.joined(separator: "\n")) }
            if player.state == .playing, let file = player.file, seen.last != file.mime {
                seen.append(file.mime)
                if file.kind == .video {
                    // Dik çekilmiş 60 karelik kaynak, yatay tuvale 30 kareyle yerleşir.
                    let track = try await AVURLAsset(url: file.url).loadTracks(withMediaType: .video)[0]
                    let (rate, formats, size, turn) = try await track.load(.nominalFrameRate, .formatDescriptions, .naturalSize, .preferredTransform)
                    XCTAssertEqual(size, CGSize(width: 1920, height: 1080))
                    XCTAssertTrue(turn.isIdentity)
                    let shot = XCTAttachment(image: UIImage(cgImage: try await AVAssetImageGenerator(asset: AVURLAsset(url: file.url)).image(at: .zero).image))
                    shot.name = "dik-video"
                    shot.lifetime = .keepAlways
                    add(shot)
                    XCTAssertLessThan(rate, 31)
                    XCTAssertEqual(formats.first?.mediaSubType, .h264)
                }
            }
            try await Task.sleep(for: .milliseconds(100))
        }
        XCTAssertEqual(player.state, .empty, log.joined(separator: "\n"))
        XCTAssertEqual(seen, ["image/jpeg", "video/mp4", "audio/mp4"])
    }

    /// Küçük video televizyonda ortada minik kalmasın diye tam ekrana büyür.
    @MainActor
    func testSmallVideoFillsTheScreen() async throws {
        let made = try await MediaFile.video(try await movie(small: true), title: "Küçük") { _ in }, asset = AVURLAsset(url: made.url)
        let size = try await asset.loadTracks(withMediaType: .video)[0].load(.naturalSize)
        XCTAssertEqual(size, CGSize(width: 1920, height: 1080))
        let shot = try await AVAssetImageGenerator(asset: asset).image(at: .zero).image
        var pixels = [UInt8](repeating: 0, count: 64 * 36 * 4)
        let context = try XCTUnwrap(CGContext(data: &pixels, width: 64, height: 36, bitsPerComponent: 8, bytesPerRow: 256, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(shot, in: CGRect(x: 0, y: 0, width: 64, height: 36))
        // Kaynak düz gridir; köşeler siyahsa görüntü ekranı doldurmamıştır.
        for corner in [65, 126, 34 * 64 + 1, 34 * 64 + 62] { XCTAssertGreaterThan(pixels[corner * 4], 25, "köşe \(corner)") }
    }

    /// Ayrıntılı video 10 Mbit/s'e iner ama kısalmaz.
    @MainActor
    func testHeavyVideoFitsTheNetwork() async throws {
        let source = try await movie(noisy: true), seconds = try await AVURLAsset(url: source).load(.duration).seconds
        let made = try await MediaFile.video(source, title: "Ağır") { _ in }, length = try await AVURLAsset(url: made.url).load(.duration).seconds
        let before = try source.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0, after = try made.url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        print(String(format: "oynat: ağır video %.1f sn %.1f Mbit/s, sonra %.1f sn %.1f Mbit/s", seconds, Double(before) * 8e-6 / seconds, length, Double(after) * 8e-6 / length))
        XCTAssertEqual(length, seconds, accuracy: 0.2)
        XCTAssertLessThan(Double(after) * 8 / length, 14_000_000)
    }

    private func image(_ width: Int, _ height: Int, _ mark: Int, noisy: Bool) -> CVPixelBuffer {
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, nil, &made)
        let buffer = made!
        CVPixelBufferLockBaseAddress(buffer, [])
        memset(CVPixelBufferGetBaseAddress(buffer)!, Int32(40 + mark % 160), CVPixelBufferGetDataSize(buffer))
        if noisy { arc4random_buf(CVPixelBufferGetBaseAddress(buffer)!, CVPixelBufferGetDataSize(buffer)) }
        CVPixelBufferUnlockBaseAddress(buffer, [])
        return buffer
    }

    private func jpeg() throws -> Data {
        let size = CGSize(width: 4032, height: 3024), format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.8) { context in
            UIColor.orange.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
    }

    private func movie(noisy: Bool = false, small: Bool = false) async throws -> URL {
        let url = FileManager.default.temporaryDirectory.appending(path: noisy ? "agir.mov" : small ? "kucuk.mp4" : "kaynak.mov")
        try? FileManager.default.removeItem(at: url)
        let writer = try AVAssetWriter(outputURL: url, fileType: small ? .mp4 : .mov)
        let width = small ? 640 : 1280, height = small ? 360 : 720
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height].merging(noisy ? [AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 40_000_000]] : [:]) { $1 })
        if !small { input.transform = CGAffineTransform(rotationAngle: .pi / 2) }
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
        writer.add(input)
        XCTAssertTrue(writer.startWriting())
        writer.startSession(atSourceTime: .zero)
        for index in 0..<180 {
            while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
            adaptor.append(image(width, height, index, noisy: noisy), withPresentationTime: CMTime(value: CMTimeValue(index), timescale: small ? 30 : 60))
        }
        input.markAsFinished()
        await writer.finishWriting()
        return url
    }

    private func song() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appending(path: "kaynak.wav")
        let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!, buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 132_300)!
        buffer.frameLength = 132_300
        for channel in 0..<2 { for index in 0..<132_300 { buffer.floatChannelData![channel][index] = Float(sin(Double(index) * 440 * 2 * .pi / 44100) * 0.2) } }
        let file = try AVAudioFile(forWriting: url, settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVLinearPCMBitDepthKey: 16])
        try file.write(from: buffer)
        return url
    }
}
