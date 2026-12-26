# @saya/ui

The chat experience for the SAYA desktop app, as React 19 components and a state layer over
`@saya/acp-client`. It presents what the engine reports and sends the user's choices back; it
decides and executes nothing. No Tauri imports, no Node APIs, no database surface.

```tsx
import { AcpClient } from '@saya/acp-client'
import { ChatShell } from '@saya/ui'

const client = new AcpClient({ transport, clientInfo: { name: 'saya-app', version } })

<ChatShell
    client={client}
    workspace="/absolute/folder" // optional
    host={{
        openExternal: url => openInBrowser(url), // called only after the user confirmed the link
        pickWorkspace: async () => chooseFolder(), // optional; resolve null when cancelled
    }}
/>
```

Importing `@saya/ui` also loads its stylesheet (`@saya/ui/styles.css` is the same file, for
hosts that want to import it explicitly). The shell fills its parent: give the parent a height.

## `ChatShell` contract

| Prop          | Type                                               | Meaning                                                                                         |
| ------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `client`      | `AcpClient`                                        | Any `AcpClient`. The shell calls `initialize()` itself; do not call it first.                   |
| `workspace`   | `string?`                                          | Absolute folder a first chat starts in. Omit it: the user chooses, or the last one is restored. |
| `host`        | `ChatHost` (below)                                 | The only way out of the webview.                                                                |
| `initialPane` | `'changes' \| 'tasks' \| 'activity' \| 'launcher'` | Optional. Opens the right panel at start (kept open even in a narrow window).                   |

`ChatHost` has one required member and the rest optional. Everything optional is additive: a host
that omits it simply gets no such row or button.

