import SwiftUI

@main
struct EkaTVRemoteApp: App {
    @State private var model = RemoteModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RemoteView()
                .environment(model)
                .preferredColorScheme(.dark)
                .tint(.amber)
                .environment(\.locale, Locale(identifier: "tr"))
        }
        .onChange(of: phase, initial: true) { _, phase in
            switch phase {
            case .active: model.wake()
            case .background: model.sleep()
            default: break
            }
        }
    }
}
