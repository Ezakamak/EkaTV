# Kurulum (iPhone ile)

Bilgisayar gerekmez. Yaklaşık 5 dakika sürer.

## Önce oku: Emby ve Media Station X silinebilir

Televizyon eşitleme yapınca, yeni listede olmayan ve `develop` hesabıyla kurulmuş uygulamaları **kaldırabiliyor**.
Başka kullanıcılar bunu bildiriyor; Samsung'un belgelerinde yazmıyor. Kalsınlar istiyorsan ZIP dosyalarını iPhone'da
`a-Shell > TV` klasöründe bırak. Araç onları bulup listeye kendisi ekler ve ekranda gösterir.

## 1. Telefonda

1. Kişisel Erişim Noktası'nı aç. Mobil veri açık olsun.
2. a-Shell'i aç, şu satırı yapıştır ve Enter'a bas:

```
python3 -c "import urllib.request as u;exec(u.urlopen('https://github.com/Ezakamak/EkaTV/releases/latest/download/ekatv-install.py').read())"
```

3. Ekranda bir IP adresi çıkacak (genellikle `172.20.10.1`). **a-Shell açık ve ekranda kalsın.**

## 2. Televizyonda

1. Televizyonu iPhone'un Wi-Fi ağına bağla.
2. Samsung hesabına `develop` ile giriş yap.
3. Smart Hub > Uygulamalar > Diğer Uygulamalar (More Apps) > Seçenekler (Options) > **IP Setting**: telefondaki IP'yi yaz.
4. Yine Seçenekler > **Start App Sync**.
5. Normal bir uydu kanalı aç, sonra **EkaTV Diagnostics**'i başlat.

Parantez içindeki adlar Samsung'un İngilizce belgesindendir; televizyonundaki Türkçe karşılıkları biraz farklı olabilir.

## 3. Test

OK > OK. Sonrasında ekrandaki sorulara Evet / Hayır de. Bitince rapor telefona gelir:
**Dosyalar > iPhone'umda > a-Shell > EkaTV > reports**.

## Kapatma

a-Shell'de `q` yazıp Enter'a bas. Yeniden çalıştırmadan önce a-Shell'i tamamen kapat; arka arkaya Python çalıştırmak
a-Shell'i çökertebiliyor.

## Seçenekler

Satırın sonuna, kapanan tırnaktan sonra eklenir:

| Seçenek | Ne yapar |
|---|---|
| `--ticker` | Ticker Test'i de kurar. **Avrupa modelinde kullanma:** UE46F8000'de kurulumu yarıda kesti |
| `--no-keep` | `TV` klasöründeki eski uygulamaları listeye eklemez |
| `--ip 192.168.1.20` | IP adresini elle verir |
| `--release v0.4.2` | Belirli bir sürümü kurar |

## Kaldırma

Smart Hub > Uygulamalar > Diğer Uygulamalar > Seçenekler > Edit My Apps / Delete.
