# 02 — Ticker, otomatik başlatma ve uygulama yaşam döngüsü

Hedef cihaz: Samsung UE46F8000 (2013, F serisi, Orsay), firmware `T-FXPDEUC-1136.0`, Türkiye.
Araştırma tarihi: 26 Aralık 2026. **Bu belgedeki hiçbir şey henüz bizim televizyonumuzda denenmedi.**

## Etiketler

| Etiket | Anlamı |
|---|---|
| Dokümantasyonda mevcut | Samsung'un kendi belgesinde yazıyor |
| Kaynak kodunda mevcut | Yayımlanmış bir kodda görüldü |
| Yerel ortamda doğrulandı | Bilgisayarda çalıştırılarak görüldü |
| Gerçek televizyonda doğrulandı | Kendi televizyonumuzda görüldü (**şu an hiçbir madde bu durumda değil**) |
| Desteklenmiyor | Resmî belge desteklenmediğini söylüyor |
| Henüz doğrulanamadı | Kanıt yok, eksik ya da çelişkili |

Forum, gist ve başka projelerin raporları ayrıca **(üçüncü taraf)** diye işaretlendi.

## Kısa sonuç

1. **Ticker, Türkiye'deki bir F8000 için resmî olarak kapalı bir yol.** Samsung belgesi 2011–2014 modelleri için "The Ticker apps are allowed only for US and Korean market" diyor. Menünün gri olması bununla uyumlu; ama grinin kesin nedeni henüz doğrulanamadı.
2. Yine de Avrupa'da çalıştığını söyleyen en az bir rapor var (E serisi, root'suz, SDK uygulaması). Bu yüzden **tek bir ucuz deneme** yapmaya değer. Ürün mimarisi buna dayanmamalı.
3. **Root olmadan, açılışta kendi uygulamamızı başlatan belgelenmiş bir yol bulunamadı.** F serisindeki "On TV → Auto Start" yalnızca Samsung'un kendi On TV ekranını açıyor.
4. En gerçekçi alternatif: iPhone'dan TCP 55000 ile tuş göndermek (`KEY_*`). Aynı protokol için F8000 modeline yazılmış kod var. TV kapalıyken çalıştığına dair kanıt yok.
5. Belgelerin F8000 için söylediği JavaScript düzeyi ES5'tir; kod buna göre yazılmalı.

## Ana kaynaklar

| Kısa ad | Kaynak |
|---|---|
| **[SDK]** | Samsung Legacy Platform belgeleri, hâlâ yayında: <https://developer.samsung.com/smarttv/legacy/overview.html>. PDF'ler `https://d3unf4s5rp9dfh.cloudfront.net/SmartTV_Legacy/…` altında |
| **[EM]** | Samsung 2013 Avrupa e-Manual, UE55F9000: <https://www.appliancesdirect.co.uk/PDFs/UE55F9000STXXU_UserManual1.PDF> (F8000 değil, aynı yılın üst modeli) |
| **[JS]** | Samsung `widget.js`, `Plugin.js`, `sf.js` kopyaları: <https://github.com/ahiipsa/smarttv-player/tree/3b6f3d5cbdea2452018d64217d2b15197dca3d80/demo/js/samsung> (üçüncü taraf deposunda; bizim firmware'deki sürümle aynı olduğu doğrulanmadı) |
| **[CORDOVA]** | <https://github.com/Samsung/cordova-sectv-orsay> (`a893ea3`) ve <https://github.com/Samsung/cordova-plugin-toast> (`89236a6`) |

SDK dosyaları telif altındadır; depoya eklenmedi, yalnızca kısa alıntı yapıldı.

---

## 1. Ticker uygulamaları

### 1.1 Tanım

| Bulgu | Durum | Kaynak |
|---|---|---|
| Üç görünüm türü var: tam ekran, single-wide, ticker. Ticker: "The application remains on the TV screen while you do other things with your TV." | Dokümantasyonda mevcut | [SDK] `getting-started/Smart+TV+Applications.pdf` |
| SDK 4.5 (2013) tanımı: "ticker applications display scrolling text at the bottom of the screen" | Dokümantasyonda mevcut | [SDK] `Samsung+SmartTV+SDK+4.5+Overview.pdf` |
| **"The Ticker apps are allowed only for US and Korean market."** Belge 2011–2014 modellerini kapsıyor | Dokümantasyonda mevcut | [SDK] `Key+Registration+Flow+of+a+Ticker+Application.pdf` |
| **"Applications launched in Europe must be full-screen applications."** | Dokümantasyonda mevcut | [SDK] `Smart+TV+Applications.pdf` |
| Tizen döneminde (2015+) ticker kaldırıldı | Desteklenmiyor | <https://developer.samsung.com/smarttv/develop/faq/other-features.html> (Q16) |

### 1.2 Ticker tanım gereği küçük mü, tam ekran olabilir mi?

