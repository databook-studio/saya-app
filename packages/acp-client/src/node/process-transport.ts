import { spawn, type ChildProcess } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { LimitError } from '../protocol/errors'
import { LineSplitter, MAX_LINE_BYTES } from '../protocol/framing'
import { TransportBus } from '../transport/bus'
import type { Transport, Unsubscribe } from '../transport/types'

export interface ProcessTransportOptions {
    command: string
    args?: string[]
    cwd?: string
    /** The child's whole environment. Nothing is inherited from this process. */
    env: Record<string, string>
    /** How long close() waits for the child to exit after closing stdin. Default 2000. */
    killGraceMs?: number
    maxLineBytes?: number
    /** Bytes of stderr kept for diagnostics. Default 64 KiB. */
    stderrTailBytes?: number
}

/**
 * Runs a command (for tests and dev tools: `saya acp`) and speaks newline-delimited lines
 * over its stdio. The desktop app provides its own Tauri sidecar transport instead.
 */
export class ProcessTransport implements Transport {
    private readonly bus = new TransportBus()
    private readonly child: ChildProcess
    private readonly splitter: LineSplitter
    private readonly decoder = new StringDecoder('utf8')
    private readonly stderrCap: number
    private readonly killGraceMs: number
    private stderr = ''
    private closing = false

    constructor(options: ProcessTransportOptions) {
        this.stderrCap = options.stderrTailBytes ?? 64 * 1024
        this.killGraceMs = options.killGraceMs ?? 2000
        this.splitter = new LineSplitter(options.maxLineBytes ?? MAX_LINE_BYTES)
        this.child = spawn(options.command, options.args ?? [], {
            cwd: options.cwd,
            env: options.env,
            stdio: ['pipe', 'pipe', 'pipe'],
            shell: false,
            windowsHide: true,
        })
        this.child.stdout?.on('data', (chunk: Buffer) => this.onStdout(this.decoder.write(chunk)))
        this.child.stderr?.on('data', (chunk: Buffer) => this.onStderr(chunk.toString('utf8')))
        this.child.stdin?.on('error', () => undefined) // surfaced through send() and exit
        this.child.on('error', error => this.bus.emitClose(error))
        this.child.on('close', (code, signal) => this.onExit(code, signal))
    }

    get pid(): number | undefined {
        return this.child.pid
    }

    /** The last bytes the child wrote to stderr. Logs only; never parse it. */
    get stderrTail(): string {
        return this.stderr
    }

    send(line: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const stdin = this.child.stdin
            if (!stdin || stdin.destroyed || !stdin.writable || this.bus.closed) {
                reject(new Error('process stdin is closed'))
                return
            }
            stdin.write(`${line}\n`, error => (error ? reject(error) : resolve()))
        })
    }

    onLine(handler: (line: string) => void): Unsubscribe {
        return this.bus.onLine(handler)
    }

    onClose(handler: (error?: Error) => void): Unsubscribe {
        return this.bus.onClose(handler)
    }

    /** Closes stdin so the child exits on its own, then kills it if it does not. */
    async close(): Promise<void> {
        if (this.bus.closed) return
        this.closing = true
        const exited = new Promise<void>(resolve => this.bus.onClose(() => resolve()))
        this.child.stdin?.end()
        const timer = setTimeout(() => this.child.kill('SIGKILL'), this.killGraceMs)
        await exited
        clearTimeout(timer)
    }

    private onStdout(text: string): void {
        const { lines, oversized } = this.splitter.push(text)
        for (const line of lines) this.bus.emitLine(line)
        if (oversized > 0) this.failOversize()
    }

    private failOversize(): void {
        this.bus.emitClose(new LimitError('the process wrote a line over the size limit'))
        this.child.kill('SIGKILL')
    }

    private onStderr(text: string): void {
        this.stderr = (this.stderr + text).slice(-this.stderrCap)
    }

    private onExit(code: number | null, signal: NodeJS.Signals | null): void {
        const rest = this.splitter.flush()
        for (const line of rest.lines) this.bus.emitLine(line)
        const clean = this.closing || (code === 0 && signal === null)
        this.bus.emitClose(
            clean ? undefined : new Error(`process exited (${signal ?? `code ${String(code)}`})`)
        )
    }
}
