# Mimari

```
apps/diagnostics        teşhis uygulaması (ekranlar ve test akışı)
apps/ticker-test        Auto Ticker denemesi
packages/core           platformdan bağımsız: sonuçlar, kara kutu, tuş yönlendirme, kanal modeli, ağ sınıflama
packages/ui             sanal liste, kar ve temel stiller
packages/platform-orsay Samsung eklentileriyle konuşan tek katman
packages/platform-browser  tarayıcı simülatörü; ZIP'e girmez
tools/build             derleme, ZIP yazıcı, paket denetimi, ikonlar
tools/installer         iPhone / a-Shell kurulum aracı
design                  uygulama simgeleri ve yılbaşı çizimlerini üreten betikler
```

`apps/<ad>/app.json` hangi dosyaların tek `app.js` içinde birleşeceğini söyler. Modül yükleyici yoktur; her şey `EKA`
nesnesinin altındadır. `apps/ekatv` uydu erişimi gerçek televizyonda
doğrulandıktan sonra eklendi; yayını kapatmaz, bütün ekranlarını saydam sayfanın üstüne çizer.

## Kararlar

- **ES5, bağımlılık yok.** Motor 2013 WebKit'i. `check.js` ES5 dışı sözdizimini, eski motorda bulunmayan API ve CSS'i reddeder.
- **ASCII çıktı.** Bazı modeller `.js` dosyasını Latin-1 okuyor; Türkçe karakterler `\uXXXX` olarak yazılır.
- **1280x720 düzen.** Samsung'un 2013 için belgelediği en yüksek uygulama çözünürlüğü.
- **`srcctl=n`.** `y` olduğunda televizyon açılışta yayını bırakıp medya kaynağına geçer.
- **Geri okuyarak doğrulama.** `tune` başarı bildirse bile aktif kanal hedefe dönmeden sonuç "geçti" olmaz.
- **Yedekli yöntemler.** Liste: SEF, sonra webapis. Kanal: webapis, SEF, eski eklenti. Hangisinin çalıştığı raporlanır.
- **İki dosya.** Her kayıt dosyayı baştan yazar. Ayarlar ve favoriler küçük dosyada, haber, maç ve hava `onbellek.json`'dadır. Yazarken
  elektrik kesilirse açılışta alınan yedek kullanılır.
- **Kara kutu.** Riskli çağrıdan önce diske iz yazılır. Televizyon donarsa sonraki açılışta o adım yazılır ve atlanır.
- **Simülatör API düzeyinde.** Tarayıcıda gerçek `platform-orsay` kodu çalışır, yalnızca Samsung nesneleri sahtedir. TV
  paketinde sahte kanal bulunması derlemeyi durdurur.
- **Exit engellenmez, ses tuşları kaydedilmez.** Ses her zaman televizyondadır. Çıkışta pencere ve kaynak geri yüklenir.
- **Ağ istekleri seyrek ve kendi kaynağından.** Haber, maç ve hava cevapları saklanır, her kaynağın bekleme süresi vardır; haberlerde günlük
  sınır da bulunur.
  Çözülemeyen cevapta ekrana hiçbir şey yazılmaz; eskimiş skor canlı gibi görünmez.
- **Hareketli süs en önde durur.** Eski WebKit, hareketli bir katmandan sonra çizilen her konumlu kutuyu ayrı belleğe alır. Lamba,
  maytap ve kar bu yüzden `#home` içinde en sondadır; kartların büyümesi de geçişsizdir. Kar kendi hızını ölçer, televizyon zorlanırsa azalır.
- **Müzik yayını durdurur.** Televizyonda tek oynatıcı var; çalarken kaynak MEDIA olur, her çıkış yolunda yayın kaynağı geri alınır.
- **Sanal liste.** Kaç kanal olursa olsun DOM'da görünen satır kadar düğüm durur.
