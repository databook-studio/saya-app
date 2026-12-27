import { afterEach, describe, expect, it, vi } from 'vitest'
import { printReady } from './print-ready'

afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
})

describe('before printing', () => {
    it('waits for a diagram that is still being drawn', async () => {
        vi.useFakeTimers()
        document.body.innerHTML = '<div class="saya-print"><div data-drawing></div></div>'
        let ready = false
        const done = printReady().then(() => (ready = true))
        await vi.advanceTimersByTimeAsync(500)
        expect(ready).toBe(false)
        document.querySelector('[data-drawing]')!.removeAttribute('data-drawing')
        await vi.advanceTimersByTimeAsync(100)
        await done
        expect(ready).toBe(true)
    })
})
