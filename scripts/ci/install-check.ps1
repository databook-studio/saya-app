# Installs for the current user, opens the app, closes it, uninstalls, and checks that the
# program is gone and the user's data is not. A silent uninstall removes no data; the
# uninstaller's own page asks, with the box unticked. Then again with the box ticked
# (/DELETEAPPDATA): the app's own files go, and a chat worktree with unsaved work and the files of a chat without a
# folder stay.
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = 'Stop'
Start-Process $Setup -ArgumentList '/S' -Wait
$installed = Join-Path $env:LOCALAPPDATA 'SAYA'
foreach ($name in 'saya-desktop.exe', 'saya-engine.exe', 'uninstall.exe') {
    if (-not (Test-Path (Join-Path $installed $name))) { throw "not installed: $name" }
}
$app = Start-Process (Join-Path $installed 'saya-desktop.exe') -PassThru
Start-Sleep 12
$app.Refresh()
if ($app.HasExited) { throw "the app closed by itself with code $($app.ExitCode)" }
[void]$app.CloseMainWindow()
if (-not $app.WaitForExit(15000)) { $app.Kill(); throw 'the app did not close' }
Start-Sleep 3
if (Get-Process saya-engine -ErrorAction SilentlyContinue) { throw 'an engine was left running' }

$data = Join-Path $env:APPDATA 'com.databookstudio.saya'
New-Item -ItemType Directory -Force $data | Out-Null
Set-Content (Join-Path $data 'kept.txt') 'kept'
# The uninstaller copies itself elsewhere and returns at once.
Start-Process (Join-Path $installed 'uninstall.exe') -ArgumentList '/S' -Wait
foreach ($i in 1..60) {
    if (-not (Test-Path (Join-Path $installed 'saya-desktop.exe'))) { break }
    Start-Sleep 1
}
if (Test-Path (Join-Path $installed 'saya-desktop.exe')) { throw 'the uninstall left the app' }
if (-not (Test-Path (Join-Path $data 'kept.txt'))) { throw 'the uninstall removed user data' }

function Remove-WithData {
    Start-Process $Setup -ArgumentList '/S' -Wait
    Start-Process (Join-Path $installed 'uninstall.exe') -ArgumentList '/S', '/DELETEAPPDATA' -Wait
    foreach ($i in 1..60) {
        if (-not (Test-Path (Join-Path $data 'settings.json'))) { break }
        Start-Sleep 1
    }
    # The record of worktrees is decided last.
    Start-Sleep 5
    if (Test-Path (Join-Path $data 'settings.json')) { throw 'the settings were not removed' }
    if (Test-Path (Join-Path $installed 'saya-desktop.exe')) { throw 'the uninstall left the app' }
}

$work = Join-Path $data 'worktrees/project/chat-1a2b'
New-Item -ItemType Directory -Force $work | Out-Null
Set-Content (Join-Path $work 'unsaved.txt') 'not committed'
Set-Content (Join-Path $data 'settings.json') '{}'
Set-Content (Join-Path $data 'worktrees.json') '[]'
$chats = Join-Path $data 'chats'
$record = Join-Path $data 'chats.json'
# The chat the look step had the app make, when it ran first: known by the file it wrote there.
$real = @(Get-ChildItem $chats -Directory -ErrorAction SilentlyContinue | Where-Object {
        $hello = Join-Path $_.FullName 'hello.txt'
        (Test-Path $hello) -and (Get-Content $hello -Raw).Trim() -eq 'written by the chat'
    })
$chat = Join-Path $data 'chats/2026-01-02-0a1b2c3d'
$unused = Join-Path $data 'chats/2026-01-02-0a1b2c3e'
New-Item -ItemType Directory -Force $chat, $unused | Out-Null
Set-Content (Join-Path $chat 'made.txt') 'made in a chat'
Set-Content (Join-Path $unused '.git') 'gitdir: ./.none'
# Never over the app's own record of the chats it made.
if (-not (Test-Path $record)) { Set-Content $record '[]' }
Remove-WithData
if (-not (Test-Path (Join-Path $work 'unsaved.txt'))) { throw 'the uninstall removed a worktree' }
if (-not (Test-Path (Join-Path $data 'worktrees.json'))) { throw 'the record of worktrees was removed' }

if (-not (Test-Path (Join-Path $chat 'made.txt'))) { throw 'the uninstall removed a chat file' }
if (-not (Test-Path $record)) { throw 'the record of chats was removed' }
foreach ($made in $real) {
    $hello = Join-Path $made.FullName 'hello.txt'
    if (-not (Test-Path $hello)) { throw "the uninstall removed a file of the chat $($made.Name)" }
    if ((Get-Content $hello -Raw).Trim() -ne 'written by the chat') { throw "hello.txt of $($made.Name) changed" }
    $named = @(Get-Content $record -Raw | ConvertFrom-Json)
    if ($named -notcontains $made.Name) { throw "the record of chats no longer names $($made.Name)" }
}
if (Test-Path $unused) { throw 'an unused chat folder was left' }

# With no worktree left, the record goes too, and so does the empty folder around it.
Remove-Item (Join-Path $work 'unsaved.txt'), (Join-Path $data 'kept.txt')
Remove-Item $work
Remove-Item (Join-Path $chat 'made.txt')
Remove-Item $chat
# With everything in it: the app may leave its own marks beside the file, such as a .git placeholder.
foreach ($made in $real) { Remove-Item $made.FullName -Recurse -Force }
Set-Content (Join-Path $data 'settings.json') '{}'
Remove-WithData
if (Test-Path (Join-Path $data 'worktrees.json')) { throw 'an empty record of worktrees was left' }
if (Test-Path (Join-Path $data 'worktrees')) { throw 'empty worktree folders were left' }
if (Test-Path (Join-Path $data 'chats.json')) { throw 'an empty record of chats was left' }
if (Test-Path (Join-Path $data 'chats')) { throw 'the empty chats folder was left' }
