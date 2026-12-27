import { isDocument } from '../composer/document-attach'
import { pasteRefusal } from '../composer/pastes'
import {
    BUSY_RETRY_MS,
    MAX_QUEUED,
    shouldAutoSend,
    type QueuedMessage,
    type TurnSnap,
} from '../composer/queue'
import { DraftBook, NEW_CHAT, type Draft } from './draft-book'
import { bringBack, giveBack, taken, takeOut } from './draft-edits'
import {
    extraBlocks,
    fits,
    imageRoom,
    promptRequest,
    TOO_LARGE_TEXT,
    TOO_LARGE_TO_SEND,
    TOO_LARGE_WITH_DOCUMENT,
} from './request-size'
import type { SayaStore } from './store'
import { againOf, type Again, type SentParts } from './sent-parts'
import type { SessionView } from './types'

type Watched = TurnSnap & { busySeq: number }

let counter = 0
const message = (text: string): QueuedMessage => ({
    id: `q${++counter}`,
    text,
    images: [],
    files: [],
    mentions: [],
    pastes: [],
})

/**
 * Sends what is in a chat's message box and runs its queue, for every chat whether or not it
 * is in view. It sends through the store; it decides nothing the engine owns.
 */
export class Outbox {
    private readonly seen = new Map<string, Watched>()
    private readonly delivering = new Set<string>()
    private readonly retries = new Map<string, ReturnType<typeof setTimeout>>()

    constructor(
        private readonly store: SayaStore,
        readonly book: DraftBook = new DraftBook()
    ) {
        store.subscribe(() => this.watch())
    }

    /** Takes the box as a message: sent now, or queued while the chat's turn runs. */
    send(key: string): void {
        const draft = this.book.get(key)
        const text = draft.text.trim()
        const { attachments: images, files, mentions, pastes } = draft
        if (!text && !images.length && !files.length && !mentions.length && !pastes.length) return
        const view = this.view(key)
        if (view?.load || draft.preparing) return
        const running = view !== undefined && view.turn.status !== 'idle'
        if (running && draft.queue.length >= MAX_QUEUED)
            return this.refuse(key, `Up to ${MAX_QUEUED} messages can wait.`)
        const next = { ...message(text), images, files, mentions, pastes }
        if (!fits(this.request(key, next), this.store.requestLimit))
            return this.refuse(
                key,
                files.some(isDocument)
                    ? TOO_LARGE_WITH_DOCUMENT
                    : images.length
                      ? TOO_LARGE_TO_SEND
                      : TOO_LARGE_TEXT
            )
        this.book.update(key, d => ({
            ...taken(d),
            queue: running ? [...d.queue, next] : d.queue,
        }))
        if (!running) void this.deliver(key, next)
    }

    /** Base64 characters the box's images may take beside the rest of it. */
    imageRoom(key: string): number {
        const draft = this.book.get(key)
        const rest = this.request(key, { ...draft, text: draft.text.trim(), images: [] })
        return imageRoom(rest, draft.attachments.length, this.store.requestLimit)
    }

    private request(key: string, m: Omit<QueuedMessage, 'id'>) {
        const cwd = this.view(key)?.cwd || this.store.getSnapshot().workspace
        const extra = extraBlocks(cwd, m.mentions, m.pastes)
        return promptRequest(m.text, extra, m.images, m.files)
    }

    /** Sends a failed turn's message again: from the box when it was given back there. */
    retryFailed(key: string): void {
        const failed = this.view(key)?.failedPrompt
        if (!failed) return
        if (this.book.get(key).text === failed.text) return this.send(key)
        const item = this.view(key)
            ?.items.filter(i => i.kind === 'user')
            .at(-1)
        this.resend(key, failed.text, item && againOf(item)?.parts)
    }

    /** Sends a message another time, with what it was sent with. */
    resend(key: string, text: string, parts?: SentParts): void {
        if (!parts) return void this.store.send(text, [], [], key)
        const next = { ...message(text), ...parts }
        this.book.update(key, d => takeOut(d, next))
        void this.deliver(key, next)
    }

    /** Puts a sent message into the box for editing, and says which of its files are gone. */
    bringBack(key: string, text: string, again: Again): void {
        const documents = this.store.getSnapshot().features.documents?.maxDocuments ?? 0
        this.book.update(key, d => bringBack(d, text, again, documents))
    }

    /** A queued message back into the box, ahead of what is typed. */
    edit(key: string, id: string): void {
        const next = this.take(key, id)
        if (next) this.book.update(key, d => giveBack(d, next))
    }

    sendNow(key: string, id: string): void {
        const view = this.view(key)
        if (view && view.turn.status !== 'idle') return
        const next = this.take(key, id)
        if (next) void this.deliver(key, next)
    }

