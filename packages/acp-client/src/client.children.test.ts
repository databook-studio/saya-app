import { describe, expect, it } from 'vitest'
import { INIT_RESULT } from '../test/support/test-agent'
import { setup } from '../test/support/client-setup'

const withDetails = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: {
            saya: {
                sessionDetails: {
                    maxInstructionFiles: 64,
                    maxSkills: 256,
                    maxDescriptionChars: 200,
                },
            },
        },
    },
}

const BASE = { instructionFiles: [], skills: [], context: null }

describe('session details: memory items and MCP servers', () => {
    async function details(answer: unknown) {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        agent.on('_saya/sessionDetails', () => answer)
        await client.initialize()
        return client.sessionDetails('s1')
    }

    it('reads the preferences the folder keeps', async () => {
        const d = await details({
            ...BASE,
            memory: { enabled: false, mode: 'off', items: [{ id: 'pp-1', text: 'Prefer tabs.' }] },
        })
        expect(d.memory.items).toEqual([{ id: 'pp-1', text: 'Prefer tabs.' }])
    })

    it('reads the MCP servers in configuration order, with the error of a failed one', async () => {
        const d = await details({
            ...BASE,
            memory: { enabled: false, mode: 'off' },
            mcpServers: [
                { name: 'docs', status: 'connected', tools: 3 },
                { name: 'old', status: 'failed', tools: 0, error: 'could not start' },
                { name: 'x', status: 'disabled', tools: 0 },
            ],
        })
        expect(d.mcpServers).toEqual([
            { name: 'docs', status: 'connected', tools: 3 },
            { name: 'old', status: 'failed', tools: 0, error: 'could not start' },
            { name: 'x', status: 'disabled', tools: 0 },
        ])
    })

    it('answers empty lists when an older engine sends neither', async () => {
        const d = await details({ ...BASE, memory: { enabled: false, mode: 'off' } })
        expect(d.memory.items).toEqual([])
        expect(d.mcpServers).toEqual([])
    })

    it('keeps an unknown status as it came instead of failing', async () => {
        const d = await details({
            ...BASE,
            memory: {},
            mcpServers: [{ name: 'a', status: 'starting', tools: 1 }],
        })
        expect(d.mcpServers[0]?.status).toBe('starting')
    })
})

describe('child sessions in the list and on load', () => {
    it('marks a listed child with its parent', async () => {
        const { client, agent } = setup()
        agent.on('session/list', () => ({
            sessions: [
                { sessionId: 'p', cwd: '/w' },
                { sessionId: 'c', cwd: '/w', _meta: { saya: { parentSessionId: 'p' } } },
            ],
        }))
        await client.initialize()
        const rows = await client.listSessions()
        expect(rows[0]).toEqual({ sessionId: 'p', cwd: '/w' })
        expect(rows[1]).toEqual({ sessionId: 'c', cwd: '/w', parentSessionId: 'p' })
    })

    it('says a loaded child is read-only and names the parent', async () => {
        const { client, agent } = setup()
        agent.on('session/load', () => ({
            _meta: { saya: { readOnly: true, parentSessionId: 'p' } },
        }))
        await client.initialize()
        const opened = await client.loadSession({ sessionId: 'c', cwd: '/w' })
        expect(opened.readOnly).toEqual({ parentSessionId: 'p' })
    })

    it('leaves readOnly off for an ordinary session', async () => {
        const { client, agent } = setup()
        agent.on('session/load', () => ({}))
        await client.initialize()
        expect((await client.loadSession({ sessionId: 's', cwd: '/w' })).readOnly).toBeUndefined()
    })
})
