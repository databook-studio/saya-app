import { describe, expect, it } from 'vitest'
import { saved } from '../../test/history-engine'
import { emptySession } from '../state/session-view'
import { buildSidebar, type SidebarModel } from '../state/sidebar-model'
import { keepOrder } from './keep-order'
import { newestOnly } from './newest'

type Row = ReturnType<typeof saved>[number]

const model = (items: Row[], open: string[] = [], waiting: string[] = []) =>
    buildSidebar({
        list: { status: 'ready', items },
        open: open.map(id => emptySession(id, '/work/notes')),
        current: '/work/notes',
        recent: [],
        meta: {},
        needsYou: new Set(waiting),
        activeId: undefined,
    })
const ids = (m: SidebarModel) => m.groups.flatMap(g => g.sessions.map(r => r.sessionId))

describe('the sidebar while older pages arrive', () => {
    it('puts older chats below the ones under the pointer, not above them', () => {
        const all = saved(6)
        const before = model(all.slice(0, 3))
        expect(ids(keepOrder(model(all), before))).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
    })

    it('puts the folders that only older chats have at the end', () => {
        const older = saved(2, '/work/old').map(r => ({ ...r, sessionId: `old-${r.sessionId}` }))
        const stale = older.map(r => ({ ...r, updatedAt: '2020-01-01T00:00:00.000Z' }))
        const now = model([...saved(2), ...stale])
        expect(keepOrder(now, model(saved(2))).groups.map(g => g.cwd)).toEqual([
            '/work/notes',
            '/work/old',
        ])
    })

    it('still puts a chat that is new since then on top', () => {
        const fresh = { ...saved(1)[0]!, sessionId: 'new', updatedAt: '2027-01-01T00:00:00.000Z' }
        const before = model(saved(3))
        expect(ids(keepOrder(model([fresh, ...saved(3)]), before))[0]).toBe('new')
    })

    it('shows a waiting chat first, even one beyond the pages read and drawn', () => {
        const items = saved(120)
        // Open and asking, but on no page read so far.
        const built = model(items, ['far'], ['far'])
        const rank = new Map(items.map((r, i) => [r.sessionId, i]))
        expect(ids(newestOnly(built, rank, 50).model)[0]).toBe('far')
        // And one that is listed, but further back than what is drawn.
        const listed = model(items, ['c110'], ['c110'])
        expect(ids(newestOnly(listed, rank, 50).model)[0]).toBe('c110')
    })
})
