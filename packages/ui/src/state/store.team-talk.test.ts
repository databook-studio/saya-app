import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const caps = (team: object) => ({
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: { saya: { childSessions: { maxChildren: 64 }, team } },
    },
})
const V1 = { version: 1, maxBackground: 3 }
const V2 = { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 }
const message = (id: string, from: string, to: string, text = id) => ({
    id,
    from,
    to,
    text,
    at: `2026-12-15T10:00:0${id.replace(/\D/g, '')}Z`,
})
const live = (m: object) => ({
    sessionUpdate: 'session_info_update',
    _meta: { saya: { team: { message: m } } },
})

async function started(team: object) {
    const ctx = fakeSetup()
    ctx.engine.on('initialize', () => caps(team))
    ctx.engine.on('_saya/team/list', () => ({ workers: [] }))
    ctx.engine.on('_saya/team/messages', () => ({ messages: [] }))
    const store = make(ctx.client)
    await begin(store)
    return { ...ctx, store }
}
const talk = (s: Awaited<ReturnType<typeof started>>['store']) => s.getSnapshot().talk['s1']

describe('SayaStore: team messages', () => {
    it('reads the messages of a chat when its team is refreshed', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/messages', () => ({
            messages: [message('m1', 'lead', 'c1'), message('m2', 'c1', 'lead')],
        }))
        await store.refreshTeam('s1')
        expect(talk(store)?.messages.map(m => m.id)).toEqual(['m1', 'm2'])
    })

    it('keeps a live message that arrives while the list is read', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', live(message('m3', 'c1', 'c2')))
        await until(() => expect(talk(store)?.messages).toHaveLength(1))
        engine.on('_saya/team/messages', () => ({ messages: [message('m1', 'lead', 'c1')] }))
        await store.refreshTeam('s1')
        expect(talk(store)?.messages.map(m => m.id)).toEqual(['m1', 'm3'])
    })

    it('stores and reads nothing at version 1', async () => {
        const { store, engine } = await started(V1)
        engine.update('s1', live(message('m1', 'lead', 'c1')))
        await store.refreshTeam('s1')
        expect(engine.count('_saya/team/messages')).toBe(0)
        expect(talk(store)).toBeUndefined()
    })

    it('shows a sent message at once as pending and settles it on the engine update', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/send', () => ({ queued: true }))
        const sending = store.teamSend('s1', 'c1', 'use v2')
        expect(talk(store)?.pending).toMatchObject([{ to: 'c1', text: 'use v2' }])
        await sending
        expect(talk(store)?.pending).toHaveLength(1)
        engine.update('s1', live(message('m1', 'user', 'c1', 'use v2')))
        await until(() => expect(talk(store)?.pending).toHaveLength(0))
        expect(talk(store)?.messages.map(m => m.text)).toEqual(['use v2'])
    })

    it('keeps a refused message in the timeline with the engine sentence', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/send', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        await expect(store.teamSend('s1', 'c1', 'x')).rejects.toThrow('That worker has finished.')
        expect(talk(store)?.pending).toMatchObject([{ error: 'That worker has finished.' }])
    })

    it('marks the timeline seen', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', live(message('m1', 'c1', 'lead')))
        await until(() => expect(talk(store)?.messages).toHaveLength(1))
        store.markTeamSeen('s1')
        expect(talk(store)?.seen).toBe('m1')
    })
})