    remove(key: string, id: string): void {
        this.take(key, id)
    }

    refuse(key: string, why: string | undefined): void {
        this.book.update(key, d => ({ ...d, refusal: why }))
    }

    addPaste(key: string, text: string): void {
        const draft = this.book.get(key)
        const why = pasteRefusal(draft.pastes, draft.text, text)
        if (why) return this.refuse(key, why)
        this.book.update(key, d => ({ ...d, pastes: [...d.pastes, text] }))
    }

    private view(key: string): SessionView | undefined {
        return key === NEW_CHAT ? undefined : this.store.getSnapshot().sessions[key]
    }

    private take(key: string, id: string): QueuedMessage | undefined {
        const found = this.book.get(key).queue.find(m => m.id === id)
        this.book.update(key, d => ({ ...d, queue: d.queue.filter(m => m.id !== id) }))
        return found
    }

    private async deliver(key: string, next: QueuedMessage): Promise<void> {
        const view = this.view(key)
        const cwd = view?.cwd || this.store.getSnapshot().workspace
        const blocks = extraBlocks(cwd, next.mentions, next.pastes)
        let target = key
        const failed = view?.failedPrompt
        const busy = view?.busy?.seq ?? 0
        this.delivering.add(key)
        const sent = await this.store.send(
            next.text,
            next.images,
            blocks,
            key === NEW_CHAT ? undefined : key,
            opened => {
                target = opened
                this.delivering.add(opened)
            },
            next.files,
            next
        )
        this.delivering.delete(key)
        this.delivering.delete(target)
        const after = this.view(target)
        if ((after?.busy?.seq ?? 0) > busy) {
            this.book.update(target, d => ({ ...d, queue: [next, ...d.queue] }))
        } else if (!sent) {
            // No chat could be opened, or it refused its settings: nothing was sent.
            this.book.update(target, d => giveBack(d, next))
        } else if (after?.failedPrompt && after.failedPrompt !== failed) {
            const first = after.items.filter(i => i.kind === 'user').length <= 1
            const back = first || after.failedPrompt.handBack
            this.book.update(target, d => (back || isEmpty(d) ? giveBack(d, next) : d))
        }
        if (after) this.retryBusy(after)
    }

    /** Turn ends, failures and busy refusals of chats whose composer may not be on screen. */
    private watch(): void {
        for (const view of Object.values(this.store.getSnapshot().sessions)) {
            const id = view.sessionId
            const before = this.seen.get(id)
            const now: Watched = {
                id,
                status: view.turn.status,
                failedSeq: view.failedPrompt?.seq ?? 0,
                stop: view.lastStopReason,
                busySeq: view.busy?.seq ?? 0,
            }
            if (
                before &&
                before.status === now.status &&
                before.failedSeq === now.failedSeq &&
                before.busySeq === now.busySeq
            ) {
                this.retryBusy(view)
                continue
            }
            this.seen.set(id, now)
            if (!this.delivering.has(id)) this.notSentByUs(view, before, now)
            const head = this.book.get(id).queue[0]
            if (head && shouldAutoSend(before, now)) {
                this.take(id, head.id)
                void this.deliver(id, head)
            }
            this.retryBusy(view)
        }
    }

    /** A prompt the composer did not send (retry, review) that failed or was refused as busy. */
    private notSentByUs(view: SessionView, before: Watched | undefined, now: Watched): void {
        const id = view.sessionId
        const { failedPrompt, busy } = view
        if (failedPrompt && now.failedSeq > (before?.failedSeq ?? 0))
            this.book.update(id, d => (d.text ? d : { ...d, text: failedPrompt.text }))
        if (busy && now.busySeq > (before?.busySeq ?? 0))
            this.book.update(id, d => ({ ...d, queue: [message(busy.text), ...d.queue] }))
    }

    /** While a turn this app did not start shows, the head of the queue is offered again. */
    private retryBusy(view: SessionView): void {
        const id = view.sessionId
        const waiting = view.busy?.active === true && this.book.get(id).queue.length > 0
        if (!waiting || this.retries.has(id) || this.delivering.has(id)) return
        this.retries.set(
            id,
            setTimeout(() => {
                this.retries.delete(id)
                const head = this.book.get(id).queue[0]
                if (!head || !this.view(id)?.busy?.active) return
                this.take(id, head.id)
                void this.deliver(id, head)
            }, BUSY_RETRY_MS)
        )
    }

    /** The store is going away. */
    stop(): void {
        for (const timer of this.retries.values()) clearTimeout(timer)
        this.retries.clear()
    }
}

const isEmpty = (d: Draft) =>
    !d.text && !d.attachments.length && !d.files.length && !d.mentions.length && !d.pastes.length
