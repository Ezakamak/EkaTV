# EkaTV

Samsung'un desteğini bıraktığı 2011–2015 Orsay televizyonlar için açık kaynaklı televizyon arayüzü projesi.
[English](README.md)

**Durum: başlangıç aşaması.** Teşhis uygulaması gerçek bir UE46F8000'de uydu kanallarını okudu, canlı yayını arayüzün
arkasında gösterdi ve kanal değiştirdi. Ana uygulamanın 0.5.x sürümü de aynı televizyonda çalıştı; ses için Smart Hub'ın ilk ekranına sabitlenip oradan açılmalı. 0.6 ile gelen yeni ana ekran
televizyonda daha doğrulanmadı. GitHub'da henüz sürüm yok; aşağıdaki kurulum komutu sürüm yayınlanınca çalışır.

| Parça | Durum |
|---|---|
| EkaTV Diagnostics | UE46F8000'de çalıştı |
| Otomatik başlatma (ticker) | Çalışmıyor: `ticker=y` bu Avrupa UE46F8000'e kurulmuyor |
| iPhone kurulum aracı | iPhone'dan televizyona paket yükledi |
| EkaTV ana uygulama | UE46F8000'de çalıştı (0.5.x). 0.6 ile gelen yeni ana ekran televizyonda daha doğrulanmadı. "Diğer Uygulamalar"dan açılınca ses gelmiyor; ilk ekrana sabitle |
| [iPhone kumandası](apps/ios-remote/README.md) | 2010–2013 model Samsung akıllı televizyonlar için. UE46F8000'e bağlanıyor, tuşlar çalışıyor; televizyondan kanal listesi alma gerçek televizyonda denenmedi |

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

Ana ekrandaki bilgileri televizyon doğrudan kaynağından alır, arada sunucumuz yoktur. Üçü de Ayarlar'dan kapatılır:

- **Haberler** (açık gelir): BBC News Türkçe, Euronews ve CNN Türk'ün RSS akışları; yalnız ana ekran açıkken, günde en çok yarım megabayt.
- **Maçlar:** takımını seçmeden hiçbir istek gitmez. Skorlar ESPN ve FIFA'nın belgelenmemiş adreslerinden gelir; resmî bir hizmet değildir, bir gün kapanabilir.
- **Hava durumu:** ilini seçince yalnız o ilin koordinatı [Open-Meteo](https://open-meteo.com)'ya gider (veri: CC BY 4.0).

Müzik ve veri kaynaklarının lisansları: [THIRD_PARTY.md](THIRD_PARTY.md).

## Belgeler

[Kurulum](INSTALLATION.md) · [Sorun giderme](TROUBLESHOOTING.md) · [Televizyon testleri](HARDWARE_TESTS.md) ·
[Uyumluluk](COMPATIBILITY.md) · [Mimari](ARCHITECTURE.md) · [Yol haritası](ROADMAP.md) · [Katkı](CONTRIBUTING.md) ·
[Güvenlik](SECURITY.md) · [Üçüncü taraf içerik](THIRD_PARTY.md) · [Araştırma](docs/research/)

Lisans: MIT. Samsung ile bağlantısı yoktur; Samsung SDK dosyaları depoda bulunmaz.
