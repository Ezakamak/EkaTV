# Uyumluluk

"Televizyonda doğrulandı" yalnızca gerçek cihazdan gelen raporla yazılır.

| Seri | Yıl | EkaTV Diagnostics | Not |
|---|---|---|---|
| D | 2011 | Denenmedi | Eski motor; `onShow` ve bazı WebAPI'ler farklı. Hedef değil |
| E | 2012 | Denenmedi | WebAPI belgelere göre var |
| **F** | **2013** | **Denenmedi, öncelikli hedef (UE46F8000)** | Belgelenen çözünürlük 1280x720 |
| H | 2014 | Denenmedi | Eşitleme menüsü F serisinden farklı |

## UE46F8000 özellik durumu

| Özellik | Durum |
|---|---|
| IP ile uygulama yükleme | Kullanıcı bildirdi (Emby, Media Station X) |
| Kanal listesini okuma | Kaynak kodunda mevcut; uydu için henüz doğrulanamadı |
| Kanal değiştirme | Dokümantasyonda ve kaynak kodunda mevcut; uydu için henüz doğrulanamadı |
| Saydam arayüz altında yayın | Dokümantasyonda mevcut, ancak "US and Korea only" notuyla. Henüz doğrulanamadı |
| Küçük yayın penceresi | Dokümantasyonda mevcut; henüz doğrulanamadı |
| Açık kanalın EPG'si | Dokümantasyonda mevcut; henüz doğrulanamadı |
| Diğer kanalların EPG'si | Çağrı bulunamadı |
| Şifreli / radyo / favori bilgisi | Belgelenmiş alan bulunamadı |
| Ticker ile otomatik başlatma | Belgeye göre yalnız ABD ve Kore |
| Modern HTTPS | Henüz doğrulanamadı |

Kaynaklar: [docs/research](docs/research/).
