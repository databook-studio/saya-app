import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { begin, make } from '../../test/store-helpers'
import { effortOption } from './modes'

const select = (id: string, current: string, values: string[]) => ({
    id,
    name: id,
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})
const effort = (current: string) => ({
    ...select('effort', current, ['adaptive', 'low', 'medium', 'high']),
    category: 'thought_level',
})

function engineWithEffort() {
    const setup = fakeSetup()
    let current = 'adaptive'
    const options = () => [select('model', 'a', ['a', 'b']), effort(current)]
    setup.engine.on('session/new', () => ({
        sessionId: `s${setup.engine.count('session/new')}`,
        modes: MODES,
        configOptions: options(),
    }))
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === 'effort') current = p.value as string
        return { configOptions: options() }
    })
    return setup
}

describe('effortOption', () => {
    it('finds the select option named effort, and nothing else', () => {
        const options = [select('model', 'a', ['a']), effort('low')] as never
        expect(effortOption(options)?.currentValue).toBe('low')
        expect(effortOption([select('model', 'a', ['a'])] as never)).toBeUndefined()
        expect(
            effortOption([{ type: 'unknown', id: 'effort', name: 'x', raw: {} }])
        ).toBeUndefined()
    })
})

describe('SayaStore: effort', () => {
    it('sets the effort option with set_config_option and shows the engine answer', async () => {
        const { client, engine } = engineWithEffort()
        const store = make(client)
        await begin(store)
        await store.setEffort('high')
        const call = engine.received.find(
            f =>
                f.method === 'session/set_config_option' &&
                (f.params as { configId: string }).configId === 'effort'
        )
        expect(call?.params).toMatchObject({ configId: 'effort', value: 'high' })
        expect(effortOption(store.active()!.configOptions)?.currentValue).toBe('high')
    })

    it('does not send a value the engine did not offer', async () => {
        const { client, engine } = engineWithEffort()
        const store = make(client)
        await begin(store)
        await store.setEffort('maximum')
        expect(engine.count('session/set_config_option')).toBe(0)
    })

    it('applies the default effort to a new chat, after the model', async () => {
        const { client, engine } = engineWithEffort()
        const store = make(client)
        store.setNewChatDefaults({ model: 'b', effort: 'low' })
        await begin(store)
        const ids = engine.received
            .filter(f => f.method === 'session/set_config_option')
            .map(f => (f.params as { configId: string }).configId)
        expect(ids).toEqual(['model', 'effort'])
        expect(effortOption(store.active()!.configOptions)?.currentValue).toBe('low')
    })

    it('asks for nothing when the chat already has that effort, or the model has none', async () => {
        const { client, engine } = engineWithEffort()
        const store = make(client)
        store.setNewChatDefaults({ effort: 'adaptive' })
        await begin(store)
        expect(engine.count('session/set_config_option')).toBe(0)
        const plain = fakeSetup()
        const second = make(plain.client)
        second.setNewChatDefaults({ effort: 'high' })
        await begin(second)
        expect(plain.engine.count('session/set_config_option')).toBe(0)
    })
})
