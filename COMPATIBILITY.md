# Uyumluluk

"Televizyonda doğrulandı" yalnızca gerçek cihazdan gelen raporla yazılır.

| Seri | Yıl | EkaTV Diagnostics | Not |
|---|---|---|---|
| D | 2011 | Denenmedi | Eski motor; `onShow` ve bazı WebAPI'ler farklı. Hedef değil |
| E | 2012 | Denenmedi | WebAPI belgelere göre var |
| **F** | **2013** | **UE46F8000'de çalıştı (26.12.2026)** | Belgelenen çözünürlük 1280x720 |
| H | 2014 | Denenmedi | Eşitleme menüsü F serisinden farklı |

## UE46F8000 özellik durumu

| Özellik | Durum |
|---|---|
| IP ile uygulama yükleme | **Televizyonda doğrulandı** (iPhone + a-Shell) |
| Kanal listesini okuma | **Televizyonda doğrulandı**: 529 kayıt, `FindChannel(0, 0)`, 1,4 sn. Bazı kayıtların adı boş (raporda 8–40) |
| Kanal değiştirme | **Televizyonda doğrulandı**: `webapis.tv.channel.tune`, aktif kanal geri okundu, kullanıcı onayladı |
| Saydam arayüz altında yayın | **Televizyonda doğrulandı** (kullanıcı onayı); "US and Korea only" notu bu cihazda engel olmadı |
| Küçük yayın penceresi | **Televizyonda doğrulandı**: `webapis.tv.window.setRect` |
| Açık kanalın EPG'si | Çağrı var ama denenen kanalda boş döndü (`title=-1`, 0 program) |
| Diğer kanalların EPG'si | Çağrı bulunamadı |
| Şifreli / radyo / favori bilgisi | Belgelenmiş alan bulunamadı |
| Ticker ile otomatik başlatma | Belgeye göre yalnız ABD ve Kore |
| Modern HTTPS | **Televizyonda doğrulandı**: github.com, google.com, example.com açıldı; httpbin.org açılmadı |
| EkaTV ana uygulaması | **Televizyonda çalışıyor** (kullanıcı bildirdi, 0.2.0). "Diğer Uygulamalar" sayfasından açılınca yayın sesi gelmiyor, ilk ekrana sabitlenip oradan açılınca geliyor |

Kaynaklar: [docs/research](docs/research/).
