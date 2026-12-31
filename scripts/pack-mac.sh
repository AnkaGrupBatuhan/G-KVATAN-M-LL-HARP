#!/usr/bin/env bash
set -euo pipefail

VER="33.2.1"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE_DIR="$ROOT/release"
ARCH_ARG="${1:-auto}"

if [[ "$ARCH_ARG" == "auto" ]]; then
  HOST_ARCH="$(uname -m)"
  if [[ "$HOST_ARCH" == "arm64" ]]; then
    ARCH="arm64"
  else
    ARCH="x64"
  fi
else
  ARCH="${ARCH_ARG#--}"
fi

if [[ "$ARCH" != "arm64" && "$ARCH" != "x64" ]]; then
  echo "Desteklenmeyen mimari: $ARCH (arm64 veya x64 kullanin)"
  exit 1
fi

OUT="$RELEASE_DIR/GOKVATAN-Mac-$ARCH"
ZIP="$RELEASE_DIR/electron-darwin-$ARCH.zip"
APP="$OUT/GOKVATAN.app"

rm -rf "$OUT" "$ZIP"
mkdir -p "$OUT"

URL="https://github.com/electron/electron/releases/download/v${VER}/electron-v${VER}-darwin-${ARCH}.zip"
echo "Electron ${VER} (macOS ${ARCH}) indiriliyor..."
curl -fSL "$URL" -o "$ZIP"

echo "GOKVATAN.app paketleniyor..."
unzip -q "$ZIP" -d "$OUT"
rm -f "$ZIP"

rm -f "$OUT/Electron.app/Contents/Resources/default_app.asar"
mkdir -p "$OUT/Electron.app/Contents/Resources/app/electron"
cp -r "$ROOT/dist" "$OUT/Electron.app/Contents/Resources/app/dist"
cp "$ROOT/electron/main.cjs" "$OUT/Electron.app/Contents/Resources/app/electron/main.cjs"
cp "$ROOT/package.json" "$OUT/Electron.app/Contents/Resources/app/package.json"

mv "$OUT/Electron.app" "$APP"

PLIST="$APP/Contents/Info.plist"
if command -v /usr/libexec/PlistBuddy >/dev/null 2>&1; then
  /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName GOKVATAN" "$PLIST" || true
  /usr/libexec/PlistBuddy -c "Set :CFBundleName GOKVATAN" "$PLIST" || true
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.gokvatan.simulator" "$PLIST" || true
elif command -v python3 >/dev/null 2>&1; then
  python3 - "$PLIST" <<'PY'
import plistlib, sys
p = sys.argv[1]
with open(p, 'rb') as f:
    data = plistlib.load(f)
data['CFBundleDisplayName'] = 'GOKVATAN'
data['CFBundleName'] = 'GOKVATAN'
data['CFBundleIdentifier'] = 'com.gokvatan.simulator'
with open(p, 'wb') as f:
    plistlib.dump(data, f)
PY
fi

if [[ "$(uname -s)" == "Darwin" ]]; then
  xattr -cr "$APP" 2>/dev/null || true
  codesign --force --deep --sign - "$APP" 2>/dev/null || true
fi

echo "HAZIR: $APP"
