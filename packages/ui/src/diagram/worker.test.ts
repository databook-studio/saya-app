// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

describe('the drawing worker', () => {
    it('seals itself before it takes any source, then answers with the picture', async () => {
        const scope = {
            fetch: () => undefined,
            WebSocket: class {},
            onmessage: null as null | ((event: unknown) => void),
            postMessage: vi.fn(),
        }
        vi.stubGlobal('self', scope)
        await import('./worker')
        expect(scope.fetch).toBeUndefined()
        expect(scope.WebSocket).toBeUndefined()
        scope.onmessage!({ data: { source: 'graph TD\n a --> b', theme: 'light' } })
        expect(scope.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({ ok: true, kind: 'Flowchart' })
        )
        vi.unstubAllGlobals()
    })
})
