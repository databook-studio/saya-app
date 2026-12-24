import { AcpClient, createMemoryPair, RpcError } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup() {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, {
        delayMs: 0,
        phaseModels: true,
        reviewEscalate: true,
        slowReviewMs: 60,
    })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    const { sessionId } = await client.newSession({ cwd: '/work/notes' })
    return { client, sessionId }
}

describe('the scripted engine: a slow review', () => {
    it('refuses a prompt meanwhile as the engine does, and answers when the review ends', async () => {
        const { client, sessionId } = await setup()
        const review = client.saya.review(sessionId)
        await new Promise(r => setTimeout(r, 10))
        await expect(client.prompt(sessionId, 'hello')).rejects.toMatchObject({
            code: -32001,
        })
        await expect(client.prompt(sessionId, 'hello')).rejects.toBeInstanceOf(RpcError)
        await expect(review).resolves.toEqual({ stopReason: 'end_turn' })
        await expect(client.prompt(sessionId, 'hello')).resolves.toBeDefined()
    })

    it('ends a cancelled review as cancelled, without waiting out the reads', async () => {
        const { client, sessionId } = await setup()
        const review = client.saya.review(sessionId)
        await new Promise(r => setTimeout(r, 10))
        await client.cancel(sessionId)
        await expect(review).resolves.toEqual({ stopReason: 'cancelled' })
    })
})
