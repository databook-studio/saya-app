import { describe, expect, it } from 'vitest'
import { phaseEngine } from '../../test/phase-engine'
import { begin, make, until } from '../../test/store-helpers'
import { SILENT } from '../../test/fake-engine'
import { sessionReducer } from './reducer'
import { sessionTitle } from './selectors'
import { emptySession } from './session-view'

/** As the engine sends it: its first and last words are fixed. */
const PROMPT =
    'Review the working changes in this git workspace.\n\n1. Look at them.\n3. This is a ' +
    'read-only review: make no edits and write no files. Report only what you verified in ' +
    'the diff or the code, never a guess; if nothing is wrong, say so plainly.'

const replayed = (text: string) =>
    sessionReducer(emptySession('s1'), {
        type: 'update',
        update: { sessionUpdate: 'user_message_chunk', content: { type: 'text', text } },
    })

describe('a review turn', () => {
    it('is shown by a short label, never as something the person said', () => {
        expect(replayed(PROMPT).items).toMatchObject([{ kind: 'notice', text: 'Review started' }])
        const guided = `${PROMPT}\n\nAdditional guidance from the user: mind the tests`
        expect(replayed(guided).items).toMatchObject([
            { kind: 'notice', text: 'Review started: mind the tests' },
        ])
    })

    it('leaves a message of the person’s own as it is', () => {
        const own = 'Review the working changes in this git workspace.'
        expect(replayed(own).items).toMatchObject([{ kind: 'user', text: own }])
    })

    it('names a chat that began with it "Review"', () => {
        const summary = { sessionId: 's1', cwd: '/w', title: PROMPT.slice(0, 60) }
        expect(sessionTitle(undefined, summary)).toBe('Review')
    })

    it('says it started at once, and takes that back when no review can run', async () => {
        const { client, engine } = phaseEngine(true, 2)
        engine.on('_saya/session/review', () => SILENT)
        const store = make(client)
        await begin(store)
        void store.review()
        await until(() =>
            expect(store.active()?.items).toMatchObject([
                { kind: 'notice', text: 'Review started' },
            ])
        )
        engine.fail('_saya/session/review', -32002, 'Review needs a git repository.')
        await until(() =>
            expect(store.active()?.items).toMatchObject([
                { text: 'Review needs a git repository.' },
            ])
        )
    })
})
