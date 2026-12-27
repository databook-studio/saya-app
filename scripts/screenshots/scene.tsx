/** The app's own chat shell over the scripted engine, for `shoot.mjs`. */
import { createMemoryPair } from '@saya/acp-client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatShell, createChatClient, storeFor } from '../../packages/ui/src'
import { plan, test } from './code'
import { scriptEngine } from './engine'
import { appReminders, diagram, mcp, providers, reminders } from './settings'
import { ask, changes, chat } from './everyday'
import type { Scene } from './scene-types'
import { pr, team } from './team'

const SCENES: Record<string, Scene> = {
    ...{ chat, ask, changes, test, plan, team, pr },
    ...{ diagram, reminders, providers, mcp },
}

const scene = SCENES[new URLSearchParams(window.location.search).get('scene') ?? '']!
const pair = createMemoryPair()
scriptEngine(pair.agent, scene)
// The client the app itself makes.
const client = createChatClient({
    transport: pair.client,
    clientInfo: { name: 'screenshots', version: '0' },
})
const store = storeFor(client)

const memory = () => {
    let kept: unknown
    return {
        load: async () => kept,
        save: async (value: unknown) => void (kept = value),
    }
}

void store.start(scene.folder).then(async () => {
    await store.openSession('open')
    if (scene.prompt === undefined) return
    // The shell must be up to take the approval: without it the app answers no.
    await new Promise(done => setTimeout(done, 500))
    await store.send(scene.prompt)
})

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ChatShell
            client={client}
            workspace={scene.folder}
            initialPane={scene.pane}
            host={{
                openExternal: () => undefined,
                pickWorkspace: async () => undefined,
                revealPath: () => undefined,
                gitBranch: async () => 'main',
                instructionFiles: async () => [],
                searchFiles: async () => [],
                settings: memory(),
                metadata: memory(),
                memory: memory(),
                reminders: appReminders,
                prompts: memory(),
                exportCsv: async () => true,
                exportText: async () => true,
                exportPicture: async () => true,
                // The release these pictures are for. The app reads it from its own build.
                about: { info: async () => ({ appVersion: '0.2.0', build: 'release' }) },
                ...scene.host,
            }}
        />
    </StrictMode>
)
