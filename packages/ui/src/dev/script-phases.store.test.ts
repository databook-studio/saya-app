import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { make, until } from '../../test/store-helpers'
import { ScriptedAgent } from './scripted-agent'

describe('the scripted engine: a plan turn switches phase', () => {
    it('moves the chat to the planning model and says so', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels: true })
        const store = make(new AcpClient({ transport: pair.client }))
        await store.start('/work/notes')
        await store.newSession()
        await store.loadPhases()
        expect(store.active()?.phases?.active).toBe('build')
        void store.send('Draft a plan for the launch.')
        await until(() => expect(store.active()?.phases?.active).toBe('plan'))
        const notes = store
            .active()
            ?.items.filter(i => i.kind === 'notice')
            .map(i => (i as { text: string }).text)
        expect(notes).toEqual(['Planning with claude-x'])
    })
})
