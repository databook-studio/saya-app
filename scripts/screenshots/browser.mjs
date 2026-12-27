/** A headless Chrome, driven over its DevTools protocol. */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const chromeBin =
    process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const pause = ms => new Promise(done => setTimeout(done, ms))

/** Starts Chrome; what it takes to close it again is given to `defer`. */
export async function openBrowser(defer) {
    const profile = mkdtempSync(join(tmpdir(), 'saya-shots-'))
    defer(() => rmSync(profile, { recursive: true, force: true, maxRetries: 5 }))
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
    const gone = new Promise(done => chrome.once('exit', done).once('error', done))
    defer(async () => {
        chrome.kill()
        await gone
    })
    const portFile = join(profile, 'DevToolsActivePort')
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await pause(100)
    const debug = readFileSync(portFile, 'utf8').split('\n')[0]
    const targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json()
    const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
    defer(() => socket.close())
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
    const until = async expression => {
        for (let i = 0; i < 150; i++) {
            const value = await run(expression)
            if (value) return value
            await pause(100)
        }
        throw new Error(`never: ${expression}`)
    }
    /** A step is an expression to wait for, or a control to press with the mouse. */
    const step = async what => {
        if (typeof what === 'string') return until(what)
        const at = await until(
            `(() => { const b = ${what.find}; if (!b) return; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`
        )
        for (const type of ['mousePressed', 'mouseReleased'])
            await call('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 })
        // What opened under the pointer must not take the next move as a choice.
        await pause(300)
    }
    return { call, run, step, until }
}
