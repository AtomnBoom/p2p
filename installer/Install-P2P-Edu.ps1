$ErrorActionPreference = "Stop"

$RepoZipUrl = "https://github.com/AtomnBoom/p2p/archive/refs/heads/main.zip"
$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\P2P-Edu-Platform"

Write-Host "=== P2P Edu Platform Installer (Resilient Network Edition) ===" -ForegroundColor Cyan

# 1. Проверка и автоустановка Node.js
if (-not (Get-Command "node" -ErrorAction SilentlyContinue)) {
    Write-Host "[1/5] Node.js not found. Installing Node.js LTS..." -ForegroundColor Yellow
    if (Get-Command "winget" -ErrorAction SilentlyContinue) {
        winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
        $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    } else {
        throw "Please install Node.js LTS manually and run the installer again."
    }
} else {
    Write-Host "[1/5] Node.js detected: $(node -v)" -ForegroundColor Green
}

# 2. Загрузка репозитория с GitHub с резервным зеркалом при блокировке
Write-Host "[2/5] Downloading latest source code from GitHub..." -ForegroundColor Cyan
$TempZip = Join-Path $env:TEMP "p2p-edu-src.zip"
$TempExtract = Join-Path $env:TEMP "p2p-edu-extract"
if (Test-Path $TempExtract) { Remove-Item $TempExtract -Recurse -Force }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$MirrorUrls = @(
    $RepoZipUrl,
    "https://ghfast.top",
    "https://ghproxy.com"
)

$Downloaded = $false
foreach ($Url in $MirrorUrls) {
    try {
        Write-Host "Trying: $Url" -ForegroundColor DarkGray
        Invoke-WebRequest -Uri $Url -OutFile $TempZip -UseBasicParsing -TimeoutSec 30
        if ((Test-Path $TempZip) -and ((Get-Item $TempZip).Length -gt 10240)) {
            $Downloaded = $true
            break
        }
    } catch {
        Write-Host "Source unreachable, switching to fallback mirror..." -ForegroundColor Yellow
    }
}
if (-not $Downloaded) {
    throw "Failed to download repository from GitHub and all fallback mirrors."
}

Expand-Archive -Path $TempZip -DestinationPath $TempExtract -Force
$ExtractedRoot = Get-ChildItem -Path $TempExtract -Directory | Select-Object -First 1
if (-not $ExtractedRoot) { throw "Failed to extract GitHub archive" }

if (Test-Path $InstallDir) { Remove-Item $InstallDir -Recurse -Force }
New-Item -Path $InstallDir -ItemType Directory -Force | Out-Null
Copy-Item -Path "$($ExtractedRoot.FullName)\*" -Destination $InstallDir -Recurse -Force

# 3. Установка зависимостей с зеркалом Electron (обход блокировки github releases)
Write-Host "[3/5] Installing dependencies via resilient Electron mirror..." -ForegroundColor Cyan
Set-Location $InstallDir
$env:npm_config_fetch_retries = "6"
$env:npm_config_fetch_retry_mintimeout = "15000"
$env:npm_config_fetch_retry_maxtimeout = "120000"
$env:ELECTRON_MIRROR = "https://npmmirror.com"

try {
    npm install --no-audit --no-fund
} catch {
    Write-Host "Mirror failed, retrying npm install with official GitHub releases..." -ForegroundColor Yellow
    Remove-Item Env:\ELECTRON_MIRROR -ErrorAction SilentlyContinue
    npm install --no-audit --no-fund
}

# 4. Компиляция и упаковка автономного приложения
Write-Host "[4/5] Building application..." -ForegroundColor Cyan
npx vite build
npx tsc -p tsconfig.electron.json

$AppBinDir = Join-Path $InstallDir "app"
Copy-Item -Path "node_modules\electron\dist" -Destination $AppBinDir -Recurse -Force
Rename-Item -Path (Join-Path $AppBinDir "electron.exe") -NewName "P2P-Edu-Platform.exe"
New-Item -Path (Join-Path $AppBinDir "resources\app") -ItemType Directory -Force | Out-Null
Copy-Item -Path "package.json", "dist", "dist-electron", "build" -Destination (Join-Path $AppBinDir "resources\app") -Recurse -Force

# 5. Создание ярлыка на Рабочем столе
Write-Host "[5/5] Creating Desktop shortcut..." -ForegroundColor Cyan
$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath("Desktop")
$Shortcut = $WshShell.CreateShortcut((Join-Path $DesktopPath "P2P-Edu-Platform.lnk"))
$Shortcut.TargetPath = Join-Path $AppBinDir "P2P-Edu-Platform.exe"
$Shortcut.WorkingDirectory = $AppBinDir
if (Test-Path (Join-Path $AppBinDir "resources\app\build\icon.ico")) {
    $Shortcut.IconLocation = Join-Path $AppBinDir "resources\app\build\icon.ico"
}
$Shortcut.Save()

Write-Host "`nInstallation completed! Launch P2P-Edu-Platform from your Desktop." -ForegroundColor Green
