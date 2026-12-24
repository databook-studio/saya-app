export type Unsubscribe = () => void

/**
 * A duplex channel of newline-free JSON lines. The desktop app provides a Tauri
 * sidecar implementation; tests and dev tools use the in-memory and Node ones.
 *
 * - `send` is called in order; a returned promise rejects when the line could not be written.
 * - `onLine` delivers each complete incoming line (without its newline). A line that
 *   arrives before the first subscriber is held (bounded) and delivered to it.
 * - `onClose` fires once when the channel ends, with the reason when it was not a clean close.
 */
export interface Transport {
    send(line: string): void | Promise<void>
    onLine(handler: (line: string) => void): Unsubscribe
    onClose(handler: (error?: Error) => void): Unsubscribe
    close(): void | Promise<void>
}
