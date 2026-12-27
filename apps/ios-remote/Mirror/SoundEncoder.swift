import AudioToolbox
import CoreMedia
import EkaRemoteCore

/// Uygulamaların sesini kodlar. Ses kesilse de akışta boşluk bırakmaz, araya sessizlik koyar: televizyon sesi beklerken görüntüyü de durdurur.
/// Bütün çağrılar aynı kuyruktadır.
final class SoundEncoder {
    static let rate = 48000
    let kind: SoundKind
    /// Kodlanmış paket ve akışın başından beri geçen örnek sayısı.
    var onPacket: (([UInt8], Int64) -> Void)?

    private let encode: ([Int16]) -> [UInt8]?
    /// Bir paketteki örnek ve kodlayıcının geciktirdiği örnek; paketin zamanı bu kadar geriye yazılır.
    private let size: Int, lead: Int64
    private var waiting: [Int16] = []
    private var written: Int64 = 0, packets: Int64 = 0, origin: Int64?
    private var lastReal = 0.0, hold = 0.15

    init?(_ kind: SoundKind) {
        self.kind = kind
        switch kind {
        case .mp2:
            let encoder = MP2Encoder()
            encode = encoder.encode
            size = MP2Encoder.samples
            lead = Int64(MP2Encoder.lead)
        case .aac:
            guard let encoder = AACEncoder() else { return nil }
            encode = encoder.encode
            size = AACEncoder.samples
            lead = encoder.lead
        }
    }

    /// place: bu sesin akıştaki yeri (örnek). Küçük kaymalar yutulur, büyüğü sessizlikle ya da atarak düzeltilir.
    func add(_ samples: [Int16], at place: Int64, now: Double) {
        lastReal = now
        // ReplayKit sesi yarım saniyelik parçalarla da verebilir; iki parçanın arasına sessizlik girmesin.
        hold = max(hold, min(1, Double(samples.count / 2) / Double(Self.rate) + 0.15))
        begin(at: place)
        let gap = place - written, tolerance = Int64(Self.rate / 10)
        if gap > tolerance { silence(gap) }
        let late = gap < -tolerance ? min(Int(-gap), samples.count / 2) : 0
        waiting += samples.dropFirst(late * 2)
        written += Int64(samples.count / 2 - late)
        drain()
    }

    /// Ses gelmiyorsa akışı place'e kadar sessizlikle doldurur.
    func fill(to place: Int64, now: Double) {
        guard now - lastReal > hold else { return }
        begin(at: place)
        if place - written > Int64(size) { silence(place - written); drain() }
    }

    private func begin(at place: Int64) {
        guard origin == nil else { return }
        origin = max(0, place)
        written = max(0, place)
    }

    private func silence(_ count: Int64) {
        waiting += [Int16](repeating: 0, count: Int(count) * 2)
        written += count
    }

    private func drain() {
        var used = 0
        while waiting.count - used >= size * 2 {
            let packet = encode(Array(waiting[used..<(used + size * 2)])), place = (origin ?? 0) + packets * Int64(size) - lead
            used += size * 2
            packets += 1
            if let packet, place >= 0 { onPacket?(packet, place) }
        }
        waiting.removeFirst(used)
    }
}

/// iPhone'un kendi AAC kodlayıcısı; paketler ADTS başlıklıdır.
private final class AACEncoder {
    static let samples = 1024
    private(set) var lead: Int64 = 2112
    private let converter: AudioConverterRef
    private let chunk = UnsafeMutablePointer<Int16>.allocate(capacity: AACEncoder.samples * 2)
    private var chunkReady = false

