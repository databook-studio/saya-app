import { describe, expect, it } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const withSaya = (saya: Record<string, unknown>) => ({
    ...INIT_RESULT,
    agentCapabilities: { ...INIT_RESULT.agentCapabilities, _meta: { saya } },
})

async function ready(saya: Record<string, unknown> | undefined) {
    const ctx = setup()
    if (saya) ctx.agent.on('initialize', () => withSaya(saya))
    await ctx.client.initialize()
    return ctx
}

describe('permission rules', () => {
    it('is not called without the capability', async () => {
        const { client, agent } = await ready(undefined)
        await expect(client.saya.grantsList('s1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.grantsRemove('s1', 'x')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/grants/list')).toEqual([])
    })

    it('lists session grants and folder rules, with diagnostics when the engine sends them', async () => {
        const { client, agent } = await ready({ grants: { maxGrants: 192 } })
        agent.on('_saya/grants/list', () => ({
            grants: [
                { id: 'session:shell:mkdir', scope: 'session', rule: 'shell:mkdir', calls: 2 },
                {
                    id: 'folder:cargo test',
                    scope: 'folder',
                    rule: 'cargo test',
                    savedAt: '2026-12-04T10:00:00Z',
                    savedInSession: 'earlier',
                },
            ],
            diagnostics: ['one rule was refused'],
        }))
        const result = await client.saya.grantsList('s1')
        expect(sent(agent, '_saya/grants/list')[0]?.params).toEqual({ sessionId: 's1' })
        expect(result.grants).toEqual([
            { id: 'session:shell:mkdir', scope: 'session', rule: 'shell:mkdir', calls: 2 },
            {
                id: 'folder:cargo test',
                scope: 'folder',
                rule: 'cargo test',
                savedAt: '2026-12-04T10:00:00Z',
            },
        ])
        expect(result.diagnostics).toEqual(['one rule was refused'])
    })

    it('removes one grant by the id exactly as listed', async () => {
        const { client, agent } = await ready({ grants: { maxGrants: 192 } })
        agent.on('_saya/grants/remove', () => ({ removed: true, effective: 'next sessions' }))
        expect(await client.saya.grantsRemove('s1', 'folder:cargo test')).toEqual({
            removed: true,
            effective: 'next sessions',
        })
        expect(sent(agent, '_saya/grants/remove')[0]?.params).toEqual({
            sessionId: 's1',
            id: 'folder:cargo test',
        })
    })
})

describe('MCP switch and memory forget', () => {
    it('sets one server on or off for the chat', async () => {
        const { client, agent } = await ready({ mcp: { maxServers: 32, maxErrorChars: 200 } })
        agent.on('_saya/mcp/setEnabled', () => ({ enabled: false }))
        expect(await client.saya.mcpSetEnabled('s1', 'alpha', false)).toBe(false)
        expect(sent(agent, '_saya/mcp/setEnabled')[0]?.params).toEqual({
            sessionId: 's1',
            name: 'alpha',
            enabled: false,
        })
    })

    it('does not call setEnabled without the capability', async () => {
        const { client, agent } = await ready(undefined)
        await expect(client.saya.mcpSetEnabled('s1', 'a', true)).rejects.toBeInstanceOf(
            CapabilityError
        )
        expect(sent(agent, '_saya/mcp/setEnabled')).toEqual([])
    })

    it('forgets one preference when session details are offered', async () => {
        const { client, agent } = await ready({
            sessionDetails: { maxInstructionFiles: 64, maxSkills: 256, maxDescriptionChars: 200 },
        })
        agent.on('_saya/memory/forget', () => ({ forgotten: true }))
        expect(await client.saya.memoryForget('s1', 'pp-1')).toBe(true)
        expect(sent(agent, '_saya/memory/forget')[0]?.params).toEqual({
            sessionId: 's1',
            id: 'pp-1',
        })
    })

    it('does not call forget without session details', async () => {
        const { client, agent } = await ready(undefined)
        await expect(client.saya.memoryForget('s1', 'pp-1')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/memory/forget')).toEqual([])
    })
})
