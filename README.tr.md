# EkaTV

Samsung'un desteğini bıraktığı 2011–2015 Orsay televizyonlar için açık kaynaklı televizyon arayüzü projesi.
[English](README.md)

**Durum: başlangıç aşaması.** Teşhis uygulaması gerçek bir UE46F8000'de uydu kanallarını okudu, canlı yayını arayüzün
arkasında gösterdi ve kanal değiştirdi. Ana uygulama da aynı televizyonda çalışıyor; ses için Smart Hub'ın ilk ekranına sabitlenip oradan açılmalı. GitHub'da
henüz sürüm yok; aşağıdaki kurulum komutu sürüm yayınlanınca çalışır.

| Parça | Durum |
|---|---|
| EkaTV Diagnostics | UE46F8000'de çalıştı |
| Otomatik başlatma (ticker) | Çalışmıyor: `ticker=y` bu Avrupa UE46F8000'e kurulmuyor |
| iPhone kurulum aracı | iPhone'dan televizyona paket yükledi |
| EkaTV ana uygulama | UE46F8000'de çalışıyor. "Diğer Uygulamalar"dan açılınca ses gelmiyor; ilk ekrana sabitle |
| [iPhone kumandası](apps/ios-remote/README.md) | UE46F8000'e bağlanıyor, tuşlar çalışıyor; televizyondan kanal listesi alma gerçek televizyonda denenmedi |

İlk hedef cihaz: **UE46F8000**, firmware T-FXPDEUC-1136.0, dahili DVB-S2.

## Kurulum

Sürüm yayınlandığında: iPhone'da a-Shell'i aç ve şu satırı yapıştır:

```
python3 -c "import urllib.request as u;exec(u.urlopen('https://github.com/Ezakamak/EkaTV/releases/latest/download/ekatv-install.py').read())"
```

Adım adım anlatım: [INSTALLATION.md](INSTALLATION.md). **Önce oradaki Emby / Media Station X uyarısını oku.**

## Uygulama neye dokunmaz

Kanal taraması yapmaz; kanal listesini, frekansları, LNB ve DiSEqC ayarlarını değiştirmez. Root, firmware ya da servis
menüsü gerektirmez. Telemetri yoktur; rapor yalnızca senin telefonuna gider.
Hava durumunu açarsan seçtiğin ilin koordinatı [Open-Meteo](https://open-meteo.com)'ya gönderilir (veri: CC BY 4.0); varsayılan kapalıdır.

## Belgeler

[Kurulum](INSTALLATION.md) · [Sorun giderme](TROUBLESHOOTING.md) · [Televizyon testleri](HARDWARE_TESTS.md) ·
[Uyumluluk](COMPATIBILITY.md) · [Mimari](ARCHITECTURE.md) · [Yol haritası](ROADMAP.md) · [Katkı](CONTRIBUTING.md) ·
[Güvenlik](SECURITY.md) · [Araştırma](docs/research/)

Lisans: MIT. Samsung ile bağlantısı yoktur; Samsung SDK dosyaları depoda bulunmaz.
