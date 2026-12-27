import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
    AcpClient,
    type AcpEvent,
    type ClientHandlers,
    type PermissionRequest,
    type ReminderAnswer,
} from '../../src'
import { DRIVERS } from './drivers'
import { concretize } from './placeholders'
import { ScriptedTransport, type Entry } from './scripted-transport'

export const TRANSCRIPTS_DIR = join(import.meta.dirname, '../../../../contracts/transcripts')

export interface Outcome {
    method: string
    /** Position of the recorded client request this call replays. */
    entry: number
    ok: boolean
    value: unknown
}

export interface ReplayResult {
    events: AcpEvent[]
    outcomes: Outcome[]
    transport: ScriptedTransport
}

/** Every transcript under contracts/transcripts, found recursively. Drop a file in to run it. */
export function listTranscripts(dir: string = TRANSCRIPTS_DIR): string[] {
    return readdirSync(dir)
        .flatMap(name => {
            const path = join(dir, name)
            if (statSync(path).isDirectory()) return listTranscripts(path)
            return name.endsWith('.json') ? [path] : []
        })
        .sort()
}

export const transcriptName = (path: string): string => relative(TRANSCRIPTS_DIR, path)

export function loadTranscript(path: string): Entry[] {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(parsed)) throw new Error(`${path} is not an array of frames`)
    return parsed as Entry[]
}

const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0))

/** The host answers the way the transcript's own client frame did. */
function handlersFor(
    script: ScriptedTransport,
    entries: readonly Entry[],
    onPermission?: (request: PermissionRequest) => void
): ClientHandlers {
    const initialize = entries.find(e => e.dir === 'client' && e.frame.method === 'initialize')
    const caps = (
        initialize?.frame.params as {
            clientCapabilities?: {
                _meta?: {
                    saya?: { insertText?: boolean; askUser?: boolean; reminders?: boolean }
                }
            }
        }
    )?.clientCapabilities
    const handlers: ClientHandlers = {
        requestPermission: request => {
            onPermission?.(request)
            const result = script.nextClientResponse()?.result as {
                outcome?: { outcome?: string; optionId?: string }
            }
            const outcome = result?.outcome
            return outcome?.outcome === 'selected' && typeof outcome.optionId === 'string'
                ? { outcome: 'selected', optionId: outcome.optionId }
                : { outcome: 'cancelled' }
        },
    }
    if (caps?._meta?.saya?.insertText === true) {
        handlers.insertText = () => {
            const result = script.nextClientResponse()?.result as { applied?: boolean } | undefined
            return { applied: result?.applied === true }
        }
    }
    if (caps?._meta?.saya?.askUser === true) {
        handlers.askUser = () => {
            const result = script.nextClientResponse()?.result as { answer?: unknown } | undefined
            return typeof result?.answer === 'string'
                ? { answer: result.answer }
                : { cancelled: true }
        }
    }
    if (caps?._meta?.saya?.reminders === true) {
        handlers.reminder = () => script.nextClientResponse()?.result as ReminderAnswer
    }
    return handlers
}

/**
 * Plays a transcript against AcpClient: issues each recorded client request through the typed
 * API once the agent's preceding frames have arrived, answers agent requests the way the
 * recording did, and requires every frame the client writes to equal the recorded one.
 */
export async function replay(
    entries: readonly Entry[],
    timeoutMs = 3000,
    onPermission?: (request: PermissionRequest) => void
): Promise<ReplayResult> {
    const transport = new ScriptedTransport(entries)
    const client = new AcpClient({
        transport,
        handlers: handlersFor(transport, entries, onPermission),
    })
    const events: AcpEvent[] = []
    client.onEvent(event => events.push(event))
    const outcomes: Outcome[] = []
    const calls: Array<Promise<void>> = []

    const drive = async () => {
        transport.start()
        for (const [i, entry] of entries.entries()) {
            if (entry.dir !== 'client' || !('method' in entry.frame)) continue
            await transport.reached(i)
            await settle()
            if (transport.mismatches.length > 0) break
            const method = String(entry.frame.method)
            const driver = DRIVERS[method]
            if (!driver) throw new Error(`no replay driver for ${method}: add one to drivers.ts`)
            const params = (concretize(entry.frame.params) ?? {}) as Record<string, unknown>
            const call = driver(client, params).then(
                value => void outcomes.push({ method, entry: i, ok: true, value }),
                (error: unknown) =>
                    void outcomes.push({ method, entry: i, ok: false, value: error })
            )
            calls.push(call)
            if (!('id' in entry.frame)) await call
        }
        await Promise.all(calls)
        await settle()
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () =>
                reject(
                    new Error(`replay stalled at frame ${transport.index} of ${entries.length}`)
                ),
            timeoutMs
        )
    })
    try {
        await Promise.race([drive(), timeout])
    } finally {
        clearTimeout(timer)
        await client.close()
    }
    return { events, outcomes, transport }
}
