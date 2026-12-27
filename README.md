<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/ui/src/theme/logo/horizontal-dark.svg">
    <img src="packages/ui/src/theme/logo/horizontal-light.svg" alt="SAYA" width="345">
  </picture>
</h1>

SAYA is a desktop agent for code and everyday work, on Mac and Windows. It works with an AI model on your projects
and your files, and you bring the model: your own account at a provider, or one that runs on
your computer. It asks before it changes files or runs commands, unless you choose a mode that
asks less. A chat can work in a folder you choose, or without one: its files stay with the chat
until you save them somewhere. It has no database features.

SAYA is in beta. Builds are on this repository's Releases page: one disk image for Macs with
Apple silicon or Intel, and an installer for 64-bit Windows. The Windows beta is not
code-signed, so Windows warns before it runs: **More info > Run anyway**.

## For code

- Reads, searches and edits a project folder, and runs its commands and tests.
- Shows each file edit as a diff. In a Git project the Changes panel shows everything that
  differs, and a comment on a line goes into your next message.
- Plan mode: it reads and plans, and changes nothing until you approve the plan.
- A chat can work in its own copy of a Git project (a worktree), on its own branch.
- Ask for workers and several can run at once. In a Git project, one that writes in the
  background has its own copy; you review its changes and apply them.
- Commit, push and open a pull request beside the chat (pull requests need GitHub and `gh`).
- A terminal, a file viewer and a preview of pages served from your computer.
- Goes back to an earlier message and puts edited files back, though not what a command changed.
- Reads the project's instruction files and skills, and runs the hooks in your own settings.
- Any supported provider or a local model, with different models for planning, building and
  reviewing if you want.
- Draws Mermaid diagrams in answers, such as how the parts of a project fit together, and saves
  them as SVG or PNG.

On Windows there is no sandbox for commands, and Read only mode runs none.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/test-dark.webp" />
    <img src="site/images/test-light.webp" alt="A chat in SAYA: a test run that fails, a one-line change to a date function shown as a diff, and the test run passing." />
</picture>

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/team-dark.webp" />
    <img src="site/images/team-light.webp" alt="The Team panel in SAYA with two finished workers; the new test file one of them made is open for review, with an Apply button." />
</picture>

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/diagram-dark.webp" />
    <img src="site/images/diagram-light.webp" alt="An answer in SAYA with a flowchart showing how the parts of a recipe project depend on each other, drawn in the chat." />
</picture>

## For everything else

It sums up and writes documents, sorts and renames files with commands you approve, reads web
pages you give it, and uses your skills, MCP servers and plugins. More worked examples, with
what to type, are on [the website](https://saya.databookstudio.com/examples.html).

- A chat without a folder, when there are no files to start from.
- Pictures you attach (large ones are made smaller, and location data is removed from JPEG, PNG
  and WebP), formulas drawn as formulas, tables saved as CSV and
  chats saved as PDF.
- PDF, Word, Excel and PowerPoint files you attach: their text is read, and the chat says what
  could not be.
- Timers and reminders, set on their own page or asked for in a chat. They go off while SAYA is
  running.
- Saved prompts, and a few suggestions in an empty chat.
- MCP servers and web search (Brave or your own SearXNG) set up in Settings.
- If you turn them on: a shortcut that opens SAYA from anywhere, opening at login, and running
  on when its window is closed.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/chat-dark.webp" />
    <img src="site/images/chat-light.webp" alt="SAYA with a list of chats on the left and, in the open one, an answer that sums up household notes and a budget as a short list and a table." />
</picture>

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/reminders-dark.webp" />
    <img src="site/images/reminders-light.webp" alt="The Reminders page in SAYA with three reminders waiting, such as watering the tomatoes every day, and a form for a new timer." />
</picture>

In Ask mode, SAYA shows you a file change and waits until you allow or reject it.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/ask-dark.webp" />
    <img src="site/images/ask-light.webp" alt="An approval card in SAYA showing the lines it wants to add to summary.md, with the buttons Allow once and Reject." />
</picture>

The pictures are the app's own components with invented content;
`node scripts/screenshots/shoot.mjs` takes them again (`--help` lists them).

## How it is built

The agent itself is the [SAYA CLI](https://github.com/databook-studio/saya-cli) engine, built
without its database support. The app ships a pinned release of it as a sidecar program and
talks to it over the Agent Client Protocol (`saya acp`: JSON-RPC 2.0, one message per line,
over stdio) plus Saya's `_saya/...` extensions. What the agent decides and runs happens in the
engine. The app presents it, and its own shell provides the file tree, the changes view, the
terminal and the page preview.

```
apps/desktop          Tauri 2 shell and React app; mounts @saya/ui
packages/acp-client   @saya/acp-client: TypeScript ACP client and Saya extensions
packages/ui           @saya/ui: chat shell and building blocks
contracts/transcripts ACP transcripts recorded from the engine
engine.lock           the pinned engine: version, commit, build, sha256 per target
assets/logo           the logo drawings; `node scripts/logo/make.mjs` makes every icon from them
scripts/              engine download, checks, notices and release scripts
```

Dependencies point down: `apps/desktop -> @saya/ui -> @saya/acp-client`. The packages never
import `@tauri-apps/*` or app code.

## Build it

You need Node 22 or newer, a stable Rust toolchain (1.89 or newer) and what
[Tauri needs](https://tauri.app/start/prerequisites/) on your system.

```bash
npm ci
npm run engine:fetch                      # downloads the engine release engine.lock names
npm run tauri -w apps/desktop -- dev      # opens the app
```

`engine:fetch` refuses any archive or program whose sha256 differs from `engine.lock`. To try a
local engine build, use `SAYA_ENGINE_BIN=/path/to/saya npm run engine:fetch`; it must match the
lock too. The engine reads your own SAYA configuration and keys.

## Privacy

SAYA asks `saya.databookstudio.com` for a newer version when it starts and once a day (the
switch is in Settings > About). The server sees your IP address, the time and that an updater
asked. An update is downloaded and installed only when you ask. What you send to a model goes
to the provider you set up, through the engine. The full list is in
[`site/privacy.html`](site/privacy.html).

## Website

`site/` holds the pages of [saya.databookstudio.com](https://saya.databookstudio.com/): plain
HTML and CSS with no scripts and nothing from another host.
[docs/releasing.md](docs/releasing.md#the-website) says how they are published.

## Contributing, security, licence

See [CONTRIBUTING.md](CONTRIBUTING.md) and, to report a vulnerability, [SECURITY.md](SECURITY.md).
How releases are made: [docs/releasing.md](docs/releasing.md).

Copyright © 2026 DataBook Studio. Licensed under the [Apache License 2.0](LICENSE). The software
the app includes stays under its own licences, listed in
[THIRD-PARTY-NOTICES.txt](apps/desktop/THIRD-PARTY-NOTICES.txt) and in Settings > About.
