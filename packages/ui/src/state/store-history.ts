import type { RewindResult, RewindScope } from '@saya/acp-client'
import { errorMessage } from './engine-status'
import type { SessionView } from './types'
import { ChatsBusyError } from './slots'
import { StoreSpending } from './store-spending'

/** Taking a chat back to an earlier message, or branching a new chat from it. */
export abstract class StoreHistory extends StoreSpending {
    abstract refreshDetails(sessionId?: string): Promise<void>

    /**
     * Opens a recorded session in `cwd`: its history replays as updates before this resolves.
     * False when the engine refused: the chat stays in view with the reason, to be tried again.
     * When no other chat can be closed to make room, the person stays where they were.
     */
    protected async replay(
        sessionId: string,
        cwd: string,
        activate: boolean,
        /** The chat as it was, when its view was already put to loading. */
        kept = this.snapshot.sessions[sessionId]
    ): Promise<boolean> {
        const closedByUs = this.slots.wasEvicted(sessionId)
        const previous = this.snapshot.activeId
        this.dispatch(sessionId, { type: 'replay_started' }, cwd)
        this.patch(
            activate
                ? { activeId: sessionId, worktreeFor: undefined, notice: undefined }
                : { notice: undefined }
        )
        try {
            // Before the engine reads it: a folder that has gone is put back empty.
            await this.readyFolder(cwd)
            const load = () => this.client.loadSession({ sessionId, cwd })
            // A worker's record is read only and takes no place among the open sessions.
            const worker = this.snapshot.children[sessionId] !== undefined
            const opened = await (worker ? load() : this.withSlot(load, sessionId))
            this.dispatch(sessionId, { type: 'opened', cwd, ...opened })
            if (!opened.readOnly) this.slots.opened(sessionId)
            if (closedByUs && kept) await this.restoreSettings(kept)
            this.dispatch(sessionId, { type: 'loaded' })
            return true
        } catch (error) {
            if (error instanceof ChatsBusyError) {
                this.keep(sessionId, kept)
                if (activate) this.patch({ activeId: previous })
                this.fail(error)
                return false
            }
            // A chat closed to make room still has its transcript; keep it under the reason.
            if (closedByUs) this.keep(sessionId, kept)
            this.noteFailure(error)
            this.dispatch(sessionId, { type: 'load_failed', message: errorMessage(error) })
            return false
        }
    }

    /** Tries again to load a chat that could not be opened. */
    async reload(sessionId: string): Promise<void> {
        const view = this.snapshot.sessions[sessionId]
        if (view) await this.replay(sessionId, view.cwd, false)
    }

    /** Puts a chat's view back as it was before a load that could not start. */
    private keep(sessionId: string, view: SessionView | undefined): void {
        const { [sessionId]: _loading, ...rest } = this.snapshot.sessions
        this.patch({ sessions: view ? { ...rest, [sessionId]: view } : rest })
    }

    /**
     * Puts a chat back to the end of a message. A dry run changes nothing and says what would;
     * a real one that cut the conversation reloads the transcript from the engine. Rejects with
     * the engine's own words when it refuses (the caller shows them), and while a turn runs.
     */
    async rewind(
        messageId: string,
        scope: RewindScope,
        dryRun: boolean,
        sessionId?: string
    ): Promise<RewindResult> {
        const view = this.target(sessionId)
        if (!view) throw new Error('There is no chat to rewind.')
        if (view.turn.status !== 'idle') throw new Error('Wait for the running reply to finish.')
        let result: RewindResult
        try {
            result = await this.client.saya.rewind({
                sessionId: view.sessionId,
                messageId,
                scope,
                dryRun,
            })
        } catch (error) {
            this.noteFailure(error)
            throw new Error(errorMessage(error))
        }
        if (!dryRun && scope !== 'conversation')
            this.patch({ filesPutBack: (this.snapshot.filesPutBack ?? 0) + 1 })
        if (!dryRun && scope !== 'files' && result.turnsRemoved > 0) await this.reopen(view)
        return result
    }

    /** Closes a quiet chat and loads it again, so that it starts its tool servers anew. */
    async openAgain(sessionId: string): Promise<void> {
        const view = this.snapshot.sessions[sessionId]
        if (!view) return
        const busy = async () => !this.isQuiet(sessionId) || this.hasRunningCommand(sessionId)
        if (await busy())
            return this.patch({
                notice: 'This chat is still working. Reopen it when it is done.',
            })
        // It can only be read back once the engine lists it.
        if (!this.isRecorded(sessionId)) await this.refreshList()
        if (!this.isRecorded(sessionId))
            return this.patch({ notice: 'Send a message in this chat before you reopen it.' })
        // Asked again: a message may have been sent meanwhile.
        const now = this.snapshot.sessions[sessionId]
        if (now && this.isQuiet(sessionId)) await this.reopen(now, true)
    }

    /** Closes and loads the chat again: the engine reopened it, and its history is the truth. */
    private async reopen(
        view: { sessionId: string; cwd: string },
        /** Give it its settings back: the engine loads a chat with its own. */
        restore = false
    ): Promise<void> {
        const { sessionId, cwd } = view
        const kept = this.snapshot.sessions[sessionId]
        // Loading from here on: a message sent while it is closed would reach no chat.
        this.dispatch(sessionId, { type: 'replay_started' }, cwd)
        try {
            await this.client.closeSession(sessionId)
        } catch (error) {
            this.keep(sessionId, kept)
            return this.fail(error)
        }
        if (restore) this.slots.evict(sessionId)
        if (await this.replay(sessionId, cwd, false, kept)) void this.refreshDetails(sessionId)
        void this.refreshList()
    }

    /**
     * A new chat in the same folder holding the conversation up to and including a message. It
     * opens in view, named after its parent until the engine gives it a title. The original stays.
     */
    async fork(messageId: string, parentTitle: string, sessionId?: string): Promise<boolean> {
        const view = this.target(sessionId)
        if (!view || view.turn.status !== 'idle') return false
        try {
            const forked = await this.withSlot(
                () => this.client.saya.forkSession(view.sessionId, messageId),
                view.sessionId
            )
            // The fork is open in the engine but empty here: close it and read it back.
            await this.client.closeSession(forked.sessionId)
            if (!(await this.replay(forked.sessionId, view.cwd, true))) return false
            this.dispatch(forked.sessionId, {
                type: 'update',
                update: { sessionUpdate: 'session_info_update', title: `${parentTitle} (fork)` },
            })
            void this.refreshList()
            return true
        } catch (error) {
            this.fail(error)
            return false
        }
    }
}
