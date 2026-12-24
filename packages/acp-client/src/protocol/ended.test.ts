import { describe, expect, it } from 'vitest'
import { parseSessionUpdate } from './updates'

const info = (saya: unknown) =>
    parseSessionUpdate({
        sessionId: 's1',
        update: { sessionUpdate: 'session_info_update', _meta: { saya } },
    }).update

describe('a replayed turn that did not finish', () => {
    it('reads how it ended and which turn it was', () => {
        const ended = { how: 'cancelled', reason: '', files: ['cart.py'], moreFiles: 2 }
        expect(info({ messageId: 'msg-2', ended })).toEqual({
            sessionUpdate: 'session_info_update',
            ended: { ...ended, messageId: 'msg-2' },
        })
    })

    it('takes what an older or partial block leaves out', () => {
        expect(info({ ended: { how: 'failed' } })).toEqual({
            sessionUpdate: 'session_info_update',
            ended: { how: 'failed', reason: '', files: [], moreFiles: 0 },
        })
    })

    it('drops a kind it does not know rather than failing the load', () => {
        expect(info({ ended: { how: 'vanished' } })).toEqual({
            sessionUpdate: 'session_info_update',
        })
        expect(info({ ended: 'yes' })).toEqual({ sessionUpdate: 'session_info_update' })
    })
})
