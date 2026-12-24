import { describe, expect, it } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { parseSettings } from './saya/setup-parse'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const meta = {
    sessionDetails: { maxInstructionFiles: 1, maxSkills: 1, maxDescriptionChars: 1 },
    memory: { add: true, forget: true, scopes: ['everywhere', 'project'] },
}

async function engine() {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: { ...INIT_RESULT.agentCapabilities, _meta: { saya: meta } },
    }))
    ctx.agent.on('_saya/sessionDetails', () => ({
        instructionFiles: [],
        skills: [],
        context: null,
        memory: {
            enabled: false,
            mode: 'off',
            choices: true,
            file: '/cfg/MEMORY.md',
            items: [{ id: 'pp-1', text: 'Prefer tabs.', scope: 'everywhere' }],
        },
    }))
    ctx.agent.on('_saya/memory/add', p => ({
        added: true,
        item: { id: 'pp-2', text: p.text, scope: p.everywhere ? 'everywhere' : 'project' },
    }))
    await ctx.client.initialize()
    return ctx
}

describe('memory', () => {
    it('reads the scopes, the file and whether chats use it', async () => {
        const { client } = await engine()
        expect(client.capabilities?.saya.memory).toEqual(meta.memory)
        const { memory } = await client.sessionDetails('s1')
        expect(memory.file).toBe('/cfg/MEMORY.md')
        expect(memory.choices).toBe(true)
        expect(memory.items).toEqual([{ id: 'pp-1', text: 'Prefer tabs.', scope: 'everywhere' }])
    })

    it('adds a line everywhere or for the folder', async () => {
        const { client, agent } = await engine()
        const added = await client.saya.memoryAdd('s1', 'Use pnpm', true)
        await client.saya.memoryAdd('s1', 'Use spaces', false)
        expect(sent(agent, '_saya/memory/add').map(f => f.params)).toEqual([
            { sessionId: 's1', text: 'Use pnpm', everywhere: true },
            { sessionId: 's1', text: 'Use spaces' },
        ])
        expect(added).toEqual({
            added: true,
            item: { id: 'pp-2', text: 'Use pnpm', scope: 'everywhere' },
        })
    })

    it('does not add on an engine that never offered it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.memoryAdd('s1', 'x', true)).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/memory/add')).toEqual([])
    })

    it('reads the setting that turns chat memory off, when the engine reports it', () => {
        const memoryChoices = { value: true, layer: 'default', editable: true }
        expect(parseSettings('s', { values: [], memoryChoices }).memoryChoices).toEqual(
            memoryChoices
        )
        expect(parseSettings('s', { values: [] }).memoryChoices).toBeUndefined()
    })
})
