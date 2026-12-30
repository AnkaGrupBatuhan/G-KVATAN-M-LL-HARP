$ErrorActionPreference = 'Stop'

$ver = '33.2.1'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$releaseDir = Join-Path $root 'release'
$out = Join-Path $releaseDir 'GOKVATAN-Win'
$zip = Join-Path $releaseDir 'electron-win.zip'

if (Test-Path $out) {
  Remove-Item -Recurse -Force $out
}
New-Item -ItemType Directory -Force -Path $out | Out-Null

$url = "https://github.com/electron/electron/releases/download/v$ver/electron-v$ver-win32-x64.zip"
Write-Host "Electron $ver indiriliyor..."
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing

Write-Host "Dosyalar cikariliyor..."
Expand-Archive -Path $zip -DestinationPath $out -Force
Remove-Item $zip -Force

$defaultAsar = Join-Path $out 'resources\default_app.asar'
if (Test-Path $defaultAsar) {
  Remove-Item $defaultAsar -Force
}

$appDir = Join-Path $out 'resources\app'
New-Item -ItemType Directory -Force -Path (Join-Path $appDir 'electron') | Out-Null
Copy-Item -Recurse -Force (Join-Path $root 'dist') (Join-Path $appDir 'dist')
Copy-Item -Force (Join-Path $root 'electron\main.cjs') (Join-Path $appDir 'electron\main.cjs')
Copy-Item -Force (Join-Path $root 'package.json') (Join-Path $appDir 'package.json')

Move-Item -Force (Join-Path $out 'electron.exe') (Join-Path $out 'GOKVATAN.exe')
Write-Host "HAZIR: $(Join-Path $out 'GOKVATAN.exe')"
