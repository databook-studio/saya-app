import { describe, expect, it } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

async function engine() {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            _meta: {
                saya: {
                    skills: { maxSkills: 50, byFolder: true },
                    commands: { byFolder: true },
                },
            },
        },
    }))
    ctx.agent.on('_saya/commands/list', () => ({
        availableCommands: [{ name: 'tidy', description: 'd', _meta: { saya: { kind: 'skill' } } }],
    }))
    ctx.agent.on('_saya/skills/list', () => ({ skills: [], skipped: [] }))
    await ctx.client.initialize()
    return ctx
}

describe('lists for a folder with no chat', () => {
    it('asks by folder for commands and skills', async () => {
        const { client, agent } = await engine()
        const commands = await client.saya.commandsIn('/w')
        expect(commands).toEqual([{ name: 'tidy', description: 'd', kind: 'skill' }])
        await client.saya.skillsIn('/w')
        expect(sent(agent, '_saya/commands/list')[0]?.params).toEqual({ cwd: '/w' })
        expect(sent(agent, '_saya/skills/list')[0]?.params).toEqual({ cwd: '/w' })
    })

    it('does not ask an engine that never offered it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.commandsIn('/w')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.skillsIn('/w')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/commands/list')).toEqual([])
    })
})
