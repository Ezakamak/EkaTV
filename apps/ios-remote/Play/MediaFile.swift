import AVFoundation
import CoreTransferable
import EkaRemoteCore
import ImageIO
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Televizyona hazır dosya. 2013 televizyonu HEIC, HEVC ve 1080p60'ı açmaz; onlar JPEG'e ve 30 karelik H.264'e çevrilir.
struct MediaFile {
    struct Failure: Error {}

    let url: URL, title: String, kind: Renderer.Kind, mime: String, size: Int
    var duration = 0.0, picture: CGImage?

    var form: Renderer.Form { .file(kind, mime: mime, size: size) }

    private init(_ url: URL, title: String, kind: Renderer.Kind, mime: String, duration: Double = 0, picture: CGImage? = nil) throws {
        guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0 else { throw Failure() }
        (self.url, self.title, self.kind, self.mime, self.size, self.duration, self.picture) = (url, title, kind, mime, size, duration.isFinite ? duration : 0, picture)
    }

    static let folder = FileManager.default.temporaryDirectory.appending(path: "oynat", directoryHint: .isDirectory)

    /// Verilenden başka bütün geçici dosyaları siler; önceki oturumdan kalan da buradadır.
    static func clean(keeping file: URL? = nil) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        for old in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where old.lastPathComponent != file?.lastPathComponent {
            try? FileManager.default.removeItem(at: old)
        }
    }

    private static func place(_ type: String) -> URL {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: UUID().uuidString + "." + type)
    }

    static func prepare(_ item: PhotosPickerItem, progress: @escaping @MainActor (Double) -> Void) async throws -> MediaFile {
        if item.supportedContentTypes.contains(where: { $0.conforms(to: .movie) }) {
            guard let movie = try await item.loadTransferable(type: Movie.self) else { throw Failure() }
            defer { try? FileManager.default.removeItem(at: movie.url) }
            return try await video(movie.url, title: String(localized: "Video"), progress: progress)
        }
        guard let data = try await item.loadTransferable(type: Data.self) else { throw Failure() }
        return try photo(data)
    }

    /// Dosyalar'dan seçilen müzik, video ya da resim.
    static func prepare(_ file: URL, progress: @escaping @MainActor (Double) -> Void) async throws -> MediaFile {
        let opened = file.startAccessingSecurityScopedResource()
        defer { if opened { file.stopAccessingSecurityScopedResource() } }
        let title = file.deletingPathExtension().lastPathComponent, type = UTType(filenameExtension: file.pathExtension) ?? .data
        // iOS bunları açamaz ama televizyon açar; oldukları gibi verilir.
        if let mime = ["avi": "video/x-msvideo", "mkv": "video/x-mkv"][file.pathExtension.lowercased()] {
            let copy = place(file.pathExtension.lowercased())
            try FileManager.default.copyItem(at: file, to: copy)
            return try MediaFile(copy, title: title, kind: .video, mime: mime)
        }
        if type.conforms(to: .image) { return try photo(Data(contentsOf: file)) }
        if type.conforms(to: .audio) { return try await music(file, title: title, progress: progress) }
        return try await video(file, title: title, progress: progress)
    }

    static func photo(_ data: Data) throws -> MediaFile {
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1920]
        let url = place("jpg")
        guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let target = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw Failure() }
        CGImageDestinationAddImage(target, image, [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary)
        guard CGImageDestinationFinalize(target) else { throw Failure() }
        return try MediaFile(url, title: String(localized: "Fotoğraf"), kind: .photo, mime: "image/jpeg", picture: image)
    }

    static func music(_ file: URL, title: String, progress: @escaping @MainActor (Double) -> Void) async throws -> MediaFile {
        let asset = AVURLAsset(url: file), seconds = try await asset.load(.duration).seconds
        if file.pathExtension.lowercased() == "mp3" {
            let copy = place("mp3")
            try FileManager.default.copyItem(at: file, to: copy)
            return try MediaFile(copy, title: title, kind: .music, mime: "audio/mpeg", duration: seconds)
        }
        let url = place("m4a")
        try await export(asset, AVAssetExportPresetAppleM4A, to: url, .m4a, progress: progress)
        return try MediaFile(url, title: title, kind: .music, mime: "audio/mp4", duration: seconds)
    }

    /// Saniyede en çok bayt (10 Mbit/s): kişisel erişim noktasının Wi-Fi'ı fazlasına yetişemez, televizyon oynatırken durup yükler.
    private static let pace = 1_250_000.0

    static func video(_ file: URL, title: String, progress: @escaping @MainActor (Double) -> Void) async throws -> MediaFile {
        let asset = AVURLAsset(url: file), length = try await asset.load(.duration), seconds = length.seconds
        guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw Failure() }
        let (formats, size, rate, turn, bits) = try await track.load(.formatDescriptions, .naturalSize, .nominalFrameRate, .preferredTransform, .estimatedDataRate)
        let sounds = try await asset.loadTracks(withMediaType: .audio), voices = try await sounds.first?.load(.formatDescriptions) ?? []
        // Televizyon dönüş bilgisine bakmaz ve küçük videoyu büyütmeden ekranın ortasında gösterir. Yalnız tam ekranı dolduran video olduğu gibi gider.
        let fits = formats.allSatisfy { $0.mediaSubType == .h264 } && turn.isIdentity && size.width == 1920 && size.height == 1080 && rate < 31 && Double(bits) / 8 < pace * 1.2
            && sounds.count < 2 && voices.allSatisfy { $0.mediaSubType.rawValue == kAudioFormatMPEG4AAC }
        let url = place("mp4")
        // Çevirme uzun sürer; televizyonun zaten açabildiği video yalnız yeniden paketlenir.
        let kept: Void? = fits ? try? await export(asset, AVAssetExportPresetPassthrough, to: url, .mp4, progress: progress) : nil
        if kept == nil {
            try? FileManager.default.removeItem(at: url)
            // Hazır ayar büyütmez; küçük video tuvalde büyütülür.
            let plain = turn.isIdentity && rate < 31 && size.width >= 1920 && size.width * 9 == size.height * 16
            let canvas = plain ? nil : canvas(track, size, turn, rate, length)
            try await export(asset, AVAssetExportPreset1920x1080, to: url, .mp4, composition: canvas, limit: Int64(max(2, seconds) * pace), progress: progress)
            // Sınır videoyu küçültmek yerine sonunu kestiyse sınırsız yapılır.
            if try await AVURLAsset(url: url).load(.duration).seconds < seconds - 0.5 {
                try FileManager.default.removeItem(at: url)
                try await export(asset, AVAssetExportPreset1920x1080, to: url, .mp4, composition: canvas, progress: progress)
            }
        }
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 800, height: 800)
        let picture = try? await generator.image(at: CMTime(seconds: min(1, seconds / 2), preferredTimescale: 600)).image
        return try MediaFile(url, title: title, kind: .video, mime: "video/mp4", duration: seconds, picture: picture)
    }

    /// Dik, yan ya da hızlı videoyu 1920x1080 siyah tuvalin ortasına, en çok 30 kareyle yerleştirir. Renkler HDR değil, televizyonun bildiği BT.709 olur.
    private static func canvas(_ track: AVAssetTrack, _ size: CGSize, _ turn: CGAffineTransform, _ rate: Float, _ length: CMTime) -> AVVideoComposition {
        let shown = CGRect(origin: .zero, size: size).applying(turn), scale = min(1920 / shown.width, 1080 / shown.height)
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
        layer.setTransform(turn.concatenating(CGAffineTransform(translationX: -shown.minX, y: -shown.minY)).concatenating(CGAffineTransform(scaleX: scale, y: scale))
            .concatenating(CGAffineTransform(translationX: (1920 - shown.width * scale) / 2, y: (1080 - shown.height * scale) / 2)), at: .zero)
        let whole = AVMutableVideoCompositionInstruction()
        whole.timeRange = CMTimeRange(start: .zero, duration: length)
        whole.layerInstructions = [layer]
        let made = AVMutableVideoComposition()
        made.instructions = [whole]
        made.renderSize = CGSize(width: 1920, height: 1080)
        made.frameDuration = rate > 1 && rate < 31 ? CMTime(seconds: 1 / Double(rate), preferredTimescale: 60_000) : CMTime(value: 1, timescale: 30)
        made.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
        made.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
        made.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
        return made
    }

    private static func export(_ asset: AVAsset, _ preset: String, to url: URL, _ type: AVFileType, composition: AVVideoComposition? = nil, limit: Int64? = nil,
                               progress: @escaping @MainActor (Double) -> Void) async throws {
        // İptal edilmiş işte cancelExport başlamadan önce çağrılmış olur ve etkisiz kalabilir.
        try Task.checkCancellation()
        guard let session = AVAssetExportSession(asset: asset, presetName: preset) else { throw Failure() }
        session.outputURL = url
        session.outputFileType = type
        session.shouldOptimizeForNetworkUse = true
        session.videoComposition = composition
        if let limit { session.fileLengthLimit = limit }
        let watch = Task {
            while !Task.isCancelled {
                await progress(Double(session.progress))
                try? await Task.sleep(for: .milliseconds(300))
            }
        }
        defer { watch.cancel() }
        await withTaskCancellationHandler { await session.export() } onCancel: { session.cancelExport() }
        try Task.checkCancellation()
        guard session.status == .completed else { throw session.error ?? Failure() }
    }

    private struct Movie: Transferable {
        let url: URL
        static var transferRepresentation: some TransferRepresentation {
            FileRepresentation(importedContentType: .movie) { received in
                let copy = place(received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension)
                try FileManager.default.copyItem(at: received.file, to: copy)
                return Movie(url: copy)
            }
        }
    }
}
