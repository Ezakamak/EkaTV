# EkaTV iPhone kumandası

2010–2015 Samsung televizyonları için yerel iPhone uygulaması. Televizyona ek uygulama gerekmez;
Samsung'un eski kumanda protokolünü (TCP 55000) konuşur.

**Gerçek televizyonda henüz denenmedi.** Benzeticide, belgelenmiş yanıtları taklit eden `scripts/sahte_tv.py` ile sınanır.

- Kapalı televizyonu açamaz; açık olan kanalı ve ses seviyesini bilemez.
- "gönderildi" yalnızca televizyon tuşu kabul ettiğini bildirince yazar.
- Kanal listesi elle eklenir ve telefonda durur. Televizyondaki listeye dokunulmaz.
- Yalnızca yerel ağdaki adreslere bağlanır. Hesap, telemetri ve internet bağlantısı yoktur.
- Smart Hub (`KEY_CONTENTS`) ve Çık (`KEY_EXIT`) tuşlarının F serisinde çalıştığı doğrulanmadı.

## Yapı

| Klasör | İçerik |
|---|---|
| `Core/` | Paket düzeni, ağ taraması, kanal listesi, kaydırma; saf Swift, Linux'ta da sınanır |
| `App/` | SwiftUI ekranları ve bağlantı |
| `UITests/` | Sahte televizyonla uçtan uca sınama |

```
cd Core && swift test                      # Mac ya da Linux
brew install xcodegen && xcodegen generate # Mac: EkaTVRemote.xcodeproj
```

`azure-pipelines.yml` elle çalıştırılır: önce sınar, sonra ad hoc IPA üretir. İmza bilgileri Azure'daki
`ios-signing` değişken grubundadır (`ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_PRIVATE_KEY`, `CERTIFICATE_PRIVATE_KEY`); depoda durmaz.
