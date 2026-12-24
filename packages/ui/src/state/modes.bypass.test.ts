import { describe, expect, it } from 'vitest'
import { selectableModes } from './modes'

const BYPASS = { id: 'bypass', name: 'Something else', dangerous: true }
const modes = (...extra: { id: string; name: string; dangerous?: boolean }[]) => ({
    currentModeId: 'ask',
    availableModes: [{ id: 'ask', name: 'Ask' }, ...extra, { id: 'read-only', name: 'Read only' }],
})

describe('bypass mode', () => {
    it('is hidden unless the engine allows it', () => {
        expect(selectableModes(modes(BYPASS)).map(m => m.id)).toEqual(['ask', 'read-only'])
        expect(selectableModes(modes(BYPASS), false).map(m => m.id)).toEqual(['ask', 'read-only'])
    })

    it('is shown last and labelled Bypass permissions when allowed', () => {
        const shown = selectableModes(modes(BYPASS), true)
        expect(shown.map(m => m.id)).toEqual(['ask', 'read-only', 'bypass'])
        expect(shown.at(-1)).toMatchObject({ name: 'Bypass permissions', dangerous: true })
    })

    it('never shows a mode named like bypass that the engine did not mark dangerous', () => {
        const named = { id: 'bypass', name: 'Bypass permissions' }
        expect(selectableModes(modes(named), true).map(m => m.id)).toEqual(['ask', 'read-only'])
    })
})
