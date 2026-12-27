/**
 * What the model set or stopped in this run, for the cards in the transcript. A tool call does
 * not carry the app's id, so a card is matched by what was asked for, newest to newest.
 */
import type { AcpClient, ReminderEntry, ReminderRequest } from '@saya/acp-client'

export interface ReminderRecord {
    sessionId: string
    key: string
    action: 'set' | 'cancel'
    item?: ReminderEntry
}

const KEPT = 500

const keyOf = (parts: unknown[]) => JSON.stringify(parts.map(p => p ?? null))

export function requestKey(r: ReminderRequest): string {
    return keyOf([r.action, r.text, r.inSeconds, r.at, r.repeat, r.id])
}

/** The same key from a tool call's arguments; none for calls that get no card. */
export function rowKey(rawInput: unknown): string | undefined {
    if (typeof rawInput !== 'object' || rawInput === null) return undefined
    const a = rawInput as Record<string, unknown>
    if (a.action !== 'set' && a.action !== 'cancel') return undefined
    return keyOf([a.action, a.text, a.in_seconds, a.at, a.repeat, a.id])
}

export class ReminderLog {
    private records: readonly ReminderRecord[] = []
    private readonly listeners = new Set<() => void>()

    add(record: ReminderRecord): void {
        this.records = [...this.records, record].slice(-KEPT)
        this.listeners.forEach(tell => tell())
    }

    readonly subscribe = (tell: () => void) => {
        this.listeners.add(tell)
        return () => void this.listeners.delete(tell)
    }

    readonly all = () => this.records

    of(sessionId: string): ReminderRecord[] {
        return this.records.filter(r => r.sessionId === sessionId)
    }
}

const logs = new WeakMap<AcpClient, ReminderLog>()

export function setRemindersLog(client: AcpClient, log: ReminderLog): void {
    logs.set(client, log)
}

/** The log of one client's model. */
export function remindersLogFor(client: AcpClient): ReminderLog {
    let log = logs.get(client)
    if (!log) {
        log = new ReminderLog()
        logs.set(client, log)
    }
    return log
}
