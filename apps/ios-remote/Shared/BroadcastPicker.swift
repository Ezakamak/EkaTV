import ReplayKit
import SwiftUI

/// Yayın penceresini yalnız iOS'un kendi düğmesi açar. O düğme ekranda görünmez durur, bizim düğmemiz ona basar.
@MainActor
final class BroadcastPicker {
    static let shared = BroadcastPicker()
    let view = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 56, height: 56))

    private init() {
        view.preferredExtension = "net.ekatech.ekatv.yansit"
        view.showsMicrophoneButton = false
    }

    /// Düğme bulunamazsa false; iOS sürümleri onu başka katmana koyabiliyor.
    func open() -> Bool {
        guard let button = Self.button(in: view) else { return false }
        button.sendActions(for: .touchUpInside)
        return true
    }

    static func button(in view: UIView) -> UIButton? {
        for part in view.subviews {
            if let found = part as? UIButton ?? button(in: part) { return found }
        }
        return nil
    }

    struct Holder: UIViewRepresentable {
        func makeUIView(context: Context) -> UIView { BroadcastPicker.shared.view }
        func updateUIView(_ view: UIView, context: Context) {}
    }
}
