import { describe, expect, it } from 'vitest'
import { parseSessionUpdate } from './protocol/updates'
import { parseForkResult } from './saya/rewind'
import { MAX_WORKSPACE_REASON_CHARS, parseWorkspaceAccess } from './saya/workspace'
import { ready } from '../test/support/client-setup'

const meta = (workspace: unknown) => ({ saya: { workspace } })
const held = { access: 'read-only', reason: 'another saya process holds this folder' }

describe('_meta.saya.workspace', () => {
    it('reads each access value, with and without a reason', () => {
        for (const access of ['writable', 'read-only', 'none']) {
            expect(parseWorkspaceAccess(meta({ access }))).toEqual({ access })
        }
        expect(parseWorkspaceAccess(meta(held))).toEqual(held)
    })

    it('is unknown when absent, of a new access value or the wrong type', () => {
        const bad = [
            undefined,
            {},
            { saya: {} },
            meta('read-only'),
            meta({}),
            meta({ access: 'partial' }),
            meta({ access: 1 }),
        ]
        for (const value of bad) expect(parseWorkspaceAccess(value)).toBeUndefined()
    })

    it('keeps the access when only the reason is unusable, and bounds a long one', () => {
        expect(parseWorkspaceAccess(meta({ access: 'none', reason: 7 }))).toEqual({
            access: 'none',
        })
        expect(parseWorkspaceAccess(meta({ access: 'none', reason: '  ' }))).toEqual({
            access: 'none',
        })
        const long = parseWorkspaceAccess(meta({ access: 'none', reason: 'x'.repeat(5000) }))
        expect(long?.reason).toHaveLength(MAX_WORKSPACE_REASON_CHARS)
    })

    it('is exposed on an opened and a loaded session, apart from the worker mark', async () => {
        const { client, agent } = await ready()
        agent.on('session/new', () => ({ sessionId: 's1', _meta: meta(held) }))
        agent.on('session/load', () => ({ _meta: meta({ access: 'writable' }) }))
        const opened = await client.newSession({ cwd: '/w' })
        expect(opened.workspace).toEqual(held)
        expect(opened.readOnly).toBeUndefined()
        const loaded = await client.loadSession({ sessionId: 's2', cwd: '/w' })
        expect(loaded.workspace).toEqual({ access: 'writable' })
    })

    it('is exposed on a session_info_update, and left off when unusable', () => {
        const wrap = (workspace: unknown) => ({
            sessionId: 's1',
            update: { sessionUpdate: 'session_info_update', _meta: meta(workspace) },
        })
        expect(parseSessionUpdate(wrap(held)).update).toEqual({
            sessionUpdate: 'session_info_update',
            workspace: held,
        })
        expect(parseSessionUpdate(wrap({ access: 'partial' })).update).toEqual({
            sessionUpdate: 'session_info_update',
        })
    })
})

describe('_meta.saya.workspace on a fork', () => {
    it('is read from the fork result', () => {
        const fork = parseForkResult({ sessionId: 'f1', configOptions: [], _meta: meta(held) })
        expect(fork.workspace).toEqual(held)
    })
})
