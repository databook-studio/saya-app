import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError, RpcError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const withInstructions = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { instructions: { maxBytes: 16384 } } },
    },
}

const FILE = {
    file: '/cfg/instructions.md',
    text: 'Prefer tabs.\n',
    digest: 'abc',
    maxBytes: 16384,
    enabled: true,
}

async function engine() {
    const ctx = setup()
    ctx.agent.on('initialize', () => withInstructions)
    ctx.agent.on('_saya/instructions/get', () => FILE)
    ctx.agent.on('_saya/instructions/set', p => ({ ...FILE, text: p.text, digest: 'def' }))
    await ctx.client.initialize()
    return ctx
}

describe('standing instructions', () => {
    it('reads the file and replaces it against the digest read', async () => {
        const { client, agent } = await engine()
        expect(client.capabilities?.saya.instructions).toEqual({ maxBytes: 16384 })
        expect(await client.saya.instructionsGet()).toEqual(FILE)
        const saved = await client.saya.instructionsSet('Use spaces.', 'abc')
        expect(sent(agent, '_saya/instructions/set')[0]?.params).toEqual({
            text: 'Use spaces.',
            expectedDigest: 'abc',
        })
        expect(saved).toEqual({ ...FILE, text: 'Use spaces.', digest: 'def' })
    })

    it('keeps the engine refusal as its own words', async () => {
        const { client, agent } = await engine()
        agent.on('_saya/instructions/set', () => {
            throw { code: -32602, message: 'the file changed since it was read' }
        })
        await expect(client.saya.instructionsSet('x', 'old')).rejects.toBeInstanceOf(RpcError)
    })

    it('rejects a malformed answer', async () => {
        const { client, agent } = await engine()
        agent.on('_saya/instructions/get', () => ({ ...FILE, maxBytes: 'big' }))
        await expect(client.saya.instructionsGet()).rejects.toBeInstanceOf(ProtocolError)
    })

    it('does not ask an engine that never offered it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.instructionsGet()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.instructionsSet('x', 'y')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/instructions/get')).toEqual([])
        expect(sent(agent, '_saya/instructions/set')).toEqual([])
    })
})
