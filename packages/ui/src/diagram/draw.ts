/** Draws in workers: a few at once, each with a time limit after which it is stopped, so a
    drawing that hangs never holds up the app. */
import type { Rendered } from './engine/render'
import type { Theme } from './engine/svg'

export type Drawn = Rendered | { ok: false; why: 'time' | 'unavailable' }

export type DrawingWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

export const AT_ONCE = 2
export const TIME_LIMIT = 4_000
const WAITING = 40
const KEPT = 24

export function createDrawer(spawn: () => DrawingWorker, timeLimit = TIME_LIMIT) {
    const kept = new Map<string, Drawn>()
    const queue: (() => void)[] = []
    let busy = 0

    const next = () => {
        while (busy < AT_ONCE && queue.length) queue.shift()!()
    }

    const run = (source: string, theme: Theme, done: (drawn: Drawn) => void) => {
        let worker: DrawingWorker
        try {
            worker = spawn()
        } catch {
            return done({ ok: false, why: 'unavailable' })
        }
        busy++
        const end = (drawn: Drawn) => {
            clearTimeout(timer)
            worker.onmessage = worker.onerror = null
            worker.terminate()
            busy--
            done(drawn)
            next()
        }
        const timer = setTimeout(() => end({ ok: false, why: 'time' }), timeLimit)
        worker.onmessage = event => end(event.data as Rendered)
        worker.onerror = () => end({ ok: false, why: 'unavailable' })
        worker.postMessage({ source, theme })
    }

    return function draw(source: string, theme: Theme, wanted = () => true): Promise<Drawn> {
        const key = `${theme}\n${source}`
        const known = kept.get(key)
        if (known) return Promise.resolve(known)
        if (queue.length >= WAITING) return Promise.resolve({ ok: false, why: 'unavailable' })
        return new Promise(resolve => {
            queue.push(() => {
                // Its row has gone while it waited.
                if (!wanted()) return resolve({ ok: false, why: 'unavailable' })
                run(source, theme, drawn => {
                    if (drawn.ok) kept.set(key, drawn)
                    if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
                    resolve(drawn)
                })
            })
            next()
        })
    }
}

export const draw = createDrawer(
    () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
)
