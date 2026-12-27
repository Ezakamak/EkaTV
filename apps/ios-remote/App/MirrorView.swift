import EkaRemoteCore
import ReplayKit
import SwiftUI

/// Telefonun ekranını televizyona yansıtma sayfası. Yayını iOS'un kendi penceresi başlatır, işi Mirror eklentisi yapar.
struct MirrorView: View {
    @Environment(RemoteModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.isSceneCaptured) private var isCaptured
    /// Eklentinin bildirdiği durum. Ekran kaydı gibi başka çekimler yansıtma sayılmaz.
    @State private var phase = Handoff.Phase.off
    /// iOS'un yayın penceresi açılmadı; Denetim Merkezi'nden başlatılır.
    @State private var needsControlCenter = false

    var body: some View {
        VStack(spacing: 0) {
            PageHeader(title: String(localized: "Ekranı yansıt"), close: { dismiss() }, closeLabel: "Geri")
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    TelevisionPicture {
                        RoundedRectangle(cornerRadius: 9, style: .continuous)
                            .fill(LinearGradient(colors: phase == .playing ? [Color(hex: 0xF2B84B), Color(hex: 0xC9852A)] : [Color(hex: 0x24507A), Color(hex: 0x173350)], startPoint: .top, endPoint: .bottom))
                            .frame(width: 84)
                            .padding(.vertical, 8)
                    }
                    .padding(.top, 28)
                    Text(title).font(.system(size: 27, weight: .bold)).padding(.top, 30).accessibilityAddTraits(.isHeader)
                    Text(text).foregroundStyle(Color(hex: 0xC3C9D2)).lineSpacing(3).padding(.top, 8)
                    if phase == .playing {
                        Button { Handoff.sound = Handoff.sound == .mp2 ? .aac : .mp2 } label: {
                            Text("Televizyondan ses gelmiyor mu? Öbür ses biçimini dene").font(.system(size: 17, weight: .semibold)).multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(Color.amber)
                        .padding(.top, 14)
                    }
                    if needsControlCenter && !isLive { Text("Pencere açılmazsa: Denetim Merkezi’nde Ekran Kaydı düğmesine basılı tut, EkaTV’yi seç, yayını başlat.").foregroundStyle(Color.amber).lineSpacing(3).padding(.top, 14) }
                    if isReady && !isLive { points.padding(.top, 22) }
                    if isConnected && model.mirror == .searching || phase == .opening { ProgressView().tint(.amber).padding(.top, 24) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            button.padding(.top, 12).padding(.bottom, 8)
        }
        .font(.system(size: 17))
        .padding(.horizontal, 24)
        .padding(.vertical, 8)
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .task(id: isConnected) { if isConnected { await model.prepareMirror() } }
        .task(id: isCaptured) {
            while !Task.isCancelled {
                phase = isCaptured ? Handoff.phase : .off
                try? await Task.sleep(for: .seconds(0.5))
            }
        }
    }

    private var isLive: Bool { phase != .off }

    private var isConnected: Bool { model.practice == nil && model.status == .connected }
    private var isReady: Bool { isConnected && model.mirror == .ready }

    private var title: LocalizedStringKey {
        if phase == .playing { return "Ekranın televizyonda" }
        if isLive { return "Televizyonda açılıyor" }
        if model.practice != nil { return "Deneme modunda ekran yansıtılmaz" }
        guard isConnected else { return "Televizyon bağlı değil" }
        switch model.mirror {
        case .searching: return "Televizyon hazırlanıyor"
        case .ready: return "Ekranını televizyonda gör"
        case .missing: return "Televizyonun oynatıcısı bulunamadı"
        }
    }

    private var text: LocalizedStringKey {
        if phase == .opening { return "Televizyon izin sorarsa kendi kumandasıyla izin ver." }
        if isLive { return "İstediğin uygulamayı aç, televizyonda görünür. Durdurmak için aşağıdaki düğmeye bas." }
        if model.practice != nil { return "Bunun için gerçek bir televizyon gerekir." }
        guard isConnected else { return "Önce televizyona bağlan." }
        switch model.mirror {
        case .searching: return "Televizyonun oynatıcısı aranıyor."
        case .ready: return "Düğmeye bas, açılan pencerede yayını başlat. Televizyon izin sorarsa kendi kumandasıyla izin ver."
        case .missing: return "Televizyonu kapatıp aç, sonra yeniden dene. Olmazsa bağlantı sayfasından Bağlantı kaydını paylaş."
        }
    }

    private var points: some View {
        VStack(alignment: .leading, spacing: 14) {
            point("tv", "Yansıtırken kanal durur.")
            point("clock", "Görüntü bir iki saniye geriden gelir.")
            point("lock", "Telefon kilitlenirse ya da arama gelirse yansıtma durur.")
            point("eye.slash", "Bazı film uygulamaları görüntüsünü gizler, televizyonda siyah çıkar.")
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func point(_ icon: String, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.amber).frame(width: 22)
            Text(text).font(.system(size: 15)).foregroundStyle(Color.quiet)
        }
        .accessibilityElement(children: .combine)
    }

    /// Pencere açılmaz ya da boş gelirse birkaç saniye sonra öteki yol yazılır.
    private func open() {
        let opened = BroadcastPicker.shared.open()
        Task {
            if opened { try? await Task.sleep(for: .seconds(6)) }
            needsControlCenter = !isLive
        }
    }

    @ViewBuilder private var button: some View {
        if isLive || isReady {
            let label: LocalizedStringKey = isLive ? "Yansıtmayı durdur" : "Yansıtmayı başlat"
            Button { open() } label: { Text(label).font(.system(size: 18, weight: .semibold)) }
                .buttonStyle(PadStyle.amber)
                .foregroundStyle(Color.onAmber)
                .background { BroadcastPicker.Holder().opacity(0.02).allowsHitTesting(false).accessibilityHidden(true) }
                .frame(height: 56)
        } else if isConnected && model.mirror == .missing {
            Button { Task { await model.prepareMirror() } } label: { Text("Yeniden dene").font(.system(size: 18, weight: .semibold)) }
                .buttonStyle(PadStyle.amber)
                .foregroundStyle(Color.onAmber)
                .frame(height: 56)
        }
    }
}

/// Ekranında verileni gösteren televizyon çizimi.
struct TelevisionPicture<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Color(hex: 0x08090B)
                content
            }
            .clipShape(RoundedRectangle(cornerRadius: 4))
            .padding(7)
            .background(LinearGradient(colors: [Color(hex: 0x4A505B), Color(hex: 0x2A2E35)], startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 10))
            .frame(height: 204)
            Rectangle().fill(Color(hex: 0x2A2E35)).frame(width: 92, height: 16)
            UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4).fill(Color(hex: 0x4A505B)).frame(width: 176, height: 7)
        }
        .frame(maxWidth: 360)
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }
}
