# @saya/desktop

The SAYA desktop app: a thin Tauri 2 shell and a React 19 frontend over the bundled `saya`
engine. The shell owns the window and exactly one child process, `saya acp`; everything
that decides or executes lives in the engine. There is no database support.

```
src/                    React app (app/ = shell flow, shared/ = Tauri adapters)
src-tauri/              Rust shell (engine/ = sidecar spawn, relay, lifecycle, commands)
  permissions/app.toml  command allow-list     capabilities/default.json  main-webview grants
  binaries/             saya-engine-<triple> sidecar (gitignored; placed by npm run engine:fetch)
```

## Run it

```bash
SAYA_ENGINE_BIN=/path/to/saya npm run engine:fetch   # sha256 must match engine.lock
npm run tauri -w apps/desktop -- dev                 # dev server + app window
npm run tauri -w apps/desktop -- build --debug --bundles app   # unsigned debug bundle
```

The engine reads the user's own saya config and keys through the inherited environment. On macOS
and Linux the app also asks the account's login shell for its `PATH` once per start
(`login_path`), and gives the engine child, only it, the folders that are new: an app opened from
the Finder or a desktop menu otherwise finds few tools.
The app never reads, stores or asks for API keys; setup and missing-key messages come from
the engine and are shown as text.

## Tool servers and web search

What is allowed is the engine's to judge: the app holds no list of names, commands, addresses or
key shapes. It sends a plan and shows the engine's statement, warnings and refusals. The app's own
parts are reading a pasted description into the form, keeping keys, and the native yes.

The yes sits in the Rust relay (`engine/consent/`), which every message to the engine passes, so
the page alone cannot give it. The relay notes the engine's own plan answers and server lists, and
holds `_saya/setup/apply`, `_saya/mcp/test` and `_saya/websearch/test` until a native dialog,
worded from what the engine said, is answered. It asks for every server and every search service a
plan would set; a plan the shell did not see is refused. `_saya/mcp/setEnabled` is not asked about:
it only switches a server the person already saved, off and on again. This covers the settings
pages, not the app's terminal, where a command runs as typed.

### Ask before a saved key goes to a new address

`_saya/setup/check`, `_saya/setup/models` and applying a plan are held the same way when they would
send a saved key (a stored one, or one in an environment variable) to an address that is neither
the provider's own nor already saved with that key: "Send the key for X to Y?". One yes per pair,
until the app closes. Both facts come from the engine's `providers`, `status` and `profiles`
answers; the app keeps no list. A key just stored through the app's own key command may go to the
first address it is used with. `status` states a saved address as a host alone, so for it a
different port on that host is not told apart.

The engine tests of all this run with `SAYA_BIN=/path/to/saya cargo test live_`.

## The chat

The app mounts `ChatShell` from `@saya/ui` on the connected client
(inside React StrictMode). The shell attaches its approval handler to the client and shows approvals inline; the app never
advertises `insertText` because it has no editor. Launching records nothing: the session is
created on the first send. Links leave the app only as https, through the opener plugin, after
the user confirms them; the folder picker is a native dialog shown from Rust, which is the only way a folder becomes a workspace the side panes may read (saved in a Rust-owned file in the app data dir).

A debug build run with `SAYA_APP_SMOKE=<folder>` skips the UI flow, connects, mounts the chat
off-screen, checks the three facts above and the engine handshake, prints a report and exits.

## Sidecar lifecycle

- Spawned from Rust with the fixed argument list `["acp"]` through `tauri-plugin-shell`'s
  sidecar API, which resolves its path; the app then runs that command as a standard process,
  so that it can close stdin and still kill it. The webview holds no `shell:*` permission and
  cannot pass arguments.
- Started when the app opens. Restarted only when the user presses
  Restart: there is no automatic restart, so a crash cannot loop. The exit code is reported.
- On stop, restart, app quit, window close and when the state is dropped, its stdin is closed
  first so it can end the commands it runs; it is killed only if it has not exited after two
  seconds. The engine also exits when its stdin closes, so even a force-killed app leaves no
  engine behind.
