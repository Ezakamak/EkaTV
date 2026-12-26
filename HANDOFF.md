# Devir notu

**Nerede kaldık:** Diagnostics UE46F8000'de geçti (bkz. `HARDWARE_TESTS.md`). Ana uygulama `apps/ekatv` televizyonda
çalışıyor. "Diğer Uygulamalar"dan açılınca ses yok; denenen dört yöntem işe yaramadı ve kaldırıldı, ilk ekrana sabitleyip oradan açmak çözüyor. GitHub Release henüz yok; paketler elle veriliyor.

**Logolar:** `node tools/logos/hazirla.js`, sonra `node tools/build/build.js --logolar`. Kullanıcıya giden paket budur; yayınlanan pakete ve depoya logo girmez. Eksikleri tamamlamak için kullanıcıdan Ayarlar > Kanal adlarını gönder dosyası bekleniyor.

**Rapor gelince:** `HARDWARE_TESTS.md` içindeki karar tablosunu uygula, sonucu aynı dosyaya ve `COMPATIBILITY.md`'ye yaz.
Önce şu satırlara bak: `C.tam`, `B.liste`, `B.modlar`, `B.degistir`, `A.webapis`, `F.upnp`.

**Bilinen belirsizlikler**

- Bazı kanal kayıtlarının adı boş; açılınca ad gelip gelmediği bilinmiyor (`data.js` `learn`).
- EPG çağrıları denenen kanalda boş döndü. Başka kanalda veya biraz bekleyince gelir mi, bilinmiyor.
- Uygulama açıkken Menu ve Source tuşlarının televizyonun kendi menüsünü açtığı denenmedi.
- Ana ekrandaki geçişlerin bu işlemcide ne kadar akıcı olduğu ölçülmedi.
- Eşitlemenin diğer uygulamaları silmesi üçüncü taraf bilgisidir.

**Yeni sürüm:** `package.json` içindeki `version` ve `releaseDate`, `ekatv_install.py` içindeki `INSTALLER_VERSION`,
`docs/release-notes.md` ve `CHANGELOG.md` güncellenir; `npm run all && npm run test:e2e`; `vX.Y.Z` etiketi gönderilir
veya GitHub'da bu adla sürüm açılır. Release iş akışı testleri çalıştırıp dosyaları ekler.

**Tuzaklar:** a-Shell komut satırı `&&` desteklemiyor. a-Shell'de ikinci bir Python süreci başlatma. Eklenti nesnelerine
`display:none` verme. Tuşları `onShow` öncesinde kaydetme.
