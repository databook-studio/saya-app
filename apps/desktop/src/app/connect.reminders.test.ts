import { describe, expect, it, vi } from 'vitest'

type Options = { reminders?: { enabled: () => Promise<boolean> } }
const create = vi.fn((_options: unknown) => ({
    initialize: async () => ({ protocolVersion: 1 }),
}))
vi.mock('@saya/ui', async original => ({
    ...(await original<object>()),
    createChatClient: (options: unknown) => create(options),
}))
vi.mock('@/shared/tauri-transport', () => ({
    TauriTransport: { start: async () => ({ close: async () => undefined }) },
    describeExit: () => '',
}))

const { createEngine } = await import('./connect')

const connectedWith = async (load: () => Promise<unknown>) => {
    create.mockClear()
    await createEngine({} as never, load).connect()
    return (create.mock.calls[0]?.[0] as Options).reminders
}

describe('the model’s reminders at engine start', () => {
    it('are offered unless the setting is off', async () => {
        expect(await connectedWith(async () => undefined)).toBeDefined()
        expect(await connectedWith(async () => ({ modelReminders: false }))).toBeUndefined()
        expect(await connectedWith(async () => Promise.reject(new Error('no')))).toBeUndefined()
    })

    it('read the setting again at each request', async () => {
        let on = true
        const offered = await connectedWith(async () => ({ modelReminders: on }))
        expect(await offered!.enabled()).toBe(true)
        on = false
        expect(await offered!.enabled()).toBe(false)
    })
})
