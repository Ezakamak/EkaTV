# Yol haritası

| Aşama | Durum |
|---|---|
| P0 Donanım fizibilitesi | Bitti: UE46F8000'de doğrulandı |
| P1 Diagnostics | Televizyonda çalıştı |
| P2 iPhone kurulumu | iPhone + a-Shell ile paketler televizyona yüklendi |
| P3 Uydu ve canlı yayın kontrolü | Okuma, kanal açma, yayın üstü menü doğrulandı; EPG boş |
| P4 Otomatik başlatma | **Kapandı:** `ticker=y` UE46F8000'e kurulamıyor; root'suz yol yok |
| P5 Ana arayüz | İlk sürüm televizyonda çalışıyor; ses için ilk ekrana sabitlenmeli. 0.4.0 tür kartları ve yeni bilgi paneli, 0.3.0 tür, favori sıralama ve hava durumu ekledi (televizyonda denenmedi). Eksik: logo |
| P6 Ek özellikler | M3U, radyo, telefon kumandası (televizyonda çalıştı; kanal listesi alma denenmedi) |

## Otomatik başlatma olmazsa

1. Smart Hub'da EkaTV'yi ilk sıraya koyup tek tuşla açma
2. iPhone'dan TCP 55000 eski uzaktan kumanda protokolüyle açma (araştırıldı, denenmedi)

Servis menüsü veya otel modu değişiklikleri kapsam dışıdır.
