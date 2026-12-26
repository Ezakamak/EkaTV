# Devir notu

**Nerede kaldık:** v0.1.0 kodu hazır. Kurulum komutu ancak GitHub Releases'te v0.1.0 yayınlanınca çalışır. Sonraki adım
UE46F8000'den gelecek ilk rapor; bundan sonraki her karar ona bağlı.

**Rapor gelince:** `HARDWARE_TESTS.md` içindeki karar tablosunu uygula, sonucu aynı dosyaya ve `COMPATIBILITY.md`'ye yaz.
Önce şu satırlara bak: `C.tam`, `B.liste`, `B.modlar`, `B.degistir`, `A.webapis`, `F.upnp`.

**Bilinen belirsizlikler**

- Samsung belgesi uygulama içinde canlı yayını "US and Korea only" diye sınırlıyor. Üçüncü taraf örnekler aksini gösteriyor.
- `FindChannel` için uydu modu belgesiz; uygulama 0–15 arasını yoklar.
- `SetScreenRect` tabanı 960x540 mı 1280x720 mi, kaynaklar çelişiyor; uygulama üçünü de sorar.
- Eşitlemenin diğer uygulamaları silmesi üçüncü taraf bilgisidir.
- `apps/ekatv` yok; P3 doğrulanmadan yazılmayacak.

**Yeni sürüm:** `package.json` içindeki `version` ve `releaseDate`, `ekatv_install.py` içindeki `INSTALLER_VERSION`,
`docs/release-notes.md` ve `CHANGELOG.md` güncellenir; `npm run all && npm run test:e2e`; `vX.Y.Z` etiketi gönderilir
veya GitHub'da bu adla sürüm açılır. Release iş akışı testleri çalıştırıp dosyaları ekler.

**Tuzaklar:** a-Shell komut satırı `&&` desteklemiyor. a-Shell'de ikinci bir Python süreci başlatma. Eklenti nesnelerine
`display:none` verme. Tuşları `onShow` öncesinde kaydetme.
