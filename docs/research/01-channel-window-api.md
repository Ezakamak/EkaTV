# 01 — Kanal, pencere ve canlı yayın API'leri (Samsung Orsay)

Araştırma tarihi: 2026-12-26 · Hedef: UE46F8000 (2013), firmware T-FXPDEUC-1136.0, dahili DVB-S/S2, Türkiye

## Kısa sonuç

- Kanal listeleme, kanal değiştirme ve yayın penceresini boyutlandırma için **belgelenmiş API'ler var** ve
  2012–2014 modelleri için yazılmış. Kullanıcı tarafından yüklenen bir uygulamadan çağrıldıklarına dair
  üçüncü taraf örnekler de var.
- **DVB-S'de çalıştıkları kanıtlanmış değil.** İncelenen kaynaklarda uydudaki kanal için açık bir test kaydı
  bulunamadı. Bu, projenin ilk gerçek cihaz testinde cevaplanmalı.
- **En büyük belgelenmiş risk:** Samsung'un sorun giderme belgesi, uygulama içinde canlı yayın göstermek için
  "currently available in US and Korea only" diyor (bkz. 3.5). Karşı kanıt da var: 2014 Avrupa modelinde
  çalıştığı bildirilen bir uygulama ve aynı F8000 firmware'ini kullanan bir geliştiricinin uygulaması.
- Bu belgedeki hiçbir bulgu tarafımızdan gerçek televizyonda denenmedi. Kod yerelde de çalıştırılmadı;
  davranış açıklamaları kaynak kodun okunmasına dayanır.

## Durum etiketleri

`Dokümantasyonda mevcut` · `Kaynak kodunda mevcut` · `Yerel ortamda doğrulandı` ·
`Gerçek televizyonda doğrulandı` · `Desteklenmiyor` · `Henüz doğrulanamadı`

Başkalarının cihaz raporları **"üçüncü taraf raporu"** olarak yazılır; bizim doğrulamamız sayılmaz.
**Çıkarım** etiketi, kaynaklardan türetilmiş ama hiçbir kaynağın açıkça söylemediği yorumdur.

## Kaynaklar

| Kod | Kaynak |
|---|---|
| D1 | Samsung Legacy API References, `TV.CHANNEL`, `TV.WINDOW`, `WINDOW`, `TV`, `SF.SERVICE.PIG`: <https://developer.samsung.com/smarttv/legacy/api-references.html> → <https://d3unf4s5rp9dfh.cloudfront.net/SmartTV_Legacy/Legacy-API_References.zip> |
| D2 | DeviceAPI Guide for Internet@TV, 2010, v1.00: <https://cdn-images.rtp.pt/mcm/pdf/683/6838a569dca1f370935e0ccd65c5d7c61.pdf> |
| D3 | DeviceAPI Guide for Samsung Smart TV v2.20 (2011): <https://freethetv2011.s3.amazonaws.com/DeviceAPI_Guide[V2.20][1].pdf> |
| D4 | Application Development Guide v1.20 (2011): <https://freethetv2011.s3.amazonaws.com/App_Development_Guide_for_Samsung_Smart_TV[V1.20][1].pdf> |
| D5 | Samsung Legacy Development Guides: "How to show the live TV signal in some area of your app?" (SDK 3.5–5.1, 2012–2014) ve "What might be the cause of a black screen?" (2014-10-27). Aynı Samsung legacy arşivi |
| K1 | `webapis.js` 1.2.14, `deviceapis.js` 1.014, `sf.js`, `Plugin.js` kopyaları: <https://github.com/ahiipsa/smarttv-player/tree/3b6f3d5cbdea2452018d64217d2b15197dca3d80/demo/js/samsung> |
| K2 | Samsung TOAST Orsay katmanı: <https://github.com/Samsung/cordova-plugin-toast/tree/89236a6c26cf497046941a309fb5e549faa84821/src/sectv-orsay> |
| K3 | TOAST wiki, Legacy API: TVChannel: <https://github.com/Samsung/cordova-plugin-toast/wiki/Legacy-API:-TVChannel> |
| K4 | fillEPG: <https://github.com/hsteininger/fillEPG/tree/3d10b670babc345dd5b8178bf969e0d1ec4882be> |
| K5 | BBC TAL `samsungtvsource.js`: <https://github.com/bbc/tal/blob/0b9723fd291ebb3d1a7a21fc7ea06a48e33d9113/static/script/devices/broadcastsource/samsungtvsource.js> |
| K6 | SamyGO OnlineTV: <https://github.com/TheMorc/SamyGO_OnlineTV/tree/a07a9b74371aa230ff5cf2cba40deb2f8337e598>, konu: <https://forum.samygo.tv/viewtopic.php?p=70515> |
| K7 | SamyGO, UPnP kanal XML örnekleri: <https://forum.samygo.tv/viewtopic.php?p=30294> |
| K8 | Samsung Tizen Broadcast API: <https://developer.samsung.com/smarttv/develop/guides/multimedia/broadcast.html?device=htv> |

