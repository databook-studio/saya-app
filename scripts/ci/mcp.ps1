# Adding a tool server in the installed app, with real clicks on the shell's own question: "no"
# starts and saves nothing; "yes" tests, saves and then removes it. Run by chat.ps1, whose Find,
# Click and Shot it uses, and only when the engine inside the app can configure servers.

# Whether the installed engine says it can (`mcp.config` in its capabilities).
function Engine-Configures-Mcp($app) {
    $engine = Join-Path (Split-Path $app) 'saya-engine.exe'
    $start = New-Object System.Diagnostics.ProcessStartInfo($engine, 'acp')
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $child = [System.Diagnostics.Process]::Start($start)
    $child.StandardInput.WriteLine('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":1,"clientCapabilities":{}}}')
    $reply = $child.StandardOutput.ReadLine()
    $child.StandardInput.Close()
    if (-not $child.WaitForExit(10000)) { $child.Kill() }
    [bool]($reply | ConvertFrom-Json).result.agentCapabilities._meta.saya.mcp.config
}
# A real click lands only on what is in view: focusing scrolls it there first.
function Press($process, $name, $type = [System.Windows.Automation.ControlType]::Button) {
    $element = Find $process $name $type
    $element.SetFocus()
    Start-Sleep -Milliseconds 300
    Click-Element $element
}
function Fill($process, $name, $words) {
    (Find $process $name ([System.Windows.Automation.ControlType]::Edit)).SetFocus()
    # SendKeys reads these as commands unless each is in braces.
    [System.Windows.Forms.SendKeys]::SendWait(($words -replace '([+^%~(){}\[\]])', '{$1}'))
    Start-Sleep -Milliseconds 500
}
function Shown($process, $words) {
    [void](Find $process $words ([System.Windows.Automation.ControlType]::Text))
}
# The native question: a window of its own, found by its title as the folder dialog is.
function Answer($process, $button) {
    $title = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Allow SAYA to run this program?')
    $desktop = [System.Windows.Automation.AutomationElement]::RootElement
    $dialog = $null
    for ($i = 0; $i -lt 60 -and -not $dialog; $i++) {
        Start-Sleep -Milliseconds 500
        $process.Refresh()
        $dialog = $desktop.FindFirst([System.Windows.Automation.TreeScope]::Children, $title)
        if (-not $dialog) {
            $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            $dialog = $window.FindFirst([System.Windows.Automation.TreeScope]::Children, $title)
        }
    }
    if (-not $dialog) { throw 'the native question did not appear' }
    Shot '10-mcp-question'
    $by = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, $button)
    $found = $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $by)
    if (-not $found) { throw "the question has no button named $button" }
    Click-Element $found
    Start-Sleep 2
}
function Saved-Servers {
    $file = Join-Path $env:APPDATA 'saya/config.toml'
    if (Select-String -Path $file -Pattern 'mcp_servers' -Quiet) { return $true }
    $false
}

# Removes the one server that is saved.
function Remove-Server($process) {
    Press $process 'Remove'
    Start-Sleep 1
    # The question's own "Remove" is the last one on the page.
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $by = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Remove')
    $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $by)
    Click-Element $all[$all.Count - 1]
    Start-Sleep 3
    if (Saved-Servers) { throw 'the server was not removed' }
}
# A server started the way most are, through npx (npx.cmd here). Its package is made here, in a
# folder with a space in its name, and npm is told to stay offline: nothing is fetched.
function Try-Npx($process) {
    $package = Join-Path $env:TEMP 'saya npx fixture'
    New-Item -ItemType Directory -Force $package | Out-Null
    $server = Get-Content (Join-Path $PSScriptRoot '../../packages/acp-client/test/support/fake-mcp.mjs') -Raw
    # npm writes a launcher for a package's program, and reads this line for what runs it.
    [IO.File]::WriteAllText((Join-Path $package 'server.mjs'), "#!/usr/bin/env node`n$server")
    [IO.File]::WriteAllText((Join-Path $package 'package.json'), '{"name":"saya-npx-fixture","version":"1.0.0","bin":"server.mjs"}')
    # Once by hand: it shows npx itself works, and the first start is the slow one.
    $hello = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | & npx.cmd --offline --yes $package
    if ("$hello" -notmatch 'hello') { throw "npx cannot start the fixture by itself: $hello" }

    Press $process 'Add a server'
    Fill $process 'Name' 'fixture'
    Fill $process 'Program' 'npx'
    $at = 0
    foreach ($word in '--offline', '--yes', $package) {
        $at++
        Press $process 'Add an argument'
        Fill $process "Argument $at" $word
    }
    Press $process 'Continue'
    Shot '10-mcp-npx-review'
    Press $process 'Test'
    Answer $process 'Allow'
    Shown $process 'It works: 1 tool'
    Shot '10-mcp-npx-tested'
    Press $process 'Save'
    Start-Sleep 3
    if (-not (Saved-Servers)) { throw 'the npx server was not saved' }
    Remove-Server $process
    "tool server through npx: tested, saved and removed" | Tee-Object -Append (Join-Path $Look 'chat.txt')
}

# Called with Settings closed; leaves it closed.
function Try-Mcp($process) {
    $mark = Join-Path $env:TEMP 'saya-fake-mcp-started'
    Remove-Item $mark -ErrorAction SilentlyContinue
    [void](Open-Settings $process)
    Press $process 'MCP servers' ([System.Windows.Automation.ControlType]::TabItem)
    Press $process 'Add a server'
    Fill $process 'Name' 'fixture'
    Fill $process 'Program' (Get-Command python).Source
    Press $process 'Add an argument'
    Fill $process 'Argument 1' (Join-Path $PSScriptRoot 'fake_mcp.py')
    Press $process 'Add an argument'
    Fill $process 'Argument 2' $mark
    Press $process 'Continue'
    Shown $process 'This program runs on this computer with your rights.'
    Shot '10-mcp-review'

    Press $process 'Test'
    Answer $process "Don't allow"
    Shown $process 'You did not allow it, so nothing was sent, started or saved.'
    if (Test-Path $mark) { throw 'the server was started after a no' }
    if (Saved-Servers) { throw 'a server was saved after a no' }
    Press $process 'Save'
    Answer $process "Don't allow"
    if (Saved-Servers) { throw 'a server was saved after a no' }

    Press $process 'Test'
    Answer $process 'Allow'
    Shown $process 'It works: 1 tool'
    if (-not (Test-Path $mark)) { throw 'the server was not started by the test' }
    Shot '10-mcp-tested'
    # The yes covers saving the same server: no second question.
    Press $process 'Save'
    Start-Sleep 3
    if (-not (Saved-Servers)) { throw 'the server was not saved' }
    Shot '10-mcp-saved'

    Remove-Server $process
    "tool server: refused, then tested, saved and removed" | Tee-Object -Append (Join-Path $Look 'chat.txt')
    Try-Npx $process
    Press $process 'Close settings'
    Start-Sleep 1
}
