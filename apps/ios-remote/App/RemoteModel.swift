import EkaRemoteCore
import Foundation
import Observation

@MainActor @Observable
final class RemoteModel {
    enum Status: Equatable {
        case searching, connecting, waitingForApproval, connected
        case denied, approvalMissed, unreachable, permissionDenied

        var busy: Bool { self == .searching || self == .connecting }
        var short: String {
            switch self {
            case .searching: return String(localized: "Aranıyor")
            case .connecting: return String(localized: "Bağlanıyor")
            case .waitingForApproval: return String(localized: "Televizyonda onay bekliyor")
            case .connected: return String(localized: "Bağlı")
            case .denied: return String(localized: "Televizyon izin vermedi")
            case .approvalMissed: return String(localized: "Onay verilmedi")
            case .unreachable: return String(localized: "Ulaşılamıyor")
            case .permissionDenied: return String(localized: "Yerel ağ izni kapalı")
            }
        }
    }

    /// Televizyondan kanal listesi alma.
    enum Import: Equatable { case off, waiting, received(Int), failed }

    /// Ekran yansıtma: televizyonda ekranı açacak oynatıcı.
    enum Mirror: Equatable { case searching, ready, missing }

    /// Son komutun sonucu. "sent" yalnızca televizyon yanıt verince olur.
    enum Outcome: Equatable {
        case waiting, sent, practiced, dropped, notConnected, practiceOff, noAnswer, listReceived(Int)
    }

    private struct Press {
        let key: TVKey, title: String, last: Bool
    }

    private(set) var status = Status.searching
    /// Son komutun adı ve sonucu.
    private(set) var lastTitle = ""
    private(set) var lastResult: Outcome?
    /// Ekranda yalnız aksayan yazılır; giden komut yazılmaz, VoiceOver okur.
    var problem: String? {
        switch lastResult {
        case .dropped, .notConnected, .practiceOff: return String(localized: "Gönderilemedi")
        case .noAnswer: return String(localized: "Televizyon yanıt vermedi")
        default: return nil
        }
    }
    /// VoiceOver'ın okuduğu cümle. Dillerde sözcük sırası değiştiği için parçalardan kurulmaz.
    var spoken: String {
        switch lastResult {
        case nil: return ""
        case .waiting: return lastTitle
        case .sent: return String(localized: "\(lastTitle) gönderildi")
        case .practiced: return String(localized: "\(lastTitle) denendi")
        case .dropped: return String(localized: "\(lastTitle) gönderilemedi")
        case .notConnected: return String(localized: "\(lastTitle) gönderilemedi: bağlı değil")
        case .practiceOff: return String(localized: "\(lastTitle) gönderilemedi: sanal televizyon kapalı")
        case .noAnswer: return String(localized: "\(lastTitle) televizyon yanıt vermedi")
        case .listReceived(let count): return String(localized: "Kanal listesi geldi: \(String(count)) kanal")
        }
    }
    /// Kanal satırında ad zaten okunur; yalnız sonuç.
    var spokenResult: String {
        switch lastResult {
        case nil, .waiting, .listReceived: return ""
        case .sent: return String(localized: "gönderildi")
        case .practiced: return String(localized: "denendi")
        case .dropped: return String(localized: "gönderilemedi")
        case .notConnected: return String(localized: "gönderilemedi: bağlı değil")
        case .practiceOff: return String(localized: "gönderilemedi: sanal televizyon kapalı")
        case .noAnswer: return String(localized: "televizyon yanıt vermedi")
        }
    }
    /// Son gönderilen kanal; listede işaretlenir.
    private(set) var lastChannel: Int?
    private(set) var address: String?
    /// Denemede örnek kanallar görünür; kullanıcının listesine dokunulmaz.
    var channels: ChannelList { practice == nil ? saved : samples }
    private var saved = ChannelList()
    private var samples = PracticeTV.samples
    /// Televizyonsuz deneme. Doluyken ağa hiçbir şey gitmez.
    private(set) var practice: PracticeTV?
    /// Kullanıcının televizyonuna verdiği ad.
    private(set) var name: String
    private(set) var importing = Import.off
    private(set) var mirror = Mirror.searching
    private(set) var log: [String] = []

