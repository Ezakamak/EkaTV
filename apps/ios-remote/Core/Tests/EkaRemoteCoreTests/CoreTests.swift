import XCTest
@testable import EkaRemoteCore

final class CoreTests: XCTestCase {
    // Beklenen baytlar samsungctl'in remote_legacy.py dosyasıyla üretildi.
    func testHandshakeBytes() {
        let packet = LegacyProtocol.handshake(address: "172.20.10.1", identifier: "02-11-22-33-44-55", name: "EkaTV Kumanda")
        XCTAssertEqual(packet.map { String(format: "%02x", $0) }.joined(), "0000004400640010004d5463794c6a49774c6a45774c6a453d18004d4449744d5445744d6a49744d7a4d744e4451744e54553d14005257746856465967533356745957356b59513d3d")
    }

    func testKeyBytes() {
        XCTAssertEqual(LegacyProtocol.press(.volumeUp).map { String(format: "%02x", $0) }.joined(), "00000011000000000c005330565a58315a5054465651")
    }

    private func packet(_ payload: [UInt8], name: String = "iapp.samsung") -> Data {
        Data([0x02, UInt8(name.utf8.count), 0]) + Data(name.utf8) + Data([UInt8(payload.count), 0]) + Data(payload)
    }

    func testRepliesArriveInPieces() {
        let stream = packet([0x0A, 0, 2, 0, 0, 0]) + packet([0x64, 0, 1, 0]) + packet([0, 0, 0, 0], name: "") + packet([0x64, 0, 0, 0]) + packet([0x65, 0]) + packet([7])
        let expected: [LegacyProtocol.Reply] = [.waitingForApproval, .granted, .keyAccepted, .denied, .cancelled, .unknown(Data([7]))]
        for size in [1, 2, 3, 7, stream.count] {
            var reader = LegacyProtocol.Reader(), got: [LegacyProtocol.Reply] = []
            var index = 0
            while index < stream.count {
                got += reader.append(stream.subdata(in: index..<min(index + size, stream.count)))
                index += size
            }
            XCTAssertEqual(got, expected, "parça \(size)")
        }
    }

    func testChannelKeys() {
        XCTAssertEqual(TVKey.channel(24), [.digit2, .digit4, .ok])
        XCTAssertEqual(TVKey.channel(0), [])
        XCTAssertEqual(TVKey.channel(10000), [])
        XCTAssertEqual(TVKey.digit7.title, "7")
    }

    func testPracticeTelevision() {
        var tv = PracticeTV()
        XCTAssertEqual([tv.channel, tv.volume], [1, 12])
        TVKey.channel(24).forEach { tv.press($0) }
        XCTAssertEqual(tv.channel, 24)
        tv.press(.channelUp)
        XCTAssertEqual(tv.channel, 1)
        tv.press(.channelDown)
        XCTAssertEqual(tv.channel, PracticeTV.channels.channels.last?.number)
        // Yarım kalan numara başka tuşa basınca unutulur.
        tv.press(.digit5); tv.press(.right); tv.press(.ok)
        XCTAssertEqual(tv.channel, 8)
        XCTAssertEqual(tv.lastKey, .ok)
        tv.press(.mute)
        XCTAssertTrue(tv.isMuted)
        for _ in 0..<20 { tv.press(.volumeDown) }
        XCTAssertEqual(tv.volume, 0)
        XCTAssertFalse(tv.isMuted)
        XCTAssertTrue(tv.press(.powerOff))
        XCTAssertFalse(tv.press(.volumeUp))
        XCTAssertEqual(tv.volume, 0)
        XCTAssertFalse(tv.isOn)
    }

    func testNeighbours() {
        XCTAssertEqual(Subnet.neighbours(of: "172.20.10.1", mask: "255.255.255.240"), (2...14).map { "172.20.10.\($0)" })
        XCTAssertEqual(Subnet.neighbours(of: "192.168.1.9", mask: "255.255.255.0").count, 253)
        XCTAssertEqual(Subnet.neighbours(of: "10.0.5.9", mask: "255.255.0.0").count, 253)
        XCTAssertEqual(Subnet.neighbours(of: "8.8.8.8", mask: "255.255.255.0"), [])
        XCTAssertEqual(Subnet.neighbours(of: "192.168.1.9", mask: "255.255.255.255"), [])
        for bad in ["", "1.2.3", "1.2.3.256", "1.2.3.-4", "a.b.c.d", "1.2.3.4.5", "1..2.3"] { XCTAssertNil(Subnet.parse(bad), bad) }
    }

