# 03 — Kumanda tuşları, paket biçimi, `widgetlist.xml` ve uygulama senkronizasyonu

Hedef: Samsung UE46F8000 (2013, F serisi, `T-FXPDEUC-1136.0`, Smart Hub 5.328). Araştırma tarihi: 26.12.2026.

## Etiketler ve sınırlar

| Etiket | Bu belgedeki anlamı |
|---|---|
| **Dokümantasyonda mevcut** | Samsung'un kendi Legacy belgesinde yazıyor |
| **Kaynak kodunda mevcut** | Açık bir projenin kodunda/paketinde görüldü; bizim televizyonda çalıştığını kanıtlamaz |
| **Yerel ortamda doğrulandı** | Dosya veya sunucu yanıtı bu ortamda incelendi/ölçüldü |
| **Gerçek televizyonda doğrulandı** | Yalnızca proje sahibinin kendi TV'sinde bildirdiği sonuç |
| **Üçüncü taraf raporu** | Başkasının kendi televizyonunda gördüğünü yazması; bizim doğrulamamız değil |
| **Desteklenmiyor** / **Henüz doğrulanamadı** | Açık ret var / kaynak bulunamadı ya da çelişkili |

EkaTV'nin hiçbir paketi henüz televizyonda denenmedi. **Gerçek televizyonda doğrulandı** diyebildiğimiz tek şey: bu TV'de `develop` hesabı açık; Emby ve Media Station X, iPhone üzerindeki `http://172.20.10.1:80` sunucusundan IP senkronizasyonuyla kuruldu.

Kaynak kısaltmaları (`[S1]` gibi) belgenin sonundadır. Samsung belgeleri özel mülkiyettir; burada yalnızca kısa alıntı ve sayı tablosu var, dosyaların kendisi repoya konmaz.

## Karar özeti

1. **Senkronizasyon yıkıcı kabul edilmeli:** listede olmayan, önceden `develop` ile kurulmuş uygulamalar (Emby, MSX) büyük olasılıkla silinir. F serisinden bir üçüncü taraf raporu ve SamyGO moderatörünün açık ifadesi var. Kurulum aracı kullanıcıyı uyarmalı; korunacak uygulamaların ZIP'leri **aynı** `widgetlist.xml` içinde sunulmalı.
2. Sunucu **80 numaralı portta** olmalı ve kökte `/widgetlist.xml` vermeli.
3. ZIP'in **kökünde** `config.xml`, `index.html`, `widget.info` bulunmalı; `config.xml` içinde `<type>user</type>` olmalı.
4. Çözünürlük: **1280×720**. Samsung'un 2013 için önerdiği değer bu; 1920×1080 tabloda yok ama sahada kullanılıyor.
5. Tuş kaydı `window.onShow` olayından sonra yapılmalı; ses tuşları **bırakılmalı** (`unregistKey`), yoksa Samsung ses göstergesi çalışmaz.
6. `keydown` tekrarı, `keyup` ve dokunmatik kumandanın fare davranışı belgelerde yok. Diagnostics uygulaması bunları ölçmeli.

---

## 1. Kumanda tuşları

### 1.1 Kod tablosu

"Resmî" sütunu: `sf.key` ve/veya SEF `AppCommon` sabitleri (`PL_APPCOMMON_KEY_*`) [S1][S2] — **Dokümantasyonda mevcut**. `TVKeyValue` sayfası üyelerin adını verir, sayısını vermez [S3]. "Emülatör dökümü": 2014'te SDK emülatöründeki `TVKeyValue.js`'ten alındığı yazan blog listesi [S4] — üçüncü taraf.

