$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "=== Сборка портативного приложения P2P-Edu-Platform ===" -ForegroundColor Cyan

npx vite build
npx tsc -p tsconfig.electron.json

$OutDir = "release\P2P-Edu-Platform-Portable"
if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }

Copy-Item -Path "node_modules\electron\dist" -Destination $OutDir -Recurse -Force
$ExePath = Join-Path $OutDir "electron.exe"
$NewExePath = Join-Path $OutDir "P2P-Edu-Platform.exe"
Rename-Item -Path $ExePath -NewName "P2P-Edu-Platform.exe"

$AppDir = Join-Path $OutDir "resources\app"
New-Item -Path $AppDir -ItemType Directory -Force | Out-Null
Copy-Item -Path "package.json", "dist", "dist-electron" -Destination $AppDir -Recurse -Force

if (Test-Path "build") {
    Copy-Item -Path "build" -Destination $AppDir -Recurse -Force
    if (Test-Path "build\icon.ico") {
        Write-Host "Вшиваем иконку build\icon.ico в .exe файл..." -ForegroundColor Yellow
        npx --yes rcedit $NewExePath --set-icon "build\icon.ico"
    }
}

Write-Host "`nГотово! Портативное приложение собрано в папке: $OutDir" -ForegroundColor Green
