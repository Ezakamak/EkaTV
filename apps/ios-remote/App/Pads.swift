import EkaRemoteCore
import SwiftUI

private let padFill = LinearGradient(colors: [Color(hex: 0x292C33), Color(hex: 0x1B1D22)], startPoint: .top, endPoint: .bottom)
private let padEdge = LinearGradient(colors: [Color(hex: 0x3D424C), .clear], startPoint: .top, endPoint: .center)

/// Kaydırınca yön, dokununca Tamam.
struct TouchPad: View {
    let press: (TVKey) -> Void
    @Environment(RemoteModel.self) private var model
    @State private var finger: CGPoint?
    @State private var glowAt = CGPoint(x: 170, y: 200)
    @State private var swipe = SwipeTracker()

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 44, style: .continuous)
        ZStack(alignment: .topTrailing) {
            ZStack {
                shape.fill(padFill)
                GeometryReader { space in
                    let size = space.size
                    dots(Color(hex: 0x59606C), radius: 1.1)
                        .opacity(0.55)
                        .mask(EllipticalGradient(stops: [.init(color: .clear, location: 0.24), .init(color: .black, location: 0.62)],
                                                 center: .center, startRadiusFraction: 0, endRadiusFraction: 0.75))
                    Group {
                        dots(.white, radius: 1.4)
                            .mask(RadialGradient(colors: [.black, .clear], center: point(in: size), startRadius: 12, endRadius: 120))
                        RadialGradient(colors: [.white.opacity(0.26), .clear], center: point(in: size), startRadius: 0, endRadius: 105)
                    }
                    .opacity(finger == nil ? 0 : 1)
                    .animation(.easeOut(duration: finger == nil ? 0.35 : 0.08), value: finger == nil)
                }
                .allowsHitTesting(false)
                edges
                message
            }
            .clipShape(shape)
            .overlay(shape.strokeBorder(padEdge, lineWidth: 1))
            .contentShape(shape)
            .gesture(drag)
            .accessibilityElement()
            .accessibilityIdentifier("yuzey")
            .accessibilityLabel("Dokunma yüzeyi")
            .accessibilityValue("\(model.lastTitle) \(model.lastResult)")
            .accessibilityHint("Dokununca Tamam gönderir")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { press(.ok) }
            .accessibilityAction(named: "Yukarı") { press(.up) }
            .accessibilityAction(named: "Aşağı") { press(.down) }
            .accessibilityAction(named: "Sol") { press(.left) }
            .accessibilityAction(named: "Sağ") { press(.right) }
            ModeButton(title: "Oklar", fill: Color(hex: 0x353942)) { model.usesArrows = true }
                .padding(14)
        }
    }

    private func point(in size: CGSize) -> UnitPoint {
        UnitPoint(x: glowAt.x / max(size.width, 1), y: glowAt.y / max(size.height, 1))
    }

    private var drag: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if finger == nil { swipe = SwipeTracker() }
                finger = value.location
                glowAt = value.location
                if let key = swipe.move(x: value.translation.width, y: value.translation.height) { press(key) }
            }
            .onEnded { value in
                finger = nil
                // Yarım kalmış kaydırma Tamam sayılmaz.
                if swipe.steps == 0 && hypot(value.translation.width, value.translation.height) < 14 { press(.ok) }
            }
    }

    private func dots(_ color: Color, radius: CGFloat) -> some View {
        Canvas { context, size in
            let step = 19.0
            var path = Path()
            for x in stride(from: size.width.truncatingRemainder(dividingBy: step) / 2, through: size.width, by: step) {
                for y in stride(from: size.height.truncatingRemainder(dividingBy: step) / 2, through: size.height, by: step) {
                    path.addEllipse(in: CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2))
                }
            }
            context.fill(path, with: .color(color))
        }
    }

    private var edges: some View {
        ZStack {
            Image(systemName: "chevron.up").frame(maxHeight: .infinity, alignment: .top)
            Image(systemName: "chevron.down").frame(maxHeight: .infinity, alignment: .bottom)
            Image(systemName: "chevron.left").frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").frame(maxWidth: .infinity, alignment: .trailing)
        }
        .font(.system(size: 17, weight: .semibold))
        .foregroundStyle(Color(hex: 0x9AA2AE))
        .padding(22)
    }

    private var message: some View {
        VStack(spacing: 4) {
            Text(model.lastTitle.isEmpty ? "Kaydır ya da dokun" : model.lastTitle).font(.system(size: 22, weight: .semibold)).lineLimit(1)
            Text(model.lastTitle.isEmpty ? "Dokununca Tamam" : model.lastResult).font(.system(size: 15)).foregroundStyle(Color.quiet)
        }
        .padding(.horizontal, 48)
    }
}

/// Ok tuşları ve ortada Tamam.
struct ArrowPad: View {
    let press: (TVKey) -> Void
    @Environment(RemoteModel.self) private var model

    var body: some View {
        GeometryReader { space in
            let side = min(space.size.width - 18, space.size.height - 56, 350)
            ZStack {
                Circle().fill(padFill).overlay(Circle().strokeBorder(padEdge, lineWidth: 1))
                arrow(.up, "chevron.up", side, x: 0, y: -1)
                arrow(.down, "chevron.down", side, x: 0, y: 1)
                arrow(.left, "chevron.left", side, x: -1, y: 0)
                arrow(.right, "chevron.right", side, x: 1, y: 0)
                Button { press(.ok) } label: { Text("Tamam").font(.system(size: 20, weight: .semibold)) }
                    .buttonStyle(PadStyle(shape: Circle(), fill: .ground))
                    .frame(width: side * 0.4, height: side * 0.4)
            }
            .frame(width: side, height: side)
            .position(x: space.size.width / 2, y: 50 + (space.size.height - 50) / 2)
        }
        .overlay(alignment: .top) {
            HStack {
                Text(model.lastTitle.isEmpty ? "" : "\(model.lastTitle) \(model.lastResult)")
                    .font(.system(size: 15)).foregroundStyle(Color.quiet).lineLimit(1)
                    .accessibilityIdentifier("sonuc")
                Spacer()
                ModeButton(title: "Yüzey", fill: .control) { model.usesArrows = false }
            }
        }
    }

    private func arrow(_ key: TVKey, _ icon: String, _ side: CGFloat, x: CGFloat, y: CGFloat) -> some View {
        Button { press(key) } label: { Image(systemName: icon).font(.system(size: 22, weight: .semibold)) }
            .buttonStyle(PadStyle(shape: Circle(), fill: .clear))
            .buttonRepeatBehavior(.enabled)
            .frame(width: side * 0.27, height: side * 0.27)
            .offset(x: x * side * 0.345, y: y * side * 0.345)
            .accessibilityLabel(key.title)
    }
}

private struct ModeButton: View {
    let title: String, fill: Color
    let action: () -> Void
    var body: some View {
        Button(action: action) { Text(title).font(.system(size: 15)).padding(.horizontal, 14) }
            .buttonStyle(PadStyle(shape: Capsule(), fill: fill))
            .fixedSize(horizontal: true, vertical: false)
            .frame(height: 44)
    }
}
