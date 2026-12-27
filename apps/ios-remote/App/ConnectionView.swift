import EkaRemoteCore
import SwiftUI

struct ConnectionView: View {
    @Environment(RemoteModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var asksAddress = false
    @State private var typed = ""
    @State private var badAddress = false
    @State private var renaming = false
    @State private var newName = ""

    var body: some View {
        VStack(spacing: 0) {
            PageHeader(title: model.practice == nil ? model.name : String(localized: "Sanal televizyon"), close: { dismiss() }, edit: model.practice == nil ? startRenaming : nil)
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Television(status: model.status, practice: model.practice, height: model.status == .unreachable ? 104 : 204).padding(.top, model.status == .unreachable ? 14 : 28)
                    Text(title).font(.system(size: 27, weight: .bold)).padding(.top, model.status == .unreachable ? 20 : 30).accessibilityAddTraits(.isHeader)
                    Text(text).foregroundStyle(Color(hex: 0xC3C9D2)).lineSpacing(3).padding(.top, 8)
                    if model.status == .unreachable { checks.padding(.top, 18) }
                    if model.status.busy || model.status == .waitingForApproval {
                        HStack(spacing: 12) {
                            ProgressView().tint(.amber)
                            Text(model.status == .waitingForApproval ? String(localized: "Onay bekleniyor") : model.status.short)
                        }
                        .padding(.top, 24)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            buttons
        }
        .font(.system(size: 17))
        .padding(.horizontal, 24)
        .padding(.vertical, 8)
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .alert("Televizyonun adresi", isPresented: $asksAddress) {
            TextField("172.20.10.2", text: $typed).keyboardType(.decimalPad)
            Button("Bağlan") { badAddress = !model.useAddress(typed.replacingOccurrences(of: ",", with: ".")) }
            Button("Vazgeç", role: .cancel) {}
        } message: {
            Text("Televizyonda Ağ Durumu ekranında yazar.")
        }
        .alert("Televizyonun adı", isPresented: $renaming) {
            TextField(RemoteModel.defaultName, text: $newName)
            Button("Kaydet") { model.rename(newName) }
            Button("Vazgeç", role: .cancel) {}
        } message: {
            Text("Yalnızca bu telefonda görünür.")
        }
        .alert("Bu bir ev ağı adresi değil", isPresented: $badAddress) { Button("Tamam") {} }
        .onChange(of: model.status) { old, status in
            if status == .connected && old != .connected { dismiss() }
        }
    }

    private func startRenaming() {
        newName = model.name == RemoteModel.defaultName ? "" : model.name
        renaming = true
    }

    private var title: LocalizedStringKey {
        if let tv = model.practice { return tv.isOn ? "Deneme modu" : "Sanal televizyon kapalı" }
        switch model.status {
        case .searching: return "Televizyon aranıyor"
        case .connecting: return "Bağlanıyor"
        case .waitingForApproval: return "Televizyonda izin ver"
        case .connected: return "Televizyon bağlı"
        case .denied: return "Televizyon izin vermedi"
        case .approvalMissed: return "Onay verilmedi"
        case .unreachable: return "Televizyona ulaşılamıyor"
        case .permissionDenied: return "Yerel ağ izni kapalı"
        }
    }

    private var text: String {
        if model.practice != nil {
            return String(localized: "Karşıda gerçek bir televizyon yok. Tuşlar yalnızca bu telefondaki sanal televizyonu değiştirir, hiçbir yere bir şey gönderilmez.")
        }
        switch model.status {
        case .searching: return String(localized: "iPhone yerel ağ izni isterse izin ver. Televizyon açık ve aynı ağda olmalı.")
        case .connecting: return model.address ?? String(localized: "Televizyonun yanıtı bekleniyor.")
        case .waitingForApproval: return String(localized: "Ekranda bir pencere çıktı. Televizyonun kendi kumandasıyla izin ver. Bunu bir kez yaparsın.")
        case .connected: return model.address.map { String(localized: "Adresi \($0)") } ?? ""
        case .denied: return String(localized: "Bu telefon televizyonda reddedilmiş görünüyor. Televizyonun menüsündeki kablosuz kumanda ya da aygıt listesinden EkaTV Kumanda’ya izin ver, sonra yeniden dene.")
        case .approvalMissed: return String(localized: "Televizyondaki pencere kapandı ya da süresi doldu. Yeniden deneyince tekrar çıkar.")
        case .unreachable: return String(localized: "Bu uygulama 2010–2013 model Samsung televizyonlarla çalışır. Seninki öyleyse şunlara bak:")
        case .permissionDenied: return String(localized: "Ayarlar’da EkaTV için Yerel Ağ’ı aç. Uygulama yalnızca televizyonunla konuşur.")
        }
    }

    private var checks: some View {
        VStack(spacing: 0) {
            check("Televizyon açık mı?", "Kapalı televizyonu bu uygulama açamaz.")
            Divider().overlay(Color(hex: 0x2A2E35))
            check("Aynı ağda mı?", "iPhone’un erişim noktası ya da aynı Wi-Fi.")
            Divider().overlay(Color(hex: 0x2A2E35))
            check("Yerel ağ izni açık mı?", "Ayarlar › Gizlilik ve Güvenlik › Yerel Ağ")
        }
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func check(_ title: LocalizedStringKey, _ detail: LocalizedStringKey) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.system(size: 17, weight: .semibold))
            Text(detail).font(.system(size: 15)).foregroundStyle(Color.quiet)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var buttons: some View {
        VStack(spacing: 10) {
            switch model.status {
            case .connected where model.practice != nil:
                main(model.practice?.isOn == true ? "Kumandaya dön" : "Yeniden aç") {
                    if model.practice?.isOn == false { model.startPractice() }
                    dismiss()
                }
                other("Televizyonumu bul") { model.endPractice() }
            case .connected:
                main("Kumandaya dön") { dismiss() }
                other("Yeniden ara") { model.find() }
            case .waitingForApproval:
                other("Pencere çıkmadı, yeniden dene") { model.reconnect() }
            case .searching, .connecting:
                other("Adresi elle yaz") { asksAddress = true }
            case .permissionDenied:
                main("Ayarlar’ı aç") { if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) } }
                other("Yeniden dene") { model.reconnect() }
            case .denied, .approvalMissed, .unreachable:
                main("Yeniden dene") { model.reconnect() }
                other("Adresi elle yaz") { asksAddress = true }
            }
            if model.status != .connected && model.status != .waitingForApproval {
                Button { model.startPractice() } label: { Text("Televizyonsuz dene").font(.system(size: 17, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color.amber)
            }
            HStack(spacing: 0) {
                Link(destination: Self.privacy) { small("Gizlilik") }
                Link(destination: Self.support) { small("Destek") }
                ShareLink(item: model.logText) { small("Bağlantı kaydı") }
            }
        }
        .padding(.top, 12)
    }

    /// Site telefonun diline göre yönlendirmez; İngilizce sayfalar ayrı adreste durur.
    private static let site = "https://ekatech.net/" + (Bundle.main.preferredLocalizations.first == "tr" ? "" : "en/") + "ekatv/"
    private static let privacy = URL(string: site + "privacy")!
    private static let support = URL(string: site + "support")!

    private func small(_ title: LocalizedStringKey) -> some View {
        Text(title).font(.system(size: 15)).foregroundStyle(Color.quiet).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
    }

    private func main(_ title: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(title).font(.system(size: 18, weight: .semibold)) }
            .buttonStyle(PadStyle.amber).foregroundStyle(Color.onAmber).frame(height: 56)
    }

    private func other(_ title: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(title).font(.system(size: 18, weight: .medium)) }
            .buttonStyle(PadStyle.plain).frame(height: 56)
    }
}

