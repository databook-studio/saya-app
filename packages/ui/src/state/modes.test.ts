import { describe, expect, it } from 'vitest'
import { isBypassMode, modelOption, selectableModes } from './modes'

describe('modes', () => {
    it('keeps the modes the engine reports', () => {
        const modes = selectableModes({
            currentModeId: 'ask',
            availableModes: [
                { id: 'ask', name: 'Ask' },
                { id: 'accept-edits', name: 'Accept edits' },
                { id: 'read-only', name: 'Read only' },
            ],
        })
        expect(modes.map(m => m.id)).toEqual(['ask', 'accept-edits', 'read-only'])
    })

    it.each([
        ['bypass', 'Bypass'],
        ['bypassPermissions', 'Anything'],
        ['x', 'Skip permissions'],
        ['yolo', 'Yolo'],
        ['auto-approve', 'Auto approve'],
        ['dangerous', 'Danger mode'],
        ['dont-ask', 'Do not ask'],
        ['no-approval', 'No approvals'],
    ])('never offers %s', (id, name) => {
        expect(isBypassMode({ id, name })).toBe(true)
        const modes = selectableModes({
            currentModeId: 'ask',
            availableModes: [
                { id: 'ask', name: 'Ask' },
                { id, name },
            ],
        })
        expect(modes.map(m => m.id)).toEqual(['ask'])
    })

    it('has no modes before a session reports them', () => {
        expect(selectableModes(undefined)).toEqual([])
    })

    it('finds the model option only when it is a select', () => {
        const select = {
            type: 'select' as const,
            id: 'model',
            name: 'Model',
            currentValue: 'a',
            options: [],
        }
        expect(modelOption([select])).toBe(select)
        expect(
            modelOption([{ type: 'unknown', id: 'model', name: 'Model', raw: {} }])
        ).toBeUndefined()
        expect(modelOption([])).toBeUndefined()
    })
})
