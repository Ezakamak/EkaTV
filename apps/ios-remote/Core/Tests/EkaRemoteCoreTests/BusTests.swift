import EkaRemoteCore
import Foundation
import XCTest

/// Cevaplar 28.12.2026 akşamı EGO servisinden kaydedildi; plakalar değiştirildi.
final class BusTests: XCTestCase {
    private let live = #"""
    {"table":[{"arac_no":"-","sure":"Sonraki Hareket Saati İlk Duraktan\n23:05 / 1 dk Sonra","detay":"","hat_kod":"240","hat_no":"240","hat_kisa_kod":"240","hat_ad":"BATIKENT METRO-ÇEŞME"},
    {"arac_no":"10-212","plaka_no":"06 AA 0001","lat":"39.96856","lng":"32.728403","hiz":"3","durak_no":"21873","onceki_durak_no":"","hat_no":"240","konum_tarihi":"28.12.2026 23:02:17","durak_sira_no":"1","aci":"30","doluluk":{"message":"no data"},"detay":"Solo‚ Engelli‚ Bisiklet Aparatı","trafik":{"label":"Normal"},"saniye":"1405","sure":"24 dk","secili_durak_no":"20458","secili_durak_sira_no":"35","yon":"1","durum":"","konum":"-","hat_kod":"240","hat_ad":"BATIKENT METRO-ÇEŞME"},
    {"arac_no":"10-207","plaka_no":"06 AA 0002","lat":"39.968683","lng":"32.728497","hiz":"0","durak_no":"21880","onceki_durak_no":"20464","hat_no":"240","konum_tarihi":"28.12.2026 23:02:25","durak_sira_no":"41","aci":"26","doluluk":{"densityLevel":"yoğun"},"detay":"Solo‚ Engelli","saniye":"999999","sure":"Geçti","secili_durak_no":"20458","secili_durak_sira_no":"35","yon":"1","durum":"gecti","konum":"-","hat_kod":"240","hat_ad":"BATIKENT METRO-ÇEŞME"}],"message":"","status":"TRUE"}
    """#
    private let now = Date(timeIntervalSince1970: 1_798_488_150)     // 28.12.2026 23:02:30, Ankara
    private let watch = BusWatch(stop: BusStop(code: "20458", name: "Mutlu Günler Sitesi"), line: BusLine(code: "240", name: "Batıkent Metro-Çeşme"), minutes: [15, 10, 5, 3])

    func testLiveBusAndTimetableAreSeparate() throws {
        let board = try EGO.board(Data(live.utf8), now: now)
        XCTAssertEqual(board.buses.count, 2)
        let bus = try XCTUnwrap(board.coming("240", at: now).first)
        XCTAssertEqual(board.coming("240", at: now).count, 1, "geçen araç yaklaşan sayılmaz")
        XCTAssertEqual(bus.arrival, now.addingTimeInterval(1405))
        XCTAssertEqual(bus.stopsAway, 34)
        XCTAssertEqual(bus.plate, "06 AA 0001")
        XCTAssertEqual(bus.lineName, "Batıkent Metro-Çeşme")
        XCTAssertEqual(bus.features, ["Solo", "Engelli", "Bisiklet Aparatı"])
        XCTAssertNil(bus.crowd)
        XCTAssertEqual(bus.locatedAt, now.addingTimeInterval(-13))
        XCTAssertEqual(bus.latitude, 39.96856)
        let gone = board.buses[1]
        XCTAssertTrue(gone.hasPassed)
        XCTAssertNil(gone.arrival)
        XCTAssertNil(gone.stopsAway)
        XCTAssertEqual(gone.crowd, .high)
        let planned = try XCTUnwrap(board.departure("240"))
        XCTAssertEqual(planned.time, now.addingTimeInterval(150))
        XCTAssertFalse(planned.note.contains("\n"))
    }

    func testStrangeAnswers() throws {
        XCTAssertEqual(try EGO.board(Data(#"{"table":[],"message":"","status":"TRUE"}"#.utf8), now: now).buses, [])
        for text in ["", "<html>Request Rejected</html>", "[]", #"{"status":"TRUE"}"#] { XCTAssertThrowsError(try EGO.board(Data(text.utf8), now: now)) }
        XCTAssertThrowsError(try EGO.board(Data(#"{"table":[],"message":"Bakım","status":"FALSE"}"#.utf8), now: now)) { XCTAssertEqual($0 as? EGO.Problem, .refused("Bakım")) }
        // Sayı olarak gelen alanlar, bozuk konum, boş alanlar.
        let odd = #"{"table":[{"arac_no":"1-1","saniye":120,"lat":"0","lng":"0","durak_sira_no":4,"secili_durak_sira_no":6,"hat_kod":240,"doluluk":null,"detay":null},{"arac_no":"1-2","saniye":"","hat_kod":"240"},{"arac_no":"x"}]}"#
        let board = try EGO.board(Data(odd.utf8), now: now)
        XCTAssertEqual(board.buses.count, 2)
        XCTAssertEqual(board.buses[0].stopsAway, 2)
        XCTAssertNil(board.buses[0].latitude)
        XCTAssertNil(board.buses[1].arrival)
        XCTAssertEqual(board.coming(at: now).map(\.id), ["1-1"])
    }

    func testAddresses() {
        XCTAssertEqual(EGO.line("240", at: "20458").absoluteString, "https://egocptsrvand.ego.gov.tr/mblSrv14/service.asp?FNC=Otobus&DURAK=20458&HAT=240&LAN=tr&VER=3.1.0")
        XCTAssertTrue(EGO.search(stops: "Çeşme & 1").absoluteString.hasSuffix("QUERY=%C3%87e%C5%9Fme%20%26%201"))
        XCTAssertTrue(EGO.nearby(latitude: 39.92081234, longitude: 32.8541, meters: 300).absoluteString.contains("LAT=39.92081&LNG=32.85410&MSF=300"))
    }

    func testStopsLinesAndTimetable() throws {
        let near = #"{"table":[{"kod":"M1","ad":"KIZILAY İSTASYONU"},{"kod":"12224","ad":"KIZILAY","konum":"Meşrutiyet Mh.","lat":"39.920724","lng":"32.855284","msf":"102","hatlar":"220-7, 297-7, 300"}],"status":"TRUE"}"#
        let stops = try EGO.stops(Data(near.utf8))
        XCTAssertEqual(stops.map(\.code), ["12224"])
        XCTAssertEqual(stops[0].name, "Kızılay")
        XCTAssertEqual(stops[0].lines, ["220-7", "297-7", "300"])
        XCTAssertEqual(stops[0].meters, 102)
        XCTAssertEqual(try EGO.route(Data(#"{"table":[{"kod":"240"}],"table_durak":[{"sira":"1","kod":"21873","ad":"BATIKENT METRO","lat":"39.968453","lng":"32.728377"}]}"#.utf8)).map(\.name), ["Batıkent Metro"])
        XCTAssertEqual(try EGO.lines(Data(#"{"table":[{"kod":"240","ad":"BATIKENT METRO-ÇEŞME"}]}"#.utf8)), [BusLine(code: "240", name: "Batıkent Metro-Çeşme")])
        let times = try EGO.timetable(Data(#"{"table":[{"saat":"00","dakika":"10"},{"saat":"23","dakika":"04"},{"saat":"bozuk","dakika":"1"},{"saat":"06","dakika":"54"}]}"#.utf8), now: now)
        XCTAssertEqual(times.map { Int($0.timeIntervalSince(now)) }, [-58_110, 90, 4_050], "00:10 gece yarısından sonradır")
    }

    func testFreshness() {
        XCTAssertEqual(Freshness(fetchedAt: now, now: now.addingTimeInterval(40)), .live)
        XCTAssertEqual(Freshness(fetchedAt: now, now: now.addingTimeInterval(100)), .aging)
        XCTAssertEqual(Freshness(fetchedAt: now, now: now.addingTimeInterval(200)), .old)
    }

    private func board(_ minutes: [Double], at time: Date, ids: [String] = ["a", "b", "c"]) -> BusBoard {
        BusBoard(buses: zip(minutes, ids).map { Bus(line: "240", id: $1, arrival: time.addingTimeInterval($0 * 60), stopsAway: 2) }, departures: [], fetchedAt: time)
    }

    func testEachStepIsToldOncePerBus() {
        var alerts = BusAlerts(), told: [String] = []
        // 16 dakikadan geliyor; tahmin her sorguda biraz oynuyor.
        for (second, minutes) in [(0, 16.0), (60, 14.8), (90, 15.3), (120, 14.2), (300, 9.9), (330, 10.4), (600, 5.0), (660, 4.1), (720, 2.9), (780, 1.9)] {
            let time = now.addingTimeInterval(Double(second))
            told += alerts.due(watch, board([minutes, minutes + 13], at: time), now: time).map { "\($0.bus.id)\($0.minutes)" }
        }
        XCTAssertEqual(Set(told), ["a15", "a10", "a5", "a3", "b15"])
        XCTAssertEqual(told.count, 5)
    }

    func testLateStartTellsOnlyTheClosestStep() {
        var alerts = BusAlerts()
        let first = alerts.due(watch, board([4, 17], at: now), now: now)
        XCTAssertEqual(first.map(\.minutes), [5])
        XCTAssertEqual(first.first?.next, now.addingTimeInterval(17 * 60))
        XCTAssertEqual(alerts.due(watch, board([4, 17], at: now), now: now), [])
        XCTAssertEqual(alerts.due(watch, board([2, 14], at: now), now: now.addingTimeInterval(200)), [], "eski cevapla haber verilmez")
    }

    func testSameBusOnItsNextRound() {
        var alerts = BusAlerts()
        let first = alerts.due(watch, board([3], at: now), now: now), later = now.addingTimeInterval(70 * 60)
        let second = alerts.due(watch, board([3], at: later), now: later)
        XCTAssertEqual(first.count + second.count, 2)
        XCTAssertNotEqual(first[0].id, second[0].id)
    }

    func testAlertsPlannedForTheSleepingPhone() throws {
        var alerts = BusAlerts()
        let now = now, plan = board([12, 40], at: now)
        XCTAssertEqual(alerts.due(watch, plan, now: now).map(\.minutes), [15])
        let ahead = alerts.ahead(watch, plan, now: now)
        XCTAssertEqual(ahead.map { "\($0.bus.id)\($0.minutes)" }, ["a10", "a5", "a3", "b15", "b10", "b5", "b3"])
        XCTAssertEqual(ahead[0].date, now.addingTimeInterval(120))
        // Kalıcı kayıttan sonra da yinelenmez.
        let kept = try JSONDecoder().decode(BusAlerts.self, from: JSONEncoder().encode(alerts))
        XCTAssertEqual(kept.ahead(watch, plan, now: now).map(\.id), ahead.map(\.id))
    }

    func testPace() {
        XCTAssertEqual([3.0, 12, 30].map { BusPace.wait(nearest: now.addingTimeInterval($0 * 60), now: now, failures: 0) }, [20, 30, 60])
        XCTAssertEqual(BusPace.wait(nearest: nil, now: now, failures: 0), 90)
        XCTAssertEqual([1, 2, 3, 9].map { BusPace.wait(nearest: nil, now: now, failures: $0) }, [20, 40, 80, 300])
    }
}
