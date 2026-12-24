import { describe, expect, it } from 'vitest'
import { emptySession } from './session-view'
import { buildSidebar } from './sidebar-model'

const view = (id: string, current: string) => ({
    ...emptySession(id, '/w'),
    modes: {
        currentModeId: current,
        availableModes: [
            { id: 'ask', name: 'Ask' },
            { id: 'bypass', name: 'Bypass permissions', dangerous: true },
        ],
    },
})

describe('sidebar: bypass', () => {
    it('marks only the chats that are in a dangerous mode', () => {
        const model = buildSidebar({
            list: { status: 'ready', items: [] } as never,
            open: [view('a', 'bypass'), view('b', 'ask')],
            current: '/w',
            recent: [],
            meta: {},
            needsYou: new Set(),
            activeId: 'a',
        })
        const rows = model.groups.flatMap(g => g.sessions)
        expect(rows.find(r => r.sessionId === 'a')?.bypass).toBe(true)
        expect(rows.find(r => r.sessionId === 'b')?.bypass).toBeUndefined()
    })
})
