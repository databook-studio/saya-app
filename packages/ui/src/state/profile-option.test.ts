import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { begin, make } from '../../test/store-helpers'
import { profileOption } from './modes'

const select = (id: string, current: string, values: string[]) => ({
    id,
    name: id,
    category: 'model',
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})

describe('profileOption', () => {
    it('finds the select option named profile, and nothing else', () => {
        const options = [select('model', 'a', ['a']), select('profile', 'fast', ['fast'])] as never
        expect(profileOption(options)?.currentValue).toBe('fast')
        expect(profileOption([select('model', 'a', ['a'])] as never)).toBeUndefined()
        expect(
            profileOption([{ type: 'unknown', id: 'profile', name: 'x', raw: {} }])
        ).toBeUndefined()
    })
})

describe('SayaStore: profile', () => {
    it('sets the profile option with set_config_option and shows the engine answer', async () => {
        const setup = fakeSetup()
        let current = 'fast'
        const options = () => [
            select('model', 'a', ['a', 'b']),
            select('profile', current, ['fast', 'deep']),
        ]
        setup.engine.on('session/new', () => ({
            sessionId: 's1',
            modes: MODES,
            configOptions: options(),
        }))
        setup.engine.on('session/set_config_option', p => {
            if (p.configId === 'profile') current = p.value as string
            return { configOptions: options() }
        })
        const store = make(setup.client)
        await begin(store)
        await store.setProfile('deep')
        const call = setup.engine.received.find(f => f.method === 'session/set_config_option')
        expect(call?.params).toMatchObject({ configId: 'profile', value: 'deep' })
        expect(profileOption(store.active()!.configOptions)?.currentValue).toBe('deep')
        await store.setProfile('nope')
        expect(setup.engine.count('session/set_config_option')).toBe(1)
    })
})
