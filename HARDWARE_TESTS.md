# Televizyon testleri

Kural: Hatasız dönen API çağrısı başarı değildir. Kanal işlemleri aktif kanal geri okunarak, görüntü ve ses izleyene
sorularak doğrulanır. Raporda `*` işaretli satırlar izleyenin cevabıdır.

## Diagnostics raporu neyi gösterir

| Kod | Soru |
|---|---|
| `C.tam` | Uygulama arkasında uydu yayını görünüyor mu? |
| `B.liste` | Kayıtlı kanallar okunuyor mu, izlenen kanal içinde mi? |
| `B.degistir`, `B.goruntu` | Listeden kanal açılıyor ve görüntü geliyor mu? |
| `C.kucuk` | Küçük pencere doğru yere oturuyor mu, hangi koordinat tabanıyla? |
| `C.menu` | Menü açılınca yayın kesiliyor mu? |
| `D.*` | Hangi tuşlar geliyor, basılı tutma ve bırakma var mı? |
| `F.https` | Hangi HTTPS sunucularına bağlanılıyor? |
| `F.upnp` | Televizyonun kendi servisinde kanal işlemleri var mı? |

Başka bir modelde denediysen raporu paylaşman çok işe yarar; önce [CONTRIBUTING.md](CONTRIBUTING.md) dosyasına bak.

## Sonuçlar: UE46F8000 (2013), firmware T-FXPDEUC-1136.0

### Diagnostics 0.1.0, 26.12.2026

`C.tam C.ses C.menu C.kucuk C.geri B.aktif B.liste B.degistir B.goruntu B.don C.cikis` geçti; donan adım yok.

- Kanal listesi: SEF mod 0 ve mod 4 aynı listeyi verdi. Bazı kayıtların adı boş.
- Kanal açma: `webapis.tune`. Aktif kanal 10 ms sonra yeni kanalı bildirdi; görüntü ayrıca gözle doğrulandı.
- EPG: denenen kanalda `getCurrentProgram` `title=-1`, `getProgramList` 0 program.
- Kumanda: 28 tuş geldi. Basılı tutma tekrarı görülmedi. Play/Pause/Stop/RW/FF/Pre-Ch denenmedi.
- Ağ: HTTP ve 4 HTTPS sunucusundan 3'ü açıldı. `F.upnp` bağlanamadı.

### EkaTV ana uygulama

- [x] Uygulama çalışıyor, logolar görünüyor (0.4.0)
- [x] Kanal adları telefona gönderiliyor (0.5.1)
- [x] Ses: "Diğer Uygulamalar"dan açılınca ses gelmiyor, denenen dört yöntem çözmedi. İlk ekrana sabitlenip oradan
  açılınca ses var (0.2.1)
- [ ] Tür kartları, hava durumu, favori taşıma, hatırlatma, köşedeki saat
- [ ] Listede ve ana ekranda gezinme akıcılığı
- [ ] 0.5.2'deki yeni logolar
- [ ] 0.5.3'teki yeni uygulama simgesi

### iPhone kumandası

- [x] Bağlanıyor, tuşlar çalışıyor (0.1.0)
- [ ] Televizyondan kanal listesi alma (0.2.0)

### Otomatik başlatma

`ticker=y` olan paket kurulmadı; başka hiçbir şeyi değişmeden `ticker=n` olan kuruldu. Avrupa televizyonunda aynısını
yaşayanlar: <https://forum.samygo.tv/viewtopic.php?p=54749>. Root olmadan otomatik başlatmanın bilinen bir yolu yok.