    init?() {
        let rate = Double(SoundEncoder.rate)
        var source = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
                                                 mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 16, mReserved: 0)
        var target = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatMPEG4AAC, mFormatFlags: 0, mBytesPerPacket: 0,
                                                 mFramesPerPacket: UInt32(Self.samples), mBytesPerFrame: 0, mChannelsPerFrame: 2, mBitsPerChannel: 0, mReserved: 0)
        var made: AudioConverterRef?
        guard AudioConverterNew(&source, &target, &made) == noErr, let ready = made else { return nil }
        converter = ready
        var bitrate: UInt32 = 128_000
        AudioConverterSetProperty(ready, kAudioConverterEncodeBitRate, 4, &bitrate)
        var prime = AudioConverterPrimeInfo(), size = UInt32(MemoryLayout<AudioConverterPrimeInfo>.size)
        if AudioConverterGetProperty(ready, kAudioConverterPrimeInfo, &size, &prime) == noErr, prime.leadingFrames > 0 { lead = Int64(prime.leadingFrames) }
    }

    deinit {
        AudioConverterDispose(converter)
        chunk.deallocate()
    }

    func encode(_ pcm: [Int16]) -> [UInt8]? {
        for i in 0..<(Self.samples * 2) { chunk[i] = pcm[i] }
        chunkReady = true
        var out = [UInt8](repeating: 0, count: 2048), count: UInt32 = 1, made = 0
        var about = AudioStreamPacketDescription()
        let code = out.withUnsafeMutableBytes { bytes in
            var list = AudioBufferList(mNumberBuffers: 1, mBuffers: AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(bytes.count), mData: bytes.baseAddress))
            let code = AudioConverterFillComplexBuffer(converter, Self.supply, Unmanaged.passUnretained(self).toOpaque(), &count, &list, &about)
            made = Int(list.mBuffers.mDataByteSize)
            return code
        }
        guard code == noErr || code == Self.empty, count > 0, made > 0 else { return nil }
        return ADTS.framed(Array(out[0..<made]), rate: SoundEncoder.rate, channels: 2)
    }

    private static let empty: OSStatus = 1
    private static let supply: AudioConverterComplexInputDataProc = { _, count, list, _, user in
        let me = Unmanaged<AACEncoder>.fromOpaque(user!).takeUnretainedValue()
        guard me.chunkReady else { count.pointee = 0; return AACEncoder.empty }
        me.chunkReady = false
        count.pointee = UInt32(AACEncoder.samples)
        list.pointee.mBuffers = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(AACEncoder.samples * 4), mData: UnsafeMutableRawPointer(me.chunk))
        return noErr
    }
}

/// iOS'un verdiği sesi çift kanal, sıralı örneklere getirir. ReplayKit sesi 44,1 kHz ve ters bayt sıralı (big-endian) verir.
func stereo(_ sample: CMSampleBuffer) -> (samples: [Int16], rate: Double)? {
    guard let format = CMSampleBufferGetFormatDescription(sample), let about = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee,
          about.mFormatID == kAudioFormatLinearPCM, about.mSampleRate > 0, about.mChannelsPerFrame > 0 else { return nil }
    let frames = CMSampleBufferGetNumSamples(sample), channels = Int(about.mChannelsPerFrame)
    let isFloat = about.mFormatFlags & kAudioFormatFlagIsFloat != 0, isBig = about.mFormatFlags & kAudioFormatFlagIsBigEndian != 0
    let isSplit = about.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0, bits = about.mBitsPerChannel
    guard frames > 0, isFloat && bits == 32 || !isFloat && bits == 16 else { return nil }
    var block: CMBlockBuffer?
    let list = AudioBufferList.allocate(maximumBuffers: channels)
    defer { free(list.unsafeMutablePointer) }
    guard CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sample, bufferListSizeNeededOut: nil, bufferListOut: list.unsafeMutablePointer,
                                                                  bufferListSize: AudioBufferList.sizeInBytes(maximumBuffers: channels), blockBufferAllocator: nil, blockBufferMemoryAllocator: nil,
                                                                  flags: 0, blockBufferOut: &block) == noErr else { return nil }
    func value(_ frame: Int, _ channel: Int) -> Int16 {
        let part = isSplit ? min(channel, list.count - 1) : 0, at = isSplit ? frame : frame * channels + channel
        guard let data = list[part].mData, (at + 1) * Int(bits / 8) <= Int(list[part].mDataByteSize) else { return 0 }
        if isFloat { return Int16(max(-1, min(1, data.loadUnaligned(fromByteOffset: at * 4, as: Float.self))) * 32767) }
        let raw = data.loadUnaligned(fromByteOffset: at * 2, as: Int16.self)
        return isBig ? raw.byteSwapped : raw
    }
    var out = [Int16](repeating: 0, count: frames * 2)
    for index in 0..<frames {
        out[index * 2] = value(index, 0)
        out[index * 2 + 1] = value(index, min(1, channels - 1))
    }
    return (out, about.mSampleRate)
}
