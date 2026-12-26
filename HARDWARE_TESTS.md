# Televizyon testleri

Kural: Hatasız dönen API çağrısı başarı değildir. Kanal işlemleri aktif kanal geri okunarak, görüntü ve ses kullanıcıya
sorularak doğrulanır. Raporda `*` işaretli satırlar kullanıcı cevabıdır.

## Tur 1: fizibilite

Ön koşul: bir uydu kanalı açık, ses duyulur düzeyde.

- [ ] Rehberli test baştan sona bitti
- [ ] Rapor telefona ulaştı
- [ ] Exit ile çıkınca yayın normal döndü (sonraki açılışta uygulama sorar)
- [ ] Emby ve Media Station X hâlâ duruyor mu?

| Kod | Soru | Neye karar verir |
|---|---|---|
| `C.tam` | Uygulama arkasında uydu yayını görünüyor mu? | Projenin temel modeli |
| `B.liste` | Kayıtlı kanallar okunuyor mu, izlenen kanal içinde mi? | Kendi kanal menümüz |
| `B.degistir`, `B.goruntu` | Listeden kanal açılıyor ve görüntü geliyor mu? | Kendi kanal menümüz |
| `C.kucuk` | Küçük pencere doğru yere oturuyor mu, hangi koordinat tabanıyla? | Ana ekrandaki canlı önizleme |
| `C.menu` | Menü açılınca yayın kesiliyor mu? | Yayın üstü arayüz |
| `D.*` | Hangi tuşlar geliyor, basılı tutma ve bırakma var mı? | Etkileşim tasarımı |
| `F.https` | Hangi HTTPS sunucularına bağlanılıyor? | Logo, hava durumu, EPG kaynağı |
| `F.upnp` | TV'nin kendi servisinde kanal işlemleri var mı? | SEF çalışmazsa yedek yol |

## Karar tablosu

| Sonuç | Sonraki adım |
|---|---|
| Yayın, liste ve kanal değiştirme geçti | P5: ana arayüze başla |
| Yayın geçti, liste kaldı | Kanal +/- ile gezip liste biriktirme; UPnP listesi |
| Liste geçti, listeden açma kaldı | `SetChannel` argümanlarını rapordaki gerçek `major/minor` ile düzelt; UPnP `SetMainTVChannel` |
| Yayın hiç görünmüyor | `srcctl` / `fullwidget` bileşimlerini ayrı paketlerle dene |

## Tur 2: otomatik başlatma (isteğe bağlı)

`--ticker` ile kur; "Otomatik Altyazı" seçeneği açılabiliyor mu bak; açılıyorsa televizyonu kapatıp aç. Uygulama her
açılışın saatini kaydeder.

## Sonuçlar

Henüz gerçek cihaz raporu yok.
