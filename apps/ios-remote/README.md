# EkaTV iPhone kumandası

2010–2013 model Samsung akıllı televizyonlar için yerel iPhone uygulaması. Televizyona ek uygulama gerekmez;
Samsung'un eski kumanda protokolünü (TCP 55000) konuşur. 2014 ve 2015 modelleri şifreli başka bir yöntem kullanır, desteklenmez.

Bağlantı, tuşlar, ekran yansıtma (görüntü ve ses) ile fotoğraf ve video oynatma gerçek bir UE46F8000 üzerinde doğrulandı; televizyondan kanal listesi alma gerçek televizyonda henüz denenmedi. Benzeticide, belgelenmiş yanıtları taklit eden `scripts/sahte_tv.py` ile sınanır.

- **Televizyonsuz dene:** Televizyon olmadan bütün ekranları gezmek için sanal televizyon. Ekranda "Deneme modu" yazar, ağa hiçbir şey göndermez.
- Türkçe ve İngilizcedir. Telefonun dili ikisi de değilse İngilizce açılır.
- Kapalı televizyonu açamaz; açık olan kanalı ve ses seviyesini bilemez.
- Giden komutu ekrana yazmaz; televizyon yanıt vermezse yazar. Tuşu gönderilmiş saymak için televizyonun kabulünü bekler.
- Kanal listesi telefonda durur. Elle eklenir ya da **Televizyondan al** ile EkaTV'nin gönderdiği listeden alınır (iPhone erişim noktası, kapı 80; yalnız beklerken açıktır). Televizyondaki listeye dokunulmaz.
- Yalnızca yerel ağdaki adreslere bağlanır. Hesap, telemetri ve internet bağlantısı yoktur.
- Smart Hub (`KEY_CONTENTS`) ve Çık (`KEY_EXIT`) tuşlarının F serisinde çalıştığı doğrulanmadı.

## Yapı

| Klasör | İçerik |
|---|---|
| `Core/` | Paket düzeni, ağ taraması, kanal listesi, kaydırma; saf Swift, Linux'ta da sınanır |
| `App/` | SwiftUI ekranları, bağlantı ve iki dilin metinleri (`Localizable.xcstrings`) |
| `Mirror/` | Ekranı televizyona gönderen yayın eklentisi; `MirrorTests/` sahte oynatıcıyla sınar |
| `Shared/` | Uygulama ile eklentinin ortak kodu |
| `UITests/` | Sahte televizyonla uçtan uca sınama; App Store görsellerinin ham ekranları |
| `magaza/` | App Store sayfasının metinleri ve görselleri; `scripts/magaza.py` doldurur |

```
cd Core && swift test                      # Mac ya da Linux
python3 scripts/ceviri_denetle.py          # eksik ya da kullanılmayan çeviri var mı
brew install xcodegen && xcodegen generate # Mac: EkaTVRemote.xcodeproj
```

`azure-pipelines.yml` elle çalıştırılır: önce sınar, sonra telefona kurulacak (ad hoc) IPA'yı üretir ya da App Store Connect'e yükler. İmza bilgileri Azure'daki
`ios-signing` değişken grubundadır (`ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_PRIVATE_KEY`, `CERTIFICATE_PRIVATE_KEY`); depoda durmaz.
