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
| Kanal listesini okuma | **Televizyonda doğrulandı**: `FindChannel(0, 0)`, 1,4 sn. Bazı kayıtların adı boş |
| Kanal değiştirme | **Televizyonda doğrulandı**: `webapis.tv.channel.tune`, aktif kanal geri okundu, görüntü gözle doğrulandı |
| Saydam arayüz altında yayın | **Televizyonda doğrulandı** (gözle); "US and Korea only" notu bu cihazda engel olmadı |
| Küçük yayın penceresi | **Televizyonda doğrulandı**: `webapis.tv.window.setRect` |
| Açık kanalın EPG'si | Çağrı var ama denenen kanalda boş döndü (`title=-1`, 0 program) |
| Diğer kanalların EPG'si | UPnP'de `GetCurrentProgramInformationURL` var; bu televizyonda daha çağrılmadı |
| Şifreli / radyo / favori bilgisi | Belgelenmiş alan bulunamadı |
| Ticker ile otomatik başlatma | Kurulamadı: `ticker=y` olan paket reddedildi |
| Modern HTTPS | **Televizyonda doğrulandı**: github.com, google.com, example.com açıldı; httpbin.org açılmadı |
| Medya oynatma | **Televizyonda doğrulandı**: SEF Player ile MP4, MP3 ve HLS; paketteki MP3 de çalıyor. Oynarken yayın durur |
| EkaTV ana uygulaması | **Televizyonda çalıştı** (0.2.0–0.5.x); 0.6 ile gelen ana ekran daha doğrulanmadı. "Diğer Uygulamalar" sayfasından açılınca yayın sesi gelmiyor, ilk ekrana sabitlenip oradan açılınca geliyor |

Kaynaklar: [docs/research](docs/research/).
