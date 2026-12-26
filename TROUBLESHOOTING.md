# Sorun giderme

| Belirti | Yapılacak |
|---|---|
| a-Shell'de `HTTP Error 404` | Yayınlanmış sürüm bulunamadı. Adresi eksiksiz yapıştırdığından emin ol. |
| `CERTIFICATE_VERIFY_FAILED` | iPhone'un tarih ve saatini otomatiğe al. Sertifika denetimi bilerek kapatılamaz. |
| `Fatal Python error` / `Segmentation fault` | a-Shell'i uygulama değiştiriciden tamamen kapat, yeniden aç, komutu bir kez çalıştır. |
| Port 80 kullanımda | Eski sunucu açık kalmış. a-Shell'i tamamen kapatıp aç. |
| EkaTV'de yayın sesi yok | "Diğer Uygulamalar"dan açılınca televizyon ses vermiyor. EkaTV'yi Smart Hub'ın ilk ekranına sabitle ve oradan aç. |
| Televizyon telefonu bulamıyor | Televizyon iPhone'un ağına bağlı mı? a-Shell ekranda mı? iOS arka plandaki sunucuyu durdurur. |
| Eşitleme sonrası uygulama yok | Smart Hub'dan çıkıp yeniden gir. Olmazsa televizyonu kapatıp aç. |
| Emby / MSX kayboldu | ZIP dosyalarını `a-Shell > TV` klasörüne koy, aracı yeniden çalıştır, tekrar eşitle. |
| "Arkada canlı yayın" sorusunda ekran siyah | Hayır de; uygulama sıradaki yöntemi dener. Hepsi başarısızsa bu da değerli bir sonuçtur. |
| Uygulama dondu | Exit tuşu, olmazsa televizyonu kapatıp aç. Sonraki açılışta donduran adım yazılır ve atlanır. |
| Rapor telefona gitmiyor | Rapor ekranında mavi tuşla telefon IP'sini gir. Olmazsa ilk sayfanın fotoğrafını çek. |
| HTTPS testleri kalıyor, HTTP geçiyor | Beklenen bir durum: 2013 yazılımı güncel TLS veya kök sertifikaları tanımıyor olabilir. |

Media Station X'teki "Status 0" hatasının nedeni kanıtlanmadı. Ağ bölümü aynı sunucuyu HTTP ve HTTPS ile deneyerek
sorunun internet mi yoksa TLS mi olduğunu ayırır.