- Belgede ticker ayrı bir türdür ve `<fullwidget>` ile `<ticker>` iki ayrı etikettir. "Ticker yalnızca şu boyutta olur" diyen bir cümle **bulunamadı**. — Henüz doğrulanamadı
- PreTest belgesi ticker'ın büyüyebildiğini varsayıyor: "When Ticker app becomes full browsing, the source should be changed to Media and when it returns back to ticker mode, the source should be changed to TV." — Dokümantasyonda mevcut ([SDK] `PreTest+Tool.pdf`)
- `setOnFullScreen()` için: "In case of `<fullwidget>y</fullwidget>`, it is not necessary to call this function." — Dokümantasyonda mevcut. [JS] içindeki gövdesi kaynağı `SetMediaSource()` ile medyaya alıyor; pencere boyutunu değiştirmiyor. Yani **canlı yayını keser**. — Kaynak kodunda mevcut
- SamyGO OnlineTV `<ticker>y</ticker>`, `<fullwidget>n</fullwidget>`, 960×540 (tüm SDK tuvali) kullanıyor. — Kaynak kodunda mevcut (üçüncü taraf, **root'lu** TV): <https://github.com/TheMorc/SamyGO_OnlineTV/blob/a07a9b74371aa230ff5cf2cba40deb2f8337e598/config.xml>

### 1.3 `config.xml` alanları

Kaynak: [SDK] `getting-started/Coding+Your+JavaScript+Application.pdf`, aksi yazılmadıkça **Dokümantasyonda mevcut**.

| Alan | Belgelenen anlam |
|---|---|
| `<fullwidget>` | Tam ekran mı single-wide mı. "Display type affects the audio policy" |
| `<srcctl>` | `y`: kaynak, TV kanalından dahili medya oynatıcısına otomatik geçer, uygulama bitince geri döner |
| `<audiomute>` | `y`: girişte yayın sesi kapanır. Ekranın bir kısmını kaplıyorsa `n` |
| `<videomute>` | `y`: girişte TV yayını gösterilmez |
| `<dcont>` | Dinamik kontrastı **kapatma** anahtarı: `y` kapatır, `n` açık bırakır. Kısmi ekranda `n` önerilir |
| `<movie>` | `y`: HDMI cihazı durdurulur ya da kare hızı sabitlenir |
| `<childlock>` | Uygulama kilidi özelliği |
| `<autoUpdate>` | "Decides whether to synchronize with the hub site". Gerekmiyorsa `n` |
| `<cpname>` | Uygulama sağlayıcısı |
| `<ver>` / `<mgrver>` | Uygulama sürümü / gereken Application Manager sürümü |
| `<network>` | `y` ve ağ testi başarısızsa giriş engellenebilir. **Yazılmazsa varsayılan `y`** |
| `<hubsite>` | Varsayılan `n` |
| `<width>` `<height>` | Uygulamanın kaplayacağı alan |
| `<channelType>`, `<channelRoot>`, `<channelName>`, `<channelDisplay>` | Kanala bağlı servisler (bkz. 2.1) |
| `<type>user</type>` | Kullanıcı uygulaması işareti ([SDK] `Testing+Your+Application+on+a+TV+for+2013.pdf`) |
| `<multiapp>` | Belge 2013 modellerini **desteklemiyor** olarak listeliyor ([SDK] `Development+Guidance+for+Multi-Application.pdf`) |
| `<deleteJS>` | Uygulama silinirken çalışacak temizlik betiği ([SDK] `Can+I+access+a+local+file+from+JavaScript+code.pdf`) |
| `<ticker>` | **Etiket tablosunda yok.** Örnek dosyada var ama anlamı yazılmamış. Üçüncü taraf açıklama: `y` ticker listesine sokar |
| `<mouse>` | Belgede **bulunamadı**; yalnızca üçüncü taraf `config.xml` dosyalarında görüldü |

EkaTV için iki önemli sonuç:

- **`<network>n</network>` açıkça yazılmalı.** Yoksa internet olmadan açılış engellenebilir.
- Canlı yayını gösteren uygulamalar için belge `<srcctl>n</srcctl>` öneriyor, ama ekliyor: "Such functionalities are currently available in US and Korea only." ([SDK] `What+might+be+the+cause+of+a+black+screen.pdf`). **Bu, uydu yayınını uygulama içinde gösterme hedefi için doğrudan bir risktir** ve cihazda en önce denenmelidir.

### 1.4 `widget.info`

960×540 dışındaki çözünürlükler için gereken ek dosyadır; adı tam olarak `widget.info` olmalı. 2013 için listelenen çözünürlükler 960×540 ve 1280×720. — Dokümantasyonda mevcut ([SDK] `policy/Application+screen+resolutions.pdf`)

```
Use Alpha Blending? = Yes
Screen Resolution = 960x540
```

Oynatıcı koordinatları her zaman 960×540 tabanlıdır (1280×720 için 0,75 ile çarpılır). Bazı üçüncü taraf uygulamalar 1920×1080 yazıyor; 2013 için resmî listede yok.

### 1.5 Ticker hangi API'lere erişebilir, tam uygulama başlatabilir mi?

- Ticker'a özel bir API kısıt listesi **bulunamadı**. Belgelenen farklar: gizlenince kayıtlı tuşların hepsi otomatik silinir ve `show` olayında yeniden kaydedilmelidir; ticker için `SetBannerState(2)` örnek gösterilir. — Dokümantasyonda mevcut
- Uygulamadan uygulama başlatma: Samsung'un Cordova eklentisi şunu kullanıyor. — Kaynak kodunda mevcut ([CORDOVA] `src/sectv-orsay/applicationProxy.js`)

```js
var data = window.curWidget.id + '?' + encodeURIComponent(paramAppId) + '?' + '&toast_data=' + /* … */;
var widgetEvent = new WidgetEvent('02', data);   // RUN_SEARCH_WIDGET
sendWidgetEvent('', widgetEvent, false);
```

- [JS] `widget.js` aynı işi `runSearchWidget(id, params)` ile yapıyor; ayrıca `HIDE_CURRENT_TICKER: "46"` ve `RUN_TV_CHANNEL: "39"` sabitlerini içeriyor. — Kaynak kodunda mevcut
- Bunun **ticker içinden** ve **`develop` ile kurulmuş bir uygulamayı hedefleyerek** çalıştığına dair kanıt bulunamadı. Hedef uygulamanın TV'deki kimliği de bilinmiyor; teşhis uygulaması `curWidget.id` değerini ekrana yazmalı. — Henüz doğrulanamadı

### 1.6 Auto Ticker F serisinde var mı, neden gri?

**Var.** 2013 Avrupa e-Manual: "Screen Menu > Smart Features > Apps Settings > Auto Ticker — Configure selected tickers to display automatically when the TV is turned on. … If a selected application has not been installed on your TV, you will need to install it first." — Dokümantasyonda mevcut ([EM])

Menünün gri olması için adaylar (**hiçbiri doğrulanmadı**):

| Aday neden | Dayanak |
|---|---|
| Bölge kısıtı | [SDK] yalnızca ABD ve Kore; Stack Overflow: "This feature is only available for selective regions" |
| Ticker destekli uygulama kurulu değil | [EM] listenin uygulamalardan oluştuğunu söylüyor; grileşmeden söz etmiyor |
| Smart Hub ya da ağ hazır değil | Yalnızca genel Samsung destek metinleri |

### 1.7 `develop` ile yüklenen uygulama ticker olabilir mi? Kanıtlar çelişkili

| Rapor (hepsi üçüncü taraf) | Yön |
|---|---|
| "ticker to y is not possible on EU TV for security reason"; yazan kişi `n` ile kurup root sonrası dosyayı düzenlemiş. <https://forum.samygo.tv/viewtopic.php?p=54749> | Olumsuz |
| UE40ES5500 (E serisi) sahibi: SDK ile kullanıcı uygulaması yaptı, "ticker" = "yes", "set the app as autostart … nothing scary to do". <https://forum.samygo.tv/viewtopic.php?p=33295> | Olumlu, root'suz |
| **F serisi**, root'lu: "auto ticker is not available in my MST TV.. serie F". <https://forum.samygo.tv/viewtopic.php?p=97426> | Olumsuz (bizim cihaz FXP, MST değil) |
| "y" yaz, Auto Ticker'ı aç; "only available for selective regions". <https://stackoverflow.com/a/29470616> | Bölgeye bağlı |
| Menü açılamıyorsa servis menüsünden otel modu. <https://stackoverflow.com/a/23383120> | Denenmemeli, aşağıya bakın |

F8000 + Avrupa + root'suz olumlu bir rapor **bulunamadı**. Servis menüsü ve otel modu ayarları televizyonu bozabilir ya da kilitleyebilir; EkaTV kullanıcıya bunu **önermemeli**.

### 1.8 Güvenli ticker test paketi

Aşağıdaki dosyalar belgedeki alanlardan derlendi. Henüz cihazda denenmedi.

`config.xml`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<widget>
  <ThumbIcon>icon/106x86.png</ThumbIcon>
  <BigThumbIcon>icon/115x95.png</BigThumbIcon>
  <ListIcon>icon/85x70.png</ListIcon>
  <BigListIcon>icon/95x78.png</BigListIcon>
  <category>information</category>
  <autoUpdate>n</autoUpdate>
  <cpname>EkaTV</cpname>
  <cpauthjs></cpauthjs>
  <login>n</login>
  <ver>0.100</ver>
  <mgrver></mgrver>
  <type>user</type>
  <fullwidget>n</fullwidget>
  <srcctl>n</srcctl>
  <ticker>y</ticker>
  <childlock>n</childlock>
  <audiomute>n</audiomute>
  <videomute>n</videomute>
  <dcont>n</dcont>
  <network>n</network>
  <hubsite>n</hubsite>
  <widgetname>EkaTV Ticker Test</widgetname>
  <description>Auto Ticker test</description>
  <width>960</width>
  <height>540</height>
  <author><name>EkaTV</name><email></email><link></link><organization></organization></author>
</widget>
```

`widget.info` 1.4'teki 960×540 biçimidir. Sayfa `body` arka planı `transparent` olmalı, yalnızca altta küçük bir şerit çizilmeli, medya ve kaynak API'lerine dokunulmamalı, ses tuşları kaydedilmemelidir. Paket ana uygulamadan ayrı ZIP olmalıdır; kurulum reddedilirse diğer uygulamalar etkilenmez.

Test sırası: (1) ZIP kuruluyor mu, (2) elle açılınca yayın arkada kalıyor mu, (3) Auto Ticker menüsü açıldı mı ve uygulama listede mi, (4) seçilip TV kapatılıp açılınca kendiliğinden geliyor mu.

---

## 2. Root'suz diğer otomatik başlatma yolları

### 2.1 Televizyonun kendi ayarları

| Yol | Bulgu | Durum |
|---|---|---|
| On TV → Auto Start | "You can configure On TV to automatically launch when the TV is turned on." Ülkeye bağlı. **Yalnızca On TV ekranı**; uygulama seçimi yok | Dokümantasyonda mevcut ([EM]) |
| Son uygulamadan devam / "Autorun Last App" | Samsung destek sayfası 2015 ve sonrası için anlatıyor: <https://www.samsung.com/au/support/tv-audio-video/use-autorun-start-screen-options-on-your-samsung-tv/>. 2013 e-Manual'da **bulunamadı** | Henüz doğrulanamadı |
| Kanala bağlı uygulamalar | Menü [EM]'de, etiketler [SDK]'da var. Yayıncı verisi gerekip gerekmediği ve `develop` uygulamasında çalışıp çalışmadığı bilinmiyor | Henüz doğrulanamadı |
| HDMI-CEC (Anynet+) | Kullanıcı uygulaması başlatan belgelenmiş bir CEC komutu bulunamadı | Henüz doğrulanamadı |
| ExLink / RS232 | Samsung'un RS232 belgesi (<https://image-us.samsung.com/SamsungUS/samsungbusiness/tv-ci-resources/Samsung-RS232-Control.pdf>; yalnızca arama özeti okundu) tüketici TV'lerinde 3,5 mm ExLink ya da USB dongle'dan söz ediyor. F8000'e özgü bilgi ya da uygulama başlatma komutu bulunamadı | Henüz doğrulanamadı |
| SamyGO `libRunWidget`, AutoStart | F8000 ile çalıştığı belirtiliyor ama **root gerektiriyor** (üçüncü taraf): <https://forum.samygo.tv/viewtopic.php?p=70780> | Kapsam dışı |

### 2.2 TCP 55000 — eski uzaktan kumanda protokolü (en iyi aday)

Kaynak kodunda mevcut (üçüncü taraf):

- <https://gist.github.com/Stanback/13697957b44a23ceb79aeaaa2685e7d0> — örnek kod `UN60F8000` için yazılmış, "circa 2012-2015 … port 55000".
- <https://github.com/Ape/samsungctl/blob/3d01be594f7d924afd77991257733c5dc7fe625a/samsungctl/remote_legacy.py>
- <https://pypi.org/project/samsungTVlegacy/> — "In my case a F series (2013) Samsung TV."

Hangi yıllar: 2010–2013 (C, D, E, F serisi). 2014 H ve 2015 J serisi, 8000 numaralı kapıda PIN ile şifreli eşleşme ister:
<https://github.com/xchwarze/samsung-tv-ws-api>, <https://github.com/home-assistant/core/tree/dev/homeassistant/components/samsungtv>.
UE40H6400, 55000 numaralı kapıyı reddediyor: <https://forum.samygo.tv/viewtopic.php?p=76822>. Yukarıdaki "2012-2015" sözü bununla çelişir.

Paket düzeni (`len` tek bayt, ardından `0x00`):

```
string(s)  = len(s) 0x00 s
b64s(s)    = string(base64(s))

el sıkışma = 0x00 string(appName) string( 0x64 0x00 b64s(ip) b64s(benzersizKimlik) b64s(kumandaAdı) )
tuş        = 0x00 string(appName) string( 0x00 0x00 0x00 b64s("KEY_…") )
```

`samsungctl` `appName` alanını boş gönderiyor (`00 00 00`); gist'te el sıkışmada uygulama adı, tuşta TV model adı var. Yanıtlar (`samsungctl`):

| Yük | Anlam |
|---|---|
| `64 00 01 00` | İzin verildi |
| `64 00 00 00` | Reddedildi |
| `0A …` | TV ekranında onay bekleniyor |
| `65 …` | Onay iptal edildi / zaman aşımı |
| `00 00 00 00` | Tuş kabul edildi |

İlk bağlantıda televizyonda onay penceresi çıkar. Tuşlar arasında `samsungctl` 0,2 sn bekliyor.

F serisi sahibinin listelediği tuşlar: `KEY_POWEROFF`, yön tuşları, `KEY_CHUP/CHDOWN`, `KEY_ENTER`, `KEY_RETURN`, `KEY_CH_LIST`, `KEY_MENU`, `KEY_SOURCE`, `KEY_GUIDE`, `KEY_TOOLS`, `KEY_INFO`, renkli tuşlar, ses, `KEY_MUTE`, `KEY_0`–`KEY_9`, `KEY_TV`, `KEY_HDMI`.
**`KEY_CONTENTS` (Smart Hub) ve `KEY_EXIT` bu F listesinde yok.** `KEY_CONTENTS` genel `samsungctl` listesinde var. F8000'de kabul edilip edilmediği, dolayısıyla "iPhone → Smart Hub → EkaTV" makrosunun mümkün olup olmadığı **henüz doğrulanamadı**.

Sınırlar: bu yol açılışta kendiliğinden çalışmaz, iPhone tetiklemelidir; TV kapalıyken bağlantı ya da ağ üzerinden açma için F serisi kanıtı bulunamadı.

### 2.3 UPnP, port 7676 (`MainTVAgent2`)

- UE46F6500 (2013) üzerinde iPhone Smart View trafiğinden çıkarılmış istekler: `POST /smp_4_`, `SOAPACTION: "urn:samsung.com:service:MainTVAgent2:1#…"`; kanal listesi, kaynak listesi ve kaynak değiştirme. — Kaynak kodunda mevcut (üçüncü taraf): <https://github.com/casperboone/homey-samsung-smart-tv/blob/39b1db1913c464d51922490380e2d9dc737e9f7e/samsung.md>
- `RunBrowser(BrowserURL)`, bir **2014 UE55H6400** servis tanımında görülüyor. `RunApp` ve `RunWidget` yalnızca istemci kodunda geçiyor; aynı tanım dosyasında yok: <https://github.com/kdschlosser/samsungctl/tree/febcb5176089f422599768a337029f990bd48871>
- F8000'de `RunApp`/`RunWidget` olup olmadığı **henüz doğrulanamadı**. Yapılacak iş basit ve salt okunur: `http://<tv>:7676/smp_2_` ve oradaki SCPD adresini indirip eylem listesine bakmak.

### 2.4 DIAL ve Convergence (HTTP)

- Samsung belgesi 2012–2014 için SSDP keşfini anlatıyor: `ST: urn:samsung.com:service:MultiScreenService:1`; yanıtta örnek `Application-URL: http://192.168.1.52:80/ws/apps/`. — Dokümantasyonda mevcut ([SDK] `Device+Discovery,+Authentication,+and+Pairing.pdf`)
- `POST /ws/app/{appID}/connect` ve `/queue` **çalışan** uygulamayla konuşmak içindir: "the application must be running before connect can be called". **Uygulama başlatmaz.** — Dokümantasyonda mevcut ([SDK] `Creating+a+Convergence+Application.pdf`)
- DIAL servisi (`urn:dial-multiscreen-org:service:dial:1`) 2014 UE55H6400 dökümünde var. 2013 F8000 için port ve DIAL kanıtı bulunamadı. DIAL yalnızca kayıtlı adları başlatır; `develop` uygulamasının başlatılabildiğine dair kanıt yok. — Henüz doğrulanamadı
- Port numarasını koda gömmeyin; SSDP yanıtındaki `Application-URL` okunmalı. 8001'deki `/api/v2/` yolu sonraki modellere aittir.

---

## 3. Uygulama yaşam döngüsü

### 3.1 Açılış

Sıra: `<body onload>` → `sendReadyEvent()` → `window.onShow` → tuş kaydı. — Dokümantasyonda mevcut

- "The widget manager will not run the application until this function is called" (`sendReadyEvent`). Çağrılmazsa ekran yüklemede kalır.
- "Registration/unregistration of keys should be done after window.onshow event." Öncesinde yapılan kayıt yok sayılabilir.
- 2012 ve sonrası için ad tam olarak **`window.onShow`** olmalı; `onshow` yok sayılır.
- `window.onShow` bir **fonksiyon** olarak ve `sendReadyEvent()` öncesinde atanmalı. Jellyfin'deki `window.onShow = Main.initKeys();` satırı fonksiyonu hemen çağırır, olay işleyicisi kurmaz; örnek alınmamalı.
- Eklenti nesnelerine `display: none` verilmemeli; bellekte hiç yüklenmezler. `visibility: hidden` ya da 0 px kullanılmalı.

[JS] içindeki gerçek karşılıklar (Kaynak kodunda mevcut; [CORDOVA] `ready` ve `return` için aynısını doğruluyor):

| Çağrı | Gövdesi |
|---|---|
| `sendReadyEvent()` | `curWidget.setPreference("ready", "true")` |
| `sendReturnEvent()` | `curWidget.setPreference("return", "true")` |
| `sendExitEvent()` | `curWidget.setPreference("exit", "true")` |
| `blockNavigation(e)` | `e.preventDefault()` |

### 3.2 Return, Exit, Smart Hub

| Tuş | Varsayılan davranış | Durum |
|---|---|---|
| Return | Smart Hub'a döner | Dokümantasyonda mevcut |
| Exit | Canlı TV sinyaline döner | Dokümantasyonda mevcut |
| Smart Hub | "Smart Hub key should not be registered inside the app. It's default functionality should not be changed." | Dokümantasyonda mevcut (PreTest) |
| Kaydedilmemiş tuş | "the TV system closes the application and TV functions become available" (ör. ses tuşu) | Dokümantasyonda mevcut |

`blockNavigation(event)` hem Return hem Exit'i engelleyebilir. EkaTV kuralı: Return bir üst ekrana döner; ana ekranda `sendReturnEvent()`; **Exit asla engellenmez**. Böylece Samsung arayüzüne dönüş her zaman açık kalır.

Not: Kaydedilmemiş ses tuşunun uygulamayı kapatması kuralı ile 3.4'teki `SetBannerState` birlikte okunmalı.

### 3.3 onPause / onResume / onHide

Bu durumlar `<multiapp>` belgesinde anlatılıyor ve belge **2013 modellerini desteklemeyen** olarak listeliyor. 2013'te Exit, Return ya da Smart Hub sonrası uygulamanın bellekte kalacağı varsayılmamalı; durum her değişiklikte dosyaya yazılmalı. İşleyicileri tanımlamak zararsızdır. 2013'te hangilerinin tetiklendiği: Henüz doğrulanamadı. Yetenek sorgusu: TaskManager SEF `CheckSupportMultiTaskingApp`.

### 3.4 Ses OSD'si: `SetBannerState`

| Değer | Sabit | Anlam |
|---|---|---|
| 0 | `PL_NNAVI_STATE_BANNER_NONE` | OSD uygulamanın üstüne çizilmez |
| 1 | `PL_NNAVI_STATE_BANNER_VOL` | Ses OSD'si |
| 2 | `PL_NNAVI_STATE_BANNER_VOL_CH` | Ses ve kanal OSD'si ("ex: Ticker App") |

Durum: Dokümantasyonda mevcut ([SDK] `Plugin_Objects`, `NNAVI`). Aynı belgede bir **çelişki** var: açıklama ses tuşunun "should be registered" olması gerektiğini söylüyor, örnek kod ise `unregistKey` çağırıyor. Diğer iki Samsung belgesi ve Jellyfin/Orsay projeleri de `unregistKey` kullanıyor; EkaTV bunu izlemeli.

`Common.API.Plugin`, eklentileri sabit kimliklerle arar: `pluginObjectTVMW`, `pluginObjectNNavi`, `pluginObjectAppCommon`, `pluginObjectVideo`. Başka kimlikte çağrılar sessizce boşa gider (üçüncü taraf notu, [JS] ile uyumlu).

### 3.5 Yayına ne olur?

| An | `srcctl=y` | `srcctl=n` |
|---|---|---|
| Açılış | Kaynak TV'den medyaya geçer, yayın kesilir | Kaynak kendiliğinden değişmez |
| Kapanış | Kaynak otomatik geri döner | Kaynağı uygulama değiştirdiyse geri almak uygulamanın işi |

Dokümantasyonda mevcut. `srcctl=n`, `fullwidget=y`, `audiomute=n`, `videomute=n` ile canlı uydu yayınının saydam arayüz arkasında sürüp sürmediği **en kritik cihaz testidir**: resmî metin bunu ABD ve Kore ile sınırlıyor.

Oynatıcı `onunload` içinde durdurulmalı: "If you end an application without stopping the playing, fatal problems such as TV system pause might occur."

### 3.6 Ekran koruyucu ve boşta kapanma

İki ayrı mekanizma var:

| Çağrı | Etki | Durum |
|---|---|---|
| `pluginAPI.setOffIdleEvent()` | Tuşa basılmayınca uygulamanın kapanmasını engeller. "Default is set as Idle ON" | Dokümantasyonda mevcut |
| `pluginAPI.setOffScreenSaver()` | Ekran koruyucuyu kapatır. "Available after calling setOnScreenSaver" | Dokümantasyonda mevcut |
| `pluginAPI.setOnScreenSaver(sn)` | Açar; [JS]'e göre süre verilmezse TV'nin otomatik koruma süresini okur | Kaynak kodunda mevcut |

Bunlar `NNAVI.SendEventToDevice(3, sn)` (aç) ve `(4, 0)` (kapat) çağrılarına iner. — Kaynak kodunda mevcut

**Belge tuzağı:** "How to block the screensaver" sayfası oynatırken `sf.service.setScreenSaver(true, 100)`, dururken `(false)` yazıyor; [JS] `sf.js`'te `true` koruyucuyu **açıyor**. O örnek kopyalanmamalı. Canlı TV ya da video görünürken koruyucu kapatılmalı, sabit menülerde açılmalı (EkaTV önerisi).

### 3.7 Kodlanacak iskelet

```js
var widgetAPI, pluginAPI, tvKey;

function onLoad() {
  widgetAPI = new Common.API.Widget();
  pluginAPI = new Common.API.Plugin();
  tvKey = new Common.API.TVKeyValue();
  window.onShow = onShow;                      // sendReadyEvent'ten ÖNCE, fonksiyon olarak
  document.getElementById('anchor').focus();   // onkeydown bu öğede
  widgetAPI.sendReadyEvent();
}

function onShow() {
  pluginAPI.unregistKey(tvKey.KEY_VOL_UP);
  pluginAPI.unregistKey(tvKey.KEY_VOL_DOWN);
  pluginAPI.unregistKey(tvKey.KEY_MUTE);
  pluginAPI.SetBannerState(1);
  pluginAPI.setOffIdleEvent();
}

function onKeyDown(event) {
  if (event.keyCode === tvKey.KEY_RETURN) {
    widgetAPI.blockNavigation(event);
    if (!goBack()) { widgetAPI.sendReturnEvent(); }
  }
  // KEY_EXIT işlenmez: TV canlı yayına kendisi döner
}

function onUnload() { /* oynatıcıyı durdur, dosyayı kapat */ }
```

---

## 4. Kalıcı depolama

### 4.1 `FileSystem` (önerilen)

Dokümantasyonda mevcut ([SDK] File API, 2010–2014):

- `new FileSystem()`; yalnızca metin.
- `isValidCommonPath(yol)`: `0` hata, `1` geçerli, `2` geçersiz. **Örnek kodlar çelişkili**: biri `!bValid`, diğeri `== 0` kontrol ediyor; ikisi de `2` durumunu kaçırır. Güvenli yol: `=== 1` değilse `createCommonDir` çağır, sonra `openCommonFile` sonucunu denetle.
- `openCommonFile(yol, kip)`: `r`, `w`, `a`, `r+`, `w+`, `a+`. `w` dosyayı boşaltır.
- `readAll/readLine/writeAll/writeLine`; `closeCommonFile` çağrılmazsa çıktı **kaydedilmez**.
- `openFile('$WIDGET/…', 'r')`: paket içi dosya, salt okunur.
- Uygulama silinince: "they are not deleted automatically when the application is removed."

```js
var fs = new FileSystem();
if (fs.isValidCommonPath(curWidget.id) !== 1) { fs.createCommonDir(curWidget.id); }
var f = fs.openCommonFile(curWidget.id + '/settings.json', 'w');
if (f) { f.writeAll(JSON.stringify(data)); fs.closeCommonFile(f); }
```

Yeniden kurulumdan sonra aynı klasörün bulunması `curWidget.id` değerinin değişmemesine bağlıdır. `develop` eşitlemesinde kimliğin sabit kaldığı **henüz doğrulanamadı**. Kullanıcı eşitleme sırasında bütün uygulamaların silinip kurulduğu durum da ayrıca denenmeli.

### 4.2 `localStorage`, çerezler

- Local Storage ve Session Storage: "Yes" ([SDK] `HTML+5+Specification.pdf`). — Dokümantasyonda mevcut
- 2013–2014'ü hedefleyen uygulamalar `localStorage` kullanıyor. — Kaynak kodunda mevcut (üçüncü taraf)
- Yeniden kurulumdan, TV kapanmasından ya da firmware güncellemesinden sonra kalıcılık; çerezlerin kalıcılığı: **bulunamadı**, henüz doğrulanamadı.
- Öneri: asıl kayıt `FileSystem`, `localStorage` yalnızca `try/catch` içinde yedek.

---

## 5. Tarayıcı motoru, TLS, video

### 5.1 Motor ve kullanıcı aracısı

Samsung'un tablosu, SDK 4.5 (2013) — Dokümantasyonda mevcut: <https://developer.samsung.com/smarttv/develop/guides/fundamentals/retrieving-platform-information.html>

```
Mozilla/5.0 (SmartHub; SMART-TV; U; Linux/SmartTV+2013; Maple2012) AppleWebKit/535.20+ (KHTML, like Gecko) SmartTV Safari/535.20+
```

2013 dizesinde "Maple2012" geçmesi yanlış değil; yıl `SmartTV+2013` kısmından okunmalı. Bizim firmware'in gerçek dizesi: henüz doğrulanamadı (teşhis ekranına yazılacak).

2013 JavaScript motoru **V8**; HTML5, DOM3, CSS3. — Dokümantasyonda mevcut ([SDK] `General+Specifications.pdf`)

### 5.2 Eksik özellikler

| Özellik | Bulgu | Durum |
|---|---|---|
| ES6 | "The 2013-2014 Orsay sets run old WebKit builds with no ES6" (nkatchik/smarttv-twitch, F serisi hedefliyor) | Üçüncü taraf |
| Sürükle-bırak, undo manager, `<time>` | "No" | Dokümantasyonda mevcut |
| CSS 3B `scaleZ`, satır içi öğede 2B dönüşüm | "No" | Dokümantasyonda mevcut |
| Flexbox, `calc`, `Promise`, `classList`, XHR `timeout` | 2014 H serisi notunda yok ya da güvenilmez: <https://github.com/joaopssouza/playchannel-samsung-orsay/blob/0a52419fd7e1d9a4788ed914adb623d3e7a843b6/docs/ORSAY-NOTES.md> | F8000 için henüz doğrulanamadı |

Kural: ES5 yaz, mutlak konumlandırma kullan, her özelliği çalışma anında sına. `.js` dosyalarında Türkçe harfleri `\uXXXX` olarak yazmak aynı H serisi notunun önerisidir; dosyaların Latin-1 okunma riskini ortadan kaldırır.

### 5.3 TLS

- HTTPS 2013 için "Yes"; **sürüm belirtilmemiş**. — Dokümantasyonda mevcut
- "older Samsung Smart-TVs (E/F/H - Series) which only support TLS up to 1.1": <https://github.com/kadrim/proxy4plex> — üçüncü taraf
- Bir 2014 H notu TLS 1.0–1.2 ama ECDSA sertifikası yok diyor (5.2'deki kaynak). Bu, proxy4plex ile **çelişiyor**.
- Samsung'un "1.0, 1.1, 1.2" açıklaması Tizen içindir, Orsay'a uygulanmamalı.

Media Station X'teki "Status 0" bu tabloyla uyumlu ama nedeni kanıtlanmadı. Teşhis uygulaması ayrı ayrı denemeli: HTTP, TLS 1.0/1.1/1.2 yalnız, RSA ve ECDSA sertifikası. Temel işlevler HTTPS'e bağlı olmamalı.

### 5.4 Video ve HLS

- HLS 2013'te destekleniyor: MPEG2-TS, AES-128 (canlıda HLS v3). Yalnız ses HLS yok. — Dokümantasyonda mevcut
- Samsung oynatıcısında ek zorunlu: `http://…/master.m3u8|COMPONENT=HLS`. — Dokümantasyonda mevcut ([SDK] `URL+Parameters+for+HTTP+Adaptive+Streaming+Content.pdf`). Bu parametre sunucuya gönderilmez, yalnızca HAS modülü okur.
- `<video>`: H.264 "Yes", Ogg Theora "No". `<video>` ile HLS için açık bir belge **bulunamadı**; HLS'te INFOLINK/AVPlay oynatıcısı kullanılmalı.

---

## 6. Televizyonda doğrulanacaklar (öncelik sırasıyla)

1. `srcctl=n` ile tam ekran saydam uygulamada uydu yayını arkada sürüyor mu?
2. `navigator.userAgent`, firmware, `curWidget.id` (yeniden kurulumdan önce ve sonra).
3. `onShow/onPause/onResume/onHide/onunload` hangisi, hangi tuşta geliyor?
4. Ticker test ZIP'i kuruluyor mu, Auto Ticker menüsü açılıyor mu?
5. iPhone'dan 55000: onay penceresi, `KEY_MENU`, ardından `KEY_CONTENTS`.
6. `http://<tv>:7676/smp_2_` ve SCPD içinde `RunApp`/`RunWidget`/`RunBrowser` var mı?
7. `FileSystem` ve `localStorage` yeniden kurulumdan sonra duruyor mu?
8. TLS sürüm/sertifika matrisi.

## 7. Bulunamayanlar

- F8000 + Avrupa/Türkiye + root'suz çalışan ticker raporu.
- Auto Ticker menüsünün hangi koşulda gri olduğunu söyleyen Samsung metni.
- `<ticker>` ve `<mouse>` etiketlerinin resmî açıklaması.
- 2013 için uygulamayı açılışta başlatan, belgelenmiş, root'suz bir yol.
- F8000'in açık port listesi, DIAL adresi ve `MainTVAgent2` eylem listesi.
- 2013 Orsay için resmî TLS sürümü ve kök sertifika listesi.
- Türkçe menüdeki "Otomatik Altyazı" ifadesinin Auto Ticker olduğunu söyleyen Samsung sayfası (menü konumu [EM] ile uyuşuyor; "ticker" sözcüğünün çevirisi olduğu varsayımdır).
