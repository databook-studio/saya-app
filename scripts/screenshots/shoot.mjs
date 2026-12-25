// Takes the pictures on the website and in the README, from the app's own components with a
// scripted engine (content.ts), at twice the size, as WebP without metadata:
//
//     node scripts/screenshots/shoot.mjs [scene ...]   (--help lists the scenes)
//
// It needs Chrome; CHROME_BIN names another.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { parseArgs } from './args.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = join(root, 'site/images')
const chromeBin =
    process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const LIMIT = 250 * 1024
const pause = ms => new Promise(done => setTimeout(done, ms))

// What each scene shows once it is ready, what a reader then does with the app's own
// controls, and the size of the window.
const click = (where, words) =>
    `[...document.querySelectorAll('${where}')].some(b => b.textContent.includes('${words}') && (b.click(), true))`
const shows = words => `document.body.innerText.includes('${words}')`
const SCENES = [
    { name: 'chat', height: 880, ready: shows('Add a date if it matters') },
    { name: 'ask', width: 900, height: 700, ready: shows('Allow once') },
    {
        name: 'changes',
        height: 880,
        // The file's diff opens when its row is chosen.
        steps: [click('.saya-panel button', 'summary.md')],
        // A line of the file, in the panel: Git's own header lines are not shown.
        ready: `document.querySelector('.saya-panel')?.innerText.includes('Book the boiler service')`,
    },
    {
        name: 'test',
        height: 860,
        // The edit and both test runs are opened, to show the change and what the runs printed.
        steps: [
            click('main button.saya-tool-head', 'Edit src/card-date.js'),
            `[...document.querySelectorAll('main button.saya-tool-head')].filter(b => b.textContent.includes('npm test')).map(b => b.click()).length === 2`,
        ],
        ready: `${shows('12 passed')} && ${shows('getUTCDate')}`,
    },
    { name: 'plan', width: 900, height: 700, ready: shows('Keep planning') },
    {
        name: 'team',
        height: 1160,
        steps: [click('button', 'Team (2)'), click('button', 'Review changes')],
        ready: shows('adds up eggs'),
    },
    {
        name: 'pr',
        // The message from the chat, typed into the commit box.
        steps: [
            `(() => { const box = document.querySelector('textarea[aria-label="Commit message"]'); if (!box) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'fix: read recipe card dates in UTC'); box.dispatchEvent(new Event('input', { bubbles: true })); return true })()`,
        ],
        ready: shows('Create PR'),
    },
]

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

const server = await createServer({
    root,
    configFile: false,
    plugins: [react()],
    logLevel: 'error',
    server: { port: 0, host: '127.0.0.1' },
})
await server.listen()
const address = `http://127.0.0.1:${server.httpServer.address().port}/scripts/screenshots/`

const profile = mkdtempSync(join(tmpdir(), 'saya-shots-'))
const chrome = spawn(
    chromeBin,
    [
        '--headless=new',
        '--remote-debugging-port=0',
        '--no-first-run',
        '--hide-scrollbars',
        '--use-mock-keychain',
        '--password-store=basic',
        `--user-data-dir=${profile}`,
        'about:blank',
    ],
    { stdio: 'ignore' }
)
const portFile = join(profile, 'DevToolsActivePort')
for (let i = 0; i < 100 && !existsSync(portFile); i++) await pause(100)
const debug = readFileSync(portFile, 'utf8').split('\n')[0]
const targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json()
const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(done => socket.addEventListener('open', done))
let next = 0
const waiting = new Map()
socket.addEventListener('message', event => {
    const answer = JSON.parse(String(event.data))
    waiting.get(answer.id)?.(answer)
})
const call = (method, params = {}) =>
    new Promise(done => {
        waiting.set(++next, done)
        socket.send(JSON.stringify({ id: next, method, params }))
    })
const run = async expression =>
    (await call('Runtime.evaluate', { expression, returnByValue: true })).result.result.value

async function until(expression) {
    for (let i = 0; i < 300; i++) {
        const value = await run(expression)
        if (value) return value
        await pause(100)
    }
    throw new Error(`never: ${expression}`)
}

mkdirSync(out, { recursive: true })
for (const name of asked.take) {
    const { ready, steps = [], width = 1280, height = 800 } = SCENES.find(s => s.name === name)
    for (const theme of ['light', 'dark']) {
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
        for (const step of steps) await until(step)
        await until(ready)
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
}

socket.close()
const gone = new Promise(done => chrome.once('exit', done))
chrome.kill()
await gone
await server.close()
rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
