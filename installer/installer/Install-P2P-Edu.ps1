$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoZipUrl = "https://github.com/AtomnBoom/p2p/archive/refs/heads/main.zip"
$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\P2P-Edu-Platform"

Write-Host "=== Установщик: Децентрализованная образовательная P2P-платформа ===" -ForegroundColor Cyan

if (-not (Get-Command "node" -ErrorAction SilentlyContinue)) {
    Write-Host "[1/5] Node.js не найден. Выполняется установка Node.js LTS..." -ForegroundColor Yellow
    if (Get-Command "winget" -ErrorAction SilentlyContinue) {
        winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
        $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    } else {
        throw "Установите Node.js LTS вручную и повторите запуск установщика."
    }
} else {
    Write-Host "[1/5] Node.js обнаружен: $(node -v)" -ForegroundColor Green
}

Write-Host "[2/5] Загрузка актуальной версии проекта с GitHub..." -ForegroundColor Cyan
$TempZip = Join-Path $env:TEMP "p2p-edu-src.zip"
$TempExtract = Join-Path $env:TEMP "p2p-edu-extract"
if (Test-Path $TempExtract) { Remove-Item $TempExtract -Recurse -Force }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $RepoZipUrl -OutFile $TempZip -UseBasicParsing
Expand-Archive -Path $TempZip -DestinationPath $TempExtract -Force

$ExtractedRoot = Get-ChildItem -Path $TempExtract -Directory | Select-Object -First 1
if (-not $ExtractedRoot) { throw "Ошибка распаковки архива с GitHub" }

if (Test-Path $InstallDir) { Remove-Item $InstallDir -Recurse -Force }
New-Item -Path $InstallDir -ItemType Directory -Force | Out-Null
Copy-Item -Path "$($ExtractedRoot.FullName)\*" -Destination $InstallDir -Recurse -Force

Write-Host "[3/5] Установка зависимостей (npm install)..." -ForegroundColor Cyan
Set-Location $InstallDir
$env:npm_config_fetch_retries = "5"
$env:npm_config_fetch_retry_mintimeout = "15000"
npm install --no-audit --no-fund

Write-Host "[4/5] Компиляция интерфейса и ядра..." -ForegroundColor Cyan
npx vite build
npx tsc -p tsconfig.electron.json

$AppBinDir = Join-Path $InstallDir "app"
Copy-Item -Path "node_modules\electron\dist" -Destination $AppBinDir -Recurse -Force
Rename-Item -Path (Join-Path $AppBinDir "electron.exe") -NewName "P2P-Edu-Platform.exe"
New-Item -Path (Join-Path $AppBinDir "resources\app") -ItemType Directory -Force | Out-Null
Copy-Item -Path "package.json", "dist", "dist-electron", "build" -Destination (Join-Path $AppBinDir "resources\app") -Recurse -Force

Write-Host "[5/5] Создание ярлыка на Рабочем столе..." -ForegroundColor Cyan
$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath("Desktop")
$Shortcut = $WshShell.CreateShortcut((Join-Path $DesktopPath "Образовательная P2P-платформа.lnk"))
$Shortcut.TargetPath = Join-Path $AppBinDir "P2P-Edu-Platform.exe"
$Shortcut.WorkingDirectory = $AppBinDir
if (Test-Path (Join-Path $AppBinDir "resources\app\build\icon.ico")) {
    $Shortcut.IconLocation = Join-Path $AppBinDir "resources\app\build\icon.ico"
}
$Shortcut.Save()

Write-Host "`nУстановка успешно завершена! Приложение готово к запуску с Рабочего стола." -ForegroundColor Green
