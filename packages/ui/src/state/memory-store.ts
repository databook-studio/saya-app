import type { WorktreeMap } from './worktrees'
import { PersistedStore, type Persistence } from './persisted'

export const MAX_RECENT = 10

/** What the shell remembers between launches: recent folders and the chat last in view. */
export interface ShellMemory {
    recent: string[]
    lastSessionId: string | undefined
    /** Chats that earlier versions only hid, which the person chose to keep that way. */
    cleanupKept?: string[]
}

const folders = (raw: unknown): string[] => {
    const list = Array.isArray(raw) ? raw : []
    const clean = list.filter(
        (f): f is string => typeof f === 'string' && f !== '' && f.length < 4096
    )
    return [...new Set(clean)].slice(0, MAX_RECENT)
}

const MAX_KEPT = 5000

const kept = (raw: unknown): { cleanupKept?: string[] } => {
    const list = (Array.isArray(raw) ? raw : []).filter(
        (id): id is string => typeof id === 'string' && id !== '' && id.length < 256
    )
    return list.length ? { cleanupKept: [...new Set(list)].slice(-MAX_KEPT) } : {}
}

export class ShellMemoryStore extends PersistedStore<ShellMemory> {
    constructor(host: Persistence<ShellMemory> | undefined) {
        super({ recent: [], lastSessionId: undefined }, host)
    }

    /** The copies of projects chats work in: the project is remembered in their place. */
    private copies: WorktreeMap = new Map()

    setCopies(copies: WorktreeMap): void {
        this.copies = copies
        const { recent } = this.snapshot
        if (recent.some(folder => copies.has(folder)))
            this.change({ ...this.snapshot, recent: this.projects(recent) })
    }

    private projects(list: readonly string[]): string[] {
        return folders(list.map(folder => this.copies.get(folder)?.repo ?? folder))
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
            ...kept(value['cleanupKept']),
        }
    }

    protected combine(loaded: ShellMemory, current: ShellMemory): ShellMemory {
        return {
            recent: this.projects([...current.recent, ...loaded.recent]),
            lastSessionId: current.lastSessionId ?? loaded.lastSessionId,
            ...kept([...(loaded.cleanupKept ?? []), ...(current.cleanupKept ?? [])]),
        }
    }

    /** A folder the user started or opened a chat in: moves to the front. */
    visit(visited: string): void {
        const folder = this.copies.get(visited)?.repo ?? visited
        if (!folder || this.snapshot.recent[0] === folder) return
        this.change({ ...this.snapshot, recent: folders([folder, ...this.snapshot.recent]) })
    }

    keepHidden(ids: readonly string[]): void {
        const before = this.snapshot.cleanupKept ?? []
        if (ids.every(id => before.includes(id))) return
        this.change({ ...this.snapshot, ...kept([...before, ...ids]) })
    }

    setLast(sessionId: string | undefined): void {
        if (sessionId === this.snapshot.lastSessionId) return
        this.change({ ...this.snapshot, lastSessionId: sessionId })
    }
}
