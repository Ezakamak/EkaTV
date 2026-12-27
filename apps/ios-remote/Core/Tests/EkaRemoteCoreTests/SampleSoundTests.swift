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

    private let wanted: [Int16] = {
        var out: [Int16] = []
        for index in 0..<1024 {
            out.append(Int16(index * 20 - 9000))
            out.append(Int16(9000 - index * 7))
        }
        return out
    }()

    private func bytes(_ samples: [Int16], big: Bool) -> [UInt8] {
        var out: [UInt8] = []
        for sample in samples {
            let raw = UInt16(bitPattern: sample), high = UInt8(raw >> 8), low = UInt8(raw & 0xFF)
            out += big ? [high, low] : [low, high]
        }
        return out
    }

    func testReplayKitSound() throws {
        let whole = bytes(wanted, big: true), halves: [[UInt8]] = [Array(whole[..<1001]), Array(whole[1001...])]
        for pieces in [[whole], halves] {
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
        let little = bytes(wanted, big: false)
        XCTAssertEqual(try SampleSound.stereo(sample(flags: 12, bits: 16, channels: 2, frames: 1024, pieces: [little])).samples, wanted)
        let mono: [Int16] = (0..<512).map { (index: Int) -> Int16 in Int16(index * 30 - 7000) }
        var doubled: [Int16] = []
        for value in mono { doubled += [value, value] }
        XCTAssertEqual(try SampleSound.stereo(sample(flags: 14, bits: 16, channels: 1, frames: 512, pieces: [bytes(mono, big: true)])).samples, doubled)
        // Kanalları ayrı duran kayan noktalı ses.
        var planes: [UInt8] = []
        for side in 0..<2 {
            for frame in 0..<1024 {
                let value = Float(wanted[frame * 2 + side]) / 32767
                withUnsafeBytes(of: value) { planes += Array($0) }
            }
        }
        let read = try SampleSound.stereo(sample(flags: 9 | kAudioFormatFlagIsNonInterleaved, bits: 32, channels: 2, frames: 1024, pieces: [planes])).samples
        XCTAssertEqual(read.count, wanted.count)
        for (one, other) in zip(read, wanted) { XCTAssertLessThanOrEqual(abs(Int(one) - Int(other)), 1) }
    }
}
#endif
