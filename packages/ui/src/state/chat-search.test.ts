import { describe, expect, it } from 'vitest'
import { MAX_QUERY, MAX_SEARCHED_CHARS, transcriptMatches } from './chat-search'
import { appendText, emptySession, pushItem } from './session-view'
import type { SessionView } from './types'

const chat = (id: string, said: string, replied: string): SessionView =>
    appendText(
        pushItem(emptySession(id, '/w'), { kind: 'user', text: said, origin: 'local' }),
        'agent',
        replied
    )

describe('transcriptMatches', () => {
    it('finds the chats whose cached messages contain the text, ignoring case', () => {
        const sessions = [
            chat('a', 'Plan the Launch', 'Here is the plan.'),
            chat('b', 'Fix the table', 'The pricing table now sorts.'),
        ]
        expect([...transcriptMatches(sessions, 'LAUNCH')]).toEqual(['a'])
        expect([...transcriptMatches(sessions, 'pricing')]).toEqual(['b'])
        expect([...transcriptMatches(sessions, 'the')].sort()).toEqual(['a', 'b'])
    })

    it('reads only what people wrote and the agent replied, not tool output or thoughts', () => {
        let view = pushItem(emptySession('a', '/w'), { kind: 'thought', text: 'secret musing' })
        view = pushItem(view, { kind: 'notice', level: 'info', text: 'a notice' })
        expect(transcriptMatches([view], 'musing').size).toBe(0)
        expect(transcriptMatches([view], 'notice').size).toBe(0)
    })

    it('matches nothing for an empty or one-letter query: titles cover those', () => {
        const sessions = [chat('a', 'abc', 'abc')]
        expect(transcriptMatches(sessions, '').size).toBe(0)
        expect(transcriptMatches(sessions, '  ').size).toBe(0)
        expect(transcriptMatches(sessions, 'a').size).toBe(0)
    })

    it('is bounded: only the start of a long chat is searched, and the query is capped', () => {
        const long = chat('a', 'start', 'x'.repeat(MAX_SEARCHED_CHARS) + 'needle-at-the-end')
        expect(transcriptMatches([long], 'needle-at-the-end').size).toBe(0)
        expect(transcriptMatches([long], 'start').size).toBe(1)
        const text = 'y'.repeat(MAX_QUERY + 20)
        expect(transcriptMatches([chat('b', text, '')], text).size).toBe(1)
    })
})
