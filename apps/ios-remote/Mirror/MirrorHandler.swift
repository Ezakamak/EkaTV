import CoreMedia
import EkaRemoteCore
import ReplayKit

/// iOS'un ekran yayınını alan eklenti. Yayını kullanıcı iOS'un kendi penceresinden başlatır ve durdurur.
final class MirrorHandler: RPBroadcastSampleHandler {
    private var stream: MirrorStream?
    private let log = MirrorLog()
    private var picture = "", sound = ""

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        guard let target = Handoff.target else { return fail(String(localized: "Önce EkaTV’de televizyona bağlan.")) }
        Handoff.phase = .opening
        log.add("yansıtma başladı")
        do {
            let stream = try MirrorStream(host: target.host, player: target.player, sound: { Handoff.sound }, note: log.add) { [weak self] in self?.ended($0) }
            stream.onPlaying = { Handoff.phase = .playing }
            // Her yansıtmada biraz daha azı denenir; televizyon takılırsa yeniden büyür.
            stream.target = max(1.7, Handoff.delay - 0.1)
            stream.onTarget = { Handoff.delay = $0 }
            stream.way = Handoff.way
            stream.onWay = { Handoff.way = $0 }
            try stream.start()
            self.stream = stream
        } catch {
            log.add("başlatılamadı: \(error)")
            fail(String(localized: "Yansıtma başlatılamadı."))
        }
    }

    override func processSampleBuffer(_ sample: CMSampleBuffer, with type: RPSampleBufferType) {
        switch type {
        case .video:
            let value = CMGetAttachment(sample, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber
            let orientation = value.flatMap { CGImagePropertyOrientation(rawValue: $0.uint32Value) } ?? .up
            if let image = CMSampleBufferGetImageBuffer(sample) {
                let now = "\(CVPixelBufferGetWidth(image))x\(CVPixelBufferGetHeight(image)), yön \(orientation.rawValue)"
                if now != picture { picture = now; log.add("ekran \(now)") }
            }
            stream?.take(sample, orientation: orientation)
        case .audioApp:
            if sound.isEmpty, let format = CMSampleBufferGetFormatDescription(sample), let about = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee {
                sound = "\(Int(about.mSampleRate)) Hz, \(about.mChannelsPerFrame) kanal, \(about.mBitsPerChannel) bit, işaret \(about.mFormatFlags), parça \(CMSampleBufferGetNumSamples(sample))"
                log.add("ses \(sound)")
            }
            stream?.take(sound: sample)
        default: break
        }
    }

    override func broadcastFinished() {
        Handoff.phase = .off
        log.add("yansıtma bitti")
        stream?.stop()
        log.finish()
    }

    private func ended(_ reason: MirrorStream.End) {
        switch reason {
        case .noPlayer: fail(String(localized: "Bu televizyonda ekranı açacak oynatıcı bulunamadı."))
        case .refused: fail(String(localized: "Televizyon ekranı açmadı. EkaTV’de Bağlantı kaydını paylaş, nedeni orada yazar."))
        case .closedByTV: fail(String(localized: "Yansıtma televizyondan kapatıldı."))
        case .failed(let why): log.add(why); fail(String(localized: "Televizyonla bağlantı koptu."))
        }
    }

    private func fail(_ reason: String) {
        Handoff.phase = .off
        log.finish()
        finishBroadcastWithError(NSError(domain: "EkaTV", code: 1, userInfo: [NSLocalizedFailureReasonErrorKey: reason]))
    }
}

/// Eklentinin günlüğü; uygulamadaki bağlantı kaydına eklenir. Televizyonun adından ve adresinden başka kişisel bilgi yazılmaz.
final class MirrorLog {
    private let queue = DispatchQueue(label: "ekatv.gunluk")
    private var lines: [String] = []

    func add(_ text: String) {
        let time = Date().formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).second(.twoDigits))
        queue.async { [self] in
            lines = (lines + ["\(time)  \(text)"]).suffix(80)
            // iOS eklentiyi her an kapatabilir; satır bekletilmez.
            Handoff.log = lines.joined(separator: "\n")
        }
    }
    /// Yazılmayı bekleyen satır kalmasın.
    func finish() { queue.sync {} }
}
