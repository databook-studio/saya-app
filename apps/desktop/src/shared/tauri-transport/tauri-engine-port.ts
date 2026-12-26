import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import {
    EngineCommandError,
    type EngineDiagnostics,
    type EngineEvent,
    type EnginePort,
    type Unlisten,
} from './engine-port'

/** The shell sends some errors as their kind alone. */
const WORDS: Record<string, string> = {
    already_running: 'The engine is already running.',
    not_running: 'The engine is not running.',
}

const wordsFor = (kind: string) => WORDS[kind] ?? `Something went wrong (${kind}).`

function toCommandError(error: unknown): Error {
    if (typeof error === 'object' && error !== null && 'kind' in error) {
        const { kind, message } = error as { kind: unknown; message?: unknown }
        return new EngineCommandError(
            String(kind),
            typeof message === 'string' ? message : wordsFor(String(kind))
        )
    }
    return error instanceof Error ? error : new Error(String(error))
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    try {
        return await invoke<T>(command, args)
    } catch (error) {
        throw toCommandError(error)
    }
}

interface LinePayload {
    generation: number
    line: string
}
interface ExitPayload {
    generation: number
    code: number | null
    signal: number | null
    reason: string | null
}

/** The real port: Tauri commands `engine_*` and the `engine://…` events. */
export function createTauriEnginePort(): EnginePort {
    return {
        start: () => call<number>('engine_start'),
        send: line => call<void>('engine_send', { line }),
        stop: () => call<void>('engine_stop'),
        diagnostics: () => call<EngineDiagnostics>('engine_diagnostics'),
        async listen(handler): Promise<Unlisten> {
            const offs: UnlistenFn[] = await Promise.all([
                listen<LinePayload>('engine://line', e => handler({ type: 'line', ...e.payload })),
                listen<LinePayload>('engine://stderr', e =>
                    handler({ type: 'stderr', ...e.payload })
                ),
                listen<ExitPayload>('engine://exit', e =>
                    handler({ type: 'exit', ...e.payload } satisfies EngineEvent)
                ),
            ])
            return () => offs.forEach(off => off())
        },
    }
}
