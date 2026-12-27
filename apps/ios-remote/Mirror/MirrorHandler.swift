import EkaRemoteCore
import ReplayKit

/// iOS'un ekran yayınını alan eklenti. Yayını kullanıcı iOS'un kendi penceresinden başlatır ve durdurur.
final class MirrorHandler: RPBroadcastSampleHandler {
    private var stream: MirrorStream?
    private let log = MirrorLog()

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        guard let target = Handoff.target else { return fail(String(localized: "Önce EkaTV’de televizyona bağlan.")) }
        Handoff.phase = .opening
        log.add("yansıtma başladı")
        do {
            let stream = try MirrorStream(host: target.host, player: target.player, note: log.add) { [weak self] in self?.ended($0) }
            stream.onPlaying = { Handoff.phase = .playing }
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
            stream?.take(sample, orientation: value.flatMap { CGImagePropertyOrientation(rawValue: $0.uint32Value) } ?? .up)
        case .audioApp: stream?.take(sound: sample)
        default: break
        }
    }

    override func broadcastFinished() {
        Handoff.phase = .off
        log.add("yansıtma bitti")
        stream?.stop()
        log.save()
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
        log.save()
        finishBroadcastWithError(NSError(domain: "EkaTV", code: 1, userInfo: [NSLocalizedFailureReasonErrorKey: reason]))
    }
}

/// Eklentinin günlüğü; uygulamadaki bağlantı kaydına eklenir. Televizyonun adından ve adresinden başka kişisel bilgi yazılmaz.
final class MirrorLog {
    private let queue = DispatchQueue(label: "ekatv.gunluk")
    private var lines: [String] = [], saved = 0.0

    func add(_ text: String) {
        let time = Date().formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).second(.twoDigits))
        queue.async { [self] in
            lines = (lines + ["\(time)  \(text)"]).suffix(80)
            let now = MirrorStream.now()
            if now - saved > 1 { saved = now; Handoff.log = lines.joined(separator: "\n") }
        }
    }
    func save() { queue.sync { Handoff.log = lines.joined(separator: "\n") } }
}