| `tvKey.` adı | Kod | Resmî | Emülatör dökümü |
|---|---:|:--:|:--:|
| `KEY_UP` / `KEY_DOWN` | 29460 / 29461 | ✔ | ✔ |
| `KEY_LEFT` / `KEY_RIGHT` | 4 / 5 | ✔ | ✔ |
| `KEY_ENTER` | 29443 | ✔ | ✔ |
| `KEY_RETURN` | 88 | ✔ | ✔ |
| `KEY_EXIT` | 45 | ✔ | ✔ |
| `KEY_TOOLS` | 75 | ✔ (`sf.key`) — bkz. çelişki | ✔ |
| `KEY_INFO` | 31 | ✔ | ✔ |
| `KEY_RED` / `GREEN` / `YELLOW` / `BLUE` | 108 / 20 / 21 / 22 | ✔ (mavi SEF'te `CYAN`) | ✔ |
| `KEY_1` … `KEY_9` | 101, 98, 6, 8, 9, 10, 12, 13, 14 | ✔ | ✔ |
| `KEY_0` | 17 | ✔ | ✔ |
| `KEY_VOL_UP` / `KEY_VOL_DOWN` | 7 / 11 | ✔ | ✔ |
| `KEY_MUTE` | 27 | ✔ | ✔ |
| `KEY_CH_UP` / `KEY_CH_DOWN` | 68 / 65 | ✔ | ✔ |
| `KEY_PRECH` | 259 | ✔ | ✔ |
| `KEY_CHLIST` | 84 | ✔ (`CH_LIST`) | ✔ |
| `KEY_FAVCH` | 256 | ✔ | ✔ |
| `KEY_GUIDE` | 651 | ✔ | ✔ |
| `KEY_MENU` | 262 | ✔ | ✔ |
| `KEY_SOURCE` | 222 | ✔ | ✔ |
| `KEY_INFOLINK` (Smart Hub / internet) | 147 | sayı ✔, SEF adı `RSS` | ✔ |
| `KEY_CONTENT` | 261 | ✔ (`CONTENTS`) | ✔ |
| `KEY_WLINK` | 115 | ✔ (`W_LINK`) | ✔ |
| `KEY_CC` | 118 | sayı ✔, SEF adı `APP_LIST` | ✔ |
| `KEY_PLAY` / `KEY_PAUSE` / `KEY_STOP` | 71 / 74 / 70 | ✔ | ✔ |
| `KEY_RW` / `KEY_FF` / `KEY_REC` | 69 / 72 / 192 | ✔ | ✔ |
| `KEY_WHEELUP` / `KEY_WHEELDOWN` | 29468 / 29469 | ✔ (`WHEEL_LEFT/RIGHT`) | ✔ |
| `KEY_TTX_MIX` | 650 | ✔ | ✔ |
| `KEY_SUBTITLE` | 652 | ✔ (`CAPTION`) | ✔ |
| `KEY_ASPECT` | 653 | ✔ | ✔ |
| `KEY_DOLBY_SRR` | 654 | ✔ (`SRS`) | ✔ |
| `KEY_MTS` | 655 | ✔ | ✔ |
| `KEY_EMODE` | 148 | – | ✔ |
| `KEY_DMA` | 260 | SEF'te `DMA`=1099 | ✔ |
| `KEY_POWER` / `KEY_TV` | 76 / 77 | ✔ | ✔ |
| `KEY_HOME` | 1118 | ✔ | ✔ |
| `KEY_3D` | 1219 | ✔ | ✔ |
| `KEY_PANEL_CH_UP` / `CH_DOWN` | **105 veya 104** / 106 | 105 / 106 | 104 / 106 |
| `KEY_PANEL_VOL_UP` / `VOL_DOWN` | 203 / 204 | ✔ | ✔ |
| `KEY_PANEL_ENTER` / `SOURCE` / `MENU` / `POWER` | 309 / 612 / 613 / 614 | ✔ | ✔ |
| `KEY_SEARCH` / `KEY_TV_SNS` / `KEY_DOTCOM` | 1252 / 1251 / 1253 | – | ✔ |
| `KEY_NETFLIX` / `KEY_EMANUAL` | 1052 / 63 | SEF'te 1052 = `DEVICE_CONNECT`, `EMANUAL` = 1063 | ✔ |
| `KEY_BT_NUMBER` / `KEY_BT_HOTKEY` | 247 / 248 | – | ✔ |
| `KEY_GESTURE_UP/DOWN/LEFT/RIGHT` | 40000002 … 40000005 | – | ✔ |
| `KEY_EMPTY` | 0 | – | ✔ |

Çelişkiler ve uyarılar:

- **TOOLS:** `sf.key` ve emülatör dökümü 75 der; SEF tablosu `PL_APPCOMMON_KEY_TOOLS`'u 115 olarak yazar, 115 aynı tabloda `W_LINK`'tir. Jellyfin, `tvKey.KEY_TOOLS` kullanır [S14]. Kodda sabit sayı yerine `tvKey` üyesi kullanılmalı, tablo yedek olmalı.
- **Panel CH yukarı:** 104 / 105 çelişkisi. İkisi de kabul edilmeli.
- **2013 kumandasında tek oynat/duraklat tuşu:** Orsay'e özgü ayrı bir kod **bulunamadı**. Bazı projelerdeki `10252` Tizen değeridir ve yalnızca `tvKey.KEY_PLAY_PAUSE` yoksa yedektir [S15]; Orsay kanıtı değildir. Hem 71 hem 74 "oynat/duraklat" olarak ele alınmalı. **Henüz doğrulanamadı.**
- Kodlar PC klavyesiyle çakışır: 4 = 8 (Backspace), 8 = 13 (Enter), 1 = 101. Masaüstü önizlemesinde ayrı eşleme gerekir [S16]. Aynı proje, TV'nin kumanda tuşlarında `charCode = keyCode` olan `keypress` ürettiğini de yazıyor (H serisi, üçüncü taraf raporu).

### 1.2 Hangi tuş uygulamaya gelir?

Kural — **Dokümantasyonda mevcut** [S5]:

> "if the key is not registered in the application, the event is not loaded to the application. If an unregistered key is executed, the TV system closes the application and TV functions become available."

Yani kayıtsız bir tuş yalnızca yutulmaz; belgeye göre sistem işlevi uygulamayı **kapatabilir**.

`<fullwidget>y</fullwidget>` ile açılan uygulamaya otomatik kaydedilen küme (2011 kılavuzu V1.20, bölüm 6.4 [S6]):

- `VOL_UP, VOL_DOWN, MUTE, TOOLS, INFO, EMODE, DMA, MENU, SOURCE, PRECH, FAVCH, CHLIST, TTX_MIX, GUIDE, SUBTITLE, ASPECT, DOLBY_SRR, MTS`, tüm `PANEL_*` (güç hariç), `0–9`, `WHEEL*`, dört renk, `RW, PAUSE, FF, PLAY, STOP, ENTER, RETURN, EXIT`.
- `fullwidget` = `n` ise yalnızca `WHEEL*`, renkler, oynatıcı tuşları, `ENTER, RETURN, EXIT`.
- Listede **olmayanlar:** yön tuşları (tüm örneklerde yine de gelir), **`CH_UP` / `CH_DOWN`**, `INFOLINK`, `CONTENT`, `POWER`, `REC`.

Bu tablo 2011 tarihlidir. Sahadaki uygulamalar 2012+ için şu tuşları yine elle kaydeder: Jellyfin `KEY_TOOLS`, `KEY_3D` [S14]; nStreamEvo `KEY_MENU, KEY_GUIDE, KEY_SOURCE`, 84, 105, 106, 309, 612, 613, 655, 1118 vb. [S17] — **Kaynak kodunda mevcut**. Bu yüzden:

- EkaTV gereken her tuşu (özellikle `CH_UP`, `CH_DOWN`, `PRECH`, `CHLIST`, `GUIDE`, `INFO`, `TOOLS`) açıkça kaydetmeli.
- `MENU`, `SOURCE`, `INFOLINK` için kayıt isteği başarılı görünse bile F8000'in tuşu uygulamaya verip vermediği **henüz doğrulanamadı**.
- `POWER`'ın uygulamaya geldiğine dair kaynak bulunamadı; sistem tuşu varsayılmalı.
- SEF `AppCommon` eklentisinde bunu TV'ye soran işlevler var: `CheckReservedKey` (1 = TV izleyicisi tarafından ayrılmış, 0 = değil) ve `IsKeyRegister` [S2] — **Dokümantasyonda mevcut**. Diagnostics her kod için ikisini de listelemeli.

### 1.3 Kayıt işlevleri

`Common.API.Plugin` [S6][S7] — **Dokümantasyonda mevcut**:

| İşlev | Etki |
|---|---|
| `registKey(kod)` / `unregistKey(kod)` | Tek tuşu kaydeder / bırakır |
| `registIMEKey()` / `unregistIMEKey()` | 0–9, `-` ve PRE-CH |
| `registAllKey()` / `unregistAllKey()` | Hepsi |
| `registFullWidgetKey()` / `registPartWidgetKey()` | Yukarıdaki iki küme |
| `SetBannerState(1)` / `(2)` | Samsung'un ses / ses+kanal göstergesi |

SEF karşılıkları: `RegisterKey`, `UnregisterKey`, `RegisterAllKey`, `RegisterNaviKey`, `RegisterNumKey`, `RegisterColorKey`, `RegisterPlaybackKey` ve `Unregister…` eşleri; pozitif değer başarı, negatif hata [S2]. Samsung'un kendi `cordova-plugin-toast` eklentisi `Execute('RegisterKey', kod)` çağırıp `result > 0` bekler — **Kaynak kodunda mevcut** [S18].

Zorunlu ayrıntılar:

- **Zamanlama:** "Key registration/unregistration should be done after the window.onshow event." Öncesinde yapılan kayıt yok sayılabilir [S5]. `onShow`, `sendReadyEvent()` çağrısından sonra gelir; işleyici önce atanmalı.
- **Harf duyarlılığı:** 2012 platformu `window.onShow` ister; `onshow` görülmez [S8]. F serisi için ikisi de atanıp tek sefer çalıştırılmalı.
- **Ses:** Samsung göstergesi için `SetBannerState(1)` + `VOL_UP`, `VOL_DOWN`, `MUTE` için `unregistKey` [S5]. `Plugin Objects` sayfasındaki açıklama ("should be registered") kendi örneğiyle çelişir; örnek ve bütün projeler `unregistKey` kullanır.
- `Common.API.Plugin` sabit kimlikli nesneler arar: `pluginObjectTVMW`, `pluginObjectNNavi`, `pluginObjectAppCommon` [S7]. Bir H serisi projesi, başka kimliklerde `unregistKey()`'in sessizce başarısız olduğunu bildiriyor [S16] (üçüncü taraf raporu).
- **RETURN / EXIT:** Varsayılan RETURN → Smart Hub, EXIT → canlı yayın. Engellemek için `widgetAPI.blockNavigation(event)`; bilinçli çıkış için `sendReturnEvent()` / `sendExitEvent()` [S9]. EkaTV'de EXIT'in yayına dönmesi doğal davranıştır; engellenmesi gerekmez.
- **Ticker:** Gizlenince kullanıcı kayıtları silinir; `registKey` her `show` olayında yinelenmeli. Aynı belge: "The Ticker apps are allowed only for US and Korean market." [S10] — bu mağaza politikasıdır; yan yüklenen uygulamayı teknik olarak engelleyip engellemediği ayrı araştırmanın konusudur.

### 1.4 Fare, dokunmatik kumanda, tuş tekrarı

- `<mouse>y</mouse>` **gereklidir**; etiket yoksa değer `n` sayılır ve "App Manager blocks every mouse input" (2012–2014) [S11] — **Dokümantasyonda mevcut**.
- Fare açıkken odak kayabildiği için `onkeydown` çapa öğesinden `<body>`'ye taşınmalı [S11].
- 2012+ motorunun "mouse, key board and smart control" desteklediği yazıyor [S11]; el hareketleri `mousemove`/`click`'e çevrilir ve `<mouse>y</mouse>` ister [S12]. **2013 Smart Touch kumandasının dokunmatik yüzeyinin uygulamaya fare olayı mı yoksa yön tuşu mu gönderdiğini açıkça söyleyen kaynak bulunamadı** — **henüz doğrulanamadı**.
- Karar: Diagnostics'te `<mouse>y</mouse>` açık olsun ve `mousemove`, `mousedown`, `click`, `mousewheel` kaydedilsin. Ana uygulamada imleç istenmiyorsa sonuçtan sonra kapatılabilir.
- **Basılı tutma tekrarı ve `keyup`:** Samsung `sf.key` belgesi kaydın "keydown, keyup, and so on" olaylarını almak için olduğunu söyler [S1]; bu `keyup`'ın var olduğuna işaret eder. Tekrar aralığı/gecikmesi hiçbir belgede ve incelenen kodda bulunamadı — **henüz doğrulanamadı**. Kod, `keyup`'a bağımlı olmamalı; uzun basma yerine ayrı tuş kullanılmalı.

---

## 2. Paket biçimi

### 2.1 ZIP yapısı

Kökte dosyalar, üst klasör **yok**:

```text
EkaTV_0.1.0_Europe_20261226.zip
├── config.xml
├── index.html
├── widget.info
├── icon/…png
└── js/ css/ …
```

- Üst klasörsüz düzen Jellyfin ve SS IPTV paketlerinde ölçüldü — **Yerel ortamda doğrulandı**. GitHub'ın kaynak ZIP'i (`SamsungSmartTV-master/…`) kullanılmamalı [S20].
- Sıkıştırma: iki pakette de `deflate` + küçük dosyada `stored`, ZIP 2.0, şifresiz, genel amaçlı bayrak 0 — **Yerel ortamda doğrulandı**. Başka yöntem (ZIP64, LZMA, data descriptor) kanıtsızdır, kullanılmamalı. ZIP şifrelemesinin yan yüklemede istendiğine dair kaynak bulunamadı; çalışan örneklerin hiçbiri şifreli değil.
- Klasör girdileri: Jellyfin ve SS IPTV'de var; zararsız oldukları görülüyor.
- Belge: dosya adlarında büyük/küçük harf birebir tutmalı (2010–2011 BD oynatıcı uyarısı) [S13]. Kesin bir ad kısıtı listesi bulunamadı; güvenli seçim: yalnızca ASCII harf, rakam, `_`, `-`, `.`.

### 2.2 `config.xml`

Belge bütün etiketleri listeler ama resmî bir "zorunlu alanlar" listesi vermez [S6]. Kesin zorunlu olduğu yazılan: yan yükleme için `<type>user</type>` [S19]. Aşağıdaki küme, çalıştığı bildirilen paketlerin ortak paydasıdır:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<widget>
  <ThumbIcon>icon/icon_106x87.png</ThumbIcon>
  <BigThumbIcon>icon/icon_115x95.png</BigThumbIcon>
  <ListIcon>icon/icon_85x70.png</ListIcon>
  <BigListIcon>icon/icon_95x78.png</BigListIcon>
  <category>lifestyle</category>
  <autoUpdate>n</autoUpdate>
  <cpname></cpname>
  <cplogo></cplogo>
  <cpauthjs></cpauthjs>
  <ver>0.100</ver>
  <mgrver></mgrver>
  <fullwidget>y</fullwidget>
  <type>user</type>
  <srcctl>n</srcctl>
  <ticker>n</ticker>
  <childlock>n</childlock>
  <audiomute>n</audiomute>
  <videomute>n</videomute>
  <dcont>y</dcont>
  <network>n</network>
  <widgetname>EkaTV</widgetname>
  <description>EkaTV</description>
  <width>1280</width>
  <height>720</height>
  <mouse>y</mouse>
  <author><name>EkaTV</name><email></email><link></link><organization></organization></author>
</widget>
```

EkaTV için önemli alanlar [S6] — **Dokümantasyonda mevcut**:

| Alan | Anlam | EkaTV'ye etkisi |
|---|---|---|
| `srcctl` | `y`: "the TV source automatically switched from current TV channel … to the internal media player" | Medya oynatıcı projeleri `y` kullanır. **Canlı yayın üstünde kalmak için `n`** — yayının sürdüğü TV'de denenmeli |
| `audiomute`, `videomute` | `y`: açılışta yayın sesi / görüntüsü kesilir | İkisi de `n` |
| `network` | Varsayılan `y`; ağ testi başarısızsa uygulamaya giriş engellenebilir | İnternetsiz kullanım için **`n`** |
| `autoUpdate` | Hub sitesiyle eşitleme | `n` |
| `ver` | "decides whether to update"; biçim `x.xxx` | Sahada `2.2.6`, `4.0`, `1` de kullanılıyor; en güvenlisi `0.100` biçimi |
| `movie` | HDMI-CEC/çerçeve hızı davranışı | `n` |

- `itemtype="string"` öznitelikleri ve `xmlns="http://www.samsung.com/"` isteğe bağlıdır; ikisi olmayan (SS IPTV) ve olan (Jellyfin) paketler var — **Kaynak kodunda mevcut**.
- `sendReadyEvent()` çağrılmazsa uygulama açılmaz [S13].

### 2.3 Simgeler

| Etiket | Boyut |
|---|---|
| `ThumbIcon` | 106×86 (Samsung belgesi) / 106×87 (çoğu proje) — SS IPTV 106×86, Jellyfin 106×87 kullanıyor; ikisi de sorun bildirilmeden dolaşımda |
| `BigThumbIcon` | 115×95 |
| `ListIcon` | 85×70 |
| `BigListIcon` | 95×78 |

- Biçim: 8 bit, interlace'siz PNG; RGB ve RGBA örnekleri var — **Yerel ortamda doğrulandı**. Ek bir PNG şartı bulunamadı. Bir H serisi projesi saydam simgenin arkasında yazı göründüğünü bildiriyor; **düz zeminli RGB** seçilmeli [S16].
- Boş simge etiketleriyle de senkronize edilen bir paket var [S21]; yani simge kurulumu engellemiyor görünüyor (üçüncü taraf).
- F serisine özgü daha büyük simge **bulunamadı**. `ThumbIconHD` vb. (212×174, 230×190, 170×140, 190×156) yalnızca bir H serisi projesinde var [S16]; eklenmesi gereksiz.

### 2.4 `widget.info` ve çözünürlük

```text
Use Alpha Blending? = Yes
Screen Resolution = 1280x720
```

- Ad birebir `widget.info`, kökte; önerilen çözünürlükten farklı boyutlarda gerekli, birden çok seri hedefleniyorsa öneriliyor [S22]. Bazı paketler `Application Position`, `Application Size`, `Screen Number` satırlarını da ekler [S18].
- `Use Alpha Blending? = Yes`, arkadaki canlı görüntünün görünmesi için korunmalı.
- **2013 için resmî tablo:** 960×540 ve **1280×720 (önerilen)**. 1920×1080 tabloda yok ve "Emulator does not support 1920x1080"; yine de aynı sayfa 1920×1080 uygulamalar için oynatıcı katsayısını (0,5) verir [S22].
- 1920×1080 bildiren Jellyfin/Emby topluluk paketi F serisini destekli sayıyor [S14][S20]. Yani teknik olarak kurulduğuna dair güçlü işaret var, ama F8000'de gerçek 1080p katmanı verdiği **henüz doğrulanamadı**.
- Oynatıcı koordinatları her zaman 960×540 tabanındadır: 1280×720 için ×0,75; 1920×1080 için ×0,5 [S22]. Aynı ölçek PIG/TVMW penceresi için ayrıca denenmeli.

### 2.5 Dosya adı kuralı

`Ad_sürüm_Bölge_YYYYMMDD.zip`, SDK paketleme penceresinin ürettiği addır (`samsung - 0.100 - America - 20130509 .zip`) [S19]. **Zorunlu değil:** `ssiptv.zip` (canlı dağıtım), `Twellie.zip`, `getstv_0_8.zip` kullanılıyor. Ancak Emby kılavuzu uyarıyor: "some systems have been known to have problems installing unless the filename is in format Emby_&lt;version&gt;_&lt;region&gt;_&lt;yyyymmdd&gt;.zip" [S20]. Bedelsiz olduğundan EkaTV bu adı kullanmalı.

---

## 3. `widgetlist.xml` ve sunucu

### 3.1 Biçim

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rsp stat="ok">
<list>
  <widget id="EkaTVDiag">
    <title>EkaTV Diagnostics</title>
    <compression size="123456" type="zip"/>
    <description>EkaTV</description>
    <download>http://172.20.10.1/Widget/EkaTVDiag_0.100_Europe_20261226.zip</download>
  </widget>
  <!-- başka <widget> öğeleri eklenebilir -->
</list>
</rsp>
```

- Biçim bütün projelerde ve canlı SS IPTV sunucusunda aynı — **Kaynak kodunda mevcut / Yerel ortamda doğrulandı** [S23].
- **Birden çok uygulama:** Samsung: "Multiple applications can be packaged and stored on the web server to be uploaded together. Give each … a description in the widgetlist.xml file" [S19] — **Dokümantasyonda mevcut**. TV penceresi `(1/1)` sayacı gösterir.
- `widget id`: TV'deki kimlik. Güncellemede **sabit** kalmalı. Kesin karakter kuralı bulunamadı; örnekler `[A-Za-z0-9_]`.
- `description` boş olabilir (`<description/>`).

### 3.2 `size`

Belgede tanımı bulunamadı; ZIP dosyasının bayt boyutu yazılmalı. Yanlış değerin tolere edildiğine dair kanıtlar:

| Paket | Yazılan | Gerçek ZIP | Not |
|---|---:|---:|---|
| SS IPTV (canlı sunucu) [S23] | 19 651 | 19 370 | **Yerel ortamda ölçüldü**; 46F8000 sahibi bir kullanıcı bu IP'yi kullandığını yazıyor [S24] |
| Jellyfin 2.2.6 [S14] | 1 582 968 | 870 525 | Yazılan değer açılmış toplam boyut |
| smart-tv-exploit [S21] | 10 000 | değişken | Yorum: "needs to have size but it doesn't have to match the actual number" |

Sonuç: küçük fark kurulumu engellemiyor görünüyor; etiket bulunmalı. Alanın boş yer denetiminde kullanılıp kullanılmadığı bilinmiyor. EkaTV **tam bayt** yazmalı.

### 3.3 Sunucu gereksinimleri

- **Port 80:** IP alanında port kutusu yok; "the TV always fetches on port 80 (the default 8080 silently fails)" [S25]. LumenTV (UN46F6400'de denenmiş) aynısını söylüyor [S26].
- **İstenen yollar:** gerçek IIS günlüğü (2014 model, üçüncü taraf) [S20]:

  ```text
  GET /widgetlist.xml timestamp=1577376877219 80 … Mozilla/5.0+(SmartHub;+SMART-TV;+U;+Linux/SmartTV+2014;+Maple2012)+AppleWebKit/537.42+… 200
  GET /Widget/Emby.zip - 80 … (boş User-Agent) 200
  ```

  Yani XML `?timestamp=<ms>` **sorgu dizesiyle** gelir (sunucu bunu yok saymalı), ZIP'i ise User-Agent göndermeyen ayrı bir istemci indirir. İkisi de `GET`; günlükte `HEAD` veya kısmi istek yok. F serisi için günlük bulunamadı.
- **HTTP sürümü:** `python -m SimpleHTTPServer 80` (HTTP/1.0) kullanılan yaygın yöntemdir [S20]; canlı SS IPTV sunucusu HTTP/1.1. İkisi de kullanılıyor. Güvenli seçim: `Content-Length` göndermek, `chunked` ve gzip kullanmamak, `HEAD`'i de yanıtlamak.
- **Content-Type:** `text/xml` veya `application/xml`; ZIP için `application/zip`.
- **`download` adresi:** Alan adı da çalışır — SS IPTV listesi `91.122.100.196`'dan okunur, ZIP `http://app.ss-iptv.com/...` adresindedir. IP zorunluluğu yalnızca TV'deki giriş kutusundadır. HTTPS önerilmez (kanıt yok, TLS eski).
- iPhone kişisel erişim noktası `172.20.10.1` ile 80 numaralı porttan sunum bu TV'de çalıştı — **Gerçek televizyonda doğrulandı** (kullanıcı bildirimi).

---

## 4. Senkronizasyon davranışı

### 4.1 Önceki kullanıcı uygulamaları siliniyor mu?

**Karar: Evet, silinir varsayılmalı.** Bizim TV'de doğrudan denenmedi.

| Kanıt | Seri | Alıntı |
|---|---|---|
| Emby forumu, 19.06.2021 [S27] | **F7000** | "using develop login to install emby, another app i used was automatically uninstalled. This app is duplex play always installed through develop login" |
| Aynı konu, forum yardımcısı | Orsay | "Correct, Orsay will only allow one developmental app at a time." … "you can only install from one IP at a time" |
| Aynı konu, Emby geliştiricisi | Orsay | "But you can host both apps on your server and install them both at the same time" |
| SamyGO, 23.09.2013 [S28] | C/D/E/F aracı | Kullanıcı: "all user app deleted!" — Moderatör: "Yes, this is NORMAL: if you install app trough develop account - all your user apps are being deleted and only those new installed are keept. This is same situation since B series" |
| Ukraynaca SS IPTV kılavuzu [S29] | D/E/F/H | "раніше встановлені не офіційні додатки, можуть бути видалені автоматично" (önceden kurulmuş resmî olmayan uygulamalar otomatik silinebilir) |

Karşı görünen tek ifade: 2019'da F serisi konusunda "It does not wipe out your other apps" [S30]. Orada sorulan **mağaza** uygulamalarıydı; aynı kişi 2021'de `develop` uygulamaları için yukarıdaki tersini yazdı. Mağazadan kurulanların silindiğine dair rapor bulunamadı. Samsung belgeleri silmeden söz etmiyor. Seriler arasında farklı davranış gösteren kanıt da bulunamadı.

**Ucuz ve zararsız kontrol:** Kullanıcı Emby'yi ve MSX'i ayrı ayrı IP senkronizasyonuyla kurdu. İkisi şu an birlikte duruyorsa ya aynı listeden kurulmuşlardır ya da bu firmware silmiyordur; yalnızca son kurulan duruyorsa silme doğrulanmış olur. EkaTV kurulmadan önce sorulmalı.

**Kurulum aracına etkisi:**

1. Eşitlemeden önce "Emby/MSX silinebilir" uyarısı gösterilmeli.
2. Diagnostics, Ticker Test ve ana uygulama **tek listede** sunulmalı; ayrı ayrı eşitlemek öncekini kaldırabilir.
3. İsteğe bağlı "koru" klasörü: kullanıcının elindeki ZIP'ler de listeye eklenir. Üçüncü taraf ZIP'leri EkaTV deposunda dağıtılmaz.
4. Boş veya hatalı listeyle eşitleme yaptırılmamalı.

### 4.2 F serisinde menü yolu

Samsung'un 2013 kılavuzu ve ekran görüntüleri [S19] — **Dokümantasyonda mevcut**:

1. `MENU` → **Smart Features** → **Samsung Account** → **Log In** → kimlik `develop`, parola boş.
2. Smart Hub → **Apps** → alttaki **More Apps** → sağ üstte **Options**.
3. **IP Setting** → sunucunun IP'si.
4. **Options** → **Start App Sync** → "User Application Synchronization … (1/1)" penceresi.

F serisi Options menüsündeki öğeler (görüntüden): Lock / Unlock, Edit My Apps, Create Folder, Delete, Auto Update Apps, **IP Setting**, **Start App Sync**. Son ikisi `develop` girişine bağlıdır.

- H serisinde (2014) menü farklıdır: bir uygulamanın üstünde OK'e uzun basılır. F serisi yönergesine karıştırılmamalı.
- Parola: Samsung ve Emby "boş" der; iki üçüncü taraf kılavuz bazı F modellerinde herkese açık varsayılan `sso1029dev!` parolasını bildirir [S26][S29]. Bu TV'de hesap zaten açık.
- Dokunmatik kumandada `MENU` ve rakamlar **MORE** tuşuyla ekranda açılır [S29].
- Kurulumdan sonra uygulama görünmüyorsa Smart Hub'dan çıkıp yeniden girilir [S26][S28].

**Türkçe adlar:** 2013 Türkçe menü metnini gösteren güvenilir kaynak **bulunamadı**. Aşağıdakiler çeviridir, ekran metni değildir; kılavuzda İngilizcesiyle birlikte yazılmalı ve kullanıcının fotoğrafıyla düzeltilmelidir:

| İngilizce (belgeli) | Türkçe (tahminî, **henüz doğrulanamadı**) |
|---|---|
| Smart Features | Smart Özellikler / Akıllı Özellikler |
| Samsung Account → Log In | Samsung Hesabı → Oturum Aç / Giriş |
| Apps → More Apps | Uygulamalar → Diğer Uygulamalar / Daha Fazla Uygulama |
| Options | Seçenekler |
| IP Setting, Start App Sync | Rusça arayüzde bile İngilizce kaldığı görülüyor [S29]; Türkçede de İngilizce olabilir |

### 4.3 Kaldırma ve güncelleme

- **Kaldırma (resmî):** `develop` ile giriş → More Apps → Options → **Edit My Apps** → uygulamayı seç → Enter [S19]. Menüde ayrıca **Delete** var.
- **Güncelleme:** "After further changes … package it again. Synchronize the TV with the server. After this, the updated application is available" [S19]. Sürüm artırma şartı yazmıyor; öte yandan `<ver>` "decides whether to update" [S6]. Sürüm aynıyken eşitlemenin yeni ZIP'i alıp almadığı F serisinde **henüz doğrulanamadı**. Kural: her yapıda `<ver>` artır, `widget id`'yi değiştirme, sürümü ekranda göster.
- Sunucu yalnızca kurulum sırasında gerekir [S27]. Kurulumdan sonra `develop` oturumunun açık kalması gerekmediği bildiriliyor [S30].
- **USB:** kökte `userwidget` klasörü. Uygulama USB takılıyken görünür, çıkarılınca kaybolur [S24][S27]. Kalıcı kurulum için IP yolu kullanılmalı.

---

## 5. Projelerin bildirdiği tuzaklar

| Tuzak | Kaynak / seri | EkaTV önlemi |
|---|---|---|
| Eşitleme diğer `develop` uygulamalarını siliyor | [S27] F7000, [S28] | Tek liste, uyarı |
| Port 80 dışında sessiz başarısızlık | [S25], [S26] F6400 | Araç 80'i açamazsa durup söylemeli |
| `error_development_002` (firmware 1121, F serisi); çözümü yazılmamış | [S28] konusu, 2017 | IP, güvenlik duvarı, XML ve ZIP adresi yeniden denetlenmeli; nedeni bilinmiyor |
| "requested" yazıp hiçbir şey kurulmaması | SamyGO, H5600 [S31] | Sunucu günlüğü ile XML/ZIP isteği ayrı ayrı izlenmeli |
| IP değişince uygulama sunucuyu bulamıyor | [S26] F6400 | Paket içine kurulum IP'si gömülmemeli |
| Uygulama "Connecting…" ekranında kalıyor | [S13] | JS hatası veya eksik `sendReadyEvent()`; hata yakalayıcı en başta |
| 2012+ motorunda `display:none` eklenti nesneleri yüklenmiyor | [S13] | `visibility:hidden` / 0 boyut |
| 2012+ `appName` "Netscape" | [S13] | `navigator.appName == 'Maple'` denetimi yapma |
| `.js` Latin-1 okunuyor, Türkçe harf bozuluyor | [S16] H serisi | JS metinleri `\uXXXX` kaçışlı üretilmeli |
| Tuş kaydı `onShow` öncesinde yok sayılıyor | [S5], [S8] | §1.3 |
| Modern HTTPS sitelerine bağlanamama | [S16], [S26] | Temel işlevler ağsız çalışmalı |

---

## 6. Televizyonda ölçülecekler (Diagnostics için)

1. Eşitleme öncesi ve sonrası "More Apps" fotoğrafı: Emby/MSX duruyor mu?
2. Kayıtlı/kayıtsız her tuş için `keydown`, `keypress`, `keyup` kodu ve zaman damgası; OK ve yön tuşunu 3 sn basılı tutma.
3. `CheckReservedKey` / `IsKeyRegister` tablosu.
4. `MENU`, `SOURCE`, Smart Hub, `GUIDE`, `CH LIST`, `TOOLS`, oynat/duraklat, dokunmatik yüzey.
5. `window.innerWidth/Height`, `screen.width/height` (1280×720 ve 1920×1080 için).
6. `<ver>` aynıyken yeniden eşitleme yeni içeriği getiriyor mu?
7. Türkçe menü adlarının fotoğrafı.

## 7. Bulunamayanlar

- F8000'den alınmış eşitleme HTTP günlüğü.
- `size` alanının resmî tanımı; widget kimliği ve dosya adı kısıtları.
- 2013 kumandası için ayrı oynat/duraklat kodu; tuş tekrar hızı; dokunmatik yüzeyin olay türü.
- F serisi Türkçe menü metinleri.
- `TVKeyValue.js` dosyasının kendisi (yalnızca üçüncü taraf dökümü).

## Kaynaklar

Samsung belgeleri `https://developer.samsung.com/smarttv/legacy/api-references.html` ve `…/legacy/development-guides/*.html` sayfalarındaki ZIP/PDF bağlantılarından okundu (`CDN` = `https://d3unf4s5rp9dfh.cloudfront.net/SmartTV_Legacy/`).

- [S1] `SF.KEY` — CDN `Legacy-API_References.zip`, `application/framework/SF.KEY.pdf`
- [S2] `APPCOMMON` — aynı ZIP, `hardware/remote-control/APPCOMMON.pdf`
- [S3] `TVKeyValue Object` — aynı ZIP, `common-modules/`
- [S4] https://binarymeow.wordpress.com/2014/04/11/samsung-smart-tv-keycodes/
- [S5] CDN `tv-functionalities/handling-key-events/Handling+Remote+Control+Key+Events.pdf`
- [S6] App Development Guide for Samsung Smart TV V1.20 (4.3, 5.5, 6.4) — https://freethetv2011.s3.amazonaws.com/App_Development_Guide_for_Samsung_Smart_TV%5BV1.20%5D%5B1%5D.pdf ; `config.xml` tablosu ayrıca CDN `Legacy-Development_Guides-Getting_Started.zip`, `Coding Your JavaScript Application.pdf`
- [S7] `Plugin Objects` — API References ZIP, `common-modules/`
- [S8] CDN `tv-functionalities/changing-volume/Samsung+Volume+UI+Not+Shown+on+2012+Platform.pdf`
- [S9] CDN `tv-functionalities/handling-key-events/The+Difference+Between+Return+and+Exit+Keys.pdf`
- [S10] CDN `tv-functionalities/handling-key-events/Key+Registration+Flow+of+a+Ticker+Application.pdf`
- [S11] CDN `development-tips/samsung-smart-tv/Mouse+Event+Handling.pdf`
- [S12] `Gesture Recognition.pdf` — CDN `Legacy-Development_Guides-Interactivities.zip`
- [S13] CDN `development-tips/web/Application+does+not+launch+on+Samsung+platform.pdf`
- [S14] https://github.com/oherau/jellyfin-samsung-orsay-os (`Jellyfin_2.2.6_Europe_20230928.zip`, `widgetlist.xml`)
- [S15] https://github.com/bszabi05/orsay-revival , https://github.com/alanddos/samsung-orsay-tv
- [S16] https://github.com/joaopssouza/playchannel-samsung-orsay (`docs/ORSAY-NOTES.md`; tek bir H serisi TV)
- [S17] https://github.com/serj69/nStreamEvo (`javascript/main.js`)
- [S18] https://github.com/Samsung/cordova-plugin-toast , https://github.com/Samsung/cordova-sectv-orsay
- [S19] "Testing Your Application on a TV for 2013" — CDN `Legacy-Development_Guides-Getting_Started.zip` (SDK 4.5, 2013 modelleri)
- [S20] https://emby.media/community/topic/9869-samsung-orsay-smarttv-2011-2015-community-app-install-instructions/ ; günlük ve klasör sorunu: https://emby.media/community/topic/80787-install-support-needed-on-h-series
- [S21] https://github.com/lewhfree/smart-tv-exploit (yalnızca `widgetlist.xml` / `config.xml` örneği için okundu; kullanılmadı)
- [S22] "Application screen resolutions" — CDN `Legacy-Development_Guides-Policy.zip`
- [S23] http://91.122.100.196/widgetlist.xml ve http://app.ss-iptv.com/package/ssiptv.zip (26.12.2026'da okundu); çoklu liste örneği: https://gist.github.com/t5k6/51ca45d01cd0e0491205b451b7dbac87
- [S24] https://forum.donanimhaber.com/samsung-ssiptv-yukleme-cozuldu--145598210 (46F8000 sahibi, 10.04.2021; USB'de kaybolma)
- [S25] https://github.com/nkatchik/smarttv-twitch (`docs/TESTING.md`, `docs/install/orsay-f-2013-windows.md`)
- [S26] https://github.com/AlexandreDutra-Dev/LumenTV-Orsay (UN46F6400'de denenmiş)
- [S27] https://emby.media/community/topic/99261-orsay-install-issue/
- [S28] https://forum.samygo.tv/viewtopic.php?p=47561 ; `error_development_002`: https://forum.samygo.tv/viewtopic.php?p=99908
- [S29] https://rusanovka-net.kiev.ua/files/ssiptv_install_samsung_tv.pdf
- [S30] https://emby.media/community/topic/80756-samsung-f-series-clear-instructions
- [S31] https://forum.samygo.tv/viewtopic.php?p=87003
