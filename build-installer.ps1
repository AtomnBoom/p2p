$ErrorActionPreference = "Stop"

Write-Host "=== Building standalone P2PInstaller.exe ===" -ForegroundColor Cyan

New-Item -Path "release" -ItemType Directory -Force | Out-Null
$OutExe = (Resolve-Path "release").Path + "\P2PInstaller.exe"
if (Test-Path $OutExe) { Remove-Item $OutExe -Force }

$InstDir = (Resolve-Path "installer").Path
$SedPath = Join-Path $env:TEMP "p2p-installer.sed"

$SedLines = @(
    "[Version]",
    "Class=IEXPRESS",
    "SEDVersion=3",
    "[Options]",
    "PackagePurpose=InstallApp",
    "ShowInstallProgramWindow=0",
    "HideExtractAnimation=1",
    "UseLongFileName=1",
    "InsideCompressed=0",
    "CAB_FixedSize=0",
    "CAB_ResvCodeSigning=0",
    "RebootMode=N",
    "InstallPrompt=%InstallPrompt%",
    "DisplayLicense=%DisplayLicense%",
    "FinishMessage=%FinishMessage%",
    "TargetName=%TargetName%",
    "FriendlyName=%FriendlyName%",
    "AppLaunched=%AppLaunched%",
    "PostInstallCmd=%PostInstallCmd%",
    "AdminQuietInstCmd=%AdminQuietInstCmd%",
    "UserQuietInstCmd=%UserQuietInstCmd%",
    "SourceFiles=SourceFiles",
    "[Strings]",
    "InstallPrompt=",
    "DisplayLicense=",
    "FinishMessage=",
    "TargetName=$OutExe",
    "FriendlyName=P2P Edu Platform Installer",
    "AppLaunched=cmd.exe /c Install-P2P-Edu.bat",
    "PostInstallCmd=<None>",
    "AdminQuietInstCmd=",
    "UserQuietInstCmd=",
    'FILE0="Install-P2P-Edu.bat"',
    'FILE1="Install-P2P-Edu.ps1"',
    "[SourceFiles]",
    "SourceFiles0=$InstDir",
    "[SourceFiles0]",
    "%FILE0%=",
    "%FILE1%="
)

[System.IO.File]::WriteAllLines($SedPath, $SedLines, [System.Text.Encoding]::ASCII)

Start-Process -FilePath "iexpress.exe" -ArgumentList @("/N", $SedPath) -Wait -NoNewWindow

if (-not (Test-Path $OutExe)) {
    throw "Failed to create P2PInstaller.exe"
}

if (Test-Path "build\icon.png") {
    node scripts/png-to-ico.mjs
    Write-Host "Applying build\icon.ico to P2PInstaller.exe..." -ForegroundColor Yellow
    if (-not (Test-Path "node_modules\rcedit")) { npm install --no-save rcedit@4.0.1 | Out-Null }
    node -e "require('rcedit')(process.argv[1], { icon: process.argv[2] })" $OutExe "build\icon.ico"
}

Write-Host "Done! Standalone installer created at: $OutExe" -ForegroundColor Green
