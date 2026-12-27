import XCTest

/// Uygulamayı scripts/sahte_tv.py ile uçtan uca dener. Bu, gerçek televizyon denemesi yerine geçmez.
final class RemoteUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() { continueAfterFailure = false }

    /// Benzetici İngilizcedir; uygulamanın dili burada seçilir.
    private func launch(port: String, locale: String = "tr_TR") {
        app.launchEnvironment = ["EKATV_TEST_HOST": "127.0.0.1", "EKATV_TEST_PORT": port]
        app.launchArguments = ["-AppleLanguages", "(\(locale.prefix(2)))", "-AppleLocale", locale]
        app.launch()
    }

    private func shot(_ name: String) {
        let picture = XCTAttachment(screenshot: app.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func wait(_ element: XCUIElement, contains text: String, line: UInt = #line) {
        let match = NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)
        let done = XCTNSPredicateExpectation(predicate: match, object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [done], timeout: 15), .completed, "\(text): \(element.label) / \(element.value ?? "")", line: line)
    }

    /// Ekrandaki bütün metinler; VoiceOver'ın okudukları da içindedir.
    private func texts(in element: XCUIElementSnapshot) -> [String] {
        [element.label, element.title, element.value as? String ?? "", element.placeholderValue ?? ""] + element.children.flatMap { texts(in: $0) }
    }

    /// Ekranın görüntüsünü alır; çevrilmemiş Türkçe metin kaldıysa durur.
    private func assertEnglish(_ name: String, line: UInt = #line) throws {
        sleep(1)
        shot(name)
        let turkish = "[çğışöüÇĞİŞÖÜ]|(?i:televizyon|kanal|deneme|rakam|yeniden)"
        let left = try texts(in: app.snapshot()).filter { $0.range(of: turkish, options: .regularExpression) != nil }
        XCTAssertEqual(left, [], name, line: line)
    }

    func testPairAndControl() {
        launch(port: "55000")
        XCTAssertTrue(app.staticTexts["Televizyonda izin ver"].waitForExistence(timeout: 30))
        shot("1-izin")

        let pad = app.descendants(matching: .any)["yuzey"].firstMatch
        XCTAssertTrue(pad.waitForExistence(timeout: 30))
        wait(app.descendants(matching: .any)["durum"].firstMatch, contains: "Bağlı")
        sleep(1)
        shot("2-kumanda")

        pad.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        wait(pad, contains: "Tamam gönderildi")
        let from = pad.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.6))
        from.press(forDuration: 0.05, thenDragTo: pad.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)))
        wait(pad, contains: "Sağ gönderildi")
        app.buttons["Ses +"].tap()
        wait(pad, contains: "Ses + gönderildi")
        shot("3-ses")

        // Sahte oynatıcı 7676 numaralı kapıda. Yayın penceresi benzeticide yoktur; akışı MirrorTests sınar.
        app.buttons["Televizyonda oynat"].tap()
        XCTAssertTrue(app.staticTexts["Telefonundan bir şey seç"].waitForExistence(timeout: 5))
        sleep(1)
        shot("21-oynat")
        app.buttons["yansit"].tap()
        XCTAssertTrue(app.staticTexts["Ekranını televizyonda gör"].waitForExistence(timeout: 20))
        sleep(1)
        shot("20-yansitma")
        app.buttons["Geri"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Telefonundan bir şey seç"].waitForExistence(timeout: 5))
        app.buttons["Kumandaya dön"].tap()

        app.buttons["Rakamlar ve diğer tuşlar"].tap()
        app.buttons["2"].tap()
        app.buttons["4"].tap()
        app.buttons["Git"].tap()
        wait(app.staticTexts["numara"], contains: "24 gönderildi")
        shot("4-rakamlar")
        app.buttons["Mavi"].tap()
        wait(app.staticTexts["numara"], contains: "Mavi gönderildi")
        app.buttons["Kumandaya dön"].tap()

        app.buttons["Kanallar"].tap()
        XCTAssertTrue(app.staticTexts["Henüz kanal yok"].waitForExistence(timeout: 5))
        shot("5-bos-liste")
        for (number, name) in [("1", "TRT 1"), ("7", "TV8"), ("31", "NTV"), ("40", "TRT Belgesel")] {
            app.buttons["Kanal ekle"].tap()
            app.textFields["kanal-no"].tap()
            app.textFields["kanal-no"].typeText(number)
            app.textFields["kanal-ad"].tap()
            app.textFields["kanal-ad"].typeText(name)
            if number == "1" { shot("6-kanal-ekle") }
            app.buttons["Kaydet"].tap()
        }
        app.buttons["kanal-31"].tap()
        wait(app.buttons["kanal-31"], contains: "gönderildi")
        shot("7-kanallar")
        app.buttons["Kumandaya dön"].tap()
        app.buttons["TV8"].tap()
        wait(pad, contains: "TV8 gönderildi")
        shot("8-kisayollar")

        app.buttons["Kanallar"].tap()
        app.buttons["Televizyondan al"].tap()
        let card = app.descendants(matching: .any)["alma"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 5))
        shot("12-liste-bekleniyor")
        wait(card, contains: "504 kanal geldi")
        XCTAssertTrue(app.staticTexts["Adsız kanal"].exists)
        XCTAssertTrue(app.staticTexts["45"].exists)
        shot("13-liste-geldi")
        app.buttons["Bildirimi kapat"].tap()
        let search = app.textFields["kanal-ara"]
        search.tap()
        search.typeText("Deneme 599\n")
        app.buttons["kanal-599"].tap()
        wait(app.buttons["kanal-599"], contains: "gönderildi")
        shot("14-listeden-acma")
        app.buttons["Kumandaya dön"].tap()

        app.buttons["Oklar"].tap()
        app.buttons["Aşağı"].tap()
        wait(app.buttons["sonuc"], contains: "Aşağı gönderildi")
        shot("9-oklar")

        app.buttons["Televizyonu kapat"].tap()
        XCTAssertTrue(app.buttons["Kapat"].waitForExistence(timeout: 5))
        shot("10-kapatma")
        app.buttons["Kapat"].tap()
        wait(app.buttons["sonuc"], contains: "Kapat gönderildi")
    }

    func testUnreachable() {
        launch(port: "55999")
        let state = app.descendants(matching: .any)["durum"].firstMatch
        XCTAssertTrue(state.waitForExistence(timeout: 30))
        // Bilinen adres yanıt vermeyince yerel ağ taranır.
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "Ulaşılamıyor"), object: state)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 60), .completed, state.label)
        app.buttons["Televizyonu kapat"].tap()
        app.buttons["Kapat"].tap()
        let pad = app.descendants(matching: .any)["yuzey"].firstMatch
        wait(pad, contains: "gönderilemedi")
        state.tap()
        XCTAssertTrue(app.staticTexts["Televizyona ulaşılamıyor"].waitForExistence(timeout: 5))
        sleep(1)
        shot("11-ulasilamiyor")
        XCTAssertTrue(app.descendants(matching: .any)["Gizlilik"].firstMatch.exists)
        XCTAssertTrue(app.descendants(matching: .any)["Destek"].firstMatch.exists)

        // Ad
        app.buttons["Adını değiştir"].tap()
        let field = app.alerts.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.typeText("Oturma odası")
        shot("15-ad")
        app.alerts.buttons["Kaydet"].tap()
        XCTAssertTrue(app.staticTexts["Oturma odası"].waitForExistence(timeout: 5))

        // Televizyonsuz deneme
        app.buttons["Televizyonsuz dene"].tap()
        let screen = app.descendants(matching: .any)["sanal-ekran"].firstMatch
        XCTAssertTrue(screen.waitForExistence(timeout: 5))
        wait(state, contains: "Deneme modu")
        app.buttons["Ses +"].tap()
        wait(screen, contains: "ses 13")
        wait(pad, contains: "denendi")
        app.buttons["Kanal +"].tap()
        wait(screen, contains: "Kanal 2, Spor")
        pad.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(1)
        shot("16-deneme")
        app.buttons["Kanallar"].tap()
        app.buttons["kanal-5"].tap()
        wait(app.buttons["kanal-5"], contains: "denendi")
        app.buttons["Televizyondan al"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["alma"].firstMatch.waitForExistence(timeout: 5))
        shot("17-deneme-kanallar")
        app.buttons["Kumandaya dön"].tap()
        wait(screen, contains: "Kanal 5, Sinema")
        app.buttons["Televizyonu kapat"].tap()
        app.buttons["Kapat"].tap()
        wait(screen, contains: "Kapalı")
        shot("18-deneme-kapali")
        state.tap()
        XCTAssertTrue(app.buttons["Yeniden aç"].waitForExistence(timeout: 5))
        shot("19-deneme-sayfasi")
        app.buttons["Yeniden aç"].tap()
        wait(screen, contains: "Kanal 1, Haber")
        state.tap()
        app.buttons["Televizyonumu bul"].tap()
        XCTAssertTrue(app.staticTexts["Televizyona ulaşılamıyor"].waitForExistence(timeout: 60))
        app.buttons["Kumandaya dön"].tap()
        XCTAssertFalse(screen.exists)
        // Örnek kanallar kullanıcının listesine karışmaz.
        app.buttons["Kanallar"].tap()
        XCTAssertTrue(app.staticTexts["Henüz kanal yok"].waitForExistence(timeout: 5))
    }

    /// İngilizce telefonda bütün sayfalar. Tuşlar sanal televizyona gider; sahte televizyona bağlanılmaz.
    func testEnglish() throws {
        launch(port: "55999", locale: "en_US")
        let state = app.descendants(matching: .any)["durum"].firstMatch
        XCTAssertTrue(state.waitForExistence(timeout: 30))
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "Can’t connect"), object: state)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 60), .completed, state.label)
        state.tap()
        XCTAssertTrue(app.staticTexts["Can’t reach the TV"].waitForExistence(timeout: 5))
        try assertEnglish("en-1-connection")
        app.buttons["Rename"].tap()
        XCTAssertTrue(app.alerts.textFields.firstMatch.waitForExistence(timeout: 5))
        try assertEnglish("en-2-rename")
        app.alerts.buttons["Cancel"].tap()

        app.buttons["Try without a TV"].tap()
        let screen = app.descendants(matching: .any)["sanal-ekran"].firstMatch
        XCTAssertTrue(screen.waitForExistence(timeout: 5))
        app.buttons["Channel up"].tap()
        wait(screen, contains: "Channel 2, Sports, volume 12")
        try assertEnglish("en-3-remote")
        app.buttons["Play on TV"].tap()
        XCTAssertTrue(app.staticTexts["No playback in demo mode"].waitForExistence(timeout: 5))
        try assertEnglish("en-10-play")
        app.buttons["Back to remote"].tap()
        app.buttons["Arrows"].tap()
        app.buttons["Down"].tap()
        wait(app.buttons["sonuc"], contains: "Down sent to the virtual TV")
        try assertEnglish("en-4-arrows")

        app.buttons["Numbers and other buttons"].tap()
        app.buttons["5"].tap()
        app.buttons["Go"].tap()
        wait(app.staticTexts["numara"], contains: "5 sent to the virtual TV")
        try assertEnglish("en-5-numbers")
        app.buttons["Back to remote"].tap()
        wait(screen, contains: "Channel 5, Movies")

        app.buttons["Channels"].tap()
        app.buttons["Get from TV"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["alma"].firstMatch.waitForExistence(timeout: 5))
        try assertEnglish("en-6-channels")
        app.buttons["Add channel"].tap()
        XCTAssertTrue(app.textFields["kanal-no"].waitForExistence(timeout: 5))
        try assertEnglish("en-7-add-channel")
        app.buttons["Cancel"].tap()
        app.buttons["Back to remote"].tap()

        app.buttons["Turn off the TV"].tap()
        XCTAssertTrue(app.buttons["Turn off"].waitForExistence(timeout: 5))
        try assertEnglish("en-8-turn-off")
        app.buttons["Turn off"].tap()
        wait(screen, contains: "Off")
        state.tap()
        XCTAssertTrue(app.buttons["Turn back on"].waitForExistence(timeout: 5))
        try assertEnglish("en-9-virtual-tv")
    }

    /// Dili Türkçe de İngilizce de olmayan telefonda uygulama İngilizce açılır.
    func testOtherLanguage() {
        launch(port: "55999", locale: "de_DE")
        let state = app.descendants(matching: .any)["durum"].firstMatch
        XCTAssertTrue(state.waitForExistence(timeout: 30))
        XCTAssertTrue(state.label.contains("TV"), state.label)
        for name in ["Turn off the TV", "Volume up", "Channels"] { XCTAssertTrue(app.buttons[name].exists, name) }
        shot("de-1-remote")
    }
}
