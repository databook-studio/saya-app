import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const DETAILS = {
    instructionFiles: [{ path: 'AGENTS.md', bytes: 10 }],
    skills: [{ name: 'tidy', description: 'Tidies a parser' }],
    context: {
        windowTokens: 128000,
        usedTokens: 10,
        parts: [{ kind: 'instructions', tokens: 3, estimated: true }],
    },
    memory: { enabled: false, mode: 'off', items: [] },
    mcpServers: [],
}

const advertising = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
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

function setup(advertise: boolean) {
    const s = fakeSetup()
    if (advertise) s.engine.on('initialize', () => advertising)
    s.engine.on('_saya/sessionDetails', () => DETAILS)
    s.engine.on('session/prompt', () => ({
        stopReason: 'end_turn',
        _meta: { saya: { turnUsage: { inputTokens: 10, outputTokens: 5 } } },
    }))
    return s
}

describe('SayaStore: turn usage', () => {
    it('keeps what the prompt result reported on the turn and in the session totals', async () => {
        const { client } = setup(false)
        const store = make(client)
        await begin(store)
        await store.send('hi')
        await store.send('again')
        const view = store.active()!
        expect(view.turnLog?.turns.map(t => t.usage)).toEqual([
            { inputTokens: 10, outputTokens: 5 },
            { inputTokens: 10, outputTokens: 5 },
        ])
        expect(view.totals).toEqual({ inputTokens: 20, outputTokens: 10, turns: 2 })
    })
})

describe('SayaStore: session details', () => {
    it('never calls the method when the engine did not advertise it', async () => {
        const { client, engine } = setup(false)
        const store = make(client)
        await begin(store)
        await store.refreshDetails()
        await store.send('hi')
        expect(engine.count('_saya/sessionDetails')).toBe(0)
        expect(store.active()?.details).toBeUndefined()
    })

    it('reads them on demand and again after each turn', async () => {
        const { client, engine } = setup(true)
        const store = make(client)
        await begin(store)
        await store.refreshDetails()
        expect(store.active()?.details).toEqual(DETAILS)
        expect(engine.count('_saya/sessionDetails')).toBe(1)
        await store.send('hi')
        await until(() => expect(engine.count('_saya/sessionDetails')).toBe(2))
    })

    it('a failed read keeps the last details and shows no error', async () => {
        const { client, engine } = setup(true)
        const store = make(client)
        await begin(store)
        await store.refreshDetails()
        engine.on('_saya/sessionDetails', () => {
            throw Object.assign(new Error('gone'), { code: -32002 })
        })
        await store.refreshDetails()
        expect(store.active()?.details).toEqual(DETAILS)
        expect(store.getSnapshot().notice).toBeUndefined()
    })

    it('reads for a chat that is not in view when asked for it by id', async () => {
        const { client, engine } = setup(true)
        const store = make(client)
        await begin(store)
        const first = store.active()!.sessionId
        await store.newSession()
        await store.refreshDetails(first)
        expect(store.getSnapshot().sessions[first]?.details).toEqual(DETAILS)
        expect(
            engine.received.filter(f => f.method === '_saya/sessionDetails').at(-1)?.params
        ).toEqual({
            sessionId: first,
        })
    })
})
