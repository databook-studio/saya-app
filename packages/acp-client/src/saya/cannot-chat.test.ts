import { describe, expect, it } from 'vitest'
import { parseConfigOptions } from '../protocol/config-options'
import { Reader } from '../protocol/guards'
import { parseModels } from './setup-parse'

describe('a model that cannot chat', () => {
    it('is marked in a session option and in the setup listing', () => {
        const [option] = parseConfigOptions(
            new Reader('t'),
            [
                {
                    id: 'model',
                    name: 'Model',
                    type: 'select',
                    currentValue: 'p',
                    options: [{ value: 'p', name: 'p', _meta: { saya: { chat: false } } }],
                },
            ],
            'x'
        )
        expect(option).toMatchObject({ options: [{ facts: { chat: false } }] })
        const listed = parseModels('m', {
            models: [{ id: 'p', source: 'live', chat: false }],
            source: 'live',
        })
        expect(listed.models[0]?.chat).toBe(false)
    })
})
