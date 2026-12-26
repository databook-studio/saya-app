import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { SayaStore } from './store'

/** A reopened chat: what the engine marks as not typed by the person. */
async function reopened(chunks: { text: string; kind?: string; agent?: boolean }[]) {
    const { client, engine } = fakeSetup()
    engine.on('session/load', () => {
        for (const c of chunks)
            engine.update('s1', {
                sessionUpdate: c.agent ? 'agent_message_chunk' : 'user_message_chunk',
                content: { type: 'text', text: c.text },
                ...(c.kind ? { _meta: { saya: { kind: c.kind } } } : {}),
            })
        return { modes: MODES, configOptions: [] }
    })
    const store = new SayaStore(client)
    await store.start('/work')
    await store.openSession('s1', true, '/work')
    return store.getSnapshot().sessions['s1']!.items.map(i => [i.kind, 'text' in i ? i.text : ''])
}

describe('marked messages on replay', () => {
    it('reads as the live chat did: an approval, not words typed', async () => {
        expect(
            await reopened([
                { text: 'plan it' },
                { text: '1. Do it', agent: true },
                { text: '[Plan approved]', kind: 'planApproved' },
                { text: 'Done.', agent: true },
            ])
        ).toEqual([
            ['user', 'plan it'],
            ['agent', '1. Do it'],
            ['action', 'Plan approved'],
            ['agent', 'Done.'],
        ])
    })

    it('labels a marked review, whatever it says', async () => {
        expect(await reopened([{ text: 'Look it over.', kind: 'review' }])).toEqual([
            ['notice', 'Review started'],
        ])
    })
})
