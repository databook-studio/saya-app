// Takes the pictures on the website and in the README, from the app's own components with a
// scripted engine (content.ts), at twice the size, as WebP without metadata:
//
//     node scripts/screenshots/shoot.mjs [scene ...]   (--help lists the scenes)
//
// It needs Chrome; CHROME_BIN names another.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { parseArgs } from './args.mjs'
import { openBrowser, pause } from './browser.mjs'
import { withCleanup } from './cleanup.mjs'
import { SCENES } from './scenes.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = join(root, 'site/images')
const LIMIT = 250 * 1024

const asked = parseArgs(
    process.argv.slice(2),
    SCENES.map(s => s.name)
)
if (asked.message) {
    console[asked.failed ? 'error' : 'log'](asked.message)
    process.exit(asked.failed ? 1 : 0)
}

/** The picture alone: Chrome adds a colour profile (sRGB, what a browser assumes anyway). */
function bare(webp) {
    for (let at = 12; at + 8 <= webp.length;) {
        const size = webp.readUInt32LE(at + 4)
        const end = at + 8 + size + (size % 2)
        if (webp.toString('latin1', at, at + 4) === 'VP8 ') {
            const head = Buffer.from(webp.subarray(0, 12))
            head.writeUInt32LE(end - at + 4, 4)
            return Buffer.concat([head, webp.subarray(at, end)])
        }
        at = end
    }
    throw new Error('not a lossy WebP')
}

async function take({ call, run, step, until }, address, scene, theme) {
    const { name, ready, steps = [], width = 1280, height = 800 } = scene
    await call('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: false,
    })
    await call('Emulation.setEmulatedMedia', {
        features: [
            { name: 'prefers-color-scheme', value: theme },
            { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
    })
    await call('Page.navigate', { url: `${address}?scene=${name}` })
    await pause(500)
    for (const one of steps) await step(one)
    await until(ready)
    // The pointer out of the way: a row it rests on would look chosen.
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    // Fold what a reader would fold, with the app's own toggles.
    await run(`[...document.querySelectorAll('main button[aria-expanded="true"]')]
        .filter(b => b.textContent.trim() === 'summary.md').forEach(b => b.click())`)
    await run(`document.querySelectorAll('details[open]').forEach(d => (d.open = false))`)
    await pause(1200)
    let quality = 92
    let data
    do {
        const shot = await call('Page.captureScreenshot', { format: 'webp', quality })
        data = bare(Buffer.from(shot.result.data, 'base64'))
        quality -= 6
    } while (data.length >= LIMIT && quality > 40)
    writeFileSync(join(out, `${name}-${theme}.webp`), data)
    console.log(
        `${name}-${theme}.webp ${Math.round(data.length / 1024)} KB, quality ${quality + 6}`
    )
}

await withCleanup(async defer => {
    const server = await createServer({
        root,
        configFile: false,
        plugins: [react()],
        logLevel: 'error',
        server: { port: 0, host: '127.0.0.1' },
    })
    defer(() => server.close())
    await server.listen()
    const address = `http://127.0.0.1:${server.httpServer.address().port}/scripts/screenshots/`
    const browser = await openBrowser(defer)
    mkdirSync(out, { recursive: true })
    for (const name of asked.take) {
        const scene = SCENES.find(s => s.name === name)
        for (const theme of ['light', 'dark']) await take(browser, address, scene, theme)
    }
})
