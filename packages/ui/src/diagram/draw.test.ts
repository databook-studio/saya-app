import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AT_ONCE, createDrawer, type DrawingWorker } from './draw'
import { render } from './engine/render'
import type { Theme } from './engine/svg'

/** Workers that answer only when told to. */
function workers() {
    const made: (DrawingWorker & { asked?: unknown; gone: boolean; answer(): void })[] = []
    const spawn = () => {
        const worker = {
            onmessage: null as DrawingWorker['onmessage'],
            onerror: null as DrawingWorker['onerror'],
            gone: false,
            asked: undefined as undefined | { source: string; theme: Theme },
            postMessage(message: { source: string; theme: Theme }) {
                worker.asked = message
            },
            terminate() {
                worker.gone = true
            },
            answer() {
                const data = render(worker.asked!.source, worker.asked!.theme)
                worker.onmessage?.call(null as never, { data } as MessageEvent)
            },
        }
        made.push(worker)
        return worker
    }
    return { made, spawn }
}

const source = (n: number) => `graph TD\n a${n} --> b`

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('drawing in workers', () => {
    it('runs a few at once and stops each when it has answered', async () => {
        const { made, spawn } = workers()
        const draw = createDrawer(spawn)
        const all = [0, 1, 2, 3].map(n => draw(source(n), 'light'))
        expect(made).toHaveLength(AT_ONCE)
        for (let i = 0; i < all.length; i++) made[i]!.answer()
        expect((await Promise.all(all)).every(d => d.ok)).toBe(true)
        expect(made.every(w => w.gone)).toBe(true)
    })

    it('stops one that does not answer in time, and goes on with the next', async () => {
        const { made, spawn } = workers()
        const draw = createDrawer(spawn, 1000)
        const hung = [draw(source(0), 'light'), draw(source(1), 'light')]
        const next = draw(source(2), 'light')
        await vi.advanceTimersByTimeAsync(1000)
        for (const drawn of hung) expect(await drawn).toEqual({ ok: false, why: 'time' })
        expect(made[0]!.gone && made[1]!.gone).toBe(true)
        made[2]!.answer()
        expect((await next).ok).toBe(true)
    })

    it('keeps a drawing, one per theme, and skips one no longer wanted', async () => {
        const { made, spawn } = workers()
        const draw = createDrawer(spawn)
        const first = draw(source(0), 'light')
        made[0]!.answer()
        await first
        await draw(source(0), 'light')
        expect(made).toHaveLength(1)
        void draw(source(0), 'dark')
        void draw(source(1), 'light')
        const gone = draw(source(2), 'light', () => false)
        made[1]!.answer()
        expect(await gone).toMatchObject({ ok: false })
        expect(made).toHaveLength(3)
    })

    it('says so where there is no worker to draw in', async () => {
        const draw = createDrawer(() => {
            throw new Error('none')
        })
        expect(await draw(source(0), 'light')).toEqual({ ok: false, why: 'unavailable' })
    })
})