- Bounds: lines over 1 MiB end the session with a stated reason; stderr keeps the newest
  200 lines of at most 2 KiB each, redacted, for diagnostics only.

## Leaving with a terminal at work

Quitting and restarting to update end every terminal. `leaving.rs` asks first, in one native
dialog, when a terminal is running a program; a shell at its prompt is not asked about. It covers
the tray's Quit, closing the window, the macOS menu's Quit (`app_menu.rs` replaces the standard
item, which ends the process without asking) and the update. Quit from the Dock, logging out and
shutting down are not asked about. On macOS and Linux "running" means a program in front of the
terminal, so a job put in the background with `&` is not counted; on Windows it means the shell
has a child process.

## Timers and reminders

`src/reminders/` owns the list, the clock and the firing; the page calls `reminders_*` and
listens for `reminders://changed`.

- Kept in `reminders.json` in the app data folder, replaced whole. It is not one of the stores
  the page can write. A file that cannot be understood is renamed `reminders.damaged.json`.
  `reminders.lock` lets one running copy keep them.
- Reminder times are local wall time plus a repeat rule, resolved with `jiff` (Unlicense or
  MIT) in the zone the computer has now. Timers and "remind me again" count on a clock that
  includes sleep and ignores a set wall clock.
- What fired is written before it is announced. If it cannot be written it is still shown, and
  may be shown again after a restart.
- The clock is looked at every 15 seconds at least. Closing the window quits the app unless
  "keep running" is on.
- The model's commands (`reminders_chat_*`) see and stop only what was set in the chat.
- A click on the notification opens the card on macOS; Windows and Linux report no clicks.

## Open from anywhere and at login

Both are off until the user turns them on (Settings > General), and `reach` registers nothing
before that. The page has three commands of its own; it holds no plugin permission.

- The shortcut shows and focuses the window, and hides it when SAYA is in front (minimises it on
  Windows and Linux when there is no tray icon). It needs a modifier besides Shift. A refused one
  leaves the old one in place. Linux under Wayland has no system-wide shortcuts, and says so.
- The login entry is a launch agent (macOS), a `Run` value (Windows) or an autostart desktop
  entry (Linux), each written by `reach::login` with the path quoted or escaped. The switch shows
  what the system says, including "turned off in the system's settings". It starts the app with
  `--at-login`: hidden when the tray icon is shown, otherwise a window that does not ask for
  focus. The Windows uninstaller removes the value; on macOS and Linux, turn it off first.

## Keep running when the window is closed

Off by default; kept in `reach.json`. `reach/closing.rs` catches only the window's own close and
hides it, and only while the tray icon is shown. The first time, a dialog says where SAYA went.
Logging out, shutting down, Quit and updates do not go through a window close.

## Windows and Linux

