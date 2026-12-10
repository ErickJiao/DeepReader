param([switch]$Installer, [switch]$Launch)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = $PSScriptRoot
$Desktop = Join-Path $Root 'desktop'
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
foreach ($Required in @('frontend\package.json','frontend\package-lock.json','backend\main.py','backend\desktop_server.py','desktop\package.json','desktop\requirements-build.txt')) {
    if (!(Test-Path -LiteralPath (Join-Path $Root $Required))) { throw "Missing $Required. Merge the update into the full DeepReader project before building." }
}
function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed (exit $LASTEXITCODE)." }
}
if ($env:OS -ne 'Windows_NT') { throw 'Run this script on Windows x64.' }
if (-not [Environment]::Is64BitProcess) { throw 'Use 64-bit Windows PowerShell.' }
$Node = Get-Command node.exe -ErrorAction Stop
$Npm = Get-Command npm.cmd -ErrorAction Stop
$NodeVersionText = & $Node.Source --version
if ($LASTEXITCODE -ne 0) { throw 'Unable to read Node.js version.' }
$NodeVersion = [version]($NodeVersionText.Trim().TrimStart('v').Split('-')[0])
if ($NodeVersion -lt [version]'22.12.0') { throw 'Install Node.js 22.12+ (prefer current LTS).' }
Write-Host "Node.js $NodeVersion detected."
$Venv = Join-Path $Desktop '.build-venv'
$Python = Join-Path $Venv 'Scripts\python.exe'
if (!(Test-Path $Python)) {
    $ExistingPython = Join-Path $Backend '.venv\Scripts\python.exe'
    if (Test-Path $ExistingPython) { Invoke-Checked $ExistingPython @('-m','venv',$Venv) }
    else { Invoke-Checked 'py.exe' @('-3','-m','venv',$Venv) }
}
# Avoid nested quotes in native arguments under Windows PowerShell 5.1.
Invoke-Checked $Python @('-c','import sys; sys.exit(int(sys.maxsize <= 2**32))')
Invoke-Checked $Python @('-m','pip','install','-r',(Join-Path $Desktop 'requirements-build.txt'))
Invoke-Checked $Python @('-c','from pypdf import PdfReader, PdfWriter; import fastapi, uvicorn, httpx, keyring')
Write-Host 'Backend runtime dependencies verified (including pypdf).' 
$Build = Join-Path $Desktop 'build'
$FrontendBuild = Join-Path $Build 'frontend'
$BackendBuild = Join-Path $Build 'backend'
# Clean only generated artifacts; never delete backend databases or user data.
foreach ($Dir in @($FrontendBuild,$BackendBuild,(Join-Path $Desktop 'pyinstaller-work'))) {
    if (Test-Path $Dir) { Remove-Item -LiteralPath $Dir -Recurse -Force }
}
New-Item -ItemType Directory -Force -Path $Build | Out-Null
Push-Location $Frontend
try {
    Invoke-Checked $Npm.Source @('ci','--no-audit','--no-fund')
    $PreviousDesktopFlag = $env:VITE_DESKTOP_BUILD
    $env:VITE_DESKTOP_BUILD = 'true'
    try { Invoke-Checked $Npm.Source @('run','build','--','--base=/app/','--outDir',$FrontendBuild,'--emptyOutDir') }
    finally { $env:VITE_DESKTOP_BUILD = $PreviousDesktopFlag }
} finally { Pop-Location }
Push-Location $Desktop
try {
    Invoke-Checked $Python @('-m','PyInstaller','--noconfirm','--clean','--onedir','--console','--name','DeepReaderBackend','--distpath',(Join-Path $Build 'py-dist'),'--workpath',(Join-Path $Desktop 'pyinstaller-work'),'--specpath',$Desktop,'--paths',$Backend,'--collect-submodules','pypdf','--collect-submodules','uvicorn','--collect-submodules','keyring','--copy-metadata','keyring','--hidden-import','keyring.backends.Windows',(Join-Path $Backend 'desktop_server.py'))
    Move-Item -LiteralPath (Join-Path $Build 'py-dist\DeepReaderBackend') -Destination $BackendBuild
    if (!(Test-Path (Join-Path $BackendBuild 'DeepReaderBackend.exe'))) { throw 'Backend executable not produced.' }
    if (!(Test-Path (Join-Path $Desktop 'package-lock.json'))) {
        Invoke-Checked $Npm.Source @('install','--save-dev','--save-exact','electron','electron-builder','--no-audit','--no-fund')
    } else { Invoke-Checked $Npm.Source @('ci','--no-audit','--no-fund') }
    if ($Installer) { Invoke-Checked $Npm.Source @('run','dist') }
    else { Invoke-Checked $Npm.Source @('run','pack') }
    Write-Host "Build complete: $Desktop\release" -ForegroundColor Green
    if ($Launch) { Start-Process (Join-Path $Desktop 'release\win-unpacked\DeepReader.exe') }
} finally { Pop-Location }
