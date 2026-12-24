import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/** `CHROME_BIN`, or the usual place on a Mac: a real browser to decode and encode images with. */
export const chromeBin = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(path => path && existsSync(path))

export interface Page {
    /** Runs an expression in the page and returns its JSON value. */
    run<T>(expression: string): Promise<T>
    close(): Promise<void>
}

interface Answer {
    id?: number
    result: {
        result: { value: unknown }
        exceptionDetails?: { exception?: { description?: string } }
    }
}

const pause = (ms: number) => new Promise(done => setTimeout(done, ms))

/** A headless page served from this package, so it can import the sources as they are. */
export async function openPage(): Promise<Page> {
    const server = await createServer({
        root: fileURLToPath(new URL('../..', import.meta.url)),
        configFile: false,
        logLevel: 'silent',
        server: { port: 0, host: '127.0.0.1' },
    })
    await server.listen()
    const { port } = server.httpServer!.address() as { port: number }
    const profile = mkdtempSync(join(tmpdir(), 'saya-app-chrome-'))
    // Never the system keychain: with a throwaway home, Chrome would stop to ask for one.
    const keys = ['--use-mock-keychain', '--password-store=basic']
    const flags = ['--headless=new', '--remote-debugging-port=0', '--no-first-run', ...keys]
    const chrome = spawn(chromeBin!, [...flags, `--user-data-dir=${profile}`, 'about:blank'], {
        stdio: 'ignore',
    })
    const portFile = join(profile, 'DevToolsActivePort')
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await pause(100)
    const debug = readFileSync(portFile, 'utf8').split('\n')[0]
    const list = (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()) as {
        type: string
        webSocketDebuggerUrl: string
    }[]
    const socket = new WebSocket(list.find(t => t.type === 'page')!.webSocketDebuggerUrl)
    await new Promise(done => socket.addEventListener('open', done))
    let next = 0
    const waiting = new Map<number, (answer: Answer) => void>()
    socket.addEventListener('message', event => {
        const answer = JSON.parse(String(event.data)) as Answer
        waiting.get(answer.id ?? 0)?.(answer)
    })
    const call = (method: string, params: object) =>
        new Promise<Answer>(done => {
            waiting.set(++next, done)
            socket.send(JSON.stringify({ id: next, method, params }))
        })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/test/live/blank.html` })
    await pause(1000)
    return {
        async run<T>(expression: string) {
            const { result } = await call('Runtime.evaluate', {
                expression,
                awaitPromise: true,
                returnByValue: true,
            })
            if (result.exceptionDetails)
                throw new Error(result.exceptionDetails.exception?.description ?? 'page error')
            return result.result.value as T
        },
        async close() {
            socket.close()
            const gone = new Promise(done => chrome.once('exit', done))
            chrome.kill()
            await gone
            await server.close()
            rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
        },
    }
}
