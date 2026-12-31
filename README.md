# GÖKVATAN — 3D Türk Uçuş Simülatörü

TAI KAAN (TF-X), Baykar KIZILELMA SİHA ve TCG Anadolu (L400) ile geliştirilmiş 3D açık dünya uçuş simülatörü.

## macOS (`GOKVATAN.app`) Nasıl Alınır?

### Yöntem 1 — GitHub Actions (Apple Silicon M1–M4 & Intel Mac)
1. Projeyi GitHub depona gönder.
2. GitHub'da **Actions → Build macOS App (GOKVATAN)** iş akışını aç.
3. İşlem bitince Mac işlemcine uygun paketi indir:
   - M1 / M2 / M3 / M4 Mac için: **`GOKVATAN-macOS-AppleSilicon-arm64`**
   - Intel Mac için: **`GOKVATAN-macOS-Intel-x64`**
4. ZIP'i çıkarıp **`GOKVATAN.app`** dosyasını Uygulamalar'a taşı.
5. İlk açılışta macOS imzasız uygulama uyarısı verirse Terminal'de şunu çalıştır:
   ```bash
   xattr -dr com.apple.quarantine /Applications/GOKVATAN.app
   ```
   *(veya sağ tık → **Aç**)*

### Yöntem 2 — Kendi Mac'inde Tek Tık (`MAC_YAP.command`)
1. Projeyi indirip çıkar (Node.js LTS kurulu olmalı).
2. Terminal'de klasörde bir kez `chmod +x MAC_YAP.command scripts/pack-mac.sh` çalıştır ve **`MAC_YAP.command`** dosyasını çift tıkla.
3. Açılan `release/GOKVATAN-Mac-...` klasöründeki **`GOKVATAN.app`** uygulamasını başlat.

> macOS'ta tam ekran için **`Control + Command + F`** (veya `Fn + F11`), oyundan çıkış için **`Command + Q`** kullanabilirsin.

## Windows (`GOKVATAN.exe`) Nasıl Alınır?

### Yöntem 1 — GitHub Actions
1. Projeyi GitHub depona gönder.
2. GitHub'da **Actions → Build Windows EXE (GOKVATAN)** iş akışını aç.
3. Bitince **Artifacts → `GOKVATAN-Windows-EXE`** dosyasını indir, ZIP'i tamamen çıkar ve **`GOKVATAN-Win/GOKVATAN.exe`** dosyasını çift tıkla.

### Yöntem 2 — Kendi Bilgisayarında Tek Tık (`EXE_YAP.bat`)
1. GitHub'dan **Code → Download ZIP** indir ve bir klasöre çıkar (Node.js LTS kurulu olmalı).
2. Klasördeki **`EXE_YAP.bat`** dosyasını çift tıkla.
3. İşlem bitince açılan **`release\GOKVATAN-Win`** klasöründeki **`GOKVATAN.exe`** dosyasını çalıştır.

`F11` ile tam ekrana geçebilir, oyun içi alt çubuktan **HD 620** grafik profilini seçebilirsin.
