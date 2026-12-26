import { afterEach, describe, expect, it, vi } from 'vitest'
import { ServerWatch } from './server-news'

const STARTING = [{ name: 'a', status: 'starting', tools: 0 }]

describe('ServerWatch', () => {
    afterEach(() => void vi.useRealTimers())

    it('asks no more than its bound for a server that starts for ever, and stops when told', () => {
        vi.useFakeTimers()
        const read = vi.fn(async (id: string) => watch.saw(id, STARTING))
        const watch = new ServerWatch(read)
        watch.saw('s1', STARTING)
        vi.advanceTimersByTime(60 * 60_000)
        expect(read).toHaveBeenCalledTimes(60)
        watch.saw('s2', STARTING)
        watch.begun('s3')
        watch.stop()
        vi.advanceTimersByTime(60_000)
        expect(read).toHaveBeenCalledTimes(60)
    })
})
