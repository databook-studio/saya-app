import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { appendText, emptySession } from './session-view'

describe('one prompt, two turns: the plan and the work', () => {
    it('names each by its own turn', () => {
        let view = emptySession('s1', '/w')
        view = appendText(view, 'user', 'plan it', 'local')
        view = appendText(view, 'agent', '1. Do it')
        view = sessionReducer(view, { type: 'plan_approved' })
        view = appendText(view, 'agent', 'Done.')
        view = sessionReducer(view, {
            type: 'prompt_done',
            stopReason: 'end_turn',
            messageId: 'msg-4',
        })
        expect(view.items.map(i => [i.kind, 'messageId' in i ? i.messageId : undefined])).toEqual([
            ['user', 'msg-3'],
            ['agent', 'msg-3'],
            ['action', 'msg-4'],
            ['agent', 'msg-4'],
        ])
    })
})

describe('blank pieces of a reply', () => {
    it('start no reply, and stay inside one', () => {
        let view = sessionReducer(emptySession('s1', '/w'), { type: 'plan_approved' })
        view = appendText(view, 'agent', '\n\n')
        expect(view.items).toHaveLength(1)
        view = appendText(
            appendText(appendText(view, 'agent', 'One.'), 'agent', '\n\n'),
            'agent',
            'Two.'
        )
        expect(view.items.map(i => ('text' in i ? i.text : ''))).toEqual([
            'Plan approved',
            'One.\n\nTwo.',
        ])
    })
})
