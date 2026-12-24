# Contributing

Thank you for helping with SAYA. This repository is the desktop app. The agent is the
[SAYA CLI](https://github.com/databook-studio/saya-cli) engine: a change to what the agent does,
which tools it has or how it talks to a model belongs there.

## Before you start

Open an issue for anything larger than a small fix, so the approach can be agreed first. Set up
as in the [README](README.md#build-it).

## The loop

A change of behaviour starts with a failing test. Then make it pass, tidy up and open a pull
request.

## Checks (run before you push)

```bash
npm run validate                       # lint, types, format, permissions, all tests
npm run build -w apps/desktop          # the Rust build needs the frontend
cd apps/desktop/src-tauri
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

Against a real engine (in a home of its own, no prompt is sent to a model):

```bash
SAYA_BIN=/path/to/saya npm run test:live --workspace @saya/acp-client
SAYA_BIN=/path/to/saya npm run test:live --workspace @saya/ui
```

Every pull request runs `npm run validate`, the Rust tests and the lint on Linux and Windows.

## Rules

- Source files are at most 300 lines (aim for 150), test files at most 400.
- Model text, file contents and engine output are untrusted: no `dangerouslySetInnerHTML`, and
  no loosening of the content security policy or of Tauri permissions.
- Words in the interface are plain, in sentence case, and work in both themes, with a keyboard
  and with a screen reader.
- An engine extension is used only when the engine advertises it.
- A new dependency needs a stated reason and an MIT, Apache 2.0 or BSD licence.
- No keys, tokens, `.env` files or other secrets, in code, tests or fixtures.
- Conventional commits, without attribution trailers (a hook checks both).

## Version and third-party notices

The version is written once, in `apps/desktop/package.json`; `scripts/version.test.mjs` checks
everything that follows it. `apps/desktop/THIRD-PARTY-NOTICES.txt` lists everything that ships,
with licence texts. After a dependency or engine change, make it again with the engine's source
checked out at the `engine.lock` commit (a test fails while it is out of date):

```bash
node scripts/notices.mjs --engine <saya-cli checkout>
```

The engine is pinned in `engine.lock`. Moving to another one is its own change: update the lock
and `contracts/transcripts/`, and the replay tests must pass.

## Licence

Contributions are accepted under the [Apache License 2.0](LICENSE), as its section 5 describes.
