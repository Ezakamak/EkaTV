# Yılbaşı görselleri

Ana ekrandaki dalları, karı, kar tanelerini ve müzik çalarken görünen kış gecesini üretir. Fotoğraf ya da hazır çizim
kullanılmaz; her şey bu betiklerle çizilir, sonuç her seferinde aynıdır.

```
pip install numpy scipy pillow imagequant
cd design/yilbasi
python3 dallar.py && python3 kar.py && python3 gece.py
```

Dosyalar `apps/ekatv/assets` klasörüne yazılır. Başka yere yazmak için: `CIKTI=/tmp/deneme python3 dallar.py`.

Parlaklık: `dallar.py` içindeki `aksam_dali(guc, lamba)` dalları ve lambaları, `cizici.py` içindeki `aksam(guc)` kartların
üstündeki ve alttaki karı koyulaştırır. Lambaların yeri `dallar.py`'deki `TARIF`'te ve `festive.js`'teki `LAMPS`'te aynı olmalı.
