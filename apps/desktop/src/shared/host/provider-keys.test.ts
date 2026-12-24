import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
const { providerKeys } = await import('./provider-keys')

beforeEach(() => invoke.mockReset())

describe('providerKeys', () => {
    it('stores through provider_key_store with only the name and the key', async () => {
        invoke.mockResolvedValue(undefined)
        await providerKeys.store('alpha', 'fake-test-key-0000-not-real')
        expect(invoke).toHaveBeenCalledWith('provider_key_store', {
            name: 'alpha',
            key: 'fake-test-key-0000-not-real',
        })
    })

    it('removes by name through provider_key_delete', async () => {
        invoke.mockResolvedValue(undefined)
        await providerKeys.remove('alpha')
        expect(invoke).toHaveBeenCalledWith('provider_key_delete', { name: 'alpha' })
    })

    it('opens a key page by id only; the address is chosen in Rust', async () => {
        await providerKeys.openKeyPage?.('openai')
        expect(invoke).toHaveBeenCalledWith('provider_key_page', { id: 'openai' })
    })
})
