#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "========================================="
echo "  GOKVATAN macOS Uygulama Olusturucu"
echo "========================================="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "HATA: Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurun."
  read -r -p "Kapatmak icin Enter tusuna basin..."
  exit 1
fi

echo "[1/3] Bagimliliklar kontrol ediliyor..."
if [[ ! -d node_modules ]]; then
  npm install --legacy-peer-deps
fi

echo "[2/3] Masaustu web paketi derleniyor..."
npm run build:desktop

echo "[3/3] GOKVATAN.app olusturuluyor..."
bash scripts/pack-mac.sh auto

echo ""
echo "TAMAMLANDI! release klasorundeki GOKVATAN.app dosyasini acabilirsiniz."
open release 2>/dev/null || true
read -r -p "Kapatmak icin Enter tusuna basin..."
