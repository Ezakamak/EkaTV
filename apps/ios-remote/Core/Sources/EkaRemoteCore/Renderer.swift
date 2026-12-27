import Foundation

/// Televizyonun kendi oynatıcısı (DLNA; UPnP AVTransport). Bir adres açtırılır, oynatılır, durdurulur, sarılır ve nerede olduğu sorulur.
public struct Renderer: Equatable, Codable, Sendable {
    public enum Call: Equatable { case open(url: String, title: String, form: Form), play, pause, seek(Double), stop, state, position }

    public enum Kind: String, Sendable { case video = "videoItem", photo = "imageItem", music = "audioItem.musicTrack" }

    /// Akışın televizyona nasıl tanıtıldığı. Modeller farklı davrandığı için sırayla denenir.
    public struct Form: Equatable, Sendable {
        public let mime: String, features: String, http: String
        /// Canlı akışın boyu yoktur; bazı televizyonlar yazılmazsa açmaz, onlara çok büyük bir boy söylenir.
        public let length: Int?
        public let kind: Kind

        public init(mime: String, features: String, http: String, length: Int?, kind: Kind = .video) {
            self.mime = mime
            self.features = features
            self.http = http
            self.length = length
            self.kind = kind
        }

        /// Telefondaki bitmiş dosya: boyu bellidir, içinde ileri geri gidilir.
        public static func file(_ kind: Kind, mime: String, size: Int) -> Form {
            Form(mime: mime, features: "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=\(kind == .photo ? "00F" : "017")00000000000000000000000000000", http: "HTTP/1.1", length: size, kind: kind)
        }
        public static let all = [
            Form(mime: "video/mpeg", features: "DLNA.ORG_OP=00;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000", http: "HTTP/1.0", length: nil),
            Form(mime: "video/mpeg", features: "DLNA.ORG_OP=00;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000", http: "HTTP/1.1", length: 17_179_869_184),
            Form(mime: "video/mpeg", features: "DLNA.ORG_PN=AVC_TS_MP_HD_AAC_MULT5_ISO;DLNA.ORG_OP=00;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=8D100000000000000000000000000000", http: "HTTP/1.0", length: nil)
        ]
    }

    /// Oynatıcının tanıtım dosyasının bilinen yerleri: F serisinde 7676 numaralı kapıda smp_16, komşu modellerde yakın numaralar; eskiler 52235'te.
    public static let places: [(port: UInt16, path: String)] =
        ([16, 15, 14, 17] + Array(1...13) + Array(18...40)).map { (7676, "/smp_\($0)_") } + [(52235, "/dmr/SamsungMRDesc.xml"), (9197, "/dmr")]

    private static let service = "urn:schemas-upnp-org:service:AVTransport:1"
    public let port: UInt16
    public let control: String

    /// Tanıtım dosyasından AVTransport adresi. Dosya başka bir aygıtı anlatıyorsa nil.
    public init?(description: String, port: UInt16) {
        let services = description.components(separatedBy: "<service>").dropFirst()
        guard let mine = services.first(where: { Self.value("serviceType", in: $0)?.contains("AVTransport") == true }),
              var path = Self.value("controlURL", in: mine) else { return nil }
        if let address = URLComponents(string: path), address.host != nil { path = address.path }
        self.port = port
        control = path.hasPrefix("/") ? path : "/" + path
    }

    public func headers(_ call: Call) -> [(String, String)] {
        [("Content-Type", "text/xml; charset=\"utf-8\""), ("SOAPACTION", "\"\(Self.service)#\(call.name)\"")]
    }

    public func body(_ call: Call) -> String {
        var inside = "<InstanceID>0</InstanceID>"
        switch call {
        case .open(let url, let title, let form):
            inside += "<CurrentURI>\(Self.escaped(url))</CurrentURI><CurrentURIMetaData>\(Self.escaped(Self.about(url, title, form)))</CurrentURIMetaData>"
        case .play: inside += "<Speed>1</Speed>"
        case .seek(let seconds): inside += "<Unit>REL_TIME</Unit><Target>\(Self.clock(seconds))</Target>"
        case .pause, .stop, .state, .position: break
        }
        return "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
            + "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\">"
            + "<s:Body><u:\(call.name) xmlns:u=\"\(Self.service)\">\(inside)</u:\(call.name)></s:Body></s:Envelope>"
    }

    private static func about(_ url: String, _ title: String, _ form: Form) -> String {
        let size = form.features.contains("OP=01") ? form.length.map { " size=\"\($0)\"" } ?? "" : ""
        return "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\">"
            + "<item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>\(escaped(title))</dc:title><upnp:class>object.item.\(form.kind.rawValue)</upnp:class>"
            + "<res protocolInfo=\"http-get:*:\(form.mime):\(form.features)\"\(size)>\(escaped(url))</res></item></DIDL-Lite>"
    }

    /// Yanıttaki ilk <name> öğesinin içi. Ad alanı öneki ve öznitelik olabilir.
    public static func value(_ name: String, in text: String) -> String? {
        guard let open = text.range(of: "<([A-Za-z0-9]+:)?\(name)(\\s[^>]*)?>", options: .regularExpression),
              let close = text.range(of: "</", range: open.upperBound..<text.endIndex) else { return nil }
        let inside = text[open.upperBound..<close.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
        return inside.isEmpty ? nil : inside
    }

    /// "0:01:02.500" → 62,5
    public static func seconds(_ text: String) -> Double? {
        let parts = text.split(separator: ":").map { Double($0) }
        guard parts.count == 3, let h = parts[0], let m = parts[1], let s = parts[2] else { return nil }
        return h * 3600 + m * 60 + s
    }

    /// 62,5 → "0:01:02"
    static func clock(_ seconds: Double) -> String {
        let all = max(0, Int(seconds))
        return String(format: "%d:%02d:%02d", all / 3600, all / 60 % 60, all % 60)
    }

    private static func escaped(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
}

extension Renderer.Call {
    public var name: String {
        switch self {
        case .open: return "SetAVTransportURI"
        case .play: return "Play"
        case .pause: return "Pause"
        case .seek: return "Seek"
        case .stop: return "Stop"
        case .state: return "GetTransportInfo"
        case .position: return "GetPositionInfo"
        }
    }
}
