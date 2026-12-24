import { describe, expect, it } from 'vitest'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'
import type { SessionView } from './types'

const held = { access: 'read-only' as const, reason: 'another process holds this folder' }
const opened: SessionAction = {
    type: 'opened',
    cwd: '/w',
    modes: undefined,
    configOptions: [],
    workspace: held,
}
const run = (...actions: SessionAction[]): SessionView =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))

describe('a chat’s workspace access', () => {
    it('is unknown until the engine says, and set by opening', () => {
        expect(run().workspace).toBeUndefined()
        expect(run(opened).workspace).toEqual(held)
    })

    it('is replaced by a later update, which keeps the chat’s title', () => {
        const view = run(
            opened,
            { type: 'update', update: { sessionUpdate: 'session_info_update', title: 'Tidy' } },
            {
                type: 'update',
                update: {
                    sessionUpdate: 'session_info_update',
                    workspace: { access: 'writable' },
                },
            }
        )
        expect(view.workspace).toEqual({ access: 'writable' })
        expect(view.title).toBe('Tidy')
    })

    it('stays when an update says nothing about it, and is forgotten by a replay', () => {
        const titled = run(opened, {
            type: 'update',
            update: { sessionUpdate: 'session_info_update', title: 'Tidy' },
        })
        expect(titled.workspace).toEqual(held)
        expect(sessionReducer(titled, { type: 'replay_started' }).workspace).toBeUndefined()
    })
})
