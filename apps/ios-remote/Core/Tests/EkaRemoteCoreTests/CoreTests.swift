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
        list.remove(1)
        XCTAssertEqual(try JSONDecoder().decode(ChannelList.self, from: JSONEncoder().encode(list)), list)
        XCTAssertNil(Channel(number: 5, name: "  "))
        XCTAssertNil(Channel(number: 0, name: "A"))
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
