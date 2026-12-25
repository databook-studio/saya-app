import { PersistedStore, type Persistence } from './persisted'

export const MAX_RECENT = 10

/** What the shell remembers between launches: recent folders and the chat last in view. */
export interface ShellMemory {
    recent: string[]
    lastSessionId: string | undefined
    /** The one offer to clean up chats that earlier versions only hid was answered. */
    cleanupAsked?: true
}

const folders = (raw: unknown): string[] => {
    const list = Array.isArray(raw) ? raw : []
    const clean = list.filter(
        (f): f is string => typeof f === 'string' && f !== '' && f.length < 4096
    )
    return [...new Set(clean)].slice(0, MAX_RECENT)
}

export class ShellMemoryStore extends PersistedStore<ShellMemory> {
    constructor(host: Persistence<ShellMemory> | undefined) {
        super({ recent: [], lastSessionId: undefined }, host)
    }

    protected clean(raw: unknown): ShellMemory {
        const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
            string,
            unknown
        >
        const last = value['lastSessionId']
        return {
            recent: folders(value['recent']),
            lastSessionId: typeof last === 'string' && last ? last : undefined,
            ...(value['cleanupAsked'] === true ? { cleanupAsked: true as const } : {}),
        }
    }

    protected combine(loaded: ShellMemory, current: ShellMemory): ShellMemory {
        return {
            recent: folders([...current.recent, ...loaded.recent]),
            lastSessionId: current.lastSessionId ?? loaded.lastSessionId,
            ...(current.cleanupAsked || loaded.cleanupAsked ? { cleanupAsked: true as const } : {}),
        }
    }

    /** A folder the user started or opened a chat in: moves to the front. */
    visit(folder: string): void {
        if (!folder || this.snapshot.recent[0] === folder) return
        this.change({ ...this.snapshot, recent: folders([folder, ...this.snapshot.recent]) })
    }

    setCleanupAsked(): void {
        if (!this.snapshot.cleanupAsked) this.change({ ...this.snapshot, cleanupAsked: true })
    }

    setLast(sessionId: string | undefined): void {
        if (sessionId === this.snapshot.lastSessionId) return
        this.change({ ...this.snapshot, lastSessionId: sessionId })
    }
}
