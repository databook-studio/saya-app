# Starts the debug app without its UI against the real engine; it prints SAYA_SMOKE ok or failed.
# -NoGit: the same check on a computer without git (every folder holding git leaves PATH).
param([switch]$NoGit)
$ErrorActionPreference = 'Stop'
if ($NoGit) {
    $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -and -not (Test-Path (Join-Path $_ 'git.exe')) }) -join ';'
    if (Get-Command git -ErrorAction SilentlyContinue) { throw 'git is still on PATH' }
}
$root = Resolve-Path "$PSScriptRoot/../.."
$exe = Join-Path $root 'apps/desktop/src-tauri/target/debug/saya-desktop.exe'
$engine = Join-Path (Split-Path $exe) 'saya-engine.exe'
if (-not (Test-Path $engine)) {
    Write-Output 'the build did not place the engine beside the app; placing it'
    Copy-Item (Join-Path $root "apps/desktop/src-tauri/binaries/saya-engine-$env:TRIPLE.exe") $engine
}
$folder = New-Item -ItemType Directory -Force (Join-Path $env:RUNNER_TEMP 'smoke work')
$env:SAYA_APP_SMOKE = $folder.FullName
$out = Join-Path $env:RUNNER_TEMP 'smoke.txt'
$app = Start-Process $exe -PassThru -RedirectStandardOutput $out -RedirectStandardError "$out.err"
if (-not $app.WaitForExit(90000)) { $app.Kill(); Get-Content $out, "$out.err"; throw 'the app did not finish in 90 s' }
Get-Content $out, "$out.err"
if (-not (Select-String -Path $out -Pattern 'SAYA_SMOKE ok' -Quiet)) { throw 'the start check failed' }
Start-Sleep 3
if (Get-Process saya-engine -ErrorAction SilentlyContinue) { throw 'an engine was left running' }
