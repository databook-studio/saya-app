import { describe, expect, it } from 'vitest'
import { buildGroups } from './picker-model'

const model = (currentValue: string) => ({
    type: 'select' as const,
    id: 'model',
    name: 'Model',
    currentValue,
    options: [
        { value: 'talker', name: 'talker' },
        { value: 'painter', name: 'painter', facts: { chat: false as const } },
    ],
})

const rows = (current: string) =>
    buildGroups({
        model: model(current),
        provider: undefined,
        facts: {
            other: {
                models: [
                    { id: 'voice', source: 'live' as const, chat: false as const },
                    { id: 'words', source: 'live' as const },
                ],
            } as never,
        },
        currentProvider: 'mine',
        favourites: new Set(),
        hidden: new Set(),
        showHidden: true,
        query: '',
    }).flatMap(g => g.rows)

describe('models that cannot chat', () => {
    it('are left out of the picker', () => {
        expect(rows('talker').map(r => r.id)).toEqual(['talker'])
    })

    it('stay, marked, when already chosen', () => {
        const chosen = rows('painter').find(r => r.id === 'painter')
        expect(chosen?.badges).toContain('cannot chat')
    })
})
