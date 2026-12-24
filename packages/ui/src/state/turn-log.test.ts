import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'

afterEach(() => vi.useRealTimers())

const at = (ms: number) => vi.setSystemTime(ms)
const thought = (text: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text } },
})
const say = (text: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
})
const usage = (used: number): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'usage_update', used, size: 1000 },
})

function run(...steps: [number, SessionAction][]) {
    vi.useFakeTimers()
    let view = emptySession('s1', '/w')
    for (const [time, action] of steps) {
        at(time)
        view = sessionReducer(view, action)
    }
    return view
}

describe('turn log: usage', () => {
    it('keeps what the provider reported for the turn on its record', () => {
        const view = run(
            [0, { type: 'prompt_sent', text: 'go' }],
            [10, say('ok')],
            [
                20,
                {
                    type: 'prompt_done',
                    stopReason: 'end_turn',
                    usage: { inputTokens: 10, outputTokens: 5 },
                },
            ]
        )
        expect(view.turnLog?.turns[0]?.usage).toEqual({ inputTokens: 10, outputTokens: 5 })
    })

    it('sums the turns of a session and shows a cost only when every turn that had one agrees', () => {
        const done = (usage?: {
            inputTokens: number
            outputTokens: number
            cost?: { amount: number; currency: string }
        }): SessionAction => ({
            type: 'prompt_done',
            stopReason: 'end_turn',
            ...(usage ? { usage } : {}),
        })
        const sent: SessionAction = { type: 'prompt_sent', text: 'go' }
        let view = run(
            [0, sent],
            [1, done({ inputTokens: 10, outputTokens: 5, cost: { amount: 0.5, currency: 'USD' } })],
            [2, sent],
            [3, done()],
            [4, sent],
            [5, done({ inputTokens: 20, outputTokens: 7, cost: { amount: 0.25, currency: 'USD' } })]
        )
        expect(view.totals).toEqual({
            inputTokens: 30,
            outputTokens: 12,
            turns: 2,
            cost: { amount: 0.75, currency: 'USD' },
        })
        view = sessionReducer(view, sent)
        view = sessionReducer(view, done({ inputTokens: 1, outputTokens: 1 }))
        expect(view.totals?.cost).toEqual({ amount: 0.75, currency: 'USD' })
        view = sessionReducer(view, sent)
        view = sessionReducer(
            view,
            done({ inputTokens: 1, outputTokens: 1, cost: { amount: 1, currency: 'EUR' } })
        )
        expect(view.totals?.cost).toBeUndefined()
        expect(view.totals).toMatchObject({ inputTokens: 32, outputTokens: 14, turns: 4 })
    })

    it('has no totals when the provider never reported usage', () => {
        const view = run(
            [0, { type: 'prompt_sent', text: 'go' }],
            [1, { type: 'prompt_done', stopReason: 'end_turn' }]
        )
        expect(view.totals).toBeUndefined()
    })
})

describe('turn log', () => {
    it('records how long a turn took, what it added to the context, and how it ended', () => {
        const view = run(
            [1000, usage(100)],
            [2000, { type: 'prompt_sent', text: 'go' }],
            [3000, say('done')],
            [3500, usage(400)],
            [5500, { type: 'prompt_done', stopReason: 'end_turn' }]
        )
        const lastReply = view.items.find(i => i.kind === 'agent')!
        expect(view.turnLog?.turns).toEqual([
            { afterId: lastReply.id, ms: 3500, tokens: 300, stopReason: 'end_turn' },
        ])
    })

    it('anchors a turn that ended with a notice before the notice, and leaves tokens out when unknown', () => {
        const view = run(
            [0, { type: 'prompt_sent', text: 'go' }],
            [10, say('partial')],
            [20, { type: 'prompt_done', stopReason: 'max_tokens' }]
        )
        const reply = view.items.find(i => i.kind === 'agent')!
        expect(view.items.at(-1)?.kind).toBe('notice')
        expect(view.turnLog?.turns).toEqual([
            { afterId: reply.id, ms: 20, stopReason: 'max_tokens' },
        ])
    })

    it('keeps one record per turn and drops the clock when a prompt fails', () => {
        const view = run(
            [0, { type: 'prompt_sent', text: 'a' }],
            [5, { type: 'prompt_failed', text: 'a', message: 'no' }],
            [10, { type: 'prompt_sent', text: 'b' }],
            [30, { type: 'prompt_done', stopReason: 'end_turn' }]
        )
        expect(view.turnLog?.turns).toHaveLength(1)
        expect(view.turnLog?.turns[0]).toMatchObject({ ms: 20 })
    })

    it('times a thinking block from its first chunk to the next thing that is not thinking', () => {
        const view = run([100, thought('a')], [400, thought('b')], [1100, say('answer')])
        const block = view.items.find(i => i.kind === 'thought')!
        expect(view.turnLog?.thoughts[block.id]).toEqual({ start: 100, end: 1100 })
        expect(view.turnLog?.openThought).toBeUndefined()
    })

    it('leaves a block that is still streaming open, and closes it when the turn ends', () => {
        let view = run([100, { type: 'prompt_sent', text: 'x' }], [200, thought('hm')])
        const block = view.items.find(i => i.kind === 'thought')!
        expect(view.turnLog?.thoughts[block.id]).toEqual({ start: 200 })
        vi.setSystemTime(900)
        view = sessionReducer(view, { type: 'prompt_done', stopReason: 'cancelled' })
        expect(view.turnLog?.thoughts[block.id]).toEqual({ start: 200, end: 900 })
    })

    it('does nothing for history that replays without a live turn', () => {
        const view = run([0, say('old')])
        expect(view.turnLog?.turns ?? []).toEqual([])
    })
})
