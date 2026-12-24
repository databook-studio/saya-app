/** What the shell tells the webview about the engine. Mirrors the Rust event payloads. */
export type EngineEvent =
    | { type: 'line'; generation: number; line: string }
    | { type: 'stderr'; generation: number; line: string }
    | {
          type: 'exit'
          generation: number
          code: number | null
          signal: number | null
          reason: string | null
      }

export interface EngineDiagnostics {
    running: boolean
    generation: number
    /** Redacted, bounded. Shown as diagnostics text only. */
    stderr: string[]
    last_exit: { code: number | null; signal: number | null; reason: string | null } | null
}

export type Unlisten = () => void

/** The seam between the transport and Tauri: five calls and one event feed. */
export interface EnginePort {
    start(): Promise<number>
    send(line: string): Promise<void>
    stop(): Promise<void>
    diagnostics(): Promise<EngineDiagnostics>
    listen(handler: (event: EngineEvent) => void): Promise<Unlisten>
}

/** A command the shell refused or failed, as the Rust `AppError` serialises. */
export class EngineCommandError extends Error {
    readonly kind: string
    constructor(kind: string, message: string) {
        super(message)
        this.name = 'EngineCommandError'
        this.kind = kind
    }
}