    var usesArrows: Bool { didSet { defaults.set(usesArrows, forKey: "oklar") } }

    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var port = LegacyProtocol.port
    @ObservationIgnored private var link: TVLink?
    @ObservationIgnored private var receiver: ReportReceiver?
    /// EkaTV listeyi iPhone'un 80 numaralı kapısına gönderir; a-Shell kurulum aracıyla aynı yol.
    @ObservationIgnored private var reportPort: UInt16 = 80
    @ObservationIgnored private var search: Task<Void, Never>?
    @ObservationIgnored private var queue: [Press] = []
    @ObservationIgnored private var unanswered: [Press] = []
    @ObservationIgnored private var pumping = false
    @ObservationIgnored private var connectedAt: Date?
    @ObservationIgnored private var searchAfterFailure = false
    @ObservationIgnored private var active = false

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        #if DEBUG
        // Yalnızca benzetici sınaması: gerçek yapıda bu satırlar derlenmez.
        let environment = ProcessInfo.processInfo.environment
        if let host = environment["EKATV_TEST_HOST"] {
            defaults.removePersistentDomain(forName: Bundle.main.bundleIdentifier ?? "")
            defaults.set(host, forKey: "adres")
            port = UInt16(environment["EKATV_TEST_PORT"] ?? "") ?? port
            reportPort = 8099
        }
        #endif
        usesArrows = defaults.bool(forKey: "oklar")
        address = defaults.string(forKey: "adres")
        name = defaults.string(forKey: "ad") ?? Self.defaultName
        if let data = defaults.data(forKey: "kanallar"), let list = try? JSONDecoder().decode(ChannelList.self, from: data) {
            saved = list
        }
    }

    // MARK: Bağlantı

    /// Uygulama öne geldi. İzin penceresi kapanınca da buraya düşülür.
    func wake() {
        active = true
        guard practice == nil else { return }
        if importing == .waiting && receiver == nil { startImport() }
        if status != .connected && status != .waitingForApproval || link == nil { reconnect() }
    }

    func sleep() {
        active = false
        receiver?.close()
        receiver = nil
        guard practice == nil else { return }
        drop()
        if status == .connected || status.busy { status = .connecting }
    }

    /// Bilinen adresi, olmazsa bütün ağı dener.
    func reconnect() {
        if let address { connect(to: address, thenSearch: true) } else { find() }
    }

    func find() {
        drop()
        status = .searching
        let port = port
        search = Task { [weak self] in
            let interfaces = TVFinder.localAddresses()
            let hosts = interfaces.flatMap { Subnet.neighbours(of: $0.address, mask: $0.mask) }
            let own = interfaces.map { "\($0.name) \($0.address)" }.joined(separator: ", ")
            self?.note("arama: \(own) · \(String(hosts.count)) adres")
            let found = await TVFinder.find(in: hosts, port: port)
            guard let self, !Task.isCancelled else { return }
            self.note(found.map { "bulundu: \($0)" } ?? "bulunamadı")
            if let found { self.connect(to: found, thenSearch: false) } else { self.status = .unreachable }
        }
    }

    /// Elle yazılan adres; ev ağı dışındaki adres kabul edilmez. Sayı klavyesi bazı dillerde nokta yerine virgül koyar; U+066B Arapçanınkidir.
    func useAddress(_ text: String) -> Bool {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines).westernDigits
            .replacingOccurrences(of: "[,\u{66B}]", with: ".", options: .regularExpression)
        guard let value = Subnet.parse(text), Subnet.isPrivate(value) else { return false }
        connect(to: Subnet.text(value), thenSearch: false)
        return true
    }

    private func connect(to address: String, thenSearch: Bool) {
        drop()
        status = .connecting
        searchAfterFailure = thenSearch
        note("bağlanılıyor: \(address):\(String(port))")
        link = TVLink(address: address, port: port) { [weak self] event in self?.handle(event, address: address) }
    }

    private func drop() {
        search?.cancel()
        search = nil
        link?.close()
        link = nil
        connectedAt = nil
        if !queue.isEmpty || !unanswered.isEmpty { lastResult = .dropped }
        queue.removeAll()
        unanswered.removeAll()
    }

    private func handle(_ event: TVLink.Event, address: String) {
        switch event {
        case .opened(let local):
            note("kapı açık, yerel adres \(local)")
            link?.send(LegacyProtocol.handshake(address: local, identifier: identifier, name: Self.nameOnTV))
        case .reply(let reply):
            note(describe(reply))
            answered(reply, address: address)
        case .closed(let reason, let permissionDenied):
            note(reason)
            let stable = connectedAt.map { Date().timeIntervalSince($0) > 5 } ?? false
            let refused = status == .denied || status == .approvalMissed
            let waiting = status == .waitingForApproval
            let retry = searchAfterFailure && connectedAt == nil && status == .connecting
            let pending = queue
            drop()
            if permissionDenied { status = .permissionDenied }
            else if refused { return }
            else if waiting { status = .approvalMissed }
            else if stable && active {
                // Boşta kalan bağlantıyı televizyon kapatabilir; bekleyen tuşlarla sessizce yeniden kur.
                connect(to: address, thenSearch: false)
                queue = pending
            }
            else if retry && active { find() }
            else { status = .unreachable }
        }
    }

    private func answered(_ reply: LegacyProtocol.Reply, address: String) {
        switch reply {
        case .granted:
            status = .connected
            connectedAt = connectedAt ?? Date()
            self.address = address
            defaults.set(address, forKey: "adres")
            pump()
        case .waitingForApproval:
            if status != .connected { status = .waitingForApproval }
        case .denied:
            status = .denied
        case .cancelled:
            status = .approvalMissed
        case .keyAccepted:
            guard !unanswered.isEmpty else { return }
            let press = unanswered.removeFirst()
            if press.last && queue.isEmpty && unanswered.isEmpty { lastResult = .sent }
        case .unknown:
            break
        }
    }

    /// Televizyon izin verdiği telefonu bununla tanır. Aygıta ait gerçek bir bilgi değildir, rastgele üretilir.
    private var identifier: String {
        if let saved = defaults.string(forKey: "kimlik") { return saved }
        let made = (["02"] + (0..<5).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }).joined(separator: "-")
        defaults.set(made, forKey: "kimlik")
        return made
    }

    // MARK: Ad

    /// Ad verilmemişse görünür. Saklanmaz, uygulamanın dilini izler.
    static var defaultName: String { String(localized: "Televizyon") }

    /// Televizyonun onay penceresinde ve aygıt listesinde yazar. Verilmiş izinler sürsün diye dile göre değişmez.
    static let nameOnTV = "EkaTV Kumanda"

    /// Boş bırakılırsa ilk ada döner.
    func rename(_ text: String) {
        let text = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(24))
        name = text.isEmpty ? Self.defaultName : text
        defaults.set(text.isEmpty ? nil : text, forKey: "ad")
    }

    // MARK: Televizyonsuz deneme

    func startPractice() {
        stopImport()
        drop()
        samples = PracticeTV.samples
        practice = PracticeTV()
        forgetLast()
        status = .connected
        note("deneme başladı")
    }

    func endPractice() {
        guard practice != nil else { return }
        stopImport()
        practice = nil
        forgetLast()
        note("deneme bitti")
        reconnect()
    }

    private func forgetLast() {
        lastTitle = ""
        lastResult = nil
        lastChannel = nil
    }

    // MARK: Tuşlar

    func press(_ key: TVKey) { send([key], title: key.label) }

    func open(_ channel: Channel) {
        if send(TVKey.channel(channel.number), title: channel.label) { lastChannel = channel.number }
    }

    func open(number: Int) {
        if send(TVKey.channel(number), title: "\(number)") { lastChannel = number }
    }

    @discardableResult
    private func send(_ keys: [TVKey], title: String) -> Bool {
        guard !keys.isEmpty else { return false }
        lastTitle = title
        if practice != nil {
            var worked = true
            for key in keys { worked = practice?.press(key) ?? false }
            lastResult = worked ? .practiced : .practiceOff
            return worked
        }
        guard status == .connected || (status == .connecting && link != nil) else {
            lastResult = .notConnected
            return false
        }
        // Basılı tutulan tuş televizyonun hızını aşarsa fazlası atılır, parmak kalkınca devam etmesin.
        guard queue.count < 6 else { return false }
        lastResult = .waiting
        queue += keys.enumerated().map { Press(key: $1, title: title, last: $0 == keys.count - 1) }
        pump()
        return true
    }

    /// Tuşları en az 0,2 saniye arayla yollar; televizyon daha sık gelenleri kaçırabiliyor.
    private func pump() {
        guard !pumping, status == .connected, let link, !queue.isEmpty else { return }
        pumping = true
        let press = queue.removeFirst()
        unanswered.append(press)
        note("tuş: \(press.key.rawValue)")
        link.send(LegacyProtocol.press(press.key))
        Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(200))
            self?.pumping = false
            self?.pump()
        }
        if press.last {
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(2))
                guard let self, self.lastTitle == press.title, self.lastResult == .waiting, self.queue.isEmpty else { return }
                self.lastResult = .noAnswer
                self.unanswered.removeAll()
            }
        }
    }

    // MARK: Kanallar

    func add(_ channel: Channel) { change { $0.add(channel) } }
    func remove(_ channel: Channel) { change { $0.remove(channel.number) } }
    func moveToTop(_ channel: Channel) { change { $0.moveToTop(channel.number) } }

    /// Televizyonda "Kanal adlarını gönder"e basılana kadar bekler. Uygulama arkadayken kapı kapalıdır.
    func startImport() {
        receiver?.close()
        receiver = nil
        guard practice == nil, let address else { importing = .failed; return }
        importing = .waiting
        do {
            receiver = try ReportReceiver(port: reportPort, television: address) { [weak self] event in self?.handle(event) }
        } catch {
            note("liste kapısı açılamadı: \(String(describing: error))")
            importing = .failed
        }
    }

    func stopImport() {
        receiver?.close()
        receiver = nil
        importing = .off
    }

    private func handle(_ event: ReportReceiver.Event) {
        switch event {
        case .ready: note("kanal listesi bekleniyor: \(String(reportPort))")
        case .rejected(let reason): note(reason)
        case .failed(let reason):
            note("liste kapısı açılamadı: \(reason)")
            receiver = nil
            importing = .failed
        case .received(let list):
            note("kanal listesi geldi: \(String(list.count))")
            change { $0.replace(with: list) }
            lastChannel = nil
            lastTitle = ""
            lastResult = .listReceived(list.count)
            importing = .received(list.count)
            // Televizyon yanıtı alabilsin diye kapı hemen değil, biraz sonra kapanır.
            let old = receiver
            receiver = nil
            Task {
                try? await Task.sleep(for: .seconds(1))
                old?.close()
            }
        }
    }

    // MARK: Ekran yansıtma

    /// Televizyonun oynatıcısını bulur ve ekran yayını eklentisine bildirir.
    func prepareMirror() async {
        guard practice == nil, let address else { return }
        mirror = .searching
        let player = await TelevisionPlayer.find(on: address)
        guard address == self.address else { return }
        Handoff.target = .init(host: address, player: player)
        mirror = player == nil ? .missing : .ready
        note(player.map { "oynatıcı bulundu: \(String($0.renderer.port))" } ?? "oynatıcı bulunamadı")
    }

    /// Fotoğraf, video ve müzik oynatma. Sayfa kapanınca da sürer.
    @ObservationIgnored private(set) lazy var player = PlayModel { [weak self] text in self?.note("\(text)") }

    private func change(_ edit: (inout ChannelList) -> Void) {
        guard practice == nil else { return edit(&samples) }
        edit(&saved)
        if let data = try? JSONEncoder().encode(saved) { defaults.set(data, forKey: "kanallar") }
    }

    // MARK: Bağlantı kaydı

    /// Yalnızca bellekte durur; kullanıcı kendisi paylaşmadıkça telefondan çıkmaz.
    var logText: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        let mirror = Handoff.log
        return ([String(localized: "EkaTV Kumanda \(version) (\(build)) · \(status.short)")] + log + (mirror.isEmpty ? [] : ["", String(localized: "Ekranı yansıt"), mirror])).joined(separator: "\n")
    }

    private func note(_ text: String.LocalizationValue) {
        log.append(Date().formatted(.dateTime.hour().minute().second()) + "  " + String(localized: text))
        if log.count > 400 { log.removeFirst(100) }
    }

    private func describe(_ reply: LegacyProtocol.Reply) -> String.LocalizationValue {
        switch reply {
        case .granted: return "yanıt: izin verildi"
        case .denied: return "yanıt: reddedildi"
        case .waitingForApproval: return "yanıt: televizyonda onay bekleniyor"
        case .cancelled: return "yanıt: onay iptal ya da süre doldu"
        case .keyAccepted: return "yanıt: tuş kabul edildi"
        case .unknown(let data):
            let bytes = data.prefix(40).map { String(format: "%02x", $0) }.joined(separator: " ")
            return "yanıt: bilinmeyen \(bytes)"
        }
    }
}