    func testChannels() throws {
        var list = ChannelList()
        for (number, name) in [(1, "TRT 1"), (24, "Işık TV"), (7, "TV8"), (31, "ŞOV")] { list.add(try XCTUnwrap(Channel(number: number, name: name))) }
        list.add(try XCTUnwrap(Channel(number: 24, name: " Işıl ")))
        XCTAssertEqual(list.channels.map(\.name), ["TRT 1", "Işıl", "TV8", "ŞOV"])
        list.moveToTop(31)
        XCTAssertEqual(list.quick.map(\.number), [31, 1, 24])
        XCTAssertEqual(list.matching("IŞI").map(\.number), [24])
        XCTAssertEqual(list.matching("işi").map(\.number), [24])
        XCTAssertEqual(list.matching("sov").map(\.number), [31])
        XCTAssertEqual(list.matching("7").map(\.number), [7])
        XCTAssertEqual(list.matching("٧").map(\.number), [7])
        // Ekranda başka adla görünen kanal o adla aranır.
        XCTAssertEqual(list.matching("unnamed") { $0.number == 7 ? "Unnamed channel" : $0.name }.map(\.number), [7])
        XCTAssertEqual(list.matching("tv8") { $0.number == 7 ? "Unnamed channel" : $0.name }, [])
        list.remove(1)
        XCTAssertEqual(try JSONDecoder().decode(ChannelList.self, from: JSONEncoder().encode(list)), list)
        XCTAssertNil(Channel(number: 5, name: "  "))
        XCTAssertNil(Channel(number: 0, name: "A"))
    }

    func testDigitsOfOtherLanguages() {
        XCTAssertEqual("١٧٢٫٢٠".westernDigits, "172٫20")
        XCTAssertEqual("۱۲३ TV8".westernDigits, "123 TV8")
        XCTAssertEqual("万 ½ ç".westernDigits, "万 ½ ç")
    }

    func testReport() throws {
        let text = "EkaTV kanal adları 0.5.0\n\n1\tTRT 1\t1070.40301.10500\tlogo\n2\tTRT HABER HD\ta\t-\n2\tkopya\n\tnumarasız\n8\t(ad yok)\tb\t-\n9\tTV\u{86} 8\tc\t-\n40\tNTV HD\td\t-"
        let channels = try XCTUnwrap(ChannelReport.parse(text))
        XCTAssertEqual(channels.map(\.number), [1, 2, 8, 9, 40])
        XCTAssertEqual(channels.map(\.name), ["TRT 1", "TRT HABER HD", "Adsız kanal", "TV 8", "NTV HD"])
        XCTAssertNil(ChannelReport.parse("EkaTV Diagnostics 0.5.0\n1\tTRT 1"))
        XCTAssertNil(ChannelReport.parse("EkaTV kanal adları 0.5.0\n"))
        XCTAssertNil(ChannelReport.parse(""))

        var list = ChannelList()
        for (number, name) in [(31, "ntv hd"), (9, "Benim kanalım"), (77, "Yok"), (2, "Haber"), (8, "Yerel TV")] { list.add(try XCTUnwrap(Channel(number: number, name: name))) }
        list.replace(with: channels)
        XCTAssertEqual(list.channels.map(\.number), [40, 9, 1, 2, 8])
        XCTAssertEqual(list.channels.map(\.name), ["NTV HD", "Benim kanalım", "TRT 1", "TRT HABER HD", "Yerel TV"])
    }

    func testReportRequest() {
        let body = "EkaTV kanal adları\n1\tTRT 1"
        let head = "POST /ekatv/report HTTP/1.1\r\nHost: 172.20.10.1\r\ncontent-length: \(body.utf8.count)\r\n\r\n"
        var whole = ReportRequest()
        XCTAssertEqual(whole.append(Data((head + body).utf8)), .body(body))
        var parts = ReportRequest()
        let bytes = Array((head + body).utf8)
        for byte in bytes.dropLast() { XCTAssertEqual(parts.append(Data([byte])), .more) }
        XCTAssertEqual(parts.append(Data([bytes[bytes.count - 1]])), .body(body))
        func ask(_ text: String) -> ReportRequest.Result { var request = ReportRequest(); return request.append(Data(text.utf8)) }
        XCTAssertEqual(ask("OPTIONS /ekatv/report HTTP/1.1\r\n\r\n"), .preflight)
        XCTAssertEqual(ask("GET / HTTP/1.1\r\n\r\n"), .refuse(404))
        XCTAssertEqual(ask("GET /ekatv/report HTTP/1.1\r\n\r\n"), .refuse(405))
        XCTAssertEqual(ask("POST /ekatv/report HTTP/1.1\r\n\r\n"), .refuse(411))
        XCTAssertEqual(ask("POST /ekatv/report HTTP/1.1\r\nContent-Length: 999999999\r\n\r\n"), .refuse(413))
        XCTAssertEqual(ask("bozuk\r\n\r\n"), .refuse(404))
        XCTAssertEqual(ask(String(repeating: "a", count: 17000)), .refuse(431))
        XCTAssertTrue(String(decoding: ReportRequest.response(200), as: UTF8.self).hasSuffix("\r\n\r\n{\"ok\":true}"))
    }

    func testSwipe() {
        var swipe = SwipeTracker()
        XCTAssertNil(swipe.move(x: 10, y: 4))
        XCTAssertEqual(swipe.move(x: 30, y: 4), .right)
        XCTAssertNil(swipe.move(x: 90, y: 4))
        XCTAssertEqual(swipe.move(x: 103, y: 4), .right)
        XCTAssertEqual(swipe.move(x: 100, y: -80), .up)
        XCTAssertEqual(swipe.steps, 3)
    }
}
