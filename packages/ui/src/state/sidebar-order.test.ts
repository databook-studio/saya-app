import { beforeAll, describe, expect, it } from 'vitest'
import { setChatsRoot } from '../utils/format'
import { buildSidebar, type SidebarInput } from './sidebar-model'
import { emptySession } from './session-view'
import type { SessionView } from './types'

const own = (n: number) => `/data/chats/2026010${n}-000000-000${n}`
const listed = (id: string, n: number, month: string) => ({
    sessionId: id,
    cwd: own(n),
    title: id,
    updatedAt: `2026-${month}-01T00:00:00Z`,
})
const input = (over: Partial<SidebarInput>): SidebarInput => ({
    list: { status: 'ready', items: [listed('old', 1, '01'), listed('newer', 2, '03')] },
    open: [],
    current: '',
    recent: [],
    meta: {},
    needsYou: new Set(),
    activeId: undefined,
    chatsRoot: '/data/chats',
    ...over,
})
const running = (id: string, cwd: string): SessionView => ({
    ...emptySession(id, cwd),
    turn: { status: 'running' },
})
const ids = (input: SidebarInput, group = 0) =>
    buildSidebar(input).groups[group]!.sessions.map(r => r.sessionId)

beforeAll(() => setChatsRoot('/data/chats'))

describe('the order of chats', () => {
    it('puts new chats without a folder first, the latest of them on top', () => {
        const open = [running('a', own(3)), emptySession('b', own(4))]
        expect(ids(input({ open }))).toEqual(['b', 'a', 'newer', 'old'])
    })

    it('puts what waits for an answer first, in view or not, then what runs', () => {
        const open = [running('new', own(3)), running('old', own(1))]
        const needsYou = new Set(['old'])
        expect(ids(input({ open, needsYou }))).toEqual(['old', 'new', 'newer'])
        expect(ids(input({ open, needsYou, activeId: 'old' }))).toEqual(['old', 'new', 'newer'])
    })

    it('lifts the folder with something waiting above the others, after the current one', () => {
        const items = [
            { sessionId: 'x', cwd: '/w/x', title: 'x', updatedAt: '2026-05-01T00:00:00Z' },
            { sessionId: 'y', cwd: '/w/y', title: 'y', updatedAt: '2026-01-01T00:00:00Z' },
        ]
        const list = { status: 'ready' as const, items }
        const groups = buildSidebar(input({ list, needsYou: new Set(['y']) })).groups
        expect(groups.map(g => g.cwd)).toEqual(['/w/y', '/w/x'])
    })
})
