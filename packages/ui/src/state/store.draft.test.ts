import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { make } from '../../test/store-helpers'

const select = (id: string, current: string, values: string[]) => ({
    id,
    name: id,
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})

/** An engine whose options follow what was set; `refuse` makes one option answer an error. */
function engine(refuse?: string) {
    const setup = fakeSetup()
    const now = { profile: 'p1', model: 'm1', effort: 'adaptive' }
    const options = () => [
        select('profile', now.profile, ['p1', 'p2']),
        select('model', now.model, ['m1', 'm2']),
        select('effort', now.effort, ['adaptive', 'low', 'high']),
    ]
    setup.engine.on('session/new', () => ({
        sessionId: 's1',
        modes: MODES,
        configOptions: options(),
    }))
    setup.engine.on('session/set_mode', () => ({}))
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === refuse) throw { code: -32602, message: `refused ${refuse}` }
        now[p.configId as keyof typeof now] = p.value as string
        return { configOptions: options() }
    })
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    return setup
}

const order = (e: ReturnType<typeof engine>['engine']) =>
    e.received
        .filter(f =>
            [
                'session/new',
                'session/set_config_option',
                'session/set_mode',
                'session/prompt',
            ].includes(f.method as string)
        )
        .map(f =>
            f.method === 'session/set_config_option'
                ? (f.params as { configId: string }).configId
                : (f.method as string).replace('session/', '')
        )

describe('SayaStore: settings chosen before the first message', () => {
    it('opens no session while the choices are being made', async () => {
        const { client, engine: e } = engine()
        const store = make(client)
        await store.start('/work')
        store.setDraft({ profile: 'p2', model: 'm2' })
        expect(store.getSnapshot().draft).toEqual({ profile: 'p2', model: 'm2' })
        expect(e.count('session/new')).toBe(0)
    })

    it('applies profile, model, effort, then mode, and only then sends the prompt', async () => {
        const { client, engine: e } = engine()
        const store = make(client)
        await store.start('/work')
        store.setDraft({ mode: 'read-only', effort: 'high', model: 'm2', profile: 'p2' })
        await expect(store.send('hello')).resolves.toBe(true)
        expect(order(e)).toEqual(['new', 'profile', 'model', 'effort', 'set_mode', 'prompt'])
        const view = store.active()!
        expect(view.modes?.currentModeId).toBe('read-only')
        expect(view.configOptions.map(o => o.type === 'select' && o.currentValue)).toEqual([
            'p2',
            'm2',
            'high',
        ])
        expect(store.getSnapshot().draft).toEqual({})
    })

    it('shows the refusal and does not send the prompt when one choice fails', async () => {
        const { client, engine: e } = engine('model')
        const store = make(client)
        await store.start('/work')
        store.setDraft({ profile: 'p2', model: 'm2', mode: 'read-only' })
        await expect(store.send('hello')).resolves.toBe(false)
        expect(e.count('session/prompt')).toBe(0)
        expect(store.getSnapshot().notice).toMatch(/refused model/)
        // Nothing after the failed one was applied.
        expect(e.count('session/set_mode')).toBe(0)
    })

    it('says so when the engine does not offer a chosen value', async () => {
        const { client, engine: e } = engine()
        const store = make(client)
        await store.start('/work')
        store.setDraft({ model: 'nope' })
        await expect(store.send('hello')).resolves.toBe(false)
        expect(e.count('session/prompt')).toBe(0)
        expect(store.getSnapshot().notice).toMatch(/model/i)
    })

    it('an untouched composer sends exactly as before', async () => {
        const { client, engine: e } = engine()
        const store = make(client)
        await store.start('/work')
        await store.send('hello')
        expect(order(e)).toEqual(['new', 'prompt'])
    })

    it('a new chat starts with no leftover choices', async () => {
        const { client } = engine()
        const store = make(client)
        await store.start('/work')
        store.setDraft({ model: 'm2' })
        store.newChat()
        expect(store.getSnapshot().draft).toEqual({})
    })

    it('remembers the modes the engine last advertised for the next draft', async () => {
        const { client } = engine()
        const store = make(client)
        await store.start('/work')
        expect(store.getSnapshot().knownModes).toBeUndefined()
        await store.send('hello')
        expect(store.getSnapshot().knownModes?.availableModes.map(m => m.id)).toEqual([
            'ask',
            'accept-edits',
            'read-only',
        ])
    })
})
