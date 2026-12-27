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
        (self.url, self.title, self.kind, self.mime, self.size, self.duration, self.picture) = (url, title, kind, mime, size, duration, picture)
    }

    static let folder = FileManager.default.temporaryDirectory.appending(path: "oynat", directoryHint: .isDirectory)

    /// Önceki oturumdan kalan geçici dosyaları siler.
    static func clean() {
        try? FileManager.default.removeItem(at: folder)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    private static func place(_ type: String) -> URL { folder.appending(path: UUID().uuidString + "." + type) }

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

    static func video(_ file: URL, title: String, progress: @escaping @MainActor (Double) -> Void) async throws -> MediaFile {
        let asset = AVURLAsset(url: file), seconds = try await asset.load(.duration).seconds
        guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw Failure() }
        let (formats, size, rate) = try await track.load(.formatDescriptions, .naturalSize, .nominalFrameRate)
        let fits = formats.allSatisfy { $0.mediaSubType == .h264 } && max(size.width, size.height) <= 1920 && min(size.width, size.height) <= 1080 && rate < 31
        let url = place("mp4")
        // Çevirme uzun sürer; televizyonun zaten açabildiği video yalnız yeniden paketlenir.
        let kept: Void? = fits ? try? await export(asset, AVAssetExportPresetPassthrough, to: url, .mp4, progress: progress) : nil
        if kept == nil {
            try? FileManager.default.removeItem(at: url)
            let slower = rate < 31 ? nil : try await AVMutableVideoComposition.videoComposition(withPropertiesOf: asset)
            slower?.frameDuration = CMTime(value: 1, timescale: 30)
            try await export(asset, AVAssetExportPreset1920x1080, to: url, .mp4, composition: slower, progress: progress)
        }
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 800, height: 800)
        let picture = try? await generator.image(at: CMTime(seconds: min(1, seconds / 2), preferredTimescale: 600)).image
        return try MediaFile(url, title: title, kind: .video, mime: "video/mp4", duration: seconds, picture: picture)
    }

    private static func export(_ asset: AVAsset, _ preset: String, to url: URL, _ type: AVFileType, composition: AVVideoComposition? = nil,
                               progress: @escaping @MainActor (Double) -> Void) async throws {
        guard let session = AVAssetExportSession(asset: asset, presetName: preset) else { throw Failure() }
        session.outputURL = url
        session.outputFileType = type
        session.shouldOptimizeForNetworkUse = true
        session.videoComposition = composition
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
