import { describe, expect, it } from 'vitest'
import {
    changedFiles,
    contextFigures,
    filterGroups,
    groupSessions,
    sessionTitle,
    toolsInOrder,
} from './selectors'
import { emptySession, newTool, pushItem } from './session-view'
import type { SessionView } from './types'

const withTool = (view: SessionView, id: string, patch: Partial<SessionView['tools'][string]>) => ({
    ...pushItem(
        { ...view, tools: { ...view.tools, [id]: { ...newTool(id), ...patch } } },
        {
            kind: 'tool',
            toolCallId: id,
        }
    ),
})

describe('sessionTitle', () => {
    it('prefers the engine title, then the first question, then a default', () => {
        const asked = pushItem(emptySession('a'), { kind: 'user', text: 'Hello', origin: 'local' })
        expect(sessionTitle(asked, { sessionId: 'a', cwd: '/w', title: 'Named' })).toBe('Named')
        expect(sessionTitle(asked)).toBe('Hello')
        expect(sessionTitle(emptySession('b'))).toBe('New chat')
        expect(sessionTitle(undefined)).toBe('New chat')
    })

    it('shows the title the engine sent live, before any list refresh', () => {
        const asked = pushItem(emptySession('a'), { kind: 'user', text: 'Hello', origin: 'local' })
        const named = { ...asked, title: 'Tidy the parser' }
        expect(sessionTitle(named)).toBe('Tidy the parser')
        expect(sessionTitle(named, { sessionId: 'a', cwd: '/w', title: 'Older' })).toBe(
            'Tidy the parser'
        )
    })
})

describe('tool selectors', () => {
    it('orders tools as they started and finds edit diffs with counts', () => {
        let view = emptySession('s')
        view = withTool(view, 't1', { title: 'Read a', kind: 'read' })
        view = withTool(view, 't2', {
            title: 'Edit a',
            kind: 'edit',
            status: 'completed',
            content: [{ type: 'diff', path: '/w/a.md', oldText: 'x\n', newText: 'x\ny\n' }],
        })
        expect(toolsInOrder(view).map(t => t.id)).toEqual(['t1', 't2'])
        expect(changedFiles(view)).toMatchObject([
            { toolId: 't2', path: '/w/a.md', status: 'completed', added: 1, removed: 0 },
        ])
        expect(toolsInOrder(undefined)).toEqual([])
        expect(changedFiles(undefined)).toEqual([])
    })

    it('reports zero counts for a diff too large to preview', () => {
        const big = 'line\n'.repeat(60000)
        const view = withTool(emptySession('s'), 't', {
            kind: 'edit',
            content: [{ type: 'diff', path: '/w/big', oldText: null, newText: big }],
        })
        expect(changedFiles(view)[0]).toMatchObject({ added: 0, removed: 0 })
    })
})

describe('groupSessions', () => {
    const list = {
        status: 'ready' as const,
        items: [
            { sessionId: 'a', cwd: '/w/one', title: 'Old', updatedAt: '2026-01-01T00:00:00Z' },
            { sessionId: 'b', cwd: '/w/one', title: 'New', updatedAt: '2026-02-01T00:00:00Z' },
            { sessionId: 'c', cwd: '/w/two', updatedAt: '2026-03-01T00:00:00Z' },
        ],
    }

    it('groups by folder, newest first, current folder first even when empty', () => {
        const groups = groupSessions(list, [], '/w/empty')
        expect(groups.map(g => g.cwd)).toEqual(['/w/empty', '/w/two', '/w/one'])
        expect(groups[2]!.sessions.map(s => s.title)).toEqual(['New', 'Old'])
        expect(groups[1]!.sessions[0]!.title).toBe('Untitled chat')
        expect(groups[0]).toMatchObject({ name: 'empty', sessions: [] })
    })

    it('merges open sessions with recorded ones and puts unsaved ones first', () => {
        const open = [{ ...emptySession('b', '/w/one') }, { ...emptySession('z', '/w/one') }]
        const g = groupSessions(list, open, '/w/one').find(x => x.cwd === '/w/one')!
        expect(g.sessions.map(s => [s.sessionId, s.isOpen])).toEqual([
            ['z', true],
            ['b', true],
            ['a', false],
        ])
    })

    it('shows only open sessions while the list is not ready', () => {
        const g = groupSessions({ status: 'loading' }, [emptySession('z', '/w')], '/w')
        expect(g[0]!.sessions).toHaveLength(1)
    })

    it('filters by title and drops empty groups', () => {
        const groups = groupSessions(list, [], '/w/one')
        expect(filterGroups(groups, '  ')).toBe(groups)
        expect(filterGroups(groups, 'new').map(g => g.sessions.map(s => s.title))).toEqual([
            ['New'],
        ])
    })
})

describe('contextFigures', () => {
    it('computes the share and ignores missing or empty windows', () => {
        expect(contextFigures({ used: 35, size: 100 })).toEqual({
            percent: 35,
            used: 35,
            size: 100,
        })
        expect(contextFigures({ used: 500, size: 100 })?.percent).toBe(100)
        expect(contextFigures({ used: 1, size: 0 })).toBeUndefined()
        expect(contextFigures(undefined)).toBeUndefined()
    })
})
