import EkaRemoteCore
import SwiftUI

struct ChannelsView: View {
    private enum Field { case search, number, name }

    @Environment(RemoteModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var adding = false
    @State private var number = ""
    @State private var name = ""
    @State private var taps = 0
    @FocusState private var focus: Field?

    var body: some View {
        let rows = model.channels.matching(query) { $0.label }
        VStack(spacing: 14) {
            PageHeader(title: String(localized: "Kanallar")) { dismiss() }
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.quiet)
                TextField("Kanal ara", text: $query, prompt: Text("Ad ya da numara").foregroundStyle(Color(hex: 0xA0A7B1)))
                    .focused($focus, equals: .search).autocorrectionDisabled().submitLabel(.done)
                    .accessibilityIdentifier("kanal-ara")
            }
            .modifier(FieldLook())
            if model.importing != .off { importCard }
            if rows.isEmpty { empty } else { list(rows) }
            if adding {
                HStack(spacing: 10) {
                    TextField("Kanal numarası", text: $number, prompt: Text("No").foregroundStyle(Color(hex: 0xA0A7B1)))
                        .keyboardType(.numberPad).focused($focus, equals: .number).modifier(FieldLook()).frame(width: 96)
                        .accessibilityIdentifier("kanal-no")
                    TextField("Kanal adı", text: $name, prompt: Text("Kanal adı").foregroundStyle(Color(hex: 0xA0A7B1)))
                        .focused($focus, equals: .name).autocorrectionDisabled().submitLabel(.done).onSubmit(save).modifier(FieldLook())
                        .accessibilityIdentifier("kanal-ad")
                }
            }
            HStack(spacing: 10) {
                if adding {
                    Button { stopAdding() } label: { Text("Vazgeç").font(.system(size: 18, weight: .medium)) }.buttonStyle(PadStyle.plain)
                } else if model.importing == .off {
                    Button { model.startImport() } label: { Text("Televizyondan al").font(.system(size: 18, weight: .medium)) }.buttonStyle(PadStyle.plain)
                }
                Button { adding ? save() : startAdding() } label: { Text(adding ? "Kaydet" : "Kanal ekle").font(.system(size: 18, weight: .semibold)) }
                    .buttonStyle(PadStyle.amber)
                    .foregroundStyle(Color.onAmber)
                    .disabled(adding && draft == nil)
                    .opacity(adding && draft == nil ? 0.5 : 1)
            }
            .frame(height: 56)
        }
        .font(.system(size: 17))
        .padding(.horizontal, 24)
        .padding(.vertical, 8)
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
    }

    private var draft: Channel? { Int(number.westernDigits).flatMap { Channel(number: $0, name: name) } }

    private var empty: some View {
        VStack(spacing: 8) {
            Text(query.isEmpty ? "Henüz kanal yok" : "Bu adda kayıtlı kanal yok").font(.system(size: 20, weight: .semibold))
            if query.isEmpty {
                Text("Numarasını ve adını yaz. Televizyonunda EkaTV kuruluysa hepsini oradan da alabilirsin. İlk üç kanal kumandada kısayol olur.")
                    .foregroundStyle(Color.quiet).multilineTextAlignment(.center)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private var importCard: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Text(importTitle).font(.system(size: 18, weight: .semibold))
                Text(importHelp).font(.system(size: 15)).foregroundStyle(Color.quiet).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("alma")
            Spacer(minLength: 0)
            Button { model.stopImport() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)) }
                .buttonStyle(PadStyle(shape: Circle()))
                .frame(width: 44, height: 44)
                .accessibilityLabel(model.importing == .waiting ? "Beklemeyi bırak" : "Bildirimi kapat")
        }
        .padding(18)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private var importTitle: LocalizedStringKey {
        switch model.importing {
        case .received(let count): return "\(String(count)) kanal geldi"
        case .failed: return "Liste beklenemiyor"
        default: return "Televizyon bekleniyor"
        }
    }

    private var importHelp: LocalizedStringKey {
        switch model.importing {
        case .received: return "Kısayolların yerinde kaldı. Sırasını değiştirmek için kanalı sağa kaydır."
        case .failed:
            if model.practice != nil { return "Deneme modunda televizyon yok, örnek kanallar hazır geldi." }
            return model.address == nil ? "Önce televizyona bağlan." : "Başka bir uygulama aynı kapıyı kullanıyor olabilir. Açık uygulamaları kapatıp yeniden dene."
        default: return "Bunun için televizyonda da EkaTV kurulu olmalı ve televizyon bu iPhone’un internetine bağlanmalı. Televizyonda EkaTV > Ayarlar > Kanal adlarını gönder’e bas. EkaTV yoksa kanalları elle ekle."
        }
    }

    private func list(_ rows: [Channel]) -> some View {
        List(rows) { channel in
            Button {
                taps += 1
                model.open(channel)
            } label: {
                HStack(spacing: 14) {
                    Text(verbatim: "\(channel.number)").monospacedDigit().foregroundStyle(Color.amber).frame(width: 48, alignment: .leading)
                    Text(channel.label).lineLimit(1)
                    Spacer()
                    if model.lastChannel == channel.number && model.lastTitle == channel.label, let problem = model.problem {
                        Text(problem).font(.system(size: 15)).foregroundStyle(Color.quiet)
                    }
                }
                .font(.system(size: 18, weight: .medium))
                .frame(height: 64)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("kanal-\(channel.number)")
            .accessibilityValue(model.lastChannel == channel.number ? model.spokenResult : "")
            .listRowBackground(model.lastChannel == channel.number ? Color(hex: 0x2B2F37) : Color.panel)
            .listRowInsets(EdgeInsets(top: 0, leading: 18, bottom: 0, trailing: 18))
            .listRowSeparator(.hidden)
            .swipeActions(edge: .trailing) { Button("Sil", role: .destructive) { model.remove(channel) } }
            .swipeActions(edge: .leading) { Button("Başa al") { model.moveToTop(channel) }.tint(Color(hex: 0x2F6FE0)) }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollIndicators(.hidden)
        .scrollDismissesKeyboard(.interactively)
        .background(Color.panel)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func startAdding() {
        query = ""
        adding = true
        focus = .number
    }

    private func stopAdding() {
        adding = false
        number = ""
        name = ""
        focus = nil
    }

    private func save() {
        guard let draft else { return }
        model.add(draft)
        stopAdding()
    }
}

private struct FieldLook: ViewModifier {
    func body(content: Content) -> some View {
        content.padding(.horizontal, 16).frame(height: 52)
            .background(Color.control, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
