import type { DocumentRead } from '@saya/acp-client'
import { boundRead, cleanDocuments, type KeptDocuments } from './kept-documents'
import { PersistedStore, type Persistence } from './persisted'

/** What the app itself remembers about a chat: the engine has no rename, pin or archive. */
export interface ChatMeta {
    title?: string
    pinned?: boolean
    archived?: boolean
    /** Deleted here: it stays among the archived, but no longer holds its folder's files. */
    deleted?: boolean
    /** The documents sent with a message, by name; the files and their text are never kept. */
    documents?: KeptDocuments[]
}

export type ChatMetaMap = Record<string, ChatMeta>

export const MAX_TITLE = 120
export const MAX_META = 2000

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

function cleanEntry(raw: unknown): ChatMeta | undefined {
    if (!isRecord(raw)) return undefined
    const meta: ChatMeta = {}
    if (typeof raw['title'] === 'string' && raw['title'].trim())
        meta.title = raw['title'].trim().slice(0, MAX_TITLE)
    if (raw['pinned'] === true) meta.pinned = true
    if (raw['archived'] === true) meta.archived = true
    if (raw['deleted'] === true) meta.deleted = true
    const documents = cleanDocuments(raw['documents'])
    if (documents) meta.documents = documents
    return Object.keys(meta).length > 0 ? meta : undefined
}

/** The per-chat local metadata, keyed by session id. */
export class ChatMetaStore extends PersistedStore<ChatMetaMap> {
    constructor(host: Persistence<ChatMetaMap> | undefined) {
        super({}, host)
    }

    protected clean(raw: unknown): ChatMetaMap {
        const out: ChatMetaMap = {}
        if (!isRecord(raw)) return out
        for (const [id, value] of Object.entries(raw)) {
            if (Object.keys(out).length >= MAX_META) break
            const meta = id.length <= 200 ? cleanEntry(value) : undefined
            if (meta) out[id] = meta
        }
        return out
    }

    protected combine(loaded: ChatMetaMap, current: ChatMetaMap): ChatMetaMap {
        return { ...loaded, ...current }
    }

    rename(id: string, title: string): void {
        this.edit(id, { title: title.trim().slice(0, MAX_TITLE) || undefined })
    }

    setPinned(id: string, pinned: boolean): void {
        this.edit(id, { pinned: pinned || undefined })
    }

    setArchived(id: string, archived: boolean): void {
        // Bringing a chat back undoes a delete as well.
        this.edit(id, { archived: archived || undefined, ...(!archived && { deleted: undefined }) })
    }

    setDeleted(id: string): void {
        this.edit(id, { archived: true, deleted: true })
    }

    /** What went with one message; an empty list forgets it (a rewound id is used again). */
    setDocuments(
        id: string,
        message: string,
        names: readonly string[],
        read: readonly DocumentRead[] = []
    ): void {
        const kept = this.snapshot[id]?.documents ?? []
        const before = kept.find(entry => entry.message === message)
        if (!before && names.length === 0) return
        const now = names.length
            ? cleanDocuments([{ message, names, ...(read.length && { read }) }])
            : undefined
        if (now && JSON.stringify(now[0]) === JSON.stringify(before)) return
        const others = kept.filter(entry => entry.message !== message)
        this.edit(id, { documents: [...others, ...(now ?? [])] })
    }

    /** Everything kept about a chat that no longer exists. */
    forget(id: string): void {
        if (!(id in this.snapshot)) return
        const { [id]: _gone, ...rest } = this.snapshot
        this.change(rest)
    }

    private edit(id: string, patch: Partial<ChatMeta>): void {
        const next = cleanEntry({ ...this.snapshot[id], ...patch })
        const { [id]: _old, ...rest } = this.snapshot
        if (next) {
            if (!(id in this.snapshot) && Object.keys(rest).length >= MAX_META) return
            this.change(boundRead({ ...rest, [id]: next }))
        } else if (id in this.snapshot) this.change(rest)
    }
}
