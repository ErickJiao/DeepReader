param([switch]$Launch, [switch]$SingleFile)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = $PSScriptRoot
$Desktop = Join-Path $Root 'desktop'
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed (exit $LASTEXITCODE)." }
}
if ($env:OS -ne 'Windows_NT' -or -not [Environment]::Is64BitProcess) { throw 'Run on Windows with 64-bit PowerShell.' }
foreach ($Required in @('frontend\package.json','frontend\package-lock.json','backend\lightweight_desktop.py','desktop\requirements-lightweight.txt')) {
    if (!(Test-Path (Join-Path $Root $Required))) { throw "Missing $Required. Extract the complete source package." }
}
$Node = Get-Command node.exe -ErrorAction Stop
$Npm = Get-Command npm.cmd -ErrorAction Stop
$NodeVersion = [version]((& $Node.Source --version).Trim().TrimStart('v').Split('-')[0])
if ($NodeVersion -lt [version]'22.12.0') { throw 'Install Node.js 22.12+ (prefer LTS).' }
Write-Host "Node.js $NodeVersion detected."
$Venv = Join-Path $Desktop '.light-venv'
$Python = Join-Path $Venv 'Scripts\python.exe'
if (!(Test-Path $Python)) {
    $Existing = Join-Path $Desktop '.build-venv\Scripts\python.exe'
    if (Test-Path $Existing) { Invoke-Checked $Existing @('-m','venv',$Venv) }
    else {
        $Launcher = Get-Command py.exe -ErrorAction SilentlyContinue
        if ($Launcher) { Invoke-Checked $Launcher.Source @('-3','-m','venv',$Venv) }
        else { Invoke-Checked 'python.exe' @('-m','venv',$Venv) }
    }
}
Invoke-Checked $Python @('-c','import sys; sys.exit(int(sys.maxsize <= 2**32))')
Write-Host 'Installing lightweight build dependencies...'
Invoke-Checked $Python @('-m','pip','install','-r',(Join-Path $Desktop 'requirements-lightweight.txt'))
Invoke-Checked $Python @('-c','from pypdf import PdfReader, PdfWriter; import webview, fastapi, uvicorn, httpx, keyring')
$Build = Join-Path $Desktop 'light-build'
$Dist = Join-Path $Desktop 'release-lightweight'
$FrontendBuild = Join-Path $Build 'frontend'
New-Item -ItemType Directory -Force -Path $Build,$Dist | Out-Null
Push-Location $Frontend
try {
    Invoke-Checked $Npm.Source @('ci','--no-audit','--no-fund')
    $OldDesktop = $env:VITE_DESKTOP_BUILD
    $OldLight = $env:VITE_LIGHTWEIGHT_BUILD
    $env:VITE_DESKTOP_BUILD = 'true'
    $env:VITE_LIGHTWEIGHT_BUILD = 'true'
    try { Invoke-Checked $Npm.Source @('run','build','--','--base=/app/','--outDir',$FrontendBuild,'--emptyOutDir') }
    finally { $env:VITE_DESKTOP_BUILD = $OldDesktop; $env:VITE_LIGHTWEIGHT_BUILD = $OldLight }
} finally { Pop-Location }
$Mode = '--onedir'
$Name = 'DeepReader'
if ($SingleFile) { $Mode = '--onefile'; $Name = 'DeepReader_Lightweight' }
$Icon = Join-Path $Desktop 'icon.ico'
Push-Location $Desktop
try {
    Write-Host 'Packaging Python + WebView2 shell (no Electron)...'
    Invoke-Checked $Python @('-m','PyInstaller','--noconfirm','--clean',$Mode,'--windowed','--name',$Name,'--icon',$Icon,'--distpath',$Dist,'--workpath',(Join-Path $Build 'pyinstaller-work'),'--specpath',$Build,'--paths',$Backend,'--add-data',"$FrontendBuild;frontend",'--collect-submodules','pypdf','--collect-submodules','uvicorn','--collect-submodules','keyring','--copy-metadata','keyring','--hidden-import','keyring.backends.Windows','--hidden-import','webview.platforms.edgechromium','--exclude-module','PyQt5','--exclude-module','PyQt6','--exclude-module','PySide2','--exclude-module','PySide6','--exclude-module','cefpython3',(Join-Path $Backend 'lightweight_desktop.py'))
} finally { Pop-Location }
$Exe = Join-Path $Dist 'DeepReader\DeepReader.exe'
if ($SingleFile) { $Exe = Join-Path $Dist 'DeepReader_Lightweight.exe' }
if (!(Test-Path $Exe)) { throw 'Executable not produced.' }
$Test = Start-Process -FilePath $Exe -ArgumentList '--self-test' -Wait -PassThru
if ($Test.ExitCode -ne 0) { throw 'Packaged dependency self-test failed.' }
Write-Host "Build complete: $Exe" -ForegroundColor Green
if ($SingleFile) { $Bytes = (Get-Item $Exe).Length }
else { $Bytes = (Get-ChildItem (Split-Path $Exe) -Recurse -File | Measure-Object Length -Sum).Sum }
Write-Host ('Distribution size: {0:N1} MiB' -f ($Bytes / 1MB))
if ($Launch) { Start-Process -FilePath $Exe }
