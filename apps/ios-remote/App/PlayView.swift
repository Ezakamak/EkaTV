import EkaRemoteCore
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Telefondakini televizyonda gösterme sayfası: ekran yansıtma, fotoğraf, video ve müzik.
struct PlayView: View {
    @Environment(RemoteModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var mirrors = false
    @State private var picksPhotos = false
    @State private var picksFiles = false
    @State private var photos: [PhotosPickerItem] = []
    /// Kaydırıcı sürüklenirken parmağın yeri.
    @State private var dragged: Double?
    @State private var taps = 0

    private var player: PlayModel { model.player }
    private var isConnected: Bool { model.practice == nil && model.status == .connected }

    var body: some View {
        VStack(spacing: 0) {
            PageHeader(title: String(localized: "Televizyonda oynat")) { dismiss() }
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    TelevisionPicture { picture }.padding(.top, 28)
                    Text(title).font(.system(size: 27, weight: .bold)).lineLimit(2).padding(.top, 28).accessibilityAddTraits(.isHeader)
                    if let text { Text(text).foregroundStyle(Color(hex: 0xC3C9D2)).lineSpacing(3).padding(.top, 8) }
                    content
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            footer
        }
        .font(.system(size: 17))
        .padding(.horizontal, 24)
        .padding(.vertical, 8)
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
        .fullScreenCover(isPresented: $mirrors) { MirrorView() }
        .photosPicker(isPresented: $picksPhotos, selection: $photos, maxSelectionCount: 50, selectionBehavior: .ordered, matching: .any(of: [.images, .videos]))
        .onChange(of: photos) { _, chosen in
            guard !chosen.isEmpty else { return }
            photos = []
            start(chosen.map { item in { try await MediaFile.prepare(item, progress: $0) } })
        }
        .fileImporter(isPresented: $picksFiles, allowedContentTypes: [.audio, .movie, .image], allowsMultipleSelection: true) { result in
            if let files = try? result.get() { start(files.map { file in { try await MediaFile.prepare(file, progress: $0) } }) }
        }
        // Telefon kilitlenirse dosya gönderilemez.
        .onChange(of: player.state != .empty, initial: true) { _, busy in UIApplication.shared.isIdleTimerDisabled = busy }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private func start(_ sources: [PlayModel.Source]) {
        if let address = model.address { player.play(sources, on: address) }
    }

    @ViewBuilder private var picture: some View {
        if let image = player.file?.picture {
            Image(decorative: image, scale: 1).resizable().scaledToFit()
        } else if player.state != .empty {
            Image(systemName: player.file?.kind == .music ? "music.note" : "play.fill").font(.system(size: 46, weight: .semibold)).foregroundStyle(Color.quiet)
        }
    }

    private var title: LocalizedStringKey {
        if model.practice != nil { return "Deneme modunda oynatılmaz" }
        guard isConnected || player.state != .empty else { return "Televizyon bağlı değil" }
        switch player.state {
        case .empty: return "Telefonundan bir şey seç"
        case .preparing: return "Hazırlanıyor"
        case .opening: return "Televizyonda açılıyor"
        case .playing, .paused: return "\(player.file?.title ?? "")"
        case .failed(.file): return "Dosya açılamadı"
        case .failed(.refused): return "Televizyon dosyayı açmadı"
        case .failed(.noPlayer): return "Televizyonun oynatıcısı bulunamadı"
        case .failed(.lost): return "Televizyona ulaşılamıyor"
        }
    }

    private var text: LocalizedStringKey? {
        if model.practice != nil { return "Bunun için gerçek bir televizyon gerekir." }
        guard isConnected || player.state != .empty else { return "Önce televizyona bağlan." }
        switch player.state {
        case .empty: return "Oynarken kanal durur. Bitene kadar uygulama açık kalsın."
        case .preparing: return "Video televizyonun açabileceği biçime çevriliyor."
        case .opening: return "Televizyon izin sorarsa kendi kumandasıyla izin ver."
        case .playing, .paused: return player.count > 1 ? "\(String(player.index + 1)) / \(String(player.count))" : nil
        case .failed(.file): return "Bu dosya bozuk ya da korumalı olabilir."
        case .failed(.refused): return "Biçimini tanımamış olabilir. Başka bir dosya dene."
        case .failed(.noPlayer): return "Televizyonu kapatıp aç, sonra yeniden dene. Olmazsa bağlantı sayfasından Bağlantı kaydını paylaş."
        case .failed(.lost): return "Televizyonla aynı ağda olduğundan emin ol. Televizyon izin sorduysa kendi kumandasıyla izin ver."
        }
    }

    @ViewBuilder private var content: some View {
        switch player.state {
        case .empty:
            if isConnected { choices.padding(.top, 22) }
        case .preparing(let part):
            ProgressView(value: part).tint(.amber).padding(.top, 28)
        case .opening:
            ProgressView().tint(.amber).padding(.top, 24)
        case .playing, .paused:
            if let file = player.file, file.kind != .photo, file.duration > 1 { timeline(file.duration).padding(.top, 20) }
            controls.padding(.top, 20)
        case .failed: EmptyView()
        }
    }

    private var choices: some View {
        VStack(spacing: 0) {
            choice("rectangle.on.rectangle", "Ekranı yansıt", "Telefonda ne varsa televizyonda") { mirrors = true }.accessibilityIdentifier("yansit")
            Divider().overlay(Color(hex: 0x2A2E35))
            choice("photo", "Fotoğraf ve video", "Fotoğraflar’dan seç") { picksPhotos = true }
            Divider().overlay(Color(hex: 0x2A2E35))
            choice("music.note", "Müzik ve dosya", "Dosyalar’dan seç") { picksFiles = true }
        }
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func choice(_ icon: String, _ title: LocalizedStringKey, _ detail: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                Image(systemName: icon).font(.system(size: 20, weight: .semibold)).foregroundStyle(Color.amber)
                    .frame(width: 46, height: 46).background(Color.control, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 18, weight: .semibold))
                    Text(detail).font(.system(size: 15)).foregroundStyle(Color.quiet)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.quiet)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func timeline(_ duration: Double) -> some View {
        VStack(spacing: 4) {
            Slider(value: Binding { min(dragged ?? player.position, duration) } set: { dragged = $0 }, in: 0...duration) { dragging in
                if !dragging, let place = dragged { player.seek(to: place); dragged = nil }
            }
            .tint(.amber)
            .accessibilityLabel("Oynatılan yer")
            HStack {
                Text(verbatim: clock(dragged ?? player.position))
                Spacer()
                Text(verbatim: clock(duration))
            }
            .font(.system(size: 14)).monospacedDigit().foregroundStyle(Color.quiet)
        }
    }

    private func clock(_ seconds: Double) -> String { Duration.seconds(seconds.rounded(.down)).formatted(.time(pattern: seconds < 3600 ? .minuteSecond : .hourMinuteSecond)) }

    private var controls: some View {
        HStack(spacing: 24) {
            round("backward.end.fill", "Önceki", 68) { player.previous() }
            Button { taps += 1; player.toggle() } label: { Image(systemName: player.state == .paused ? "play.fill" : "pause.fill").font(.system(size: 30, weight: .bold)) }
                .buttonStyle(PadStyle(shape: Circle(), fill: .amber, pressed: Color(hex: 0xD9A03A)))
                .foregroundStyle(Color.onAmber)
                .frame(width: 88, height: 88)
                .accessibilityLabel(player.state == .paused ? "Sürdür" : "Duraklat")
            round("forward.end.fill", "Sonraki", 68) { player.next() }
        }
        .frame(maxWidth: .infinity)
    }

    private func round(_ icon: String, _ name: LocalizedStringKey, _ size: CGFloat, action: @escaping () -> Void) -> some View {
        Button { taps += 1; action() } label: { Image(systemName: icon).font(.system(size: 22, weight: .semibold)) }
            .buttonStyle(PadStyle(shape: Circle()))
            .frame(width: size, height: size)
            .accessibilityLabel(name)
    }

    @ViewBuilder private var footer: some View {
        if player.state != .empty {
            HStack(spacing: 12) {
                if case .failed = player.state {
                    Button { player.again() } label: { Text("Yeniden dene").font(.system(size: 18, weight: .semibold)) }.buttonStyle(PadStyle.amber).foregroundStyle(Color.onAmber)
                } else {
                    HStack(spacing: 0) {
                        volume(.volumeDown, "minus")
                        Text("Ses").font(.system(size: 15)).foregroundStyle(Color.quiet).accessibilityHidden(true)
                        volume(.volumeUp, "plus")
                    }
                    .background(Color.control, in: Capsule())
                }
                Button { player.stop() } label: { Text("Durdur").font(.system(size: 18, weight: .medium)) }.buttonStyle(PadStyle.plain)
            }
            .frame(height: 56)
            .padding(.top, 12)
            .padding(.bottom, 8)
        }
    }

    private func volume(_ key: TVKey, _ icon: String) -> some View {
        Button { taps += 1; model.press(key) } label: { Image(systemName: icon).font(.system(size: 19, weight: .semibold)) }
            .buttonStyle(PadStyle(shape: Capsule()))
            .buttonRepeatBehavior(.enabled)
            .accessibilityLabel(key.label)
    }
}
