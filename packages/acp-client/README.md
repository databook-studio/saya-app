# @saya/acp-client

A pure TypeScript client for the `saya` engine over ACP (JSON-RPC 2.0, newline-delimited),
plus the Saya extensions. No UI, no Tauri, no DOM use, no Node-only APIs in the core. It
presents what the engine reports; it never decides, retries a side-effecting call, answers
an approval itself, reorders or filters updates, or builds a prompt.

This app has no databases, so the database-only extensions (host connections, SQL events)
are deliberately not part of this package.

## Use

```ts
import { AcpClient } from '@saya/acp-client'
import { ProcessTransport } from '@saya/acp-client/node' // tests and dev tools only

const client = new AcpClient({
    transport: new ProcessTransport({ command: 'saya', args: ['acp'], env: { HOME: '...' } }),
    handlers: {
        // Show the engine's request as described; answer with the user's choice.
        requestPermission: async (request, { signal }) => ({
            outcome: 'selected',
            optionId: '...',
        }),
        insertText: async (request, { signal }) => ({ applied: true }), // advertises the capability
    },
})

// A UI that mounts later attaches the approval handler afterwards. No handler: every approval is
// denied. A new registration replaces the old one; unsubscribing cancels the prompts it had open.
// (insertText has no such hook: the capability is advertised at initialize, from the constructor.)
const stopAsking = client.onPermissionRequest(async (request, { signal }) => ({
    outcome: 'cancelled',
}))

const events = client.events() // open before loadSession: history replays as updates
await client.initialize() // idempotent once it succeeded; throws IncompatibleEngineError outside SUPPORTED_ACP_RANGE
const { sessionId } = await client.newSession({ cwd: '/absolute/folder' })
const turn = client.prompt(sessionId, 'summarise notes.md', { context: [/* ContextItem */] })
for await (const event of events) {
    /* session_update | notification | protocol_error */
}
```

## Pieces

| Area            | Contents                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `client.ts`     | `AcpClient`: initialize, sessions (new, load, list, close), prompt, cancel, config options, mode, event stream |
| `connection.ts` | JSON-RPC 2.0 peer: ids, timeouts, abort, bounded pending map, agent-to-client requests                         |
| `protocol/`     | framing (1 MiB lines), error types, typed and validated results and updates                                    |
| `saya/`         | `_saya/...` extension types: capabilities, `_meta.saya.context`, `_saya/insertText`                            |
| `transport/`    | the `Transport` interface, an in-memory pair, `TransportBus` for implementers                                  |
| `node/`         | `ProcessTransport` (separate entry `@saya/acp-client/node`) for tests and dev                                  |

## Behaviour worth knowing

- **Bounds.** Lines over 1 MiB are refused both ways; at most 64 requests wait for a
  response; request timeout 30 s (a prompt has none unless `promptTimeoutMs` is set); an
  event consumer more than 10 000 events behind ends with a `LimitError` instead of losing
  events.
- **Approvals are fail-closed.** No handler, a throwing handler, an option the engine did not
  offer, or a prompt made stale by cancel/close/turn end all answer `cancelled`.
- **Capabilities, not versions.** `loadSession`, `list`, `close` and `context` are refused
  locally with `CapabilityError` when the engine did not advertise them.
- **Aborting a prompt** sends `session/cancel` and the call then resolves with the engine's
  `cancelled` stop reason. Aborting any other call rejects it with `AbortedError`.
- **Unknown input is not dropped.** Unknown notifications and unknown update or content
  types surface as events or `unknown` values; malformed required shapes are
  `protocol_error` events (and reject the call, for results) naming the method.

## Tests

```bash
npm test --workspace @saya/acp-client           # unit + replay, with coverage (>= 90% lines)
npm run test:replay --workspace @saya/acp-client
SAYA_BIN=... npm run test:live --workspace @saya/acp-client
```

Replay: every `*.json` under `contracts/transcripts/` (any depth) is played through an
in-memory transport. The harness drives the typed API from the recorded client frames and
requires each frame the client writes to equal the recording; the agent's frames are parsed
and must produce no `protocol_error`. Drop a new transcript in and it runs; a method with no
driver in `test/replay/drivers.ts` fails loudly.
