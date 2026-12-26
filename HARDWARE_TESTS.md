# Televizyon testleri

Kural: Hatasız dönen API çağrısı başarı değildir. Kanal işlemleri aktif kanal geri okunarak, görüntü ve ses kullanıcıya
sorularak doğrulanır. Raporda `*` işaretli satırlar kullanıcı cevabıdır.

## Tur 1: fizibilite

Ön koşul: bir uydu kanalı açık, ses duyulur düzeyde.

- [x] Rehberli test baştan sona bitti
- [x] Rapor telefona ulaştı
- [x] Exit ile çıkınca yayın normal döndü (sonraki açılışta uygulama sorar)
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

### 26.12.2026, UE46F8000, Diagnostics 0.1.0

`C.tam C.ses C.menu C.kucuk C.geri B.aktif B.liste B.degistir B.goruntu B.don C.cikis` geçti; donan adım yok. Karar: P5.

- Kanal listesi: SEF mod 0 ve mod 4 aynı 529 kaydı verdi, bütün tipler 8 (SDTV). 8–40 arası kayıtların adı boş.
- Kanal açma: `webapis.tune`. Aktif kanal 10 ms sonra yeni kanalı bildirdi; bu, görüntünün geldiğini tek başına
  kanıtlamaz, görüntüyü kullanıcı onayladı.
- EPG: `getCurrentProgram` `title=-1`, `getProgramList` 0 program.
- Kumanda: 28 tuş geldi. Basılı tutma tekrarı görülmedi (`D.tekrar` 0). Play/Pause/Stop/RW/FF/Pre-Ch denenmedi.
- Ağ: HTTP ve 4 HTTPS sunucusundan 3'ü açıldı. `F.upnp` bağlanamadı.
- Yanıtlanmayan: Emby eşitlemeden sonra duruyor mu?

## Tur 3: ana uygulama

0.2.0, 26.12.2026: kullanıcı uygulamanın çalıştığını bildirdi; tek tek maddeler ayrıca onaylanmadı.

- [ ] 0.3.0: Türler sekmesi doğru mu, il seçince ana ekranda derece çıkıyor mu, favori taşıma çalışıyor mu?
- [x] 0.4.0: Logolar televizyonda görünüyor (kullanıcı bildirdi).
- [x] iPhone kumandası 0.1.0: bağlanıyor, tuşlar çalışıyor (kullanıcı bildirdi)
- [ ] iPhone kumandası 0.2.0: Televizyondan al ile kanal listesi geliyor mu?
- [ ] 0.5.0: Yeşil tuş menüsü, gizleme, hatırlatma sorusu saatinde geliyor mu, köşedeki saat doğru mu?
- [ ] 0.4.2: Listede logolar gezerken takılıyor mu? Ayarlar > Kanal adlarını gönder dosyayı telefona yazıyor mu?
- [ ] 0.4.1: Listede ilk Tamam kanalı açıp listeyi bırakıyor mu, ikinci Tamam kapatıyor mu?
- [ ] 0.4.0: Ana ekranda Türler satırı akıcı mı, bilgi panelinde sıradaki kanallar doğru mu?
- [x] Ses (0.2.1): "Diğer Uygulamalar"dan açılınca dört yöntemin **hiçbiri** ses getirmedi (sessizi kaldır, kaynağı yenile,
  kanalı yeniden aç, komşu kanala gidip dön). EkaTV Smart Hub'ın ilk ekranına sabitlenip oradan açılınca ses var.
- [x] Ticker Test 0.2.1: **kurulamadı.** Televizyon paketi indirdi, kurulum hatası verdi, listedeki sonraki uygulamayı
  istemedi. Aynı liste Ticker Test olmadan kuruldu.
- [x] **Kesin test:** Çalışan EkaTV paketinin yalnızca `ticker` değeri `y` yapıldı; çözünürlük (1280x720) ve diğer her
  ayar aynı, kod bayt bayt aynı. `ticker=y` paketi **kurulmadı**, `ticker=n` olan kuruldu. Yani engel tek başına `ticker`.
  Avrupa televizyonunda aynısını yaşayanlar: <https://forum.samygo.tv/viewtopic.php?p=54749>.
- **Sonuç:** Bu cihazda root olmadan otomatik başlatmanın bilinen bir yolu yok. P4 kapandı.

- [ ] Açılışta ana ekran geliyor, arkada yayın kesilmeden sürüyor
- [ ] Kartlar arasında gezinme akıcı
- [ ] OK ile kanal listesi, listeden kanal açma
- [ ] Kanal +/- ve rakamla kanal
- [ ] Favori ekleme; uygulamayı kapatıp açınca favori duruyor
- [ ] Exit sonrası normal yayın
