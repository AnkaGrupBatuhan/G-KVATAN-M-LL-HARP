@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title GOKVATAN - Windows EXE Olusturucu

echo [1/4] Node.js kontrol ediliyor...
where node >nul 2>nul
if errorlevel 1 (
  echo HATA: Node.js bulunamadi! Lutfen https://nodejs.org adresinden LTS surumunu kurun.
  pause
  exit /b 1
)

echo [2/4] Proje paketleri kuruluyor...
call npm install --legacy-peer-deps
if errorlevel 1 (
  echo HATA: npm install basarisiz oldu.
  pause
  exit /b 1
)

echo [3/4] Oyun masaustu paketi derleniyor...
call npm run build:desktop
if errorlevel 1 (
  echo HATA: Vite build basarisiz oldu.
  pause
  exit /b 1
)

echo [4/4] GOKVATAN.exe olusturuluyor (Electron 33.2.1 Win x64)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\pack-win.ps1"
if errorlevel 1 (
  echo HATA: EXE paketleme sirasinda sorun olustu.
  pause
  exit /b 1
)

echo.
echo HAZIR: release\GOKVATAN-Win\GOKVATAN.exe dosyasini cift tiklayip oynayabilirsin!
explorer "%~dp0release\GOKVATAN-Win"
pause
