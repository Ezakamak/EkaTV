import CoreMedia
import CoreVideo
import EkaRemoteCore
import ImageIO
import VideoToolbox

/// Ekran karelerini televizyon boyuna getirip H.264'e çevirir. Eklentinin belleği 50 MB'tır; gelen kare tutulmaz, kendi tamponumuza çizilir.
final class ScreenEncoder {
    struct Failure: Error { let step: String, code: OSStatus }
    struct Unit { let index: Int64, bytes: [UInt8], isKey: Bool }

    static let width = 1920, height = 1080, fps = 30, bitrate = 6_000_000
    var onUnit: ((Unit) -> Void)?

    private let lock = NSLock()
    private let session: VTCompressionSession, scaler: VTPixelTransferSession, rotator: VTPixelRotationSession
    private let pool: CVPixelBufferPool
    private var turned: CVPixelBuffer?
    private var latest: CVPixelBuffer?
    private var taken = 0.0
    private var sps: [UInt8] = [], pps: [UInt8] = []

    init() throws {
        func made<T>(_ step: String, _ make: (UnsafeMutablePointer<T?>) -> OSStatus) throws -> T {
            var value: T?
            let code = withUnsafeMutablePointer(to: &value, make)
            guard code == noErr, let ready = value else { throw Failure(step: step, code: code) }
            return ready
        }
        session = try made("kodlayıcı") {
            VTCompressionSessionCreate(allocator: nil, width: Int32(Self.width), height: Int32(Self.height), codecType: kCMVideoCodecType_H264, encoderSpecification: nil,
                                       imageBufferAttributes: nil, compressedDataAllocator: nil, outputCallback: nil, refcon: nil, compressionSessionOut: $0)
        }
        scaler = try made("ölçekleyici") { VTPixelTransferSessionCreate(allocator: nil, pixelTransferSessionOut: $0) }
        rotator = try made("döndürücü") { VTPixelRotationSessionCreate(nil, $0) }
        pool = try made("tampon") {
            CVPixelBufferPoolCreate(nil, [kCVPixelBufferPoolMinimumBufferCountKey: 3] as CFDictionary,
                                    Self.attributes(Self.width, Self.height, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange), $0)
        }
        VTSessionSetProperty(scaler, key: kVTPixelTransferPropertyKey_ScalingMode, value: kVTScalingMode_Letterbox)
        let settings: [CFString: Any] = [
            kVTCompressionPropertyKey_RealTime: true,
            kVTCompressionPropertyKey_ProfileLevel: kVTProfileLevel_H264_High_4_0,
            kVTCompressionPropertyKey_H264EntropyMode: kVTH264EntropyMode_CABAC,
            kVTCompressionPropertyKey_AllowFrameReordering: false,
            kVTCompressionPropertyKey_MaxFrameDelayCount: 0,
            kVTCompressionPropertyKey_ExpectedFrameRate: Self.fps,
            kVTCompressionPropertyKey_MaxKeyFrameInterval: Self.fps,
            kVTCompressionPropertyKey_AverageBitRate: Self.bitrate,
            kVTCompressionPropertyKey_DataRateLimits: [Self.bitrate * 4 / 3 / 8, 1],
            kVTCompressionPropertyKey_ColorPrimaries: kCVImageBufferColorPrimaries_ITU_R_709_2,
            kVTCompressionPropertyKey_TransferFunction: kCVImageBufferTransferFunction_ITU_R_709_2,
            kVTCompressionPropertyKey_YCbCrMatrix: kCVImageBufferYCbCrMatrix_ITU_R_709_2
        ]
        for (key, value) in settings { VTSessionSetProperty(session, key: key, value: value as CFTypeRef) }
        VTCompressionSessionPrepareToEncodeFrames(session)
    }

    private static func attributes(_ width: Int, _ height: Int, _ format: OSType) -> CFDictionary {
        [kCVPixelBufferWidthKey: width, kCVPixelBufferHeightKey: height, kCVPixelBufferPixelFormatTypeKey: format,
         kCVPixelBufferIOSurfacePropertiesKey: [String: Any]()] as CFDictionary
    }

