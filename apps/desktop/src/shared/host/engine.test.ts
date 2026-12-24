import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
const { engineFacts } = await import('./engine')

beforeEach(() => invoke.mockReset())

describe('engineFacts', () => {
    it('reads the binary path through engine_info, with no arguments', async () => {
        invoke.mockResolvedValueOnce({ path: '/x/saya', args: ['acp'] })
        await expect(engineFacts.info()).resolves.toEqual({ path: '/x/saya', args: ['acp'] })
        expect(invoke).toHaveBeenCalledWith('engine_info')
    })

    it('maps the shell diagnostics to the page shape, passing the redacted lines through', async () => {
        invoke.mockResolvedValueOnce({
            running: false,
            generation: 2,
            stderr: ['API_KEY=[redacted]'],
            last_exit: { code: 1, signal: null, reason: null },
        })
        await expect(engineFacts.diagnostics()).resolves.toEqual({
            running: false,
            generation: 2,
            stderr: ['API_KEY=[redacted]'],
            lastExit: { code: 1, signal: null, reason: null },
        })
        expect(invoke).toHaveBeenCalledWith('engine_diagnostics')
    })
})
