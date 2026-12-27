#if canImport(CoreMedia)
import CoreMedia
@testable import EkaRemoteCore
import XCTest

/// iOS'un ses kutularını olduğu gibi kurup okutur.
final class SampleSoundTests: XCTestCase {
    private func sample(flags: AudioFormatFlags, bits: UInt32, channels: UInt32, frames: Int, pieces: [[UInt8]]) throws -> CMSampleBuffer {
        let split = flags & kAudioFormatFlagIsNonInterleaved != 0, width = bits / 8 * (split ? 1 : channels)
        var about = AudioStreamBasicDescription(mSampleRate: 44_100, mFormatID: kAudioFormatLinearPCM, mFormatFlags: flags, mBytesPerPacket: width, mFramesPerPacket: 1,
                                                mBytesPerFrame: width, mChannelsPerFrame: channels, mBitsPerChannel: bits, mReserved: 0)
        var format: CMAudioFormatDescription?
        XCTAssertEqual(CMAudioFormatDescriptionCreate(allocator: nil, asbd: &about, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &format), noErr)
        var block: CMBlockBuffer?
        XCTAssertEqual(CMBlockBufferCreateEmpty(allocator: nil, capacity: 4, flags: 0, blockBufferOut: &block), noErr)
        for piece in pieces {
            let at = CMBlockBufferGetDataLength(block!)
            XCTAssertEqual(CMBlockBufferAppendMemoryBlock(block!, memoryBlock: nil, length: piece.count, blockAllocator: nil, customBlockSource: nil, offsetToData: 0, dataLength: piece.count, flags: kCMBlockBufferAssureMemoryNowFlag), noErr)
            XCTAssertEqual(piece.withUnsafeBytes { CMBlockBufferReplaceDataBytes(with: $0.baseAddress!, blockBuffer: block!, offsetIntoDestination: at, dataLength: piece.count) }, noErr)
        }
        var made: CMSampleBuffer?
        XCTAssertEqual(CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block!, formatDescription: format!, sampleCount: frames,
                                                                            presentationTimeStamp: CMTime(value: 1, timescale: 1), packetDescriptions: nil, sampleBufferOut: &made), noErr)
        return try XCTUnwrap(made)
    }

    private let wanted = (0..<1024).flatMap { [Int16($0 * 20 - 9000), Int16(9000 - $0 * 7)] }

    func testReplayKitSound() throws {
        let bytes = wanted.flatMap { [UInt8(truncatingIfNeeded: $0 >> 8), UInt8(truncatingIfNeeded: $0)] }
        for pieces in [[bytes], [Array(bytes[..<1001]), Array(bytes[1001...])]] {
            let sample = try sample(flags: 14, bits: 16, channels: 2, frames: 1024, pieces: pieces)
            let read = try SampleSound.stereo(sample)
            XCTAssertEqual(read.samples, wanted)
            XCTAssertEqual(read.rate, 44_100)
            // 1.1 (107) sesi bu yolla okuyordu ve hiç ses gelmedi.
            for buffers in [1, 2] {
                let list = AudioBufferList.allocate(maximumBuffers: buffers)
                defer { free(list.unsafeMutablePointer) }
                var block: CMBlockBuffer?
                let code = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sample, bufferListSizeNeededOut: nil, bufferListOut: list.unsafeMutablePointer,
                    bufferListSize: AudioBufferList.sizeInBytes(maximumBuffers: buffers), blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, blockBufferOut: &block)
                print("eski yol: \(pieces.count) parça, \(buffers) kutu, sonuç \(code)")
            }
        }
    }

    func testOtherLayouts() throws {
        let little = wanted.flatMap { [UInt8(truncatingIfNeeded: $0), UInt8(truncatingIfNeeded: $0 >> 8)] }
        XCTAssertEqual(try SampleSound.stereo(sample(flags: 12, bits: 16, channels: 2, frames: 1024, pieces: [little])).samples, wanted)
        let mono = (0..<512).map { Int16($0 * 30 - 7000) }
        XCTAssertEqual(try SampleSound.stereo(sample(flags: 14, bits: 16, channels: 1, frames: 512, pieces: [mono.flatMap { [UInt8(truncatingIfNeeded: $0 >> 8), UInt8(truncatingIfNeeded: $0)] }])).samples, mono.flatMap { [$0, $0] })
        // Kanalları ayrı duran kayan noktalı ses.
        let planes = [0, 1].map { side in (0..<1024).flatMap { withUnsafeBytes(of: Float(wanted[$0 * 2 + side]) / 32767, Array.init) } }
        let read = try SampleSound.stereo(sample(flags: 9 | kAudioFormatFlagIsNonInterleaved, bits: 32, channels: 2, frames: 1024, pieces: [planes[0] + planes[1]])).samples
        XCTAssertLessThanOrEqual(zip(read, wanted).map { abs(Int($0) - Int($1)) }.max()!, 1)
    }
}
#endif
