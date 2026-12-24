import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(bypass: boolean) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, bypass })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    return client
}

describe('the scripted engine: bypass', () => {
    it('does not mention bypass unless asked to', async () => {
        const client = await setup(false)
        expect(client.capabilities?.saya.bypass).toBeUndefined()
        const modes = (await client.newSession({ cwd: '/w' })).modes!.availableModes
        expect(modes.some(m => m.dangerous)).toBe(false)
    })

    it('lists the dangerous mode while the opt-in is on, and takes it away when it is turned off', async () => {
        const client = await setup(true)
        expect(client.capabilities?.saya.bypass).toEqual({ allowed: true })
        const first = await client.newSession({ cwd: '/w' })
        expect(first.modes!.availableModes.filter(m => m.dangerous).map(m => m.id)).toEqual([
            'bypass',
        ])
        await client.setMode(first.sessionId, 'bypass')
        const settings = await client.saya.setup.settings()
        expect(settings.allowBypassInEditors).toMatchObject({ value: true, editable: true })
        const plan = await client.saya.setup.plan({ settings: { allowBypassInEditors: false } })
        expect(plan.changes[0]).toMatchObject({ path: 'permissions.allow_bypass_in_editors' })
        await client.saya.setup.apply(plan.planId)
        expect((await client.saya.setup.settings()).allowBypassInEditors?.value).toBe(false)
        const second = await client.newSession({ cwd: '/w' })
        expect(second.modes!.availableModes.some(m => m.dangerous)).toBe(false)
        await expect(client.setMode(second.sessionId, 'bypass')).rejects.toMatchObject({
            code: -32602,
        })
    })
})
