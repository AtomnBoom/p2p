$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "=== Сборка одиночного установщика P2PInstaller.exe ===" -ForegroundColor Cyan

New-Item -Path "release" -ItemType Directory -Force | Out-Null
$OutExe = (Resolve-Path "release").Path + "\P2PInstaller.exe"
if (Test-Path $OutExe) { Remove-Item $OutExe -Force }

$InstDir = (Resolve-Path "installer").Path
$SedPath = Join-Path $env:TEMP "p2p-installer.sed"

# Конфигурация IExpress (встроенный упаковщик Windows в одиночный EXE)
$SedContent = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=0
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=%InstallPrompt%
DisplayLicense=%DisplayLicense%
FinishMessage=%FinishMessage%
TargetName=%TargetName%
FriendlyName=%FriendlyName%
AppLaunched=%AppLaunched%
PostInstallCmd=%PostInstallCmd%
AdminQuietInstCmd=%AdminQuietInstCmd%
UserQuietInstCmd=%UserQuietInstCmd%
SourceFiles=SourceFiles
[Strings]
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$OutExe
FriendlyName=Установщик образовательной P2P-платформы
AppLaunched=cmd.exe /c Install-P2P-Edu.bat
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
FILE0="Install-P2P-Edu.bat"
FILE1="Install-P2P-Edu.ps1"
[SourceFiles]
SourceFiles0=$InstDir
[SourceFiles0]
%FILE0%=
%FILE1%=
"@

# IExpress требует кодировку ANSI / Windows-1251 без BOM
[System.IO.File]::WriteAllText($SedPath, $SedContent, [System.Text.Encoding]::GetEncoding(1251))

# Запуск системного упаковщика Windows
Start-Process -FilePath "iexpress.exe" -ArgumentList "/N", "`"$SedPath`"" -Wait -NoNewWindow

if (-not (Test-Path $OutExe)) {
    throw "Не удалось создать P2PInstaller.exe"
}

if (Test-Path "build\icon.ico") {
    Write-Host "Вшиваем иконку build\icon.ico в P2PInstaller.exe..." -ForegroundColor Yellow
    npx --yes rcedit $OutExe --set-icon "build\icon.ico"
}

Write-Host "`nГотово! Одиночный установщик создан: $OutExe" -ForegroundColor Green
