import XCTest

/// App Store görsellerinin ham ekranlarını Türkçe ve İngilizce çeker. Kanal adları örnektir, marka görünmez.
/// Televizyona hiç tuş göndermez: giden tuşları RemoteUITests sınar, beklenen_tuslar.txt yalnız onundur.
final class MagazaUITests: XCTestCase {
    /// Uygulamanın o dildeki yazıları ve örnek kanallar; Localizable.xcstrings ile aynı olmalı.
    private struct Language {
        let code: String, region: String
        /// Ham ekran adının başına gelir.
        let prefix: String
        let allow: String, connected: String, unreachable: String, channels: String, addChannel: String, save: String, back: String
        let arrows: String, digits: String, goHint: String
        let play: String, playReady: String, mirrorReady: String, previous: String
        let practice: String, tried: String, volumeUp: String, screen: String
        /// İlk üçü kumandada kısayol olur; dokuzuncusu deneme listesine eklenir.
        let shortcuts: [String], ninth: String

        static let turkish = Language(
            code: "tr", region: "tr_TR", prefix: "",
            allow: "Televizyonda izin ver", connected: "Bağlı", unreachable: "Ulaşılamıyor", channels: "Kanallar", addChannel: "Kanal ekle", save: "Kaydet", back: "Kumandaya dön",
            arrows: "Oklar", digits: "Rakamlar ve diğer tuşlar", goHint: "Git deyince televizyona gider",
            play: "Televizyonda oynat", playReady: "Telefonundan bir şey seç", mirrorReady: "Ekranını televizyonda gör", previous: "Geri",
            practice: "Televizyonsuz dene", tried: "denendi", volumeUp: "Ses +", screen: "Kanal 5, Sinema, ses 13",
            shortcuts: ["Haber", "Spor", "Belgesel"], ninth: "Gezi")

        static let english = Language(
            code: "en", region: "en_US", prefix: "en-",
            allow: "Allow access on the TV", connected: "Connected", unreachable: "Can’t connect", channels: "Channels", addChannel: "Add channel", save: "Save", back: "Back to remote",
            arrows: "Arrows", digits: "Numbers and other buttons", goHint: "Tap Go to send it to the TV",
            play: "Play on TV", playReady: "Pick something from your phone", mirrorReady: "See your screen on the TV", previous: "Back",
            practice: "Try without a TV", tried: "sent to the virtual TV", volumeUp: "Volume up", screen: "Channel 5, Movies, volume 13",
            shortcuts: ["News", "Sports", "Science"], ninth: "Travel")
    }

    private let app = XCUIApplication()

    override func setUp() { continueAfterFailure = false }

    private func launch(_ language: Language, port: String) {
        app.launchArguments = ["-AppleLanguages", "(\(language.code))", "-AppleLocale", language.region]
        app.launchEnvironment = ["EKATV_TEST_HOST": "127.0.0.1", "EKATV_TEST_PORT": port]
        app.launch()
    }

    private func shot(_ name: String) {
        let picture = XCTAttachment(screenshot: app.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func wait(_ element: XCUIElement, contains text: String, timeout: TimeInterval = 15, line: UInt = #line) {
        let match = NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)
        let done = XCTNSPredicateExpectation(predicate: match, object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [done], timeout: timeout), .completed, "\(text): \(element.label) / \(element.value ?? "")", line: line)
    }

    private func addChannel(_ number: Int, _ name: String, _ language: Language) {
        app.buttons[language.addChannel].tap()
        app.textFields["kanal-no"].tap()
        app.textFields["kanal-no"].typeText("\(number)")
        app.textFields["kanal-ad"].tap()
        app.textFields["kanal-ad"].typeText(name)
        app.buttons[language.save].tap()
    }

    func testConnectedScreensTurkish() { takeConnectedScreens(.turkish) }
    func testConnectedScreensEnglish() { takeConnectedScreens(.english) }
    func testPracticeScreensTurkish() { takePracticeScreens(.turkish) }
    func testPracticeScreensEnglish() { takePracticeScreens(.english) }

    /// Bağlı ekranlar. Kanal ekleme, görünüm değiştirme ve rakam yazma telefonda kalır.
    private func takeConnectedScreens(_ language: Language) {
        launch(language, port: "55000")
        XCTAssertTrue(app.staticTexts[language.allow].waitForExistence(timeout: 30))
        sleep(1)
        shot(language.prefix + "m5-izin")

        XCTAssertTrue(app.descendants(matching: .any)["yuzey"].firstMatch.waitForExistence(timeout: 30))
        wait(app.descendants(matching: .any)["durum"].firstMatch, contains: language.connected)
        app.buttons[language.channels].tap()
        for (index, name) in language.shortcuts.enumerated() { addChannel(index + 1, name, language) }
        app.buttons[language.back].tap()
        XCTAssertTrue(app.buttons[language.shortcuts[2]].waitForExistence(timeout: 5))
        sleep(1)
        shot(language.prefix + "m1-yuzey")

        // Sahte oynatıcı 7676 numaralı kapıda; yansıtma başlatılmaz.
        app.buttons[language.play].tap()
        XCTAssertTrue(app.staticTexts[language.playReady].waitForExistence(timeout: 5))
        sleep(1)
        shot(language.prefix + "m7-oynat")
        app.buttons["yansit"].tap()
        XCTAssertTrue(app.staticTexts[language.mirrorReady].waitForExistence(timeout: 20))
        sleep(1)
        shot(language.prefix + "m8-yansit")
        app.buttons[language.previous].firstMatch.tap()
        XCTAssertTrue(app.staticTexts[language.playReady].waitForExistence(timeout: 5))
        app.buttons[language.back].tap()

        app.buttons[language.arrows].tap()
        XCTAssertTrue(app.buttons["sonuc"].waitForExistence(timeout: 5))
        sleep(1)
        shot(language.prefix + "m2-oklar")

        // Git'e basılmadığı için numara televizyona gitmez.
        app.buttons[language.digits].tap()
        app.buttons["2"].tap()
        app.buttons["4"].tap()
        XCTAssertTrue(app.staticTexts[language.goHint].waitForExistence(timeout: 5))
        sleep(1)
        shot(language.prefix + "m4-rakamlar")
    }

    /// Deneme modu. Kanal listesi de burada çekilir: sayfa aynıdır, seçilen satır hiçbir yere tuş gitmeden işaretlenir.
    private func takePracticeScreens(_ language: Language) {
        launch(language, port: "55999")
        let state = app.descendants(matching: .any)["durum"].firstMatch
        XCTAssertTrue(state.waitForExistence(timeout: 30))
        // Arama sürerken ekranda gösterge döner; dokunmak takılmasın diye bitmesi beklenir.
        wait(state, contains: language.unreachable, timeout: 60)
        state.tap()
        let start = app.buttons[language.practice]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        start.tap()
        let screen = app.descendants(matching: .any)["sanal-ekran"].firstMatch
        XCTAssertTrue(screen.waitForExistence(timeout: 10))

        // Örnek listede ilk sekiz kanal hazır gelir.
        app.buttons[language.channels].tap()
        addChannel(9, language.ninth, language)
        app.buttons["kanal-5"].tap()
        wait(app.buttons["kanal-5"], contains: language.tried)
        sleep(1)
        shot(language.prefix + "m3-kanallar")

        app.buttons[language.back].tap()
        app.buttons[language.volumeUp].tap()
        wait(screen, contains: language.screen)
        sleep(1)
        shot(language.prefix + "m6-deneme")
    }
}