K1, Samsung dosyalarının üçüncü taraf bir depodaki kopyasıdır. **F8000'in kendi `webapis.js` sürümü farklı
olabilir.** Diagnostics uygulaması `webapis.ver` değerini kaydetmeli. Bu dosyalar depomuza kopyalanmadı.

---

## 1. `webapis.tv.channel`

HTML'e eklenir (D1):

```html
<script type="text/javascript" src="$MANAGER_WIDGET/Common/webapi/1.0/webapis.js"></script>
```

### 1.1 İmzalar

| Çağrı | Dönüş | Durum |
|---|---|---|
| `getChannelList(successCb, errorCb, mode?, nStart?, number?)` | void; `successCb(ChannelInfo[])` | Dokümantasyonda mevcut |
| `findChannel(major, minor, successCb, errorCb)` | void; `successCb(ChannelInfo[])` | Dokümantasyonda mevcut |
| `getCurrentChannel(windowID?)` | `ChannelInfo` (senkron, hata fırlatabilir) | Dokümantasyonda mevcut (D1 parametresiz; K1/K2/K3 `0` ile) |
| `getCurrentProgram(windowID?)` | `ProgramInfo` (senkron) | Dokümantasyonda mevcut |
| `getProgramList(channelInfo, startTime, successCb, errorCb, duration?)` | void; süreler saniye | Dokümantasyonda mevcut |
| `tune(option, successCb, errorCb, windowID?)` | void | Dokümantasyonda mevcut |
| `tuneUp(successCb, errorCb, tuneMode?, windowID?)`, `tuneDown(...)` | void | Dokümantasyonda mevcut |
| `getNumOfAvailableTuner()` | sayı | Dokümantasyonda mevcut; K1'de **sabit `1`** döner, donanım kanıtı değildir |

- `windowID`: `0` ana pencere. K1'de `> 0` → `NOT_SUPPORTED_ERR`, `< 0` → `InvalidValuesError`. *Kaynak kodunda mevcut*
- `ChannelInfo` alanları (D1 örneği): `ptc, major, minor, lcn, sourceID, programNumber, transportStreamID,
  originalNetworkID, serviceName, channelName`. *Dokümantasyonda mevcut*
- `ProgramInfo` alanları: `title, startTime, duration, detailedDescription, language, rating`. K1'de son üçü
  her zaman `null`. *Kaynak kodunda mevcut*
- Yıl: D5 canlı yayın örneğini 2012, 2013, 2014 modelleriyle uyumlu sayar; K2 tablosu cihaz desteğini
  "'12 - '14" yazar. K1 2010 firmware'inde `tune*` için `NOT_SUPPORTED_ERR` verir.

### 1.2 Mod sabitleri

```js
NAVIGATOR_MODE_ALL: 0, NAVIGATOR_MODE_DIGITAL: 1, NAVIGATOR_MODE_ANALOG: 2, NAVIGATOR_MODE_FAVORITE: 3
```

Değerler doğru (K1, K2; SEF karşılığı D1 `PL_WINDOW_NAVIGATOR_MODE_*`). `tuneUp/tuneDown` içinde beklendiği
gibi çalışır. **`getChannelList` içinde durum farklı:** aşağıya bakın.

