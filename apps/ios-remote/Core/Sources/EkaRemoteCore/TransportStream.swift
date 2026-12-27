import Foundation

/// Akıştaki sesin biçimi. MP2 uydu yayınlarının sesidir; televizyon onu kesin tanır.
public enum SoundKind: String, CaseIterable, Sendable {
    case mp2, aac
    var streamType: UInt8 { self == .mp2 ? 0x03 : 0x0F }
}

/// H.264 görüntüyü ve sesi televizyonun açabildiği MPEG-TS akışına yerleştirir. Zamanlar 90 kHz, saat (PCR) görüntü kanalında.
public struct TransportStream {
    public static let packetSize = 188
    private static let programID: UInt16 = 0x1000, pictureID: UInt16 = 0x0100, soundID: UInt16 = 0x0101

    private let sound: SoundKind?
    private var counters: [UInt16: UInt8] = [:]

    public init(sound: SoundKind?) { self.sound = sound }

    /// Program tabloları. Televizyon akışa ancak bunları görünce başlar; anahtar karelerden önce yinelenir.
    public mutating func tables() -> [UInt8] {
        var streams: [UInt8] = [0x1B] + pid(Self.pictureID) + [0xF0, 0]
        if let sound { streams += [sound.streamType] + pid(Self.soundID) + [0xF0, 0] }
        return table(0, id: 0, [0, 1] + pid(Self.programID)) + table(Self.programID, id: 2, pid(Self.pictureID) + [0xF0, 0] + streams)
    }

    public mutating func picture(_ unit: [UInt8], time: UInt64, clock: UInt64, isKey: Bool) -> [UInt8] {
        var field: [UInt8] = [isKey ? 0x50 : 0x10]
        field += [UInt8(truncatingIfNeeded: clock >> 25), UInt8(truncatingIfNeeded: clock >> 17), UInt8(truncatingIfNeeded: clock >> 9),
                  UInt8(truncatingIfNeeded: clock >> 1), UInt8(clock & 1) << 7 | 0x7E, 0]
        // Görüntü biriminin boyu yazılmaz (0); 64 KB'ı aşabilir.
        return packets(Self.pictureID, [0, 0, 1, 0xE0, 0, 0] + stamp(time) + unit, field: field)
    }

    /// frames: ADTS başlıklı AAC ya da MP2 paketi.
    public mutating func sound(_ frames: [UInt8], time: UInt64) -> [UInt8] {
        let size = frames.count + 8
        return packets(Self.soundID, [0, 0, 1, 0xC0, UInt8(size >> 8), UInt8(size & 0xFF)] + stamp(time) + frames, field: [])
    }

    /// Boş paketler: çözücü atar, yalnız akışın boyunu tutar.
    public static func padding(_ count: Int) -> [UInt8] {
        let one: [UInt8] = [0x47, 0x1F, 0xFF, 0x10] + [UInt8](repeating: 0xFF, count: packetSize - 4)
        return (0..<max(0, count)).flatMap { _ in one }
    }

    private func pid(_ id: UInt16) -> [UInt8] { [0xE0 | UInt8(id >> 8), UInt8(id & 0xFF)] }

    private func stamp(_ time: UInt64) -> [UInt8] {
        [0x80, 0x80, 5, 0x21 | UInt8(time >> 29 & 0x0E), UInt8(time >> 22 & 0xFF), 1 | UInt8(time >> 14 & 0xFE), UInt8(time >> 7 & 0xFF), 1 | UInt8(time << 1 & 0xFE)]
    }

    private mutating func header(_ id: UInt16, start: Bool, field: Bool) -> [UInt8] {
        let count = counters[id] ?? 0
        counters[id] = (count + 1) & 0x0F
        return [0x47, (start ? 0x40 : 0) | UInt8(id >> 8), UInt8(id & 0xFF), (field ? 0x30 : 0x10) | count]
    }

    private mutating func table(_ id: UInt16, id tableID: UInt8, _ content: [UInt8]) -> [UInt8] {
        var section: [UInt8] = [tableID, 0xB0, UInt8(content.count + 9), 0, 1, 0xC1, 0, 0] + content
        var crc: UInt32 = 0xFFFF_FFFF
        for byte in section {
            crc ^= UInt32(byte) << 24
            for _ in 0..<8 { crc = crc & 0x8000_0000 == 0 ? crc << 1 : crc << 1 ^ 0x04C1_1DB7 }
        }
        section += [UInt8(crc >> 24), UInt8(crc >> 16 & 0xFF), UInt8(crc >> 8 & 0xFF), UInt8(crc & 0xFF)]
        let packet = header(id, start: true, field: false) + [0] + section
        return packet + [UInt8](repeating: 0xFF, count: Self.packetSize - packet.count)
    }

    /// Yükü paketlere böler. field ilk paketin ek alanıdır; son paket dolgu ile tamamlanır.
    private mutating func packets(_ id: UInt16, _ payload: [UInt8], field: [UInt8]) -> [UInt8] {
        var out: [UInt8] = []
        out.reserveCapacity((payload.count / 184 + 2) * Self.packetSize)
        var field = field, at = 0
        while at < payload.count {
            let left = payload.count - at
            var extra = field.isEmpty ? [] : [UInt8(field.count)] + field
            let gap = 184 - extra.count - left
            if gap > 0 {
                if extra.isEmpty { extra = gap == 1 ? [0] : [UInt8(gap - 1), 0] + [UInt8](repeating: 0xFF, count: gap - 2) }
                else { extra = [UInt8(field.count + gap)] + field + [UInt8](repeating: 0xFF, count: gap) }
            }
            let take = min(184 - extra.count, left)
            out += header(id, start: at == 0, field: !extra.isEmpty)
            out += extra
            out += payload[at..<(at + take)]
            at += take
            field = []
        }
        return out
    }
}

/// AAC paketinin ADTS başlığı.
public enum ADTS {
    private static let rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]

    public static func framed(_ packet: [UInt8], rate: Int, channels: Int) -> [UInt8] {
        let index = UInt8(rates.firstIndex(of: rate) ?? 4), count = UInt8(channels), size = packet.count + 7
        return [0xFF, 0xF1, 0x40 | index << 2 | count >> 2, count << 6 | UInt8(size >> 11), UInt8(size >> 3 & 0xFF), UInt8(size << 5 & 0xE0) | 0x1F, 0xFC] + packet
    }
}
