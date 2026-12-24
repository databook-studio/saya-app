import { describe, expect, it } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const sessionSearch = { minQueryChars: 2, maxQueryChars: 100, maxHits: 50 }
const hit = { sessionId: 's9', cwd: '/w', title: 'Parser', snippet: '…drops commas…' }

async function engine(answer: object) {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            _meta: { saya: { sessionSearch } },
        },
    }))
    ctx.agent.on('_saya/sessions/search', () => answer)
    await ctx.client.initialize()
    return ctx
}

describe('searching saved chats', () => {
    it('reads the bounds, the hits and whether chats were left unread', async () => {
        const { client, agent } = await engine({ hits: [hit], truncated: true, cancelled: true })
        expect(client.capabilities?.saya.sessionSearch).toEqual(sessionSearch)
        await expect(client.saya.searchSessions('commas')).resolves.toEqual({
            hits: [hit],
            truncated: true,
            cancelled: true,
        })
        expect(sent(agent, '_saya/sessions/search')[0]?.params).toEqual({ query: 'commas' })
    })

    it('is not asked of an engine that never offered it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.searchSessions('x y')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/sessions/search')).toEqual([])
    })
})
