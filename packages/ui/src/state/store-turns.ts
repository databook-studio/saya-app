import { RpcError, type PromptBlock } from '@saya/acp-client'
import { isDocument } from '../composer/document-attach'
import type { TextAttachment } from '../composer/file-attach'
import { isChatFolder } from '../utils/format'
import { errorMessage } from './engine-status'
import { MAX_IMAGES, MAX_PROMPT_BYTES } from './limits'
import { isTooLarge, promptRequest, TOO_LARGE_TO_SEND } from './request-size'
import { documentRefusalText, mayWorkAgain } from './document-refusal'
import { hasParts, type SentParts } from './sent-parts'
import { ServerWatch } from './server-news'
import { StoreHistory } from './store-history'
import { turnMessageId, turnReason } from './turn-error'
import type { ImageAttachment } from './types'

/** The engine's answer to a prompt sent while it runs a turn on that session. */
const ENGINE_BUSY = -32001
const INVALID_PARAMS = -32602

/** A chat's turns: sending a prompt, stopping it, and what the chat loaded. */
export abstract class StoreTurns extends StoreHistory {
    private readonly servers = new ServerWatch(id => this.refreshDetails(id))

    override stop(): void {
        this.servers.stop()
        super.stop()
    }

    /** Opens a session in the folder and makes it the active one. False when the engine refused. */
    abstract newSession(opened?: (sessionId: string) => void, folder?: string): Promise<boolean>

    /**
     * Sends a prompt, opening the session first when the chat has none yet, so launching the app
     * records nothing. False only when no session could be opened (the text was not sent and the
     * caller should give it back to the user); true otherwise, including when there was nothing to send.
     */
    async send(
        text: string,
        images: readonly ImageAttachment[] = [],
        /** Extra blocks after the text, such as `resource_link`s for mentioned files. */
        extra: readonly PromptBlock[] = [],
        /** Send in this chat instead of the one in view; it is never created here. */
        sessionId?: string,
        /** Told the id of the chat this send created. */
        opened?: (sessionId: string) => void,
        /** Text files, sent as context when the engine takes it. */
        files: readonly TextAttachment[] = [],
        /** The same, as the message box held it, for another try. */
        parts?: SentParts
    ): Promise<boolean> {
        const trimmed = text.trim()
        const sendable = this.snapshot.features.image ? images.slice(0, MAX_IMAGES) : []
        const { attach, documents } = this.snapshot.features
        const attached = files.filter(file => (isDocument(file) ? documents : attach))
        const sentDocuments = attached.filter(isDocument)
        if (
            (!trimmed && sendable.length === 0 && extra.length === 0 && attached.length === 0) ||
            new TextEncoder().encode(trimmed).length > MAX_PROMPT_BYTES
        )
            return true
        let view = this.target(sessionId)
        if (view && this.slots.wasEvicted(view.sessionId)) {
            await this.replay(view.sessionId, view.cwd, false)
            view = this.target(view.sessionId)
            if (!view || this.slots.wasEvicted(view.sessionId)) return false
        }
        if (!view) {
            if (sessionId !== undefined) return false
            if (this.snapshot.opening) return false
            this.patch({ opening: true })
            const ready = await this.prepareWorktree(trimmed)
            const cwd = ready ? await this.newChatFolder() : null
            this.patch({ opening: false })
            if (cwd === null || !(await this.newSession(opened, cwd))) return false
            view = this.active()
        }
        if (view && isChatFolder(view.cwd) && !(await this.readyFolder(view.cwd))) return false
        // A chat still loading, or that did not load, takes nothing yet.
        if (view?.load) return false
        // A turn the app did not start (the engine said busy) is retried from the queue.
        if (!view || (view.turn.status !== 'idle' && !view.busy?.active)) return true
        const id = view.sessionId
        this.slots.touch(id)
        this.dispatch(id, {
            type: 'prompt_sent',
            text: trimmed,
            pictures: sendable.map(image => `data:${image.mimeType};base64,${image.data}`),
            // "Attached: …" lists mentioned files and images alike.
            images: [
                ...extra.flatMap(b =>
                    b.type === 'resource_link' ? [b.name] : b.type === 'text' ? ['pasted text'] : []
                ),
                ...sendable.map(image => image.name),
                ...attached.filter(file => !isDocument(file)).map(file => file.name),
            ],
            documents: sentDocuments.map(({ name, size }) => ({ name, size })),
            ...(parts && hasParts(parts) ? { parts } : {}),
        })
        if (!view.details && this.snapshot.features.mcp) this.servers.begun(id)
        try {
            const { content, context } = promptRequest(trimmed, extra, sendable, attached)
            const answer = await this.client.prompt(id, content, context ? { context } : undefined)
            const { stopReason, stopped, spending, usage, messageId, documents: read } = answer
            this.dispatch(id, {
                type: 'prompt_done',
                stopReason,
                ...(stopped ? { stopped } : {}),
                ...(spending ? { spending } : {}),
                ...(usage ? { usage } : {}),
                ...(messageId ? { messageId } : {}),
                ...(read ? { documents: read } : {}),
            })
            if (stopReason === 'cancelled') this.cancelHelpers(id)
            void this.refreshDetails(id)
            void this.refreshSpending(id)
            this.finished(id, stopReason === 'cancelled' ? 'stopped' : 'done')
            void this.refreshList()
        } catch (error) {
            if (error instanceof RpcError && error.code === ENGINE_BUSY) {
                this.dispatch(id, { type: 'prompt_busy', text: trimmed })
                return true
            }
            const tooLarge = isTooLarge(error)
            // A document the engine will not read is said in its own words, and comes back.
            const refused =
                sentDocuments.length > 0 &&
                error instanceof RpcError &&
                error.code === INVALID_PARAMS
            const message = tooLarge
                ? TOO_LARGE_TO_SEND
                : refused
                  ? documentRefusalText(
                        error.detail,
                        sentDocuments.map(d => d.name)
                    )
                  : errorMessage(error)
            const reason = turnReason(error)
            this.dispatch(id, {
                type: 'prompt_failed',
                text: trimmed,
                message,
                ...(tooLarge || refused ? { handBack: true } : {}),
                ...(tooLarge || (refused && !mayWorkAgain(error.detail)) ? { hopeless: true } : {}),
                reason,
                messageId: turnMessageId(error),
            })
            this.finished(id, 'failed')
            this.noteFailure(error)
        }
        return true
    }

    /**
     * Asks the engine what the chat loaded (instruction files, skills, context, memory). Only when
     * the engine advertised it; a failed read keeps what was shown and says nothing: it is a
     * display aid, not part of the conversation.
     */
    async refreshDetails(sessionId?: string): Promise<void> {
        const view = this.target(sessionId)
        if (!view || !this.client.capabilities?.saya.sessionDetails) return
        try {
            const details = await this.client.sessionDetails(view.sessionId)
            if (!this.snapshot.sessions[view.sessionId]) return
            this.dispatch(view.sessionId, { type: 'details', details })
            this.servers.saw(view.sessionId, details.mcpServers)
        } catch {
            // Keep the last details.
        }
    }

    async cancel(sessionId?: string): Promise<void> {
        const view = this.target(sessionId)
        if (!view || view.turn.status !== 'running') return
        this.dispatch(view.sessionId, { type: 'cancel_requested' })
        await this.client.cancel(view.sessionId).catch(() => undefined)
    }
}