/// Televizyonun o anki durumunu gösteren çizim.
private struct Television: View {
    let status: RemoteModel.Status
    let practice: PracticeTV?
    /// Alttaki denetim listesi görünsün diye ulaşılamayınca küçülür.
    let height: CGFloat

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                RoundedRectangle(cornerRadius: 4).fill(lit
                    ? LinearGradient(colors: [Color(hex: 0x24507A), Color(hex: 0x173350)], startPoint: .top, endPoint: .bottom)
                    : LinearGradient(colors: [Color(hex: 0x08090B)], startPoint: .top, endPoint: .bottom))
                if status == .waitingForApproval { question }
                if practice != nil { if lit { Text("Deneme").font(.system(size: 30, weight: .semibold)) } }
                else if status == .connected { Image(systemName: "checkmark").font(.system(size: 54, weight: .semibold)) }
            }
            .padding(7)
            .background(LinearGradient(colors: [Color(hex: 0x4A505B), Color(hex: 0x2A2E35)], startPoint: .top, endPoint: .bottom),
                        in: RoundedRectangle(cornerRadius: 10))
            .frame(height: height)
            Rectangle().fill(Color(hex: 0x2A2E35)).frame(width: height * 0.45, height: height * 0.08)
            UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4).fill(Color(hex: 0x4A505B)).frame(width: height * 0.86, height: 7)
        }
        .frame(maxWidth: height * 1.76)
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }

    private var lit: Bool { practice.map(\.isOn) ?? (status == .waitingForApproval || status == .connected) }

    private var question: some View {
        VStack(spacing: 12) {
            Text(RemoteModel.nameOnTV).font(.system(size: 14, weight: .semibold))
            HStack(spacing: 8) {
                Text("İzin ver").fontWeight(.semibold).frame(width: 86, height: 32).background(Color.amber, in: RoundedRectangle(cornerRadius: 6))
                Text("Reddet").frame(width: 86, height: 32).background(Color(hex: 0xD9DCE1), in: RoundedRectangle(cornerRadius: 6))
            }
            .font(.system(size: 14))
        }
        .foregroundStyle(Color.onAmber)
        .padding(14)
        .background(Color.ink, in: RoundedRectangle(cornerRadius: 8))
    }
}
