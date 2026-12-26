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

const list = vi.fn(async () => ({ modelMay: true }))
vi.mock('@/shared/reminders/reminders', () => ({ reminderHost: { list: () => list() } }))

const { createEngine } = await import('./connect')

const connected = async () => {
    create.mockClear()
    await createEngine({} as never, async () => undefined).connect()
    return (create.mock.calls[0]?.[0] as Options).reminders
}

describe('the model’s reminders at engine start', () => {
    it('are offered only while the shell says the model may', async () => {
        list.mockResolvedValueOnce({ modelMay: true })
        expect(await connected()).toBeDefined()
        list.mockResolvedValueOnce({ modelMay: false })
        expect(await connected()).toBeUndefined()
        list.mockRejectedValueOnce(new Error('no'))
        expect(await connected()).toBeUndefined()
    })

    it('ask the shell again at each request', async () => {
        const offered = await connected()
        expect(await offered!.enabled()).toBe(true)
        list.mockResolvedValueOnce({ modelMay: false })
        expect(await offered!.enabled()).toBe(false)
    })
})
