import { describe, expect, it } from 'vitest'
import type { ChildMap } from './children'
import { buildSidebar, filterSidebar, type SidebarInput } from './sidebar-model'

const list: SidebarInput['list'] = {
    status: 'ready',
    items: [
        { sessionId: 'p', cwd: '/w', title: 'Parent chat', updatedAt: '2026-03-01T00:00:00Z' },
        { sessionId: 'q', cwd: '/w', title: 'Other chat', updatedAt: '2026-02-01T00:00:00Z' },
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

const live: ChildMap = {
    c1: { id: 'c1', parentId: 'p', title: 'look around', status: 'running' },
    c2: { id: 'c2', parentId: 'p', title: 'check tests', status: 'done', summary: 'all green' },
}

describe('sidebar: helper chats', () => {
    it('nests announced helpers under their parent with their status and title', () => {
        const model = buildSidebar(input({ children: live }))
        const [parent, other] = model.groups[0]!.sessions
        expect(parent!.sessionId).toBe('p')
        expect(parent!.children).toEqual([
            expect.objectContaining({ sessionId: 'c1', title: 'look around', status: 'running' }),
            expect.objectContaining({
                sessionId: 'c2',
                title: 'check tests',
                status: 'done',
                summary: 'all green',
            }),
        ])
        expect(other!.children).toBeUndefined()
    })

    it('shows one that a spending limit stopped as paused, not as failed', () => {
        const children: ChildMap = {
            c1: { ...live.c1!, status: 'failed', limit: 'chat' },
            c2: { ...live.c2!, status: 'failed' },
        }
        const rows = buildSidebar(input({ children })).groups[0]!.sessions[0]!.children!
        expect(rows.map(row => row.status)).toEqual(['paused', 'failed'])
    })

    it('does not list a helper as a chat of its own', () => {
        const withList: SidebarInput['list'] = {
            status: 'ready',
            items: [
                ...(list.status === 'ready' ? list.items : []),
                { sessionId: 'c1', cwd: '/w', title: 'look around', parentSessionId: 'p' },
            ],
        }
        const model = buildSidebar(input({ list: withList, children: live }))
        expect(model.groups[0]!.sessions.map(r => r.sessionId)).toEqual(['p', 'q'])
        expect(model.groups[0]!.sessions[0]!.children).toHaveLength(2)
    })

    it('knows a helper from the engine list alone, as finished, after a relaunch', () => {
        const relisted: SidebarInput['list'] = {
            status: 'ready',
            items: [
                { sessionId: 'p', cwd: '/w', title: 'Parent chat' },
                { sessionId: 'c9', cwd: '/w', title: 'earlier helper', parentSessionId: 'p' },
            ],
        }
        const model = buildSidebar(input({ list: relisted }))
        expect(model.groups[0]!.sessions.map(r => r.sessionId)).toEqual(['p'])
        expect(model.groups[0]!.sessions[0]!.children).toEqual([
            expect.objectContaining({ sessionId: 'c9', title: 'earlier helper', status: 'done' }),
        ])
    })

    it('keeps a helper whose parent is not listed as an ordinary row', () => {
        const orphan: ChildMap = {
            c1: { id: 'c1', parentId: 'gone', title: 'lost', status: 'done' },
        }
        const model = buildSidebar(input({ children: orphan }))
        expect(model.groups[0]!.sessions.map(r => r.sessionId)).not.toContain('c1')
    })

    it('follows the parent when it is pinned or archived', () => {
        const model = buildSidebar(input({ children: live, meta: { p: { pinned: true } } }))
        expect(model.pinned[0]!.children).toHaveLength(2)
        expect(model.groups[0]!.sessions.map(r => r.sessionId)).toEqual(['q'])
    })

    it('marks the helper in view as the active row', () => {
        const model = buildSidebar(input({ children: live, activeId: 'c2' }))
        const kids = model.groups[0]!.sessions[0]!.children!
        expect(kids.map(k => k.active)).toEqual([false, true])
    })

    it('search finds a parent by the title of a helper', () => {
        const model = buildSidebar(input({ children: live }))
        const shown = filterSidebar(model, 'check tests')
        expect(shown.groups[0]!.sessions.map(r => r.sessionId)).toEqual(['p'])
    })
})
