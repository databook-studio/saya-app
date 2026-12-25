import { describe, expect, it } from 'vitest'
import type { SidebarModel } from '../state/sidebar-model'
import { keepOrder } from './keep-order'

const model = (...ids: string[]) =>
    ({
        pinned: [],
        archived: [],
        groups: [{ cwd: '/w', name: 'w', sessions: ids.map(sessionId => ({ sessionId })) }],
    }) as unknown as SidebarModel
const shown = (m: SidebarModel) => m.groups[0]!.sessions.map(r => r.sessionId)

describe('rows under the pointer', () => {
    it('stay where they are while pointed at, with new ones on top, and settle after', () => {
        expect(shown(keepOrder(model('b', 'c', 'a'), model('a', 'b')))).toEqual(['c', 'a', 'b'])
        expect(shown(keepOrder(model('b', 'c', 'a'), undefined))).toEqual(['b', 'c', 'a'])
    })
})
