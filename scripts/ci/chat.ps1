# The chat screen of the installed app, with a fake model: a chat without a folder that writes a
# file after it is allowed, a chat in a folder chosen in the real dialog, light and dark, the
# Settings pages, adding a tool server (mcp.ps1), and a computer without git. Pictures are kept; a step that cannot be done, or
# a file that is not where it belongs, fails the run.
param($App, $Look)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
$config = New-Item -ItemType Directory -Force (Join-Path $env:APPDATA 'saya')
@'
[ai]
provider = "openai_compatible"
model = "scripted"
base_url = "http://127.0.0.1:1439/v1"
api_key = { env = "FAKE_KEY" }
'@ | Set-Content (Join-Path $config 'config.toml')
$env:FAKE_KEY = 'not-a-real-key'
$provider = Start-Process python -ArgumentList (Join-Path $PSScriptRoot 'fake_provider.py') -PassThru -WindowStyle Hidden
# A control of the app's window, or of a dialog it owns, by its accessible name.
function Find($process, $name, $type) {
    $process.Refresh()
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $by = New-Object System.Windows.Automation.AndCondition(
        (New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::NameProperty, $name)),
        (New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $type)))
    for ($i = 0; $i -lt 30; $i++) {
        $found = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $by)
        if ($found) { return $found }
        Start-Sleep 1
    }
    throw "no control named $name"
}
function Say($process, $words) {
    (Find $process 'Message' ([System.Windows.Automation.ControlType]::ComboBox)).SetFocus()
    [System.Windows.Forms.SendKeys]::SendWait("$words{ENTER}")
}
# The system's folder dialog: a window the app's window owns, so look there and on the desktop.
function Dialog($process) {
    $process.Refresh()
    $by = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Choose a working folder')
    $desktop = [System.Windows.Automation.AutomationElement]::RootElement
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $found = $desktop.FindFirst([System.Windows.Automation.TreeScope]::Children, $by)
    if ($found) { return $found }
    $window.FindFirst([System.Windows.Automation.TreeScope]::Children, $by)
}
# A real mouse click. A UI Automation press on this button opened no dialog on the runner.
Add-Type -Namespace Win32 -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, System.UIntPtr extra);
'@
function Click-Element($button) {
    $r = $button.Current.BoundingRectangle
    [void][Win32.Mouse]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
    [Win32.Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)
    [Win32.Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)
}
function Click($process, $name, $type = [System.Windows.Automation.ControlType]::Button) {
    Click-Element (Find $process $name $type)
}
# The start screen's button, or for a later chat the last item of the "New chat" menu.
function Ask-Folder($process, $from) {
    if ($from -eq 'start') { Click $process 'Choose a folder'; return }
    Click $process 'New chat'
    Click $process "Choose folder$([char]0x2026)" ([System.Windows.Automation.ControlType]::MenuItem)
}
# Takes the folder the system dialog offers (Documents): enough to reach the chat screen. Also
# writes down how long the dialog took to appear.
function Choose($process, $label, $from) {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    Ask-Folder $process $from
    $dialog = $null
    while (-not $dialog -and $watch.Elapsed.TotalSeconds -lt 120) {
        $dialog = Dialog $process
        if (-not $dialog) { Start-Sleep -Milliseconds 250 }
    }
    if (-not $dialog) { throw 'the folder dialog did not appear in 120 s' }
    $took = [math]::Round($watch.Elapsed.TotalSeconds, 1)
    "folder dialog ($label): appeared after $took s" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    Start-Sleep 3
    Shot "4-folder-dialog-$label"
    $by = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Select Folder')
    # The dialog's own button has no automation "invoke" on the runner: click it too.
    $select = $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $by)
    if ($select) { Click-Element $select } else { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
    Start-Sleep 6
    Shot "4-folder-chosen-$label"
}
# The registry alone changes nothing on screen: windows learn of a theme from this message.
Add-Type -Namespace Win32 -Name Theming -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern System.IntPtr SendMessageTimeout(System.IntPtr window, uint message,
    System.UIntPtr w, string l, uint flags, uint timeout, out System.UIntPtr result);
'@
function Theme($light) {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
    Set-ItemProperty $key AppsUseLightTheme $light
    $result = [System.UIntPtr]::Zero
    [void][Win32.Theming]::SendMessageTimeout([System.IntPtr]0xffff, 0x1A, [System.UIntPtr]::Zero,
        'ImmersiveColorSet', 2, 5000, [ref]$result)
}