### 1.3 `getChannelList` tuzakları — *Kaynak kodunda mevcut* (K1, `webapis.js` 3999–4070)

```js
var f = webapis._plugin(a, "FindChannel", webapis.tv.channel.NAVIGATOR_MODE_ALL, s);  // s = kullanıcının mode değeri
var m = webapis._plugin(a, "GetChannel_Size");
if (m > l && l != null) { r = l } else { r = m }
for (var w = 0 + o; w < r; ++w) {
```

1. **`mode` süzgeç değildir.** Değer `FindChannel`'ın ikinci argümanına gider. Aynı dosyadaki `findChannel()`
   bu argümana `PL_WINDOW_TV_MODE_AIR` (1) verir; yani bu yer *TV modu* (karasal/kablo/…) yeridir. Bu sürümde
   `mode = FAVORITE (3)` favorileri istemez.
2. **`number` verilmezse liste boş gelir.** Eksik sayı `_checkNumberType` ile `0` olur, `r = 0` kalır.
   fillEPG'nin "`getChannelList()` doesnt seem to work" notu (K4) bununla uyumludur; kod `number` vermiyordu.
   Bu bağlantı bir **çıkarımdır**. (`deviceapis.js` 1.014'te eksik `number` tüm listeyi verir.)
3. **`number` adet değil, bitiş indeksidir.** 10–19 arası için `nStart=10, number=20` gerekir.
4. Listeden gelen kayıtlarda `lcn` ve `sourceID` `null`'dır. Kanal tipi (`GetChannel_Type`) okunur ama
   sonuca **konmaz**; uydu/karasal ayrımı için SEF'e doğrudan gidilmelidir.

BBC TAL güvenli kullanım örneği (K5): `getChannelList(ok, err, NAVIGATOR_MODE_ALL, 0, 1000000)`.

### 1.4 `tune` davranışı — *Kaynak kodunda mevcut* (K1, 3781–3870)

```js
if (a.major) { e = webapis._plugin(h, "SetChannel", a.major, a.minor) }
else { if (a.ptc) { e = webapis._plugin(h, "SetChannel_PTC", a.ptc) } ...
```

- `major` varsa yalnız `major` ve `minor` kullanılır. `programNumber`, `transportStreamID`,
  `originalNetworkID`, `sourceID` **yok sayılır**.
- `successCb`, komut kabul edilince hemen çağrılır; tuner kilidi veya görüntü anlamına gelmez.
- Dönüş `<= 0` ise hata. `tuneUp/tuneDown` ise yalnız `< 0` değerini hata sayar.

### 1.5 İzin ve ortaklık sınırları

- D1'de bu yöntemler için "SDK Constraint: None" yazar. *Dokümantasyonda mevcut*
- D2/D3'te "Security Type: Channel / TVInfo" etiketi vardır, ancak anlamını açıklayan bir bölüm **bulunamadı**.
- `config.xml` içinde kanal ayrıcalığı tanımı **bulunamadı**. `http://tizen.org/privilege/tv.channel` yalnız
  Tizen içindir (K2 belgesi).
- D5: "All applications of that type need a formal agreement from the broadcasters." Mağaza sürecine ait bir
  koşul gibi durur; teknik engel olup olmadığı *Henüz doğrulanamadı*.

---

## 2. SEF `Window` ve eski eklentiler

### 2.1 Açılış — *Dokümantasyonda mevcut* (D1)

```html
<object id="plugin" classid="clsid:SAMSUNG-INFOLINK-SEF" style="width:0px; height:0px;"></object>
```
```js
plugin.Open('Window', '1.001', 'Window');   // K1 "1.000" kullanır ve dönüşü parseInt(t,10) == 1 ile denetler
plugin.Execute('method', 'parm1', 'parm2');
```

### 2.2 Yöntemler

| Yöntem | Dönüş | Durum |
|---|---|---|
| `SetChannel(major, minor)` | başarı pozitif, hata negatif | Dokümantasyonda mevcut (D2). D3 ve D1 `WINDOW` listesinde **yok**; K1/K2/K3 SEF ile kullanıyor |
| `SetChannel_PTC(ptc)` | aynı | D2'de mevcut; K1 kullanıyor |
| `SetChannel_Seek(PL_WINDOW_SEEK, NAVIGATOR_MODE)` | aynı | D2'de mevcut; K1/K2 kullanıyor |
| `FindChannel(NAVIGATOR_MODE, TV_MODE)` | K1 `<= 0` değerini hata sayar | Kaynak kodunda mevcut; belgesi **bulunamadı** |
| `GetChannel_Size()` | adet, hata negatif | Kaynak kodunda mevcut (K1). K3 örneği `('GetChannel_Size', 0, 0)` yazar |
| `GetChannel_Type/_PTC/_Major/_Minor/_ProgramNumber/_TransportStreamID/_OriginNetID/_ServiceName/_Name (index)` | değer | Kaynak kodunda mevcut |
| `GetCurrentChannel_Major/_Minor/_Name/_OriginNetID/_ProgramNumber/_PTC/_ServiceName/_Type ()` | değer, hata negatif | Dokümantasyonda mevcut (D1) |
| `GetCurrentChannel_TransportStreamID()` | değer | Kaynak kodunda mevcut (K1) |
| `GetSource()`, `SetSource(PL_WINDOW_SOURCE)` | kaynak / pozitif | Dokümantasyonda mevcut (D1) |
| `SetPreviousSource()` | pozitif / negatif | Dokümantasyonda mevcut (D1) |
| `SetScreenRect(x, y, w, h)`, `GetScreenRect()` | 1 / negatif; `"0010/0010/0320/0240"` | Dokümantasyonda mevcut (D1) |
| `GetResolution()` | `PL_WINDOW_RESOLUTION` | Dokümantasyonda mevcut |
| `GetState_Show()`, `Show(type)` | durum | D2'de mevcut |
| `SetWindow(0)` | belirsiz | Kaynak kodunda mevcut (K6); belgesi bulunamadı |

**Uyduya özgü parametre (uydu kimliği, frekans, polarizasyon) alan bir Orsay yöntemi bulunamadı.** `tuneDirect`
ve `satelliteId` Tizen içindir (K8).

### 2.3 Sabitler — *Dokümantasyonda mevcut* (D1), aksi yazılmadıkça

```text
SEEK      : UP=3 DOWN=4 FIRST=5 LAST=6 NEXT=7 PREV=8 BACK=9
SOURCE    : TV=0 ATV=1 DTV=2 CATV=3 CDTV=4 PATV=5 PDTV=6 SDTV=7 ATV1=11 ATV2=12 DTV1=13 DTV2=14
            AV1..4=15..18 COMP1..4=23..26 PC1..4=27..30 HDMI1..4=31..34 SCART1..4=35..38 DVI1..4=39..42 MEDIA=43
CH_TYPE   : UNKNOWN=0 TV=1 ATV=2 DTV=3 CATV=4 CDTV=5 PATV=6 PDTV=7 SDTV=8 FREESAT=9 MEDIA=10
RESOLUTION: NOTSUPPORT=0 NOSIGNAL=1 1080I=5 1080P=6 720P=7 576P=12 576I=13 NOVIDEO=19 UNKNOWN=20
SHOW_STATE: OFF=0 NO_SIGNAL=1 VCHIP=2 START=3 STOP=4          (D3)
TV_MODE   : AIR=1 CABLE=2                                       (K1; uydu değeri yok)
```

`SOURCE_NONE` D1'de 45, K1'de 100'dür (45 orada IPTV). 44'ün üstüne güvenilmemeli.

### 2.4 Uydu için TV modu

K6'daki `Define.js`, iç numaralandırmayı şöyle verir (*Kaynak kodunda mevcut*, resmî değil):

```js
ChannelTvMode["0"]="TV_MODE_AIR"; ["1"]="TV_MODE_CABLE"; ["3"]="TV_MODE_SATELLITE"; ["12"]="TV_MODE_DSMART"; ["13"]="TV_MODE_DIGITURK"
ChannelType["1"]="CHANNEL_TYPE_ATV"; ["7"]="CHANNEL_TYPE_SDTV"; ["8"]="CHANNEL_TYPE_FREESAT"
```

`PL_*` değerleri kanal tipinde bu listeden bir fazladır (SDTV 7 → 8) ve AIR/CABLE'da da öyle (0/1 → 1/2).
**Çıkarım:** `FindChannel` için uydu değeri `PL` düzeninde 4, iç düzende 3 olabilir. *Henüz doğrulanamadı.*
Diagnostics, 0–24 arasını sırayla deneyip her biri için `GetChannel_Size` ve ilk kayıtları göstermelidir.

### 2.5 `sefObject.get('Window')` (K2)

TOAST da aynı SEF eklentisini açar. Farkı başarı denetimidir: `result != -1`. `0` dönüşünün anlamı
kaynaklar arasında çelişkili; kaydedilmeli, tek başına başarı sayılmamalı.

### 2.6 SEF dışı (legacy) eklentiler

| Eklenti | İlgili yöntemler | Durum |
|---|---|---|
| `clsid:SAMSUNG-INFOLINK-WINDOW` | 2.2'deki yöntemler doğrudan: `plugin.SetChannel(11, 1)` | Dokümantasyonda mevcut (D2) |
| `clsid:SAMSUNG-INFOLINK-TV` | `SetEvent(id)`, `UnsetEvent(id)`, `OnEvent`, `GetPresentProgram_*`, `GetProgramList(startUtc, durationSec)`, `GetProgramList_Size()`, `GetProgram_*(i)`, `GetPIP()` | Dokümantasyonda mevcut (D2) |
| `clsid:SAMSUNG-INFOLINK-TVMW` | `GetSource()`, `SetSource(PL_TVMW_SOURCE)` | Dokümantasyonda mevcut (D2, "Replaced") |
| TVMW `SetMediaSource()` | argümansız | D4'te adı geçer, K1 `Plugin.js` ve K6 kullanır; imza sayfası bulunamadı |

K5 ve K6, 2012+ cihazlarda bu eski nesneleri SEF'siz kullanıyor. TVMW üzerinde `GetChannel_*` **bulunamadı**.

---

## 3. Canlı yayını HTML altında göstermek

### 3.1 Katman düzeni

- `body` arka planı şeffaf olursa yayın altta görünür. fillEPG (K4) böyle çalışır: `background-color:transparent`,
  `<srcctl>n`, `<videomute>n`, `<audiomute>n`, `<fullwidget>y`; `Window` nesnesi veya `widget.info` eklemez.
  *Kaynak kodunda mevcut; üçüncü taraf raporu: "Only tested on UE55H6770"*
- `widget.info`: `Use Alpha Blending? = Yes`. D5'teki PNaCl kılavuzu dosyayı "used for the widget body opacity
  adjustment" diye açıklar. *Dokümantasyonda mevcut.* Şeffaflık için zorunlu olup olmadığı *Henüz doğrulanamadı*.
- "Delik açma" (punch-through) davranışını açıklayan bir belge **bulunamadı**. `sf.service.PIG` kodu `Window`
  nesnesini hedef `div` içine koyup hem CSS boyutunu hem `SetScreenRect`'i ayarlar (K1).
- Uygulama `z-index` aralığı -99 … 99 (D5).

### 3.2 Pencere boyutu

Belgelenen çağrı (D5):

```js
webapis.tv.window.setRect({ left: 30, top: 30, width: 384, height: 216 });
```

K1'de `setRect` önce nesnenin CSS boyutunu ayarlar, sonra değerleri ölçekler:

```js
if (curWidget.height == 540) { i = 1 } else if (curWidget.height == 720) { i = 0.75 } else if (curWidget.height == 1080) { i = 0.5 } else { i = 1 }
webapis._plugin(g, "SetScreenRect", a, b, f, j);
```

- `setRect` **uygulamanın kendi piksel düzenini**, ham `SetScreenRect` ise **960×540 tabanını** bekler.
  `sf.service.PIG` da `540 / curWidget.height` kullanır. *Kaynak kodunda mevcut*
- **Çelişki:** D1'deki SEF örneği `Execute("SetScreenRect","0","0","1280","720")` yazar. İki ayrı kaynak kodu
  960×540 dediği için önce o denenmeli, `GetScreenRect()` ile karşılaştırılmalı. *Henüz doğrulanamadı*
- Tam ekrana dönüş: `SetScreenRect(-1, 0, 0, 0)` (K1). TAL çıkışta `(-1, 0, 0, 0)` gönderir (K5).
- **Yan etki:** `setRect`, `window.onHide` işleyicisinin **üzerine yazar**. Kendi `onHide` kodumuz `setRect`
  çağrısından sonra eski işleyiciyi de çağıracak biçimde yeniden bağlanmalı.
- `webapis.tv.window.show/hide(0)` yalnız nesnenin CSS `visibility` değerini değiştirir (K1).

### 3.3 Kaynağı TV'ye almak

```js
webapis.tv.window.setSource({ type: webapis.tv.window.SOURCE_MODE_TV, number: webapis._pluginDef.PL_WINDOW_SOURCE_TV }, ok, err, 0);
```

- D1 `TV.CHANNEL` örneğindeki imza budur; D1 `TV.WINDOW` sayfasındaki parametre sırası farklı ve örneği boştur.
- K1 başarıyı, firmware yılı `>= 2012` ise 126 (`SOURCE_CONNECTED`), 2011 ise 114 olayında bildirir. Olay
  gelmezse geri çağrı **hiç gelmez**; zaman aşımı şart. `SetSource` dönüşünü denetlemez.
- `sf.service.PIG.show(divId)`: kaynak MEDIA ise `SetPreviousSource`, ardından `SetScreenRect`. `hide()` kaynağı
  geri alır ve `SetScreenRect(-1,0,0,0)` gönderir. Belge "will not be supported in 2015" der; F serisi 2013'tür.

### 3.4 `config.xml` bayrakları — *Dokümantasyonda mevcut* (D4, D5)

| Bayrak | Belgelenen anlam | EkaTV için öneri |
|---|---|---|
| `srcctl` | `y`: açılışta TV/harici kaynaktan medya oynatıcıya geçer, çıkışta geri döner | `n` |
| `audiomute` | `y`: açılışta yayın sesi verilmez | `n` |
| `videomute` | `y`: açılışta yayın ekranda gösterilmez | `n` |
| `fullwidget` | tam ekran / tek parça; "affects the audio policy" | `y` ile başla, ses yoksa `n` dene |
| `dcont` | `y`: dinamik kontrastı kapatır, tam ekranda parıldamayı önler; yayınla ilgisi yok | `y` |
| `movie` | HDMI ses karışması ve kare hızı sorunları içindir | `n` |

**Çıkarım:** açılışta yayının sürmesini sağlayan birleşim `srcctl=n, audiomute=n, videomute=n`. fillEPG de bunu
kullanır. `srcctl=n` iken kaynağı değiştirirsek çıkışta geri almak bizim sorumluluğumuzdur.

### 3.5 Bölge sınırı — doğrudan risk

D5, "What might be the cause of a black screen?":

> The value 'n' is recommended for applications which change the TV source inside the code, for example display
> TV live signal. Such functionalities are currently available in US and Korea only.

*Dokümantasyonda mevcut.* Teknik bir kilit mi, dağıtım politikası mı olduğu belgede yazmıyor. Avrupa için karşı
kanıt 5. bölümdedir. **Diagnostics'in ilk sorusu bu olmalı.**

---

## 4. EPG ve olaylar

### 4.1 EPG

- `getProgramList` K1'de `channelInfo`'nun içeriğini **kullanmaz**; TV eklentisinin
  `GetProgramList(startUtc, durationSec)` çağrısını yapar. Yani yalnız **o an açık kanalın** programları gelir.
  Eklentide diğer kanalların programını veren bir çağrı yoktur; ikinci yol bu bölümün sonundadır. *Kaynak kodunda mevcut*
- Aynı kod `startTime > istenenBaşlangıç` olmayanları eler; yayındaki program listeye girmez. Onu
  `getCurrentProgram` verir.
- `getCurrentProgram().startTime`, `Time.ConvertEpochToLocalTime` sonucudur; epoch değildir. Ham değer için
  `GetPresentProgram_StartTime` (UTC) okunmalı.
- `startTime` için `webapis.tv.info.getEpochTime()` kullanılır (D1). `new Date()` geçen K3 örneği hatalı görünür;
  K2 saniyeye çevirir.

Diğer kanalların program adı için ikinci yol: televizyonun kendi UPnP servisi (kapı 7676, `/smp_4_`), yalnız okuyan
`GetCurrentProgramInformationURL`. İşlem adı ve argümanları iki televizyonun servis tanımından alındı: UE D8000 (2011)
<https://pastebin.com/jhSzuVSp> ve UE55H6400 (2014)
<https://github.com/kdschlosser/samsungctl/blob/master/tests/upnp/encrypted/upnp/smp_2_/smp_3_.xml>. UE46F8000'de bu işlem daha çağrılmadı;
dönen dosyanın saat alanları belgesizdir, `guide.js` tanımadığı saati göstermez. Dosyayı okuyan örnek kod:
<https://github.com/cwi-vvatsos/home-assistant-samsungtv/blob/master/samsungtv.py> (`getChannelListProgram`).
Televizyonun kendi adresi SEF `Network` ile okunur: `GetActiveType()` → 1 kablolu, 0 kablosuz, -1 yok; `GetIP(tür)` → adres ya da boş metin.
<https://d3unf4s5rp9dfh.cloudfront.net/SmartTV_Legacy/api-references/hardware/network/Network_167.pdf>

### 4.2 Olay numaraları — *Dokümantasyonda mevcut* (D2, D3)

| No | Ad | Belgedeki anlam |
|---|---|---|
| 101 | `NO_SIGNAL` | sinyal yok |
| 102 | `TUNE_CHANNEL` | kanal ayarlama başladı |
| 103 | `TUNE_SUCCESS` | kanal ayarlama başarılı |
| 110 | `NOT_SUPPORTED` | sinyal desteklenmiyor |
| 112 | `CHANNEL_MAP_CHANGED` | kanal haritası değişti |
| 113 | `CHANNEL_CHANGED` | kanal değişti |
| 114 | `SOURCE_CHANGED` | kaynak değişti |
| 116 | `SETCHANNEL_TUNED` | SetChannel komutu tamamlandı |
| 117 | `RESOLUTION_CHANGED` | çözünürlük değişti |
| 125 | `SHOW_START` | DTV'ye geçince sessiz kapanır |
| 126 | `SOURCE_CONNECTED` | kaynak bağlandı |
| 201 / 202 | `EPG_COMPLETED` / `EPG_CHANGED` | EPG tamam / EIT değişti |
| 204 | `PROGRAM_CHANGED` | program değişti |

- **Çelişki:** K6 listesinde 119'dan sonrası kayar (124 = `SOURCE_CONNECTED`, 126 = `SATCR`). 101–118 ve 201–217
  uyumludur. K1 2012+ için 126'yı kullanır. Diagnostics tüm olayları numarasıyla kaydetmeli.
- **Olay argümanı:** eski eklentide `OnEvent(id)` (D2, K5). SEF'te kimlik **ikinci** argümandır:
  K1 `_onTVPluginEvent(b, e, c)` içinde `parseInt(e)`, K6 `OnEvent2(event, param1, param2)` içinde `param1`.
  Kod ikisini de kabul etmeli.
- **Şifreli kanal** için belgelenmiş bir olay **bulunamadı**. Yardımcı işaretler: 110, `GetResolution()` (0/1/19),
  `GetState_Show()`. Şifreli kanalı ayırt ettikleri *Henüz doğrulanamadı*.

---

## 5. DVB-S kanıtları

| Kanıt | Ne gösterir | Ne göstermez |
|---|---|---|
| fillEPG, UE55H6770 (2014, Avrupa), develop hesabıyla yükleniyor; `getCurrentChannel`, `tuneUp(FAVORITE)` (K4) | Üçüncü taraf raporu: kanal değiştirme root'suz çalışmış | Hangi tuner kullanıldığı yazmıyor |
| SamyGO OnlineTV, yazarın imzasında **UE40F8000, T-FXPDEUC-1136.0** (K6). "Tested on F series", "Watch ATV, DTV, CATV, CDTV, SATD, and IPTV" | Üçüncü taraf raporu: hedefimizle aynı seri ve firmware'de `SetSource(0)` ve `SetChannel` kullanan bir uygulama | SamyGO (root) ortamı ve sistem izni isteyen `config.xml`; "SATD" ile `SetChannel` testi ayrıca belgelenmemiş |
| Aynı kod: `minor = 65534; … windowPlugin.SetChannel(parseInt(chan), parseInt(minor))` | Dijital kanalda `minor = 65534`, analogda `1` | Satır karasal/kablo olabilir |
| UPnP çıktısı: `<ChType>DTV</ChType><MajorCh>8</MajorCh><MinorCh>65534</MinorCh><PTC>48</PTC>` (K7, 2012) | Televizyonun DVB kanalını `major = kanal no, minor = 65534` ile sakladığı | Örnekler DTV tipinde; uydu örneği bulunamadı |
| Tizen `channelType = "SDTV"`, `satelliteId = "TURKSAT_42E"` (K8) | Samsung'da `SDTV` uydu demektir | Orsay'daki `CHANNEL_TYPE_SDTV=8`, `SOURCE_SDTV=7` için **çıkarım** |

**DVB'de major/minor:** `major` ekrandaki kanal numarası, `minor` 65534 (`0xFFFE`). *Üçüncü taraf raporu; uydu için
Henüz doğrulanamadı.* Kodda sabit yazılmamalı: önce `getCurrentChannel()` ve listeden gelen `minor` aynen
kullanılmalı, 65534 yalnız yedek olmalı.

DVB-S'in **çalışmadığını** söyleyen bir kaynak da bulunamadı.

---

## 6. Önerilen deneme sırası

**Liste**
1. SEF: `FindChannel(0, m)`, `m = 0..24` → `GetChannel_Size()` → `GetChannel_*` (tip dahil)
2. `webapis.tv.channel.getChannelList(ok, err, m, 0, 5000)`, `m = 0..4`
3. Aynı yöntemler eski `SAMSUNG-INFOLINK-WINDOW` nesnesinde
4. `tuneUp(FAVORITE)` ile gezip `getCurrentChannel()` kayıtlarından liste biriktirme

**Kanal değiştirme**
1. `webapis.tv.channel.tune({major, minor}, …, 0)` — değerler listeden aynen
2. SEF `SetChannel(major, minor)`, sonra `minor = 65534`
3. Eski `WINDOW.SetChannel`
4. `SetChannel_Seek(3|4, 0)`
5. `SetChannel_PTC(ptc)` — uyduda PTC'nin tekilliği bilinmiyor, son seçenek

Her adım `getCurrentChannel()` ve 101/103/113/116 olaylarıyla denetlenmeli; geri çağrı tek başına yeterli değil.

**Pencere**
1. Hiçbir çağrı yapmadan şeffaf `body` (tam ekran yayın + üst katman)
2. Kaynak 0–14 dışındaysa `SetSource(0)`, olmazsa `SetPreviousSource()`
3. `webapis.tv.window.setRect(...)`, sonra SEF `SetScreenRect` (960×540), sonra 1280×720 denemesi
4. `sf.service.PIG.show(divId)`

Çıkışta: `SetScreenRect(-1, 0, 0, 0)` ve başlangıçtaki kaynağın geri yüklenmesi.

---

## 7. Bulunamayanlar ve açık sorular

- `FindChannel` ve `GetChannel_*` için resmî belge; uydu `TV_MODE` değeri
- F8000 / 1136.0 içindeki `webapis.js` sürümü
- Orsay uygulamasının DVB-S kanalını listelediğini veya açtığını gösteren açık cihaz kaydı
- "US and Korea only" notunun Türkiye firmware'inde teknik karşılığı
- Açık olmayan kanalın program saatleri (4.1), şifreli kanal olayı, ikinci tuner/PIP penceresi
- `Security Type` etiketlerinin develop hesabıyla yüklenen uygulamaya etkisi
- `samsungdforum.com` konuları (fillEPG'nin bağlantısı dahil) okunamadı
