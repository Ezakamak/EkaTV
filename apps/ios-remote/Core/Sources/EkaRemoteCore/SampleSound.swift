#if canImport(CoreMedia)
import CoreMedia

/// iOS'un verdiği sesi çift kanal, sıralı örneklere getirir. ReplayKit sesi 44,1 kHz ve ters bayt sıralı (big-endian) verir.
public enum SampleSound {
    /// Okunamayan sesin nedeni; bağlantı kaydına yazılır.
    public struct Failure: Error, CustomStringConvertible { public let description: String }

    public static func stereo(_ sample: CMSampleBuffer) throws -> (samples: [Int16], rate: Double) {
        guard let format = CMSampleBufferGetFormatDescription(sample), let about = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee,
              about.mFormatID == kAudioFormatLinearPCM, about.mSampleRate > 0, about.mChannelsPerFrame > 0 else { throw Failure(description: "biçim bilinmiyor") }
        let isFloat = about.mFormatFlags & kAudioFormatFlagIsFloat != 0, isBig = about.mFormatFlags & kAudioFormatFlagIsBigEndian != 0
        let isSplit = about.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0, size = Int(about.mBitsPerChannel) / 8, channels = Int(about.mChannelsPerFrame)
        guard isFloat && size == 4 || !isFloat && size == 2 else { throw Failure(description: "\(about.mBitsPerChannel) bit, işaret \(about.mFormatFlags)") }
        guard let block = CMSampleBufferGetDataBuffer(sample) else { throw Failure(description: "veri yok") }
        let length = CMBlockBufferGetDataLength(block), frames = min(CMSampleBufferGetNumSamples(sample), length / (size * channels))
        guard frames > 0 else { throw Failure(description: "\(length) bayt, \(CMSampleBufferGetNumSamples(sample)) örnek") }
        // Ses parça parça durabilir; kopyalamak hepsini birleştirir.
        var bytes = [UInt8](repeating: 0, count: length)
        let code = bytes.withUnsafeMutableBytes { CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: $0.baseAddress!) }
        guard code == noErr else { throw Failure(description: "kopya \(code)") }
        let plane = length / channels
        let out = bytes.withUnsafeBytes { data in
            (0..<(frames * 2)).map { index -> Int16 in
                let frame = index / 2, channel = min(index % 2, channels - 1)
                let at = isSplit ? channel * plane + frame * size : (frame * channels + channel) * size
                if isFloat {
                    let raw = data.loadUnaligned(fromByteOffset: at, as: UInt32.self), value = Float(bitPattern: isBig ? raw.byteSwapped : raw)
                    return Int16(max(-1, min(1, value.isFinite ? value : 0)) * 32767)
                }
                let raw = data.loadUnaligned(fromByteOffset: at, as: Int16.self)
                return isBig ? raw.byteSwapped : raw
            }
        }
        return (out, about.mSampleRate)
    }
}
#endif
