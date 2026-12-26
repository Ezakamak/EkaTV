/// Dokunma yüzeyindeki parmak hareketini yön adımlarına çevirir.
public struct SwipeTracker: Sendable {
    public static let first = 26.0, next = 72.0
    private var anchorX = 0.0, anchorY = 0.0
    public private(set) var steps = 0
    public init() {}

    /// Parmağın başlangıca göre yeri verilir; yeni bir adım tamamlandıysa yönü döner.
    public mutating func move(x: Double, y: Double) -> TVKey? {
        let dx = x - anchorX, dy = y - anchorY
        guard max(abs(dx), abs(dy)) >= (steps == 0 ? Self.first : Self.next) else { return nil }
        anchorX = x
        anchorY = y
        steps += 1
        return abs(dx) > abs(dy) ? (dx > 0 ? .right : .left) : (dy > 0 ? .down : .up)
    }
}
