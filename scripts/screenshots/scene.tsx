/** The app's own chat shell over the scripted engine, for `shoot.mjs`. */
import { createMemoryPair } from '@saya/acp-client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatShell, createChatClient, storeFor } from '../../packages/ui/src'
import { ASK_PROMPT, FOLDER, SUMMARY } from './content'
import { scriptEngine } from './engine'

const scene = new URLSearchParams(window.location.search).get('scene')
const pair = createMemoryPair()
scriptEngine(pair.agent)
// The client the app itself makes.
const client = createChatClient({
    transport: pair.client,
    clientInfo: { name: 'screenshots', version: '0' },
})
const store = storeFor(client)

// summary.md is new in the folder: the chat wrote it.
const lines = SUMMARY.split('\n').slice(0, -1)
const git = {
    status: async () => ({
        changes: [
            {
                path: 'summary.md',
                status: 'A' as const,
                added: lines.length,
                removed: 0,
                staged: true,
                unstaged: false,
            },
        ],
        truncated: false,
    }),
    diff: async () => ({
        text: [
            'diff --git a/summary.md b/summary.md',
            'new file mode 100644',
            `@@ -0,0 +1,${lines.length} @@`,
            ...lines.map(line => `+${line}`),
            '',
        ].join('\n'),
        truncated: false,
    }),
}

const memory = () => {
    let kept: unknown
    return {
        load: async () => kept,
        save: async (value: unknown) => void (kept = value),
    }
}

void store.start(FOLDER).then(async () => {
    await store.openSession('tidy')
    if (scene !== 'ask') return
    // The shell must be up to take the approval: without it the app answers no.
    await new Promise(done => setTimeout(done, 500))
    await store.send(ASK_PROMPT)
})

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ChatShell
            client={client}
            workspace={FOLDER}
            initialPane={scene === 'changes' ? 'changes' : undefined}
            host={{
                openExternal: () => undefined,
                pickWorkspace: async () => undefined,
                revealPath: () => undefined,
                gitBranch: async () => 'main',
                instructionFiles: async () => [],
                searchFiles: async () => [],
                git,
                settings: memory(),
                metadata: memory(),
                memory: memory(),
            }}
        />
    </StrictMode>
)
