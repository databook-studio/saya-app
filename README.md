<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/ui/src/theme/logo/horizontal-dark.svg">
    <img src="packages/ui/src/theme/logo/horizontal-light.svg" alt="SAYA" width="345">
  </picture>
</h1>

SAYA is a desktop agent for everyday work: files, the shell, writing, web research, jobs,
skills, MCP and plugins. It asks before it changes files or runs commands, unless you choose a
mode that does not. A chat can work in a folder you choose, or without one: its files stay with
the chat until you save them somewhere. It has no database features.

You can also attach pictures (large ones are made smaller, and location data is removed from
JPEG, PNG and WebP), see diagrams in answers drawn as pictures, save a table as CSV or a chat as
PDF, and, if you turn them on, open SAYA with a shortcut from anywhere or at login. Timers and
reminders are kept on your computer and go off while SAYA is running.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/chat-dark.webp" />
    <img src="site/images/chat-light.webp" alt="SAYA with a list of chats on the left and, in the open one, an answer that sums up household notes and a budget as a short list and a table." />
</picture>

SAYA is in beta. Builds are on this repository's Releases page: one disk image for Macs with
Apple silicon or Intel, and an installer for 64-bit Windows. The Windows beta is not
code-signed, so Windows warns before it runs: **More info > Run anyway**.

## What it looks like

In Ask mode, SAYA shows you a file change and waits until you allow or reject it.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/ask-dark.webp" />
    <img src="site/images/ask-light.webp" alt="An approval card in SAYA showing the lines it wants to add to summary.md, with the buttons Allow once and Reject." />
</picture>

In a folder that is a Git repository, Changes shows what differs, beside the chat.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/images/changes-dark.webp" />
    <img src="site/images/changes-light.webp" alt="A chat in SAYA with the Changes panel open beside it, showing summary.md as a new file with its contents marked as added." />
</picture>

The pictures are the app's own components with invented content; `node scripts/screenshots/shoot.mjs` takes them again.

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
