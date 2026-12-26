# EkaTV

Samsung'un desteğini bıraktığı 2011–2015 Orsay televizyonlar için açık kaynaklı televizyon arayüzü projesi.
[English](README.md)

**Durum: donanım fizibilitesi.** Yayında olan şey bir teşhis uygulamasıdır, ürünün kendisi değil. Uydu kanallarına
erişimin gerçek televizyonda çalıştığı **henüz kanıtlanmadı**. Ana arayüze bu kanıt gelmeden başlanmayacak.

| Parça | Durum |
|---|---|
| EkaTV Diagnostics | Kod hazır, simülatörde çalışıyor, televizyonda denenmedi |
| EkaTV Ticker Test | Kod hazır, televizyonda denenmedi; Avrupa'da çalışması düşük olasılık |
| iPhone kurulum aracı | Bilgisayarda uçtan uca denendi, iPhone'da denenmedi |
| EkaTV ana arayüz | Başlanmadı |

İlk hedef cihaz: **UE46F8000**, firmware T-FXPDEUC-1136.0, dahili DVB-S2.

## Kurulum

iPhone'da a-Shell'i aç ve şu satırı yapıştır:

```
python3 -c "import urllib.request as u;exec(u.urlopen('https://github.com/Ezakamak/EkaTV/releases/latest/download/ekatv-install.py').read())"
```

Adım adım anlatım: [INSTALLATION.md](INSTALLATION.md). **Önce oradaki Emby / Media Station X uyarısını oku.**

## Uygulama neye dokunmaz

Kanal taraması yapmaz; kanal listesini, frekansları, LNB ve DiSEqC ayarlarını değiştirmez. Root, firmware ya da servis
menüsü gerektirmez. Telemetri yoktur; rapor yalnızca senin telefonuna gider.

## Belgeler

[Kurulum](INSTALLATION.md) · [Sorun giderme](TROUBLESHOOTING.md) · [Televizyon testleri](HARDWARE_TESTS.md) ·
[Uyumluluk](COMPATIBILITY.md) · [Mimari](ARCHITECTURE.md) · [Yol haritası](ROADMAP.md) · [Katkı](CONTRIBUTING.md) ·
[Güvenlik](SECURITY.md) · [Devir notu](HANDOFF.md) · [Araştırma](docs/research/)

Lisans: MIT. Samsung ile bağlantısı yoktur; Samsung SDK dosyaları depoda bulunmaz.
