import { describe, expect, it } from 'vitest'
import { ready, sent } from '../test/support/client-setup'
import { INIT_RESULT, SILENT } from '../test/support/test-agent'
import { createMemoryPair } from './transport/memory'
import { TestAgent } from '../test/support/test-agent'
import { AcpClient } from './client'
import { MAX_REQUEST_BYTES, promptFrameBytes } from '.'

const image = (chars: number) => [
    { type: 'image' as const, mimeType: 'image/png', data: 'A'.repeat(chars) },
]

async function advertising(maxRequestBytes: unknown) {
    const { client: transport, agent: end } = createMemoryPair()
    const agent = new TestAgent(end)
    agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            _meta: { saya: { maxRequestBytes } },
        },
    }))
    const client = new AcpClient({ transport })
    await client.initialize()
    agent.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    return { client, agent }
}

describe('the request limit', () => {
    it('is 1 MiB when the engine names none, and the request is not written', async () => {
        const { client, agent } = await ready()
        expect(client.requestLimit).toBe(1024 * 1024)
        await expect(client.prompt('s', image(1_100_000))).rejects.toMatchObject({ kind: 'limit' })
        expect(sent(agent, 'session/prompt')).toEqual([])
    })

    it('is the engine’s when it advertises one, up to what the app can relay', async () => {
        const { client } = await advertising(4 * 1024 * 1024)
        expect(client.requestLimit).toBe(4 * 1024 * 1024)
        await expect(client.prompt('s', image(2_000_000))).resolves.toMatchObject({
            stopReason: 'end_turn',
        })
        expect((await advertising(1e12)).client.requestLimit).toBe(MAX_REQUEST_BYTES)
        for (const odd of ['9000000', -1, 0, 1.5, null])
            expect((await advertising(odd)).client.requestLimit).toBe(1024 * 1024)
    })

    it('measures a prompt as it is written, escapes and all', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const content = [{ type: 'text' as const, text: 'a "quoted"\n\u0001 line é 😀' }]
        await client.prompt('session-1', content)
        const written = Buffer.byteLength(JSON.stringify(sent(agent, 'session/prompt')[0]))
        const measured = promptFrameBytes('session-1', content)
        expect(measured).toBeGreaterThanOrEqual(written)
        expect(measured - written).toBeLessThan(32)
    })

    it('fails the waiting prompt when the engine refuses it without naming it', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => SILENT)
        const small = client.prompt('other', 'hi', { timeoutMs: 500 })
        const big = client.prompt('s', image(500_000))
        agent.send({ id: null, error: { code: -32600, message: 'request too large' } })
        await expect(big).rejects.toMatchObject({ code: -32600, detail: 'request too large' })
        await expect(small).rejects.toMatchObject({ kind: 'timeout' })
    })
})