- Every child process is started through `os::command` (no console window on Windows) and every
  path is resolved through `os::canonical` (no `\\?\` prefix); a test fails on any other call.
- The webview keeps a browser's reload, print and history keys and a page menu with Refresh.
  `shared/browser-keys` stops them; the menu stays for text fields and selected text.
- Without git, the Changes pane says it is not installed and offers no commit, branch or publish
  actions. On a Mac without the developer tools `os::git` never runs `/usr/bin/git`, which would
  open Apple's installer.
- The app's data lives in the OS app data folder under `com.databookstudio.saya`. A first start
  after the older `dev.saya.app` copies its files over once (`appdata::migrate`) and leaves the old
  folder alone. Worktrees made before stay in the old folder, so deleting it deletes them.
- A chat without a folder works in `chats/<date>-<id>` below that folder (`src/chats`). The
  shell makes it on the first message and records it in `chats.json`; the page can only hand back
  a path it was given. Where a git repository lies above (a home folder can be one) the folder
  gets a `.git` file pointing nowhere, so git stops there. A recorded folder that has gone is put
  back empty, marked, so the chat can still be read. Deleting a chat with files asks first; the files stay while
  another chat, archived or not, uses the folder, or when that cannot be checked.
- The Windows uninstaller's box (off by default) removes the app's settings, drafts and web data.
  `src-tauri/windows/uninstall.nsh` removes each file by name instead of the whole folder, so chat
  worktrees under `worktrees` and chat files under `chats` stay, and it says where. A new file in the data folder has to be
  added there; `scripts/uninstall.test.mjs` fails until it is. Chats are the engine's and live in
  `%APPDATA%\saya`, which the uninstaller never touches.
- Keep-awake is macOS only, so elsewhere there is no switch. The tray glyphs are the rings of
  the logo, black on macOS (tinted by the menu bar) and lavender elsewhere.

## Permissions

The capability names the `main` webview (`webviews: ["main"]`, never `windows`, never a remote
URL). It holds: `allow-app-commands` (every command in `permissions/app.toml`),
`core:event:allow-listen`, `core:event:allow-unlisten`, the notification permission check and
request (the shell itself shows each notification, with the chat id attached, so a click opens that
chat) and `opener:allow-open-url` limited to `https://`. Saving an export or a table, keeping the Mac awake
and sorting dropped files are Rust commands: the save place comes only from a native dialog, the
keep-awake helper and its arguments are fixed, and a drop never grants a folder. A file dropped
from outside the chat's folder is read (first 64 KiB, at most 8 files) only when the Rust side saw
that path in the window's own drop event, and only once; the page cannot name a file to read.
`npm run check:permissions` fails when the commands
registered in `src-tauri/src/lib.rs` and the allow-list differ, or when the capability grants
anything off that list or widens its scope. CSP: `default-src 'self'`, no inline scripts,
`connect-src` only Tauri IPC, `frame-src 'none'`.

The app's own webview may load only the bundled app (in development, the dev server): a
navigation guard in `main_window.rs` refuses every other address.

## Browser preview

The Preview pane (⇧⌘P) shows a page of a local dev server inside the right panel. It is a Tauri
child webview (the `unstable` feature of `tauri`) added to the main window by Rust and laid over the
pane's body; the page reports the pane's rectangle through `preview_show` / `preview_bounds`.

- Addresses: `http` on `localhost`, `*.localhost`, `127.0.0.1` or `[::1]` only, no credentials,
  and never the app's own `tauri.localhost`, `ipc.localhost` or `asset.localhost`. The
  pane checks first; Rust (`preview/url.rs`) checks every `preview_show`, and again for every
  navigation the page makes (links, redirects) through `on_navigation`. A refused link is reported
  as its host only. New windows and downloads are denied.
- No access to the app: the child webview is labelled `preview`, which no capability lists, so it
  can call no command and no plugin, even when it shows the dev server of this very app. The
  capability tests (Rust and `check:permissions`) fail if the grant widens to `windows`, to
  `preview` or to a remote URL.
- Its own storage: a non-persistent store on macOS, a folder of its own elsewhere.
- Commands: `preview_show`, `preview_bounds`, `preview_hide`, `preview_close` and `preview_step`
  (a fixed enum: back, forward, reload). None takes a script, a header or a path.

## Smoke check (dev only)

A debug build with `SAYA_APP_SMOKE=<existing absolute folder>` runs the real sequence
without UI: start the sidecar, `initialize`, `session/new` in that folder, print
`SAYA_SMOKE ok|failed` plus engine name, version, protocol and session id, quit through the
normal exit path, and return status 0 or 1. Release builds ignore the variable.

```bash
HOME=$(mktemp -d) SAYA_APP_SMOKE=$(mktemp -d) \
  src-tauri/target/debug/bundle/macos/SAYA.app/Contents/MacOS/saya-desktop
```

## The engine in a signed build

The engine is bundled as `saya-engine` (`saya` is the command-line tool's name). On macOS a
signed build must keep the engine's signing identifier `saya`, or the Keychain asks again for
saved keys: after `tauri build --bundles app`, run
`node scripts/macos-engine-identifier.mjs <SAYA.app> "<signing identity>"`, then make the `.dmg`
from that app (not with `tauri bundle`, which signs the engine afresh) and notarise it. The
release workflow does this ([docs/releasing.md](../../docs/releasing.md)).
