import { LimitError } from './errors'

/** The engine's own line limit. */
export const MAX_LINE_BYTES = 1024 * 1024
/** The longest request the app will write however much the engine takes: its relay's bound. */
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024

/** UTF-8 byte length without TextEncoder, so the core needs no runtime globals beyond ES2022. */
export function utf8Length(text: string): number {
    let bytes = 0
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i)
        if (code < 0x80) bytes += 1
        else if (code < 0x800) bytes += 2
        else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const next = text.charCodeAt(i + 1)
            if (next >= 0xdc00 && next <= 0xdfff) {
                bytes += 4
                i += 1
            } else bytes += 3
        } else bytes += 3
    }
    return bytes
}

/** One JSON-RPC message as one line (no trailing newline), refused when over the limit. */
export function encodeFrame(message: unknown, maxBytes: number = MAX_LINE_BYTES): string {
    const line = JSON.stringify(message)
    const size = utf8Length(line)
    if (size > maxBytes)
        throw new LimitError(`outgoing message is ${size} bytes; limit ${maxBytes}`)
    return line
}

export interface Split {
    lines: string[]
    /** Lines that were discarded for exceeding the cap. */
    oversized: number
}

/**
 * Turns a stream of text chunks into lines. Memory stays at the cap: a line that grows
 * past it is dropped as it arrives and counted, never buffered.
 */
export class LineSplitter {
    private tail = ''
    private discarding = false

    constructor(private readonly maxBytes: number = MAX_LINE_BYTES) {}

    get pendingChars(): number {
        return this.tail.length
    }

    push(chunk: string): Split {
        const out: Split = { lines: [], oversized: 0 }
        let rest = chunk
        for (;;) {
            const at = rest.indexOf('\n')
            if (at < 0) break
            this.accept(this.tail + rest.slice(0, at), out)
            this.tail = ''
            rest = rest.slice(at + 1)
        }
        this.tail += rest
        // A char is at least one byte, so more chars than the cap is certainly over it.
        if (this.tail.length > this.maxBytes) {
            this.tail = ''
            this.discarding = true
        }
        return out
    }

    flush(): Split {
        const out: Split = { lines: [], oversized: 0 }
        if (this.tail.length > 0 || this.discarding) this.accept(this.tail, out)
        this.tail = ''
        return out
    }

    private accept(raw: string, out: Split): void {
        if (this.discarding) {
            this.discarding = false
            out.oversized += 1
            return
        }
        const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
        if (line.length === 0) return
        if (utf8Length(line) > this.maxBytes) out.oversized += 1
        else out.lines.push(line)
    }
}