| Member                             | Meaning                                                                                                                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openExternal(url)`                | Required. Called only after the user confirmed the https link.                                                                                                                |
| `pickWorkspace?()`                 | Resolves a folder or `null`. Absent: no "Open folder" item in the More menu.                                                                                                  |
| `revealPath?(path)`                | Shows a folder in the system file manager. Absent: no such row in the popover.                                                                                                |
| `gitBranch?(cwd)`                  | Read-only: the folder's current branch or `null`. Absent: no branch row.                                                                                                      |
| `instructionFiles?(cwd)`           | Instruction files that exist in the folder (for example `AGENTS.md`). Absent: no rows.                                                                                        |
| `openEngineFile?(path, checkOnly)` | Opens a file the engine keeps outside the folder (`MEMORY.md`, `instructions.md`, your own skills); `checkOnly` only asks.                                                    |
| `openInEditor?(path)`              | Opens a file with the default app. Offered only for the types in `utils/openable.json`; the host checks again.                                                                |
| `resolveDropped?(cwd, p, docs?)`   | Which dropped paths are inside the folder; may also return outside files' first bytes (`files`). `docs` (`maxBytes`, `endings`): such documents come whole. Absent: no drops. |
| `searchFiles?(cwd, q, n)`          | Fuzzy search over workspace-relative paths (gitignore-aware, bounded). Absent: no search.                                                                                     |
| `files?`                           | `FilesHost`: `list(cwd, dir)` and `read(cwd, path)`. Absent: no Files pane.                                                                                                   |
| `git?`                             | `GitHost`: `status(cwd)`, `diff(cwd, path, untracked)`; `trust` when a folder's Git settings run programs. Absent: edits.                                                     |
| `terminal?`                        | `TerminalHost`: `open`, `write`, `resize`, `close`, `onData`, `onExit`. Absent: no Terminal pane.                                                                             |
| `reminders?`                       | `RemindersHost`: the app's timers and reminders (`list`, `add`, `cancel`, `done`, `snooze`, `onChange`, `onOpen`). Absent: no page.                                           |
| `prompts?`                         | Keeps the person's saved prompts (`Persistence`). Absent: no page and no way to save one.                                                                                     |
| `preview?`                         | `PreviewHost`: a page of a local dev server over the Preview pane (below). Absent: no Preview pane.                                                                           |
| `settings?`                        | `{ load(), save(all) }` for the user's settings (theme, notifications, defaults). Absent: kept in memory only.                                                                |
| `chatFolders?`                     | `ChatFolderHost`: folders for chats without one (make, ready, save a copy, delete). Absent: a folder is chosen first.                                                         |
| `reach?`                           | `ReachHost`: the system-wide shortcut and "Open at login", for Settings > General. Absent: neither row.                                                                       |
| `engine?`                          | `EngineHost`: `info()`, `diagnostics()`, `restart()`, for Settings > Engine. Absent: the page has no such rows.                                                               |
| `banner?`                          | `{ label, onAction() }`: a line at the foot of the sidebar, such as "Relaunch to update".                                                                                     |
| `requestWorkspace?(folder)`        | Asks the host to grant the panes a folder a chat opens in; false: panes show "not an open workspace".                                                                         |
| `metadata?`                        | `{ load(), save(all) }` for the app's own per-chat names, pins and archive marks. Absent: kept in memory only.                                                                |
| `drafts?`                          | `{ load(), save(all) }` for unsent message text by chat (text only, bounded). Absent: drafts last until the window closes.                                                    |
| `memory?`                          | `{ load(), save(all) }` for recent folders (max 10) and the chat last in view. Absent: nothing is restored.                                                                   |
| `printPage?`                       | Opens the system's print panel, which can save a PDF. Absent: no "Save as PDF…".                                                                                              |
| `exportText?`, `exportCsv?`        | Save text as Markdown, or a table as CSV, where the user picks in a native dialog. Absent: no such buttons.                                                                   |
| `notify?(note)`                    | A native notification for a chat out of view: its name and folder, never message text.                                                                                        |
| `setBadge?(count)`                 | The number of chats that need the user (an approval waits, or a turn ended unseen).                                                                                           |
| `onNotificationOpen?(h)`           | The host calls `h(sessionId)` when the user opens a notification; returns the unsubscribe.                                                                                    |

The `files`, `git` and `terminal` objects must keep one identity for as long as the shell is mounted
(define them once, not per render): the terminal tabs end when the `terminal` object changes.
A repository's own Git settings can name programs (filters, an SSH command, a signing program).
The desktop host then runs no git or GitHub CLI there; Changes names the settings and offers
"Trust this folder's Git settings", which only a native dialog can grant. Trust is kept per folder
and per digest of those settings. The user's global and system Git settings are theirs.

A push of commits that hold Git LFS files is refused (the upload step is a hook). The gate fails closed: only git saying there is no repository skips the checks, and a bare
repository is refused. A pull request's repository is worked out from `origin`, named in the
native question and passed to gh; a fork offers its parent and itself. gh is asked only about github.com, `GH_HOST` and hosts it
is logged in to, without tokens meant for another. A remote that git would
take as a path (no address, or a local one) counts as such a setting. When
the settings do not fit in one question, the question says so and offers no trust. Every git call,
including those the GitHub CLI makes, runs with the folder's hooks off (commit, push and pull
request say so to the user), fetches nothing by itself and uses only https, http, ssh and git (a
trusted local push also uses file).

Paths in `FilesHost` and `GitHost` are workspace-relative; the host must refuse anything that leaves
the folder. `TerminalHost` carries keystroke bytes and sizes only: the host chooses the program, and
the engine never drives it. `src/dev/fake-workspace.ts` has in-memory versions for the playground.

### Preview, Settings and split view

`PreviewHost` has `native`, `show(url, area)`, `bounds(area)`, `hide()`, `close()`, `step(action)`
and the `onNavigated` / `onBlocked` feeds. The pane checks the address with `parsePreviewUrl` (only
`http://localhost`, `*.localhost`, `127.0.0.1` and `[::1]`, no credentials) and the host must check
again: it paints the page in a view with no access to the app. While a dialog, popover or menu is
open, or the panel is hidden, the pane asks the host to hide the page (a native view paints above
the DOM). `native: false` (the playground's `fakePreview()`) shows a placeholder instead.

Settings (⌘, or More > Settings) is a window over the chat with its pages in four groups:
App (General, Chats, Shortcuts), AI (Providers, Models), Agent (Instructions, Memory, Permissions,
MCP servers, Hooks) and About (Engine, About). A page is offered only when the engine offers what
it shows. Providers adds one in steps (choose, connect, pick a model, confirm), which the first-run
setup also uses. The pages: General (theme, text size, notifications, reopen
the last chat, "Open from anywhere" and "Open at login" where the host has them, and "Check pull requests on GitHub", off at first: the header's pull request chip
asks GitHub only when it is on), Chats (the mode and model new chats start with, from what the engine reports; a mode that
would skip approvals is never listed and is dropped from saved settings), Shortcuts (read-only, from
the tables the keys are handled from), Instructions (your standing instructions, the size left, Save; a file changed elsewhere is said and nothing is overwritten unasked; only when the engine offers it), Memory (the lines in `MEMORY.md`, Everywhere and This project (only Everywhere for a chat without a folder), with add, forget after asking, its path, and the on/off switch when the engine reports one; a choice saved during a chat reads "Remembered: …" there with Forget) and Engine (version and protocol from `initialize`, the binary,
the redacted output, Restart). Changes apply at once and go through `host.settings`.

⌘\ (or the header button) splits the chat area in two: a picker chooses a second chat, which has its
own transcript, composer and approvals; × closes it. At most one split.

### Many chats at once

One engine holds many sessions, each in its own folder. Each chat's message box (text, mentions,
pastes, images and queued messages) is kept outside the views and the store, per chat, so it
survives chat switches, worker records and an engine restart. The store keeps one view per session id
(transcript, plan, usage, mode, model), so switching chats never stops or cancels a turn running in
another chat, and its updates keep landing in its own view. The sidebar marks each chat: running
(spinner), needs you (an approval waits; it stays pending until that chat is opened and answered),
unread, failed or stopped (a turn ended while you were elsewhere). Names, pins and archive marks are
the app's own (the engine has none): `host.metadata` keeps them. Delete closes a live chat in the
engine and moves it under Archived, marked as deleted; it does not erase the engine's record.

