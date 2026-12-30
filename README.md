# GÖKVATAN — 3D Türk Uçuş Simülatörü

TAI KAAN (TF-X), Baykar KIZILELMA SİHA ve TCG Anadolu (L400) ile geliştirilmiş 3D açık dünya uçuş simülatörü.

## Windows `.exe` Dosyası Nasıl Alınır? (GitHub Actions)

Bu depo, kod GitHub'a gönderildiğinde otomatik olarak Windows `.exe` dosyası (hem **Portable / Taşınabilir** hem **Setup / Kurulum**) üreten bir GitHub Actions iş akışı içerir.

1. Aşağıdaki **GitHub** düğmesiyle projeyi kendi GitHub depona gönder.
2. GitHub'da deponun **Actions** sekmesini aç.
3. **Build Windows EXE (GOKVATAN)** iş akışının tamamlanmasını bekle (gerekirse **Run workflow** ile manuel başlat).
4. İş akışı bitince alt kısımdaki **Artifacts** bölümünden **`GOKVATAN-Windows-EXE`** dosyasını indir ve ZIP içinden `GOKVATAN-Portable-1.0.0-x64.exe` veya `GOKVATAN-Setup-1.0.0-x64.exe` dosyasını çalıştır.
5. `F11` tuşuyla tam ekrana geçebilir, oyun içindeki alt çubuktan **HD 620** grafik profilini seçebilirsin.
