import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { buildSidebar, filterSidebar, type SidebarInput } from './sidebar-model'
import { emptySession } from './session-view'
import type { SessionView } from './types'

const list: SidebarInput['list'] = {
    status: 'ready',
    items: [
        { sessionId: 'a', cwd: '/w/notes', title: 'Notes A', updatedAt: '2026-02-01T00:00:00Z' },
        { sessionId: 'b', cwd: '/w/notes', title: 'Notes B', updatedAt: '2026-03-01T00:00:00Z' },
        { sessionId: 'c', cwd: '/w/site', title: 'Site C', updatedAt: '2026-01-01T00:00:00Z' },
    ],
}

const input = (over: Partial<SidebarInput> = {}): SidebarInput => ({
    list,
    open: [],
    current: '',
    recent: [],
    meta: {},
    needsYou: new Set(),
    activeId: undefined,
    ...over,
})

const ids = (rows: { sessionId: string }[]) => rows.map(r => r.sessionId)

describe('buildSidebar', () => {
    it('lists every folder from the engine, newest chat first, with no folder required', () => {
        const model = buildSidebar(input())
        expect(model.groups.map(g => g.cwd)).toEqual(['/w/notes', '/w/site'])
        expect(ids(model.groups[0]!.sessions)).toEqual(['b', 'a'])
        expect(model.pinned).toEqual([])
    })

    it('puts a live chat that is not in the engine list yet at the top of its folder', () => {
        const live = emptySession('live', '/w/notes')
        const model = buildSidebar(input({ open: [live] }))
        expect(ids(model.groups[0]!.sessions)).toEqual(['live', 'b', 'a'])
        expect(model.groups[0]!.sessions[0]!.isOpen).toBe(true)
    })

    it('shows recent folders that have no chat yet, after the folders that do', () => {
        const model = buildSidebar(input({ recent: ['/w/empty', '/w/site'] }))
        expect(model.groups.map(g => g.cwd)).toEqual(['/w/notes', '/w/site', '/w/empty'])
        expect(model.groups[2]!.sessions).toEqual([])
    })

    it('lists the current folder first even when it has no chat', () => {
        const model = buildSidebar(input({ current: '/w/fresh' }))
        expect(model.groups[0]).toMatchObject({ cwd: '/w/fresh', sessions: [] })
    })

    it('uses the engine title of a live chat, and a rename always wins over it', () => {
        const live: SessionView = { ...emptySession('live', '/w/notes'), title: 'Engine title' }
        const plain = buildSidebar(input({ open: [live] }))
        expect(plain.groups[0]!.sessions[0]).toMatchObject({ title: 'Engine title' })
        const renamed = buildSidebar(input({ open: [live], meta: { live: { title: 'Mine' } } }))
        expect(renamed.groups[0]!.sessions[0]).toMatchObject({ title: 'Mine' })
    })

    it('applies a local title and moves pinned chats to the top, out of their folder', () => {
        const model = buildSidebar(
            input({ meta: { a: { title: 'Mine', pinned: true }, c: { pinned: true } } })
        )
        expect(model.pinned.map(r => [r.sessionId, r.title])).toEqual([
            ['a', 'Mine'],
            ['c', 'Site C'],
        ])
        expect(ids(model.groups[0]!.sessions)).toEqual(['b'])
        expect(model.groups.some(g => g.cwd === '/w/site')).toBe(true)
    })

    it('hides archived chats from the folders and the pinned section, and lists them apart', () => {
        const model = buildSidebar(input({ meta: { a: { archived: true, pinned: true } } }))
        expect(ids(model.groups[0]!.sessions)).toEqual(['b'])
        expect(model.pinned).toEqual([])
        expect(ids(model.archived)).toEqual(['a'])
    })

    it('derives each row status from its own session and the approvals waiting', () => {
        const running: SessionView = sessionReducer(emptySession('a', '/w/notes'), {
            type: 'prompt_sent',
            text: 'go',
        })
        const failed = sessionReducer(emptySession('b', '/w/notes'), {
            type: 'unread',
            kind: 'failed',
        })
        const model = buildSidebar(
            input({ open: [running, failed], needsYou: new Set(['c']), activeId: undefined })
        )
        const status = (id: string) =>
            [...model.groups.flatMap(g => g.sessions)].find(r => r.sessionId === id)!.status
        expect(status('a')).toBe('running')
        expect(status('b')).toBe('failed')
        expect(status('c')).toBe('needs_you')
    })
})

describe('filterSidebar', () => {
    it('keeps matching chats in every section and drops empty folders', () => {
        const model = buildSidebar(
            input({ meta: { c: { pinned: true }, a: { archived: true } }, recent: ['/w/empty'] })
        )
        const found = filterSidebar(model, 'site')
        expect(ids(found.pinned)).toEqual(['c'])
        expect(found.groups).toEqual([])
        expect(ids(filterSidebar(model, 'notes a').archived)).toEqual(['a'])
        expect(filterSidebar(model, '')).toBe(model)
    })

    it('also keeps chats whose transcript matched, even when the title does not', () => {
        const model = buildSidebar(input())
        const found = filterSidebar(model, 'pricing', new Set(['c']))
        expect(ids(found.groups.flatMap(g => g.sessions))).toEqual(['c'])
        expect(ids(filterSidebar(model, 'zzz', new Set()).groups.flatMap(g => g.sessions))).toEqual(
            []
        )
    })
})
