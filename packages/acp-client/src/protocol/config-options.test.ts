import { describe, expect, it } from 'vitest'
import { parseConfigOptions } from './config-options'
import { Reader } from './guards'

const r = new Reader('test')
const select = (options: unknown[]) => [
    { id: 'model', name: 'Model', type: 'select', currentValue: 'a', options },
]

describe('parseConfigOptions: model facts', () => {
    it('reads the facts the engine puts under _meta.saya on a choice', () => {
        const [option] = parseConfigOptions(
            r,
            select([
                {
                    value: 'a',
                    name: 'A',
                    _meta: {
                        saya: { contextWindow: 128000, reasoning: true, priceIn: 1, priceOut: 4 },
                    },
                },
                { value: 'b', name: 'B' },
            ]),
            'o'
        )
        if (option?.type !== 'select') throw new Error('select expected')
        expect(option.options[0]?.facts).toEqual({
            contextWindow: 128000,
            reasoning: true,
            priceIn: 1,
            priceOut: 4,
        })
        expect(option.options[1]?.facts).toBeUndefined()
    })

    it('ignores facts of the wrong shape instead of refusing the option', () => {
        const [option] = parseConfigOptions(
            r,
            select([
                {
                    value: 'a',
                    name: 'A',
                    _meta: { saya: { contextWindow: 'big', reasoning: 'yes', priceIn: 2 } },
                },
                { value: 'b', name: 'B', _meta: { saya: 'x' } },
            ]),
            'o'
        )
        if (option?.type !== 'select') throw new Error('select expected')
        expect(option.options[0]?.facts).toEqual({ priceIn: 2 })
        expect(option.options[1]?.facts).toBeUndefined()
    })
})
