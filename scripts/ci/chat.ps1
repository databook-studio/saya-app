# Pictures of the chat screen: a fake model, a folder chosen in the real dialog, one prompt,
# light and dark. For looking only, so a step that does not work is reported, not fatal.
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
function Click($process, $name) {
    Click-Element (Find $process $name ([System.Windows.Automation.ControlType]::Button))
}
# Takes the folder the system dialog offers (Documents): enough to reach the chat screen. Also
# writes down how long the dialog took to appear.
function Choose($process, $label) {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    Click $process 'Choose folder'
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

$running = Start-Process $App -PassThru
try {
    Theme 1
    Start-Sleep 12
    Shot '3-start-screen'
    Choose $running 'with-git'
    Say $running 'case:ok summarise the notes'
    Start-Sleep 10
    Shot '5-chat-light'
    Theme 0
    Start-Sleep 4
    Shot '6-chat-dark'
    # The same app on a computer without git.
    Theme 1
    [void]$running.CloseMainWindow()
    [void]$running.WaitForExit(15000)
    $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -and -not (Test-Path (Join-Path $_ 'git.exe')) }) -join ';'
    $running = Start-Process $App -PassThru
    Start-Sleep 12
    Shot '8-without-git-opened'
    $running.Refresh()
    try { Choose $running 'without-git' } catch { "without git, no folder to choose: $_" | Add-Content (Join-Path $Look 'chat.txt') }
    Say $running 'case:ok hello'
    Start-Sleep 8
    Shot '9-without-git-sent'
} catch {
    "chat pictures stopped: $_" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    Shot '7-where-it-stopped'
} finally {
    Theme 1
    if (-not $running.HasExited) { [void]$running.CloseMainWindow(); [void]$running.WaitForExit(15000) }
    if (-not $running.HasExited) { $running.Kill() }
    Stop-Process -Id $provider.Id -ErrorAction SilentlyContinue
}
