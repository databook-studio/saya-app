import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(picker = true) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, picker })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    const opened = await client.newSession({ cwd: '/work/notes' })
    return { client, sessionId: opened.sessionId, options: opened.configOptions ?? [] }
}

const ids = (options: { id: string }[]) => options.map(o => o.id)

describe('the scripted engine: the model picker', () => {
    it('offers profiles and model facts only when asked to', async () => {
        const on = await setup()
        expect(ids(on.options)).toEqual(['mode', 'model', 'profile'])
        const model = on.options.find(o => o.id === 'model')
        expect(model?.type === 'select' && model.options.some(o => o.facts)).toBe(true)
        expect(ids((await setup(false)).options)).toEqual(['mode', 'model'])
    })

    it('offers effort for a reasoning model and withdraws it for another', async () => {
        const { client, sessionId } = await setup()
        const deep = await client.setConfigOption(sessionId, 'model', 'saya-deep')
        expect(ids(deep)).toContain('effort')
        const fast = await client.setConfigOption(sessionId, 'model', 'saya-fast')
        expect(ids(fast)).not.toContain('effort')
    })

    it('sets the profile for the chat', async () => {
        const { client, sessionId } = await setup()
        const after = await client.setConfigOption(sessionId, 'profile', 'fast')
        expect(after.find(o => o.id === 'profile')).toMatchObject({ currentValue: 'fast' })
    })

    it('takes a model outside its short list and keeps it as the current one', async () => {
        const { client, sessionId } = await setup()
        const after = await client.setConfigOption(sessionId, 'model', 'gpt-x-mini')
        const model = after.find(o => o.id === 'model')
        expect(model?.type === 'select' && model.currentValue).toBe('gpt-x-mini')
        expect(model?.type === 'select' && model.options.map(o => o.value)).toContain('gpt-x-mini')
    })

    it('offers effort for the other reasoning models of the draft catalogue', async () => {
        const { client, sessionId } = await setup()
        expect(ids(await client.setConfigOption(sessionId, 'model', 'claude-x'))).toContain(
            'effort'
        )
        expect(ids(await client.setConfigOption(sessionId, 'model', 'llama3'))).not.toContain(
            'effort'
        )
    })

    it('the new-chat demo advertises profiles with the picker, before any session', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 0, newChat: true })
        const client = new AcpClient({ transport: pair.client })
        const init = await client.initialize()
        expect(init.capabilities.saya.phaseModels).toBeDefined()
        const info = await client.saya.setup.profiles()
        expect(info.profiles.some(p => p.usable)).toBe(true)
        const opened = await client.newSession({ cwd: '/work/notes' })
        expect(ids(opened.configOptions ?? [])).toContain('profile')
    })
})
