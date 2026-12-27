import EkaRemoteCore
import SwiftUI

struct RemoteView: View {
    enum Page: String, Identifiable {
        case digits, channels, connection, play
        var id: String { rawValue }
    }

    @Environment(RemoteModel.self) private var model
    @State private var page: Page?
    @State private var asksPower = false
    @State private var taps = 0

    var body: some View {
        GeometryReader { space in
            let width = space.size.width - 48
            VStack(spacing: 0) {
                header
                if let tv = model.practice { PracticeScreen(tv: tv, channels: model.channels).padding(.top, 14) }
                Group {
                    if model.usesArrows { ArrowPad(press: press) } else { TouchPad(press: press) }
                }
                .padding(.top, 18)
                .padding(.bottom, 22)
                controls(size: min(84, max(60, (width - 54) / 4)))
                shortcuts(width: width).padding(.top, 20)
            }
            .padding(.horizontal, 24)
            .padding(.top, 8)
            .padding(.bottom, space.safeAreaInsets.bottom > 0 ? 4 : 20)
        }
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
        .confirmationDialog("Televizyon kapansın mı?", isPresented: $asksPower, titleVisibility: .visible) {
            Button("Kapat", role: .destructive) { press(.powerOff) }
            Button("Vazgeç", role: .cancel) {}
        } message: {
            Text("Kapalı televizyonu bu uygulama açamaz.")
        }
        .fullScreenCover(item: $page) { page in
            switch page {
            case .digits: DigitsView()
            case .channels: ChannelsView()
            case .connection: ConnectionView()
            case .play: PlayView()
            }
        }
        // Telefon kilitlenirse dosya gönderilemez; oynatma sayfası kapalıyken de sürer.
        .onChange(of: model.player.state != .empty, initial: true) { _, busy in UIApplication.shared.isIdleTimerDisabled = busy }
        .onChange(of: model.status, initial: true) { _, status in
            // Televizyonda yapılacak bir iş varsa bağlantı sayfası kendiliğinden açılır.
            if status == .waitingForApproval || (model.address == nil && status != .connected) { page = .connection }
        }
    }

    private func press(_ key: TVKey) {
        taps += 1
        model.press(key)
    }

    private var header: some View {
        HStack {
            Button { page = .connection } label: {
                HStack(spacing: 12) {
                    Circle().fill(dot).frame(width: 10, height: 10)
                    VStack(alignment: .leading, spacing: 1) {
                        HStack(spacing: 5) {
                            Text(model.practice == nil ? model.name : String(localized: "Sanal televizyon")).font(.system(size: 20, weight: .semibold)).lineLimit(1)
                            Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold))
                        }
                        Text(subtitle).font(.system(size: 14)).foregroundStyle(Color.quiet)
                    }
                }
                .frame(height: 52)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("durum")
            Spacer()
            Button { page = .play } label: { Image(systemName: "play.tv").font(.system(size: 20, weight: .semibold)) }
                .buttonStyle(PadStyle(shape: Circle()))
                .frame(width: 52, height: 52)
                .accessibilityLabel("Televizyonda oynat")
            Button { asksPower = true } label: { Image(systemName: "power").font(.system(size: 20, weight: .semibold)) }
                .buttonStyle(PadStyle(shape: Circle()))
                .foregroundStyle(Color(hex: 0xFF7A6B))
                .frame(width: 52, height: 52)
                .accessibilityLabel("Televizyonu kapat")
        }
    }

    private var subtitle: String {
        if model.practice != nil { return String(localized: "Deneme modu") }
        return model.status == .connected ? model.problem ?? model.status.short : model.status.short
    }

    private var dot: Color {
        if model.practice != nil { return .amber }
        switch model.status {
        case .connected: return Color(hex: 0x54C98A)
        case .searching, .connecting, .waitingForApproval: return .amber
        default: return Color(hex: 0xFF7A6B)
        }
    }

    private func controls(size: CGFloat) -> some View {
        HStack(spacing: 0) {
            Rocker(name: "Ses", size: size, up: .volumeUp, upIcon: "plus", down: .volumeDown, downIcon: "minus", press: press)
            Spacer(minLength: 0)
            Grid(horizontalSpacing: 18, verticalSpacing: 18) {
                GridRow {
                    round(.back, "chevron.left", size)
                    round(.smartHub, "house", size)
                }
                GridRow {
                    round(.mute, "speaker.slash", size)
                    Button { page = .digits } label: { Text("123").font(.system(size: 19, weight: .semibold)) }
                        .buttonStyle(PadStyle(shape: Circle()))
                        .frame(width: size, height: size)
                        .accessibilityLabel("Rakamlar ve diğer tuşlar")
                }
            }
            Spacer(minLength: 0)
            Rocker(name: "Kanal", size: size, up: .channelUp, upIcon: "chevron.up", down: .channelDown, downIcon: "chevron.down", press: press)
        }
    }

    private func round(_ key: TVKey, _ icon: String, _ size: CGFloat) -> some View {
        Button { press(key) } label: { Image(systemName: icon).font(.system(size: 22, weight: .semibold)) }
            .buttonStyle(PadStyle(shape: Circle()))
            .frame(width: size, height: size)
            .accessibilityLabel(key.label)
    }

    private func shortcuts(width: CGFloat) -> some View {
        let quick = model.channels.quick
        let unit = (width - CGFloat(quick.count) * 10) / (CGFloat(quick.count) + 1.4)
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        return HStack(spacing: 10) {
            ForEach(quick) { channel in
                Button {
                    taps += 1
                    model.open(channel)
                } label: {
                    Text(channel.label).font(.system(size: 16, weight: .medium)).lineLimit(1).minimumScaleFactor(0.75).padding(.horizontal, 6)
                }
                .buttonStyle(PadStyle(shape: shape, fill: .panel))
                .frame(width: unit)
            }
            Button { page = .channels } label: { Text("Kanallar").font(.system(size: 16, weight: .semibold)) }
                .buttonStyle(PadStyle(shape: shape, fill: .amber, pressed: Color(hex: 0xD9A03A)))
                .foregroundStyle(Color.onAmber)
        }
        .frame(height: 52)
    }
}

/// Ses ve kanal için iki uçlu tuş; basılı tutunca yineler.
private struct Rocker: View {
    let name: LocalizedStringKey, size: CGFloat
    let up: TVKey, upIcon: String, down: TVKey, downIcon: String
    let press: (TVKey) -> Void

    var body: some View {
        VStack(spacing: 0) {
            half(up, upIcon)
            Text(name).font(.system(size: 14)).foregroundStyle(Color.quiet).lineLimit(1).minimumScaleFactor(0.8).accessibilityHidden(true)
            half(down, downIcon)
        }
        .padding(4)
        .frame(width: size, height: size * 2 + 18)
        .background(Color.control, in: Capsule())
        .overlay(Capsule().strokeBorder(LinearGradient(colors: [.white.opacity(0.09), .clear], startPoint: .top, endPoint: .center), lineWidth: 1))
    }

    private func half(_ key: TVKey, _ icon: String) -> some View {
        Button { press(key) } label: { Image(systemName: icon).font(.system(size: 21, weight: .semibold)) }
            .buttonStyle(PadStyle(shape: Capsule()))
            .buttonRepeatBehavior(.enabled)
            .accessibilityLabel(key.label)
    }
}
