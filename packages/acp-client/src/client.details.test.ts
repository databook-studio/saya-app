import { describe, expect, it } from 'vitest'
import { CapabilityError, RpcError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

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

const DETAILS = {
    instructionFiles: [{ path: 'AGENTS.md', bytes: 10 }],
    skills: [{ name: 'tidy', description: 'Tidies a parser' }],
    context: {
        windowTokens: 128000,
        usedTokens: 10,
        parts: [{ kind: 'instructions', tokens: 3, estimated: true }],
    },
    memory: { enabled: false, mode: 'off' },
}

describe('session details', () => {
    it('reads the advertised limits', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        const init = await client.initialize()
        expect(init.capabilities.saya.sessionDetails).toEqual({
            maxInstructionFiles: 64,
            maxSkills: 256,
            maxDescriptionChars: 200,
        })
    })

    it('does not call the method when it was not advertised', async () => {
        const { client, agent } = await ready()
        await expect(client.sessionDetails('s1')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/sessionDetails')).toEqual([])
    })

    it('asks for the open session and parses the answer', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        agent.on('_saya/sessionDetails', () => DETAILS)
        await client.initialize()
        const details = await client.sessionDetails('s1')
        expect(sent(agent, '_saya/sessionDetails')[0]?.params).toEqual({ sessionId: 's1' })
        expect(details).toEqual({
            ...DETAILS,
            memory: { enabled: false, mode: 'off', items: [] },
            mcpServers: [],
        })
    })

    it('keeps a null context and an absent usedTokens', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        agent.on('_saya/sessionDetails', () => ({ ...DETAILS, context: null }))
        await client.initialize()
        expect((await client.sessionDetails('s1')).context).toBeNull()
        agent.on('_saya/sessionDetails', () => ({
            ...DETAILS,
            context: { windowTokens: 10, parts: [] },
        }))
        expect((await client.sessionDetails('s1')).context).toEqual({
            windowTokens: 10,
            parts: [],
        })
    })

    it('rejects a malformed answer and surfaces an unknown session', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        agent.on('_saya/sessionDetails', () => ({ skills: 3 }))
        await client.initialize()
        await expect(client.sessionDetails('s1')).rejects.toThrow(/instructionFiles/)
        agent.on('_saya/sessionDetails', () => {
            throw Object.assign(new Error('unknown session'), { code: -32002 })
        })
        await expect(client.sessionDetails('nope')).rejects.toBeInstanceOf(RpcError)
    })
})

describe('turn usage and titles', () => {
    it('returns turnUsage from the prompt result, with cost only when sent', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({
            stopReason: 'end_turn',
            _meta: {
                saya: {
                    turnUsage: {
                        inputTokens: 10,
                        outputTokens: 5,
                        cost: { amount: 0.0021, currency: 'USD' },
                    },
                },
            },
        }))
        expect(await client.prompt('s1', 'hi')).toEqual({
            stopReason: 'end_turn',
            usage: { inputTokens: 10, outputTokens: 5, cost: { amount: 0.0021, currency: 'USD' } },
        })
        agent.on('session/prompt', () => ({
            stopReason: 'end_turn',
            _meta: { saya: { turnUsage: { inputTokens: 1, outputTokens: 2 } } },
        }))
        expect(await client.prompt('s1', 'hi')).toEqual({
            stopReason: 'end_turn',
            usage: { inputTokens: 1, outputTokens: 2 },
        })
    })

    it('ignores a malformed turnUsage instead of failing the turn', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({
            stopReason: 'end_turn',
            _meta: { saya: { turnUsage: { inputTokens: 'many' } } },
        }))
        expect(await client.prompt('s1', 'hi')).toEqual({ stopReason: 'end_turn' })
    })

    it('reads a server that is starting and one that ran out of time', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withDetails)
        const mcpServers = [
            { name: 'a', status: 'starting', tools: 0 },
            { name: 'b', status: 'failed', tools: 0, error: 'no answer', timedOut: true },
            { name: 'c', status: 'failed', tools: 0, timedOut: 'yes' },
        ]
        agent.on('_saya/sessionDetails', () => ({ ...DETAILS, mcpServers }))
        await client.initialize()
        const { timedOut: _odd, ...plain } = mcpServers[2]!
        expect((await client.sessionDetails('s1')).mcpServers).toEqual([
            mcpServers[0],
            mcpServers[1],
            plain,
        ])
    })
})
