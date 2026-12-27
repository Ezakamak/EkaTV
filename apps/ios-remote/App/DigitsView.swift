import EkaRemoteCore
import SwiftUI

struct DigitsView: View {
    @Environment(RemoteModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var number = ""
    @State private var sent = false
    @State private var usedKey = false
    @State private var taps = 0

    var body: some View {
        VStack(spacing: 0) {
            PageHeader(title: String(localized: "Rakamlar")) { dismiss() }
            VStack(spacing: 0) {
                Text(number.isEmpty ? "–" : number).font(.system(size: 52, weight: .semibold)).monospacedDigit().accessibilityIdentifier("numara")
                    .accessibilityValue(model.spoken)
                Text(note).font(.system(size: 15)).foregroundStyle(Color.quiet)
            }
            .frame(height: 92)
            .padding(.vertical, 8)
            Grid(horizontalSpacing: 14, verticalSpacing: 14) {
                ForEach([[1, 2, 3], [4, 5, 6], [7, 8, 9]], id: \.self) { row in
                    GridRow { ForEach(row, id: \.self, content: digit) }
                }
                GridRow {
                    Button {
                        tap()
                        number = String(number.dropLast())
                    } label: { Image(systemName: "delete.left").font(.system(size: 22, weight: .medium)) }
                        .buttonStyle(PadStyle(shape: Capsule(), fill: .ground))
                        .buttonRepeatBehavior(.enabled)
                        .accessibilityLabel("Son rakamı sil")
                    digit(0)
                    Button {
                        tap()
                        guard let value = Int(number), value > 0 else { return }
                        model.open(number: value)
                        sent = true
                    } label: { Text("Git").font(.system(size: 20, weight: .semibold)) }
                        .buttonStyle(PadStyle.amber)
                        .foregroundStyle(Color.onAmber)
                }
            }
            .frame(maxHeight: 330)
            Spacer(minLength: 14)
            HStack(spacing: 10) {
                colour(.red, 0xC93A33, .white)
                colour(.green, 0x267A47, .white)
                colour(.yellow, 0xE8C02E, .onAmber)
                colour(.blue, 0x2F6FE0, .white)
            }
            .frame(height: 48)
            Grid(horizontalSpacing: 10, verticalSpacing: 10) {
                GridRow { ForEach([TVKey.channelList, .guide, .info], id: \.self, content: extra) }
                GridRow { ForEach([TVKey.source, .tools, .exit], id: \.self, content: extra) }
            }
            .frame(height: 114)
            .padding(.top, 14)
        }
        .padding(.horizontal, 24)
        .padding(.top, 8)
        .padding(.bottom, 8)
        .background(Color.ground.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
    }

    private var note: String {
        if sent || usedKey { return model.problem ?? " " }
        return number.isEmpty ? String(localized: "Kanal numarasını yaz") : String(localized: "Git deyince televizyona gider")
    }

    private func tap() {
        taps += 1
        usedKey = false
        sent = false
    }

    private func digit(_ value: Int) -> some View {
        Button {
            let fresh = sent
            tap()
            if fresh { number = "" }
            if number.count < 4 { number = number == "0" ? "\(value)" : number + "\(value)" }
        } label: { Text("\(value)").font(.system(size: 30, weight: .medium)) }
            .buttonStyle(PadStyle.plain)
    }

    private func colour(_ key: TVKey, _ fill: UInt32, _ ink: Color) -> some View {
        Button { send(key) } label: { Text(key.label).font(.system(size: 15, weight: .semibold)).minimumScaleFactor(0.8).lineLimit(1) }
            .buttonStyle(PadStyle(shape: Capsule(), fill: Color(hex: fill), pressed: Color(hex: fill).opacity(0.7)))
            .foregroundStyle(ink)
    }

    private func extra(_ key: TVKey) -> some View {
        Button { send(key) } label: { Text(key.label).font(.system(size: 16, weight: .medium)) }
            .buttonStyle(PadStyle(shape: RoundedRectangle(cornerRadius: 18, style: .continuous), fill: .panel))
    }

    private func send(_ key: TVKey) {
        tap()
        usedKey = true
        model.press(key)
    }
}
