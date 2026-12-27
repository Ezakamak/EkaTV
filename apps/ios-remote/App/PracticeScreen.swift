import EkaRemoteCore
import SwiftUI

/// Televizyonsuz denemede kumandanın üstünde duran küçük sanal ekran.
struct PracticeScreen: View {
    let tv: PracticeTV
    let channels: ChannelList

    var body: some View {
        HStack(spacing: 12) {
            if tv.isOn {
                Text(verbatim: "\(tv.channel)").monospacedDigit().foregroundStyle(Color.amber)
                Text(tv.lastKey?.label ?? name).lineLimit(1)
                Spacer(minLength: 8)
                Image(systemName: tv.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill").font(.system(size: 15))
                Text("\(tv.volume)").monospacedDigit().opacity(tv.isMuted ? 0.4 : 1)
            } else {
                Text("Kapalı. Açmak için yukarıdaki ada dokun.").font(.system(size: 15)).foregroundStyle(Color.quiet)
                Spacer(minLength: 0)
            }
        }
        .font(.system(size: 19, weight: .semibold))
        .padding(.horizontal, 18)
        .frame(height: 60)
        .background(tv.isOn
            ? LinearGradient(colors: [Color(hex: 0x24507A), Color(hex: 0x173350)], startPoint: .top, endPoint: .bottom)
            : LinearGradient(colors: [Color(hex: 0x08090B)], startPoint: .top, endPoint: .bottom),
            in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityIdentifier("sanal-ekran")
        .accessibilityLabel("Sanal televizyon")
        .accessibilityValue(spoken)
    }

    private var name: String { channels.channels.first { $0.number == tv.channel }?.name ?? String(localized: "Kanal yok") }

    private var spoken: LocalizedStringKey {
        if !tv.isOn { return "Kapalı" }
        return tv.isMuted ? "Kanal \(tv.channel), \(name), ses \(tv.volume), sessiz" : "Kanal \(tv.channel), \(name), ses \(tv.volume)"
    }
}
