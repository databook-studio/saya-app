import { describe, expect, it } from 'vitest'
import { parseSessionList, parseSessionOpened } from '../protocol/results'
import { parseChildSession } from './child'
import { parseTurnEnded } from './ended'
import { parseWorker } from './team'

const spending = { limit: 'day', amount: 5, spent: 5.1 }
const stopped = { reason: 'cost', spending }

describe('how a helper ended', () => {
    const child = { parentSessionId: 'p', childSessionId: 'c', title: 't', status: 'failed' }

    it('is read from its announcement and from its row in the team', () => {
        expect(parseChildSession({ ...child, stopped })).toMatchObject({
            status: 'failed',
            stopped: { guard: 'cost', spending },
        })
        expect(parseChildSession({ ...child, stopped: { reason: 'cost' } })?.stopped).toEqual({
            guard: 'cost',
        })
        expect(parseWorker({ id: 'w', status: 'failed', stopped })?.stopped).toEqual({
            guard: 'cost',
            spending,
        })
        for (const odd of [undefined, 'x', { reason: 'new' }])
            expect(parseChildSession({ ...child, stopped: odd })).not.toHaveProperty('stopped')
    })

    it('is read from the saved list and from the load of its chat', () => {
        const saya = { parentSessionId: 'p', description: 'Check it', status: 'failed', stopped }
        const kept = {
            description: 'Check it',
            status: 'failed',
            stopped: { guard: 'cost', spending },
        }
        const row = (meta: object) =>
            parseSessionList({
                sessions: [{ sessionId: 'c', cwd: '/w', _meta: { saya: meta } }],
            })[0]
        expect(row(saya)).toMatchObject({ parentSessionId: 'p', helper: kept })
        const opened = (meta: object) =>
            parseSessionOpened(
                'session/load',
                { _meta: { saya: { readOnly: true, ...meta } } },
                'c'
            )
        expect(opened(saya).readOnly).toEqual({ parentSessionId: 'p', helper: kept })
        // One saved before this was kept, and a status nobody knows.
        expect(row({ parentSessionId: 'p' })).not.toHaveProperty('helper')
        expect(row({ parentSessionId: 'p', status: 'odd' })).not.toHaveProperty('helper')
        expect(opened({ parentSessionId: 'p' }).readOnly).toEqual({ parentSessionId: 'p' })
        // Only a helper has it.
        expect(row({ status: 'failed' })).not.toHaveProperty('helper')
    })

    it('comes with the limit when a saved pause is replayed', () => {
        const ended = { how: 'paused', reason: 'x', files: [], moreFiles: 0 }
        expect(parseTurnEnded({ saya: { ended, stopped } })).toMatchObject({
            stopped: 'cost',
            spending,
        })
        const bare = parseTurnEnded({ saya: { ended, stopped: { reason: 'cost' } } })
        expect(bare).not.toHaveProperty('spending')
    })
})