### Approvals

The shell attaches its approval handler to the client with `client.onPermissionRequest` while it is
mounted, and detaches (denying whatever is still waiting) when it unmounts. Any `AcpClient` works;
build it with `insertText` unset unless the host has an editor target, because that capability is
fixed at `initialize`. An approval nobody is mounted to answer is denied.

### One store per client

`storeFor(client)` returns the single `SayaStore` for a client. Mounting, unmounting and
remounting `ChatShell` (tabs, React StrictMode) keeps the same sessions and the same single event
stream, and never calls `initialize` twice.

## Layout

Three panes, hairline borders, no shadows except popovers and dialogs:

- **Left sidebar** (a `nav` landmark named "Sessions"): New chat, Search (filters chats across
  folders), Skills (a page listing the chat's skills with Use and Show file, and what was skipped and why; disabled when the engine does not list them), More (open folder, about); the
  folders the engine has chats for, each collapsible with a "New chat in this folder" button and its
  chats newest first (a menu per chat: copy id, close); at the foot an optional host banner and the
  engine row (diagnostics, about). A dot marks a chat in the background that waits for an approval.
- **Centre** (`main`): the title row (sidebar toggle with back and forward while the sidebar is
  closed, the chat title, a chat menu, the environment and context button), the conversation (a
  labelled log), and the composer with the footer (model, mode, context ring).
- **Right panel** (`complementary`): a launcher list, or Changes (the folder's git working tree
  against HEAD with a diff per file, refreshed when a turn ends, plus the files the engine edited),
  Tasks (the plan), Activity (every tool call), Files (⇧⌘F: a lazy read-only tree and file viewer)
  and Terminal (⌃`: PTY tabs in the chat's folder). Files and Terminal rows appear only when the host
provides `files`/`terminal`, and Preview (⇧⌘P: a local dev server) only when it provides `preview`.

Both side panes resize by dragging their edge or from the keyboard (the edge is a focusable
separator: arrows step 16 px, Home and End jump to the limits) and collapse. Below 900 px wide the
sidebar starts closed, below 1100 px the panel starts closed; reopening them is the user's choice.
The title row is the window drag region (`data-tauri-drag-region`).

### Keyboard shortcuts

| Chord | Action                                |
| ----- | ------------------------------------- |
| `⌘B`  | Show or hide the sidebar              |
| `⌥⌘B` | Show or hide the right panel          |
| `⇧⌘D` | Changes pane (again: close the panel) |
| `⇧⌘T` | Tasks pane                            |
| `⇧⌘A` | Activity pane                         |
| `⌘K`  | Search chats                          |
| `⌘F`  | Find in the chat (the pane in focus)  |
| `⇧⌘P` | Preview pane                          |
| `⌘,`  | Settings                              |
| `⌘+`  | Larger text                           |
| `⌘−`  | Smaller text                          |
| `⌘0`  | Default text size                     |
| `⌘\`  | Split the chat, or close the split    |

Off macOS `Ctrl` stands in for `⌘`, and every label is written out (`Ctrl+Shift+D`, `Alt` for
`⌥`). Matching uses the physical key, so Option does not change the letter; AltGr (which Windows
reports as `Ctrl+Alt`) types its character and runs nothing. In the terminal, off macOS, `Ctrl+V`
pastes and `Ctrl+C` copies when text is selected.

## What the shell does

- Starts the engine connection, lists the recorded sessions of every folder (`session/list` without
  a `cwd`), and opens a session only on the first send. The engine keeps four sessions open per
  process: before a fifth, the least recently used chat that is idle and safe to close is closed
  (not deleted: it stays in the sidebar and loads again when opened, with its mode, model and effort
  set again; bypass is never set again). A chat in view, running, waiting for an answer, with a
  running worker or command, or with a queued message is never closed. A recorded chat loads in the
  folder it was recorded in.
- Streams the answer (markdown: headings, lists, tables, inline code, fenced code with a Copy
  button), thoughts (collapsed), tool calls (one line each: status, the engine's title, `+n −m` for
  edits; a click expands the files, diff, bounded output and arguments), the plan, usage and the
  engine's commands.
- Find in chat (`⌘F`): counts matches in messages and step titles, Enter and ⇧Enter step through
  them, Escape returns the focus. A folded step group or thinking block that holds the match is
  opened. Matches are painted with the CSS Custom Highlight API (an outline where it is missing),
  at most 1,000 of them; the transcript is not re-rendered as you type.
- Code blocks name their language and are coloured (highlight.js grammars through `lowlight`, the
  common languages only, loaded on first use, built as React elements, never HTML). Blocks over
  50 KB stay plain; a streaming block is recoloured when its text rests. The file viewer does the
  same by extension.
- Asks for approvals in a card at the end of the conversation: the engine's description, the working
  folder, the command or arguments in full, a diff for edits. A box that does not show everything says so under it, and what the engine says ahead of the command or the change (for example that hidden characters were replaced) is shown ahead of it. The model's own description is marked
  "SAYA says", a command that is not sandboxed "Runs on your computer" (Settings and the first run
  say that approved commands run with your rights, and that Windows has no sandbox), and control, zero-width and text-direction characters are written out (`⟨U+202E⟩`). Focus starts on **Reject**; Escape and
  Reject deny; "Allow once" and "Allow for this session" appear only when the engine offered them,
  with the engine's own labels. A request the engine makes stale (turn cancelled, session closed)
  is removed, not answerable. Nothing is remembered between requests; there is no auto-approve, no
  timer and no bypass. An approval for a chat you are not looking at waits (it is flagged in the
  sidebar) and is denied if the shell goes away.
- Lists modes and models exactly as the session reports them. A mode that would skip approvals
  (`bypass`, auto-approve and similar) is never listed and `setMode` refuses it without asking the
  engine. A change shows "Waiting for the engine" until the engine confirms.
- Composer: Enter sends, Shift+Enter adds a line, Escape or the Stop button cancels a running turn,
  a leading `/` suggests the engine's commands, skills under their own heading (arrows, Enter/Tab, Escape). "Attach files" in the
  `+` menu, paste and drop take images (up to 4, 30 MiB each, PNG/JPEG/WebP/GIF, only when the engine
  says the model accepts them) and text or code files. A file's text goes with the prompt as
  attached context, only when the engine advertises `contextAttach`, within its limits (8 files,
  16 KB each, 64 KB together); a longer file is cut and its chip says so. Other binary files and text
  files over 5 MB are refused with the reason. Attached files wait with their chat, in memory only.
  A file dropped from inside the chat's folder becomes a mention instead (the `+` menu and paste
  cannot tell where a file lives, so they attach the text).
- Documents (PDF, Word, Excel, PowerPoint): the types the engine advertises in
  `saya.documents.types`, of those the client knows (`DOCUMENT_FORMS`); any other is refused, and
  an older Office file is told what to be saved as. The file goes whole, as an embedded resource
  the engine reads (the app never parses it), within the engine's size and count and the request
  limit. One dropped from inside the folder is attached too, not mentioned. The answer's
  `_meta.saya.documents` (`name`, `unit`, `pages`, `firstPage`, `lastPage`, `notes`) is what the
  message says was read and what could not be; refusals are shown in the engine's words and the
  message goes back to its box. These fields, and never the file or its text, are kept with the
  chat, so a reopened one shows them again and offers "Attach again". Together they are bounded:
  the oldest lose all but the names first.
  One request line may be 1 MiB, or what the engine advertises as `saya.maxRequestBytes`. The whole
  message is measured as it is written. Images are made to fit beside the rest of it, from the
  original each time: at most 2048 pixels on the long side, PNG while it fits, then JPEG, then
  smaller, never larger; the preview stays the original and "Made smaller to send" says so.
  Location data and notes are taken off images sent unchanged. An animated picture that does not
  fit is refused. A message that still does not fit stays in the box with the reason.
  Rewind reaches back to before the first message where the engine can, and warns that files
  changed by commands are not put back.
  Search in the sidebar also asks the engine, where it can, for every saved chat holding the
  words: each shows its title, folder and the words, and opens with find-in-chat on them.
  "Short chat titles" (Settings > Chats, on) asks the engine for a written title per new chat,
  from the next engine start; a name you give wins.
  A reopened chat lists its earlier steps with the command and line counts only; they are
  history, not part of Activity or Changes.
  A new chat lists its folder's commands and skills ("/" and the Skills page) before the first
  message, where the engine can.
  A question the model put to you reads "Asked you: …" in its row, and a saved choice
  "Remembered: …".
  A reopened chat says how a turn that did not finish ended (stopped, paused, a limit or a
  failure) with the files it had changed.
  A failed prompt gives its text back; prompts over 256 KiB are refused locally with a reason.
- The environment and context popover shows the folder, optional host facts (branch, instruction
  files, show in file manager) and the context total from `usage_update`. The per-category
  breakdown and a memory view are not offered: the engine does not report them.
- Engine states: starting, ready, crashed, incompatible (both versions shown), missing provider
  key. Each failure carries the engine's own message verbatim; the heading and the offered action
  (try again) are the UI's.
- Links in model text open only after a confirmation dialog shows the full https address; other
  schemes are dropped. Images in model text are never loaded (alt text and address are shown).

## Lower-level pieces

Everything the shell is made of is exported: `Transcript`, `ToolCallCard`, `DiffView`,
`ApprovalCard`, `PlanPanel`, `UsageMeter`, `ModelModePicker`, `Composer`, `Sidebar`, `RightPanel`,
`EngineStatus`, `Markdown`; the state layer (`SayaStore`, `storeFor`, `useSayaClient`,
`useStoreState`, `useSession`, `useApprovals`, `ApprovalBroker`); and the pure
`sessionReducer` with `emptySession`. The reducer folds `session/update` events into a
`SessionView` (transcript, tool calls keyed by id, plan, usage, commands, modes, options, turn
state) and is tested against the recorded engine transcripts in `contracts/transcripts`.

## Security

Model text, tool output and file contents are untrusted. Markdown is rendered by
`react-markdown`, which builds React elements and, with `skipHtml`, drops raw HTML; nothing in the
package uses `dangerouslySetInnerHTML` (a source-level test and a lint rule enforce it).

## Styling

Text size is 80 to 160 % in steps of 10, saved with the settings. It is applied as the document's
root font size, so every length in the theme is in rem (1 px and 2 px hairlines excepted); pane
widths, the fold-away breakpoints and the terminal's font follow it.

Plain CSS over design tokens in `src/theme/tokens.css` (CSS variables on `.saya-root`; light by
default, dark via `prefers-color-scheme` or `data-theme="dark"` on the root or any ancestor, and
`data-theme="light"` forces light). No external
fonts or CDNs: Inter and JetBrains Mono are used when the host app ships them, with system
fallbacks. Dialogs mount inside the shell root so the tokens apply to them.

## Develop

```bash
npm run dev -w @saya/ui              # the playground (below)
npm test -w @saya/ui                 # Vitest + Testing Library, coverage gate 85% lines
npm run typecheck -w @saya/ui
npm run build -w @saya/ui            # library build (dist/)
npm run build:playground -w @saya/ui # playground build (dist/playground/)
```

The playground renders `ChatShell` against `src/dev/scripted-agent.ts`, a scripted engine on an
in-memory transport, with two folders and six recorded chats. It opens on the first chat, which
replays a whole turn (a read, a shell command with output, an edit with a diff, a plan, usage at
35%, and an answer with headings, lists, a table, inline code and a code block). Send any message
to run a live turn that stops at an approval card (`/help` gives a short answer). Query parameters:

- `?pane=changes|tasks|activity|files|terminal|preview|launcher` opens the right panel at that pane;
- `?demo=approval` starts the live turn at load, `?demo=empty` opens no chat;
- `?demo=firstrun` is the setup screen of a new install, `?demo=firstfail` the same with a
  failing connection test;
- `?theme=dark|light` forces a theme.

Nothing there is real: no engine, no keys, invented paths.

## Formulas

`$…$`, `$$…$$`, `\(…\)` and `\[…\]` in an answer are drawn as formulas; code, addresses and prices
are left as written. The drawing code and its fonts load with the first formula. Build with
`woff2Only()` from `woff2-only.mjs`, which ships one font format and keeps fonts out of `data:` URLs.
