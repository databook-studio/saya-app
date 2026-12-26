/** The app's own drawing code, built as the app builds it, for the browser tests to drive. */
import { createDrawer, draw } from '../../../src/diagram/draw'
import type { Theme } from '../../../src/diagram/engine/svg'
import { addressOf, pngBytes } from '../../../src/diagram/files'

const hang = createDrawer(
    () => new Worker(new URL('./hang-worker.ts', import.meta.url), { type: 'module' }),
    1_000
)

const tools = {
    /** Draws and then loads the picture as the app shows it: an `<img>`. */
    async show(source: string, theme: Theme = 'light') {
        const drawn = await draw(source, theme)
        if (!drawn.ok) return { why: drawn.why }
        const image = new Image()
        image.src = addressOf(drawn)
        document.body.append(image)
        await image.decode()
        const png = await pngBytes(drawn)
        return {
            kind: drawn.kind,
            natural: image.naturalWidth,
            png: Array.from(png.slice(0, 4)),
            bytes: png.length,
        }
    },
    /** A worker that never answers: how long until it is given up, and did the page go on. */
    async hang() {
        let ticks = 0
        const timer = setInterval(() => ticks++, 50)
        const started = performance.now()
        const drawn = await hang('loop', 'light')
        clearInterval(timer)
        return { drawn, ticks, ms: performance.now() - started }
    },
    /** What a sealed worker can still name, with stand-ins on the page for the app's bridge. */
    probe(leak: string) {
        Object.assign(window, { __TAURI_INTERNALS__: { invoke: () => 'reached' } })
        const worker = new Worker(new URL('./probe-worker.ts', import.meta.url), {
            type: 'module',
        })
        return new Promise(done => {
            worker.onmessage = event => {
                worker.terminate()
                done(event.data)
            }
            worker.postMessage(leak)
        })
    },
}

Object.assign(window, { diagrams: tools })
