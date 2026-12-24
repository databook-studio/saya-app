# Installs the app silently, opens it as a new user would, takes pictures, closes it and checks
# that nothing is left running.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot/../.."
$look = New-Item -ItemType Directory -Force (Join-Path $root 'look')
$setup = Get-ChildItem (Join-Path $root 'apps/desktop/src-tauri/target/release/bundle/nsis/*.exe') | Select-Object -First 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$home_ = Join-Path $env:LOCALAPPDATA 'SAYA'
Get-ChildItem $home_ | Format-Table Name, Length | Out-String | Tee-Object (Join-Path $look 'installed.txt')
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($name) {
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $bmp.Save((Join-Path $look "$name.png"))
}
$app = Start-Process (Join-Path $home_ 'saya-desktop.exe') -PassThru
Start-Sleep 12
Shot '1-first-screen'
$app.Refresh()
"title: $($app.MainWindowTitle) responding: $($app.Responding)" | Tee-Object (Join-Path $look 'window.txt')
Get-Process | Where-Object Name -match 'saya' | Format-Table Name, Id, Path | Out-String
if ($app.HasExited) { throw "the app closed by itself with code $($app.ExitCode)" }
[void]$app.CloseMainWindow()
if (-not $app.WaitForExit(15000)) { Shot '2-did-not-close'; $app.Kill(); throw 'the app did not close' }
Start-Sleep 3
$left = Get-Process saya-engine -ErrorAction SilentlyContinue
if ($left) { throw "still running after close: $($left.Id)" }
. (Join-Path $PSScriptRoot 'chat.ps1') -App (Join-Path $home_ 'saya-desktop.exe') -Look $look