# The first message of a chat without a folder asks to write a file; once allowed, the file has
# to be in the one folder made for that chat.
function Write-Without-Folder($process) {
    Say $process 'case:write make a note'
    [void](Find $process 'Allow once' ([System.Windows.Automation.ControlType]::Button))
    Shot '4-approval'
    Click $process 'Allow once'
    $conf = Join-Path $PSScriptRoot '../../apps/desktop/src-tauri/tauri.conf.json'
    $chats = Join-Path $env:APPDATA "$((Get-Content $conf -Raw | ConvertFrom-Json).identifier)/chats"
    $made = @()
    for ($i = 0; $i -lt 30 -and $made.Count -eq 0; $i++) {
        Start-Sleep 1
        $made = @(Get-ChildItem $chats -Directory -ErrorAction SilentlyContinue |
            Where-Object { Test-Path (Join-Path $_.FullName 'hello.txt') })
    }
    if ($made.Count -ne 1) { throw "expected hello.txt in one chat folder of $chats, found $($made.Count)" }
    $text = (Get-Content (Join-Path $made[0].FullName 'hello.txt') -Raw).Trim()
    if ($text -ne 'written by the chat') { throw "hello.txt holds: $text" }
    "chat without a folder: hello.txt is in $($made[0].Name)" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    Start-Sleep 5
    Shot '4-written'
}
# Whether the Settings dialog is up, waiting a few seconds for it.
function Settings-Open($process) {
    $process.Refresh()
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $by = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Close settings')
    for ($i = 0; $i -lt 8; $i++) {
        if ($window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $by)) { return $true }
        Start-Sleep 1
    }
    $false
}
# "Saya menu", then its Settings item, whose name also carries the shortcut.
function Settings-From-Menu($process) {
    Click $process 'Saya menu'
    Start-Sleep 2
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $items = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
        (New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::MenuItem)))
    $settings = $items | Where-Object { $_.Current.Name -like 'Settings*' } | Select-Object -First 1
    if (-not $settings) { throw "no Settings item in the menu: $(($items | ForEach-Object { $_.Current.Name }) -join '; ')" }
    Click-Element $settings
}
# Ctrl+, must open Settings. When it does not, the run still finds out why (lost focus, the key,
# or the dialog itself), takes the pictures through the menu, and then fails.
function Open-Settings($process) {
    [System.Windows.Forms.SendKeys]::SendWait('^,')
    Start-Sleep 1
    Shot '6-after-ctrl-comma'
    if (Settings-Open $process) { return 'the shortcut' }
    $r = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle).Current.BoundingRectangle
    [void][Win32.Mouse]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
    [Win32.Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)
    [Win32.Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)
    [System.Windows.Forms.SendKeys]::SendWait('^,')
    if (Settings-Open $process) { return 'the shortcut, only after a click in the window' }
    Settings-From-Menu $process
    if (Settings-Open $process) { return 'the menu only' }
    throw 'Settings opened neither from Ctrl+, nor from the menu'
}
function Look-At-Settings($process) {
    $way = Open-Settings $process
    "settings opened by $way" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    foreach ($page in 'Providers', 'Models') {
        Click $process $page ([System.Windows.Automation.ControlType]::TabItem)
        Start-Sleep 3
        Shot "6-settings-$($page.ToLower())"
    }
    Click $process 'Close settings'
    Start-Sleep 1
    if ($way -ne 'the shortcut') { throw "Ctrl+, did not open Settings at once: it opened by $way" }
}

$running = Start-Process $App -PassThru
try {
    Theme 1
    Start-Sleep 12
    Shot '3-start-screen'
    Write-Without-Folder $running
    Choose $running 'with-git' 'menu'
    Say $running 'case:ok summarise the notes'
    Start-Sleep 10
    Shot '5-chat-light'
    Theme 0
    Start-Sleep 4
    Shot '6-chat-dark'
    Theme 1
    Start-Sleep 2
    Look-At-Settings $running
    . (Join-Path $PSScriptRoot 'mcp.ps1')
    if (Engine-Configures-Mcp $App) { Try-Mcp $running }
    else { 'tool server: this engine cannot configure them; not tried' | Tee-Object -Append (Join-Path $Look 'chat.txt') }
    # The same app on a computer without git.
    [void]$running.CloseMainWindow()
    [void]$running.WaitForExit(15000)
    $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -and -not (Test-Path (Join-Path $_ 'git.exe')) }) -join ';'
    $running = Start-Process $App -PassThru
    Start-Sleep 12
    Shot '8-without-git-opened'
    Choose $running 'without-git' 'menu'
    Say $running 'case:ok hello'
    Start-Sleep 8
    Shot '9-without-git-sent'
} catch {
    "chat pictures stopped: $_" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    Shot '7-where-it-stopped'
    throw
} finally {
    Theme 1
    if (-not $running.HasExited) { [void]$running.CloseMainWindow(); [void]$running.WaitForExit(15000) }
    if (-not $running.HasExited) { $running.Kill() }
    Stop-Process -Id $provider.Id -ErrorAction SilentlyContinue
}
