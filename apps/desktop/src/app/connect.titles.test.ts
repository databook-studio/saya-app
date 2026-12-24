import { describe, expect, it, vi } from 'vitest'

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
    return (create.mock.calls[0]?.[0] as { generateTitles: boolean }).generateTitles
}

describe('the titles choice at engine start', () => {
    it('follows the saved setting, on by default', async () => {
        expect(await connectedWith(async () => undefined)).toBe(true)
        expect(await connectedWith(async () => ({ shortTitles: false }))).toBe(false)
    })

    it('asks for nothing extra when the settings cannot be read', async () => {
        expect(await connectedWith(async () => Promise.reject(new Error('no')))).toBe(false)
    })
})