    /// iOS'un verdiği kare. Telefon yan tutulunca kare yine dik gelir, yönü ayrıca yazar.
    func take(_ sample: CMSampleBuffer, orientation: CGImagePropertyOrientation) {
        // iOS saniyede 60 kare verebilir; akış 30'dur, fazlası boşuna çizilmesin.
        let time = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard time - taken > 0.025, let screen = CMSampleBufferGetImageBuffer(sample) else { return }
        taken = time
        take(screen, orientation: orientation)
    }

    func take(_ screen: CVPixelBuffer, orientation: CGImagePropertyOrientation = .up) {
        let source = orientation == .up ? screen : rotated(screen, orientation) ?? screen
        var made: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let picture = made,
              VTPixelTransferSessionTransferImage(scaler, from: source, to: picture) == noErr else { return }
        lock.withLock { latest = picture }
    }

    private func rotated(_ screen: CVPixelBuffer, _ orientation: CGImagePropertyOrientation) -> CVPixelBuffer? {
        let rotation = orientation == .left ? kVTRotation_CW90 : orientation == .right ? kVTRotation_CCW90 : kVTRotation_180
        let flat = orientation == .left || orientation == .right
        let width = flat ? CVPixelBufferGetHeight(screen) : CVPixelBufferGetWidth(screen), height = flat ? CVPixelBufferGetWidth(screen) : CVPixelBufferGetHeight(screen)
        if turned.map({ CVPixelBufferGetWidth($0) != width || CVPixelBufferGetHeight($0) != height }) ?? true {
            turned = nil
            CVPixelBufferCreate(nil, width, height, CVPixelBufferGetPixelFormatType(screen), Self.attributes(width, height, CVPixelBufferGetPixelFormatType(screen)), &turned)
        }
        VTSessionSetProperty(rotator, key: kVTPixelRotationPropertyKey_Rotation, value: rotation)
        guard let turned, VTPixelRotationSessionRotateImage(rotator, screen, turned) == noErr else { return nil }
        return turned
    }

    var hasPicture: Bool { lock.withLock { latest != nil } }

    /// Son kareyi verilen sırayla kodlar. Ekran değişmese de her adımda çağrılır; televizyon akış durunca bekler.
    func encode(_ index: Int64, key: Bool) {
        guard let picture = lock.withLock({ latest }) else { return }
        let rate = CMTimeScale(Self.fps)
        VTCompressionSessionEncodeFrame(session, imageBuffer: picture, presentationTimeStamp: CMTime(value: index, timescale: rate), duration: CMTime(value: 1, timescale: rate),
                                        frameProperties: key ? [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary : nil, infoFlagsOut: nil) { [weak self] code, _, sample in
            if code == noErr, let sample { self?.encoded(sample, index) }
        }
    }

    private func encoded(_ sample: CMSampleBuffer, _ index: Int64) {
        let notes = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
        let isKey = notes?.first?[kCMSampleAttachmentKey_NotSync] as? Bool != true
        if isKey, let format = CMSampleBufferGetFormatDescription(sample) { readParameters(format) }
        guard let block = CMSampleBufferGetDataBuffer(sample) else { return }
        var bytes = [UInt8](repeating: 0, count: CMBlockBufferGetDataLength(block))
        guard CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: bytes.count, destination: &bytes) == noErr else { return }
        onUnit?(Unit(index: index, bytes: H264.stream(bytes, sps: sps, pps: pps, isKey: isKey), isKey: isKey))
    }

    private func readParameters(_ format: CMFormatDescription) {
        func parameter(_ index: Int) -> [UInt8] {
            var start: UnsafePointer<UInt8>?, size = 0
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(format, parameterSetIndex: index, parameterSetPointerOut: &start, parameterSetSizeOut: &size,
                                                               parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil)
            return start.map { Array(UnsafeBufferPointer(start: $0, count: size)) } ?? []
        }
        let plain = parameter(0)
        sps = H264.adding(fps: Self.fps, to: plain) ?? plain
        pps = parameter(1)
    }

    func stop() {
        VTCompressionSessionCompleteFrames(session, untilPresentationTimeStamp: .invalid)
        VTCompressionSessionInvalidate(session)
    }
}
