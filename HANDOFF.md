# Devir notu

**Nerede kaldık:** Diagnostics UE46F8000'de geçti (bkz. `HARDWARE_TESTS.md`). Ana uygulama `apps/ekatv` televizyonda
çalışıyor. "Diğer Uygulamalar"dan açılınca ses yok; denenen dört yöntem işe yaramadı ve kaldırıldı, ilk ekrana sabitleyip oradan açmak çözüyor. GitHub Release henüz yok; paketler elle veriliyor.

**Logolar:** `node tools/logos/hazirla.js`, sonra `node tools/build/build.js --logolar`. Kullanıcıya giden paket budur; yayınlanan pakete ve depoya logo girmez. Eksikleri tamamlamak için kullanıcıdan Ayarlar > Kanal adlarını gönder dosyası bekleniyor.

**EkaTV 0.5.0** (kanal menüsü, gizleme, hatırlatma, köşede saat) kullanıcıya verildi, televizyondan sonuç gelmedi.

**iPhone kumandası** (`apps/ios-remote`): 0.1.0 gerçek televizyonda çalışıyor, kullanıcı söyledi. 0.2.0 kanal listesini
televizyondan alır; `swift test` 9/9 geçti, uygulama kodu Linux'ta yalnız sözdizimi olarak denetlendi. Azure 80 numaralı
çalıştırma geçti (arayüz sınamaları, 18 tuş, liste alma, imza) ve IPA kullanıcıya verildi. "Televizyon bekleniyor" kartının
görüntüsü yakalanamadı, gözle görülmedi. Gerçek televizyonda denenmedi.

**Sıradaki iş: Siri, Denetim Merkezi, kilit ekranı ve ana ekran düğmeleri.** Kullanıcı istedi, kod yazılmadı. Bulunanlar:

- `TVLink` ve `RemoteModel` uygulama açıkken yaşar. Arka plandaki eylem için bağlan, izin yanıtını bekle, tuşları 0,2 sn
  arayla gönder, yanıtı bekle, kapat diyen ayrı ve kısa bir gönderici gerekir. Yanıt gelmeden "oldu" deme.
- Televizyon telefonu `kimlik` değeriyle tanır. Eklenti aynı `kimlik` ve `adres` ile bağlanmazsa televizyon yeniden onay ister.
- Bu ikisi ve kanal listesi `UserDefaults.standard` içinde; eklenti onları okuyamaz. App Group ya da ortak anahtarlık grubu
  gerekir. Ortak anahtarlık daha az imza işi gibi duruyor ama doğrulanmadı.
- Eklenti ayrı bundle kimliği ve ayrı ad hoc profil ister. `scripts/imza.py` ve `azure-pipelines.yml` şu an yalnız
  `net.ekatech.ekatv` için yazılı; `dogrula` eklentiyi de denetlemeli.
- Eylem varsayılan olarak eklentinin sürecinde çalışır. `LiveActivityIntent` ve `AudioPlaybackIntent` uygulamanın sürecine
  alır, ama iOS 18'de bunun değiştiğini bildirenler var. Gerçek iPhone'da denenmeli.
- Eklentiler yerel ağ iznini genelde uygulamayla paylaşır (forumda aktarılan Apple sözü; TN3179'un ilgili bölümü okunmadı).
- Denetim Merkezi düğmeleri iOS 18 ister; uygulamanın alt sınırı iOS 17.
- Hazır Siri cümlesinde uygulama adı geçmeli: "EkaTV ile NTV aç" gibi. Kullanıcıya önce "Hey Siri, NTV'yi aç" dendi, düzeltilmeli;
  tam o cümle için kullanıcının Kestirmeler'de o adla bir kestirme yapması gerekir. Türkçe cümleler denenmedi.
- Bu eski bağlantıyla televizyon açılamaz, yalnız kapatılır. "Televizyonu aç" düğmesi koyma.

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
