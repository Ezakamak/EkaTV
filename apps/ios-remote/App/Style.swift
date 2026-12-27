import SwiftUI

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    static let ground = Color(hex: 0x0B0C0F), panel = Color(hex: 0x17191E), control = Color(hex: 0x22252B), pressed = Color(hex: 0x3A3F49)
    static let ink = Color(hex: 0xF4F5F7), quiet = Color(hex: 0xB3BAC4), amber = Color(hex: 0xF2B84B), onAmber = Color(hex: 0x14120C)
}

/// Basınca aydınlanan ve hafifçe küçülen tuş.
struct PadStyle<S: InsettableShape>: ButtonStyle {
    var shape: S
    var fill = Color.control
    var pressed = Color.pressed
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(configuration.isPressed ? pressed : fill, in: shape)
            .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.09), .clear], startPoint: .top, endPoint: .center), lineWidth: 1))
            .contentShape(shape)
            .scaleEffect(configuration.isPressed && !still ? 0.96 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

extension PadStyle where S == Capsule {
    static var amber: PadStyle { PadStyle(shape: Capsule(), fill: .amber, pressed: Color(hex: 0xD9A03A)) }
    static var plain: PadStyle { PadStyle(shape: Capsule()) }
}

/// Tam ekran sayfaların başlığı ve kapatma düğmesi.
struct PageHeader: View {
    let title: String
    let close: () -> Void
    var edit: (() -> Void)?
    var closeLabel: LocalizedStringKey = "Kumandaya dön"
    var body: some View {
        HStack {
            Text(title).font(.system(size: 32, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).accessibilityAddTraits(.isHeader)
            if let edit {
                Button(action: edit) { Image(systemName: "pencil").font(.system(size: 18, weight: .semibold)).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color.quiet)
                    .accessibilityLabel("Adını değiştir")
            }
            Spacer()
            Button(action: close) { Image(systemName: "xmark").font(.system(size: 18, weight: .semibold)) }
                .buttonStyle(PadStyle(shape: Circle()))
                .frame(width: 52, height: 52)
                .accessibilityLabel(closeLabel)
        }
        .frame(height: 52)
    }
}
