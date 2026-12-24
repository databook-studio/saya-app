import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { parseSessionUpdate } from './protocol/updates'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const withSkills = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { skills: { maxSkills: 50 } } },
    },
}

async function engine(answer: unknown) {
    const ctx = setup()
    ctx.agent.on('initialize', () => withSkills)
    ctx.agent.on('_saya/skills/list', () => answer)
    await ctx.client.initialize()
    return ctx
}

describe('skills', () => {
    it('reads the loaded and the skipped skills', async () => {
        const { client, agent } = await engine({
            skills: [
                {
                    name: 'tidy',
                    description: 'Tidies a parser',
                    scope: 'project',
                    path: '/w/.saya/skills/tidy/SKILL.md',
                },
                { name: 'pack', scope: 'user', package: 'p@abc' },
            ],
            skipped: [
                { path: '/w/.saya/skills/old/SKILL.md', reason: 'no name' },
                { reason: 'full' },
            ],
        })
        expect(client.capabilities?.saya.skills).toEqual({ maxSkills: 50 })
        const listed = await client.saya.skillsList('s1')
        expect(sent(agent, '_saya/skills/list')[0]?.params).toEqual({ sessionId: 's1' })
        expect(listed.skills[0]).toEqual({
            name: 'tidy',
            description: 'Tidies a parser',
            scope: 'project',
            path: '/w/.saya/skills/tidy/SKILL.md',
        })
        expect(listed.skills[1]).toEqual({
            name: 'pack',
            description: '',
            scope: 'user',
            package: 'p@abc',
        })
        expect(listed.skipped).toEqual([
            { path: '/w/.saya/skills/old/SKILL.md', reason: 'no name' },
            { reason: 'full' },
        ])
    })

    it('rejects a malformed answer', async () => {
        const { client } = await engine({ skills: [{ description: 'x' }], skipped: [] })
        await expect(client.saya.skillsList('s1')).rejects.toBeInstanceOf(ProtocolError)
    })

    it('does not ask an engine that never offered it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.skillsList('s1')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/skills/list')).toEqual([])
    })

    it('keeps the mark that a listed command is a skill', () => {
        const { update } = parseSessionUpdate({
            sessionId: 's1',
            update: {
                sessionUpdate: 'available_commands_update',
                availableCommands: [
                    { name: 'help', description: 'h' },
                    { name: 'tidy', description: 't', _meta: { saya: { kind: 'skill' } } },
                ],
            },
        })
        expect(update).toEqual({
            sessionUpdate: 'available_commands_update',
            availableCommands: [
                { name: 'help', description: 'h' },
                { name: 'tidy', description: 't', kind: 'skill' },
            ],
        })
    })
})
