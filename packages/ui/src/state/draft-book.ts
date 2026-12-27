import type { Attachment } from '../composer/attachments'
import type { TextAttachment } from '../composer/file-attach'
import type { QueuedMessage } from '../composer/queue'
import { Observable } from './observable'
import type { Persistence } from './persisted'

/** Everything a chat's message box holds until the engine has it. */
export interface Draft {
    text: string
    mentions: string[]
    pastes: string[]
    attachments: Attachment[]
    /** Text files to send as context. In memory only: file text is never written to disk. */
    files: TextAttachment[]
    /** Messages written while a turn ran. */
    queue: QueuedMessage[]
    /** Why the last file or paste was refused. */
    refusal: string | undefined
    /** Images still being made to fit; the message waits for them. */
    preparing: number
}

export const EMPTY_DRAFT: Draft = {
    text: '',
    mentions: [],
    pastes: [],
    attachments: [],
    files: [],
    queue: [],
    refusal: undefined,
    preparing: 0,
}

/** The key of the chat that has no session yet. */
export const NEW_CHAT = ''

/** What is saved between launches: the typed text only, by chat. */
export type SavedDrafts = Record<string, string>

export const MAX_SAVED_DRAFTS = 50
/** Room left under the shell's 512 KiB file bound, counted as the JSON that is written. */
export const MAX_SAVED_BYTES = 256 * 1024
export const SAVE_DELAY_MS = 400

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

/** Keeps well-formed entries within the bounds, newest keys first. */
function bounded(entries: readonly [string, string][]): SavedDrafts {
    const out: SavedDrafts = {}
    let used = 2
    let count = 0
    for (const [key, text] of entries) {
        if (count >= MAX_SAVED_DRAFTS || !text || key.length > 200) continue
        const size = bytes(key) + bytes(text) + 2
        if (used + size > MAX_SAVED_BYTES) continue
        out[key] = text
        used += size
        count += 1
    }
    return out
}

/**
 * The message boxes of every chat, held outside the views and outside the store, so they
 * survive chat switches, worker records, closed chats and an engine restart. Only the text is
 * saved between launches, and it is never logged.
 */
export class DraftBook extends Observable<Readonly<Record<string, Draft>>> {
    /** Chats the engine has no record of yet: their text must not be lost with them. */
    private readonly unrecorded = new Set<string>()
    private host: Persistence<SavedDrafts> | undefined
    private saved = '{}'
    private timer: ReturnType<typeof setTimeout> | undefined
    private writing: Promise<void> = Promise.resolve()

    constructor() {
        super({})
    }

    get(key: string): Draft {
        return this.snapshot[key] ?? EMPTY_DRAFT
    }

    update(key: string, change: (draft: Draft) => Draft): void {
        const before = this.get(key)
        const next = change(before)
        if (next === before) return
        this.set({ ...this.snapshot, [key]: next })
        if (next.text !== before.text) this.schedule()
    }

    drop(key: string): void {
        if (!(key in this.snapshot)) return
        const { [key]: _gone, ...rest } = this.snapshot
        this.set(rest)
        this.schedule()
    }

    /** The new chat's box becomes this chat's box, when its session is made. */
    move(from: string, to: string): void {
        const draft = this.snapshot[from]
        if (!draft) return
        const { [from]: _gone, ...rest } = this.snapshot
        this.set({ ...rest, [to]: draft })
        this.schedule()
    }

    markUnrecorded(key: string): void {
        this.unrecorded.add(key)
    }

    /**
     * After an engine start: a chat it never recorded is gone, so what was in its box goes to
     * the new chat's box.
     */
    reconcile(recorded: ReadonlySet<string>): void {
        for (const key of this.unrecorded) {
            if (recorded.has(key)) continue
            const lost = this.get(key)
            if (
                !this.get(NEW_CHAT).text &&
                (lost.text || lost.attachments.length || lost.files.length)
            )
                this.move(key, NEW_CHAT)
        }
        this.unrecorded.clear()
    }

    recorded(ids: ReadonlySet<string>): void {
        for (const id of ids) this.unrecorded.delete(id)
    }

    /** Reads the saved text once; what was typed meanwhile wins. */
    async attach(host: Persistence<SavedDrafts>): Promise<void> {
        if (this.host) return
        this.host = host
        let raw: unknown
        try {
            raw = await host.load()
        } catch {
            console.warn('saya ui: could not read the saved drafts')
        }
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return
        const loaded = bounded(
            Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string')
        )
        const next = { ...this.snapshot }
        for (const [key, text] of Object.entries(loaded))
            if (!next[key]?.text) next[key] = { ...(next[key] ?? EMPTY_DRAFT), text }
        this.set(next)
        this.saved = JSON.stringify(loaded)
    }

    private schedule(): void {
        if (!this.host || this.timer !== undefined) return
        this.timer = setTimeout(() => void this.write(), SAVE_DELAY_MS)
    }

    /** Writes what waits for the delay, now: before the app goes away. */
    flush(): Promise<void> {
        if (this.timer === undefined) return this.writing
        clearTimeout(this.timer)
        return this.write()
    }

    private write(): Promise<void> {
        this.timer = undefined
        const text = bounded(
            Object.entries(this.snapshot).map(([key, d]): [string, string] => [key, d.text])
        )
        const json = JSON.stringify(text)
        if (json !== this.saved) {
            this.saved = json
            this.writing = this.writing.then(() =>
                this.host?.save(text).catch(() => console.warn('saya ui: could not save drafts'))
            )
        }
        return this.writing
    }
}

const books = new WeakMap<object, DraftBook>()

/** One book per host: the host outlives the engine client, so drafts do too. */
export function draftBookFor(owner: { drafts?: Persistence<SavedDrafts> }): DraftBook {
    let book = books.get(owner)
    if (!book) {
        book = new DraftBook()
        books.set(owner, book)
        if (owner.drafts) void book.attach(owner.drafts)
    }
    return book
}
