import type { SessionUpdate } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'

function titled(tool: string, rawInput: unknown, ...after: object[]) {
    const updates = [
        { sessionUpdate: 'tool_call', toolCallId: 'c1', title: tool, kind: 'other', rawInput },
        ...after.map(u => ({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', ...u })),
    ] as SessionUpdate[]
    const view = updates.reduce(
        (v, update) => sessionReducer(v, { type: 'update', update }),
        emptySession('s1')
    )
    return view.tools.c1?.title
}

describe('calls the engine titles with the tool name alone', () => {
    it('reads a question as asked of you, before and after the answer', () => {
        const input = { question: 'Which port\nshould it use?', options: ['80'] }
        expect(titled('ask_user', input)).toBe('Asked you: Which port should it use?')
        expect(titled('ask_user', input, { status: 'completed' })).toBe(
            'Asked you: Which port should it use?'
        )
    })

    it('keeps the name when there is nothing to show', () => {
        expect(titled('ask_user', {})).toBe('ask_user')
        expect(titled('remember', undefined)).toBe('remember')
    })

    it('leaves other titles alone', () => {
        expect(titled('read notes.md', { question: 'x' })).toBe('read notes.md')
    })
})
